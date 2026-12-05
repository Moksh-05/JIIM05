import { db, patch, remove, save, uid, type Session, type SessionExercise, type SetKind, type Template, type Unit, type WSet } from './db';
import { DEFAULTS, type Settings } from './settings';

async function settings(): Promise<Settings> {
  return { ...DEFAULTS, ...(((await db.kv.get('settings'))?.value as Partial<Settings>) ?? {}) };
}

export async function activeSession(): Promise<Session | undefined> {
  const all = await db.sessions.filter((s) => !s.deleted && s.endedAt == null).toArray();
  return all.sort((a, b) => b.startedAt - a.startedAt)[0];
}

/** Start a live session (or a backfilled one when `date` is given).
 * For a live start, reuses the existing in-progress session instead of creating a
 * duplicate: the check and the insert run inside one Dexie transaction, so a double
 * tap or a stale `active` React state can never create two "Workout" sessions at once. */
export async function startSession(template: Template | null, date?: number): Promise<string> {
  const startedAt = date ?? Date.now();
  if (date == null) {
    const { id, created } = await db.transaction('rw', db.sessions, async () => {
      const live = (await db.sessions.filter((s) => !s.deleted && s.endedAt == null).toArray()).sort((a, b) => b.startedAt - a.startedAt)[0];
      if (live) return { id: live.id, created: false };
      const s = await save<Partial<Session>>('sessions', {
        name: template?.name ?? 'Workout', templateId: template?.id || null,
        startedAt, endedAt: null, source: 'live', notes: '',
      });
      return { id: s.id, created: true };
    });
    if (created && template) for (const it of template.items) await addExercise(id, it.exerciseId, it.sets, it.restSec);
    return id;
  }
  const s = await save<Partial<Session>>('sessions', {
    name: template?.name ?? 'Past workout',
    templateId: template?.id || null,
    startedAt,
    endedAt: startedAt + 3600000,
    source: 'backfill',
    notes: '',
  });
  if (template) for (const it of template.items) await addExercise(s.id, it.exerciseId, it.sets, it.restSec);
  return s.id;
}

/** Sets from the most recent earlier session of this exercise. */
export async function lastSets(exerciseId: string, before: number): Promise<{ sets: WSet[]; sx?: SessionExercise }> {
  const all = (await db.sets.where('exerciseId').equals(exerciseId).toArray()).filter((s) => !s.deleted && s.done && s.date < before);
  if (!all.length) return { sets: [] };
  const latest = all.reduce((a, b) => (b.date > a.date ? b : a));
  const sets = all.filter((s) => s.sessionId === latest.sessionId).sort((a, b) => a.order - b.order);
  return { sets, sx: await db.sx.get(sets[0].sxId) };
}

/** Add an exercise to a session, pre-filled with last session's sets. */
export async function addExercise(sessionId: string, exerciseId: string, nSets?: number, restSec?: number) {
  const session = (await db.sessions.get(sessionId))!;
  const st = await settings();
  const existing = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted);
  const prev = await lastSets(exerciseId, session.startedAt);
  const unit: Unit = prev.sx?.unit ?? st.unit;
  const x = await save<Partial<SessionExercise>>('sx', {
    sessionId, exerciseId, order: existing.length, unit, note: '', group: null, restSec: restSec ?? prev.sx?.restSec,
  });
  const template = prev.sets.length ? prev.sets : [];
  const count = Math.max(nSets ?? 0, template.filter((s) => s.kind !== 'drop').length) || 3;
  const base = template.filter((s) => s.kind !== 'drop');
  for (let i = 0; i < count; i++) {
    const p = base[i] ?? base[base.length - 1];
    await save<Partial<WSet>>('sets', {
      sxId: x.id, sessionId, exerciseId, date: session.startedAt, order: i + 1, kind: p?.kind ?? 'working',
      weightKg: p?.weightKg ?? null, reps: p?.reps ?? null, seconds: p?.seconds ?? null, effort: null, unit, done: 0,
    });
  }
  return x.id;
}

export async function addSet(x: SessionExercise, kind: SetKind = 'working') {
  const sets = (await db.sets.where('sxId').equals(x.id).toArray()).filter((s) => !s.deleted).sort((a, b) => a.order - b.order);
  const last = [...sets].reverse().find((s) => s.kind !== 'warmup') ?? sets[sets.length - 1];
  const session = (await db.sessions.get(x.sessionId))!;
  const order = kind === 'warmup' ? 0 : (sets[sets.length - 1]?.order ?? 0) + 1;
  if (kind === 'warmup') for (const s of sets) await patch('sets', s.id, { order: s.order + 1 });
  await save<Partial<WSet>>('sets', {
    sxId: x.id, sessionId: x.sessionId, exerciseId: x.exerciseId, date: session.startedAt, order: kind === 'warmup' ? 1 : order, kind,
    weightKg: kind === 'drop' && last?.weightKg ? Math.round(last.weightKg * 0.8 * 2) / 2 : last?.weightKg ?? null,
    reps: last?.reps ?? null, seconds: last?.seconds ?? null, effort: null, unit: x.unit, done: 0,
  });
}

/** Finish: drop unlogged sets, stamp end time. */
export async function finishSession(sessionId: string) {
  const sets = (await db.sets.where('sessionId').equals(sessionId).toArray()).filter((s) => !s.deleted);
  for (const s of sets) if (!s.done) await remove('sets', s.id);
  const sxs = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted);
  for (const x of sxs) if (!sets.some((s) => s.sxId === x.id && s.done)) await remove('sx', x.id);
  const s = await db.sessions.get(sessionId);
  if (s && s.endedAt == null) await patch('sessions', sessionId, { endedAt: Date.now() });
}

export async function deleteSession(sessionId: string) {
  for (const s of await db.sets.where('sessionId').equals(sessionId).toArray()) if (!s.deleted) await remove('sets', s.id);
  for (const x of await db.sx.where('sessionId').equals(sessionId).toArray()) if (!x.deleted) await remove('sx', x.id);
  await remove('sessions', sessionId);
}

/** Change a session's date; keeps the denormalised set dates in step. */
export async function setSessionDate(sessionId: string, startedAt: number) {
  const s = (await db.sessions.get(sessionId))!;
  const dur = s.endedAt ? s.endedAt - s.startedAt : null;
  await patch('sessions', sessionId, { startedAt, endedAt: dur != null ? startedAt + dur : null });
  for (const w of await db.sets.where('sessionId').equals(sessionId).toArray()) await patch('sets', w.id, { date: startedAt });
}

export async function sessionToTemplate(sessionId: string, existing?: Template) {
  const s = (await db.sessions.get(sessionId))!;
  const sxs = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted).sort((a, b) => a.order - b.order);
  const items = [];
  for (const x of sxs) {
    const n = (await db.sets.where('sxId').equals(x.id).toArray()).filter((w) => !w.deleted && w.kind === 'working').length;
    items.push({ exerciseId: x.exerciseId, sets: n || 3, restSec: x.restSec });
  }
  const count = await db.templates.count();
  return save<Partial<Template>>('templates', { ...(existing ?? {}), name: existing?.name ?? s.name, items, order: existing?.order ?? count });
}

export async function moveExercise(x: SessionExercise, dir: -1 | 1) {
  const sxs = (await db.sx.where('sessionId').equals(x.sessionId).toArray()).filter((y) => !y.deleted).sort((a, b) => a.order - b.order);
  const i = sxs.findIndex((y) => y.id === x.id);
  const j = i + dir;
  if (j < 0 || j >= sxs.length) return;
  [sxs[i], sxs[j]] = [sxs[j], sxs[i]];
  for (let k = 0; k < sxs.length; k++) if (sxs[k].order !== k) await patch('sx', sxs[k].id, { order: k });
}

/** Link with the next exercise as a superset (or unlink). */
export async function toggleSuperset(x: SessionExercise) {
  if (x.group) {
    const mates = (await db.sx.where('sessionId').equals(x.sessionId).toArray()).filter((y) => y.group === x.group && !y.deleted);
    for (const m of mates) await patch('sx', m.id, { group: null });
    return;
  }
  const sxs = (await db.sx.where('sessionId').equals(x.sessionId).toArray()).filter((y) => !y.deleted).sort((a, b) => a.order - b.order);
  const next = sxs[sxs.findIndex((y) => y.id === x.id) + 1];
  if (!next) return false;
  const g = next.group ?? uid().slice(0, 6);
  await patch('sx', x.id, { group: g });
  await patch('sx', next.id, { group: g });
  return true;
}

/** Start a new live workout with the same exercises and set counts as a past one. */
export async function repeatSession(sessionId: string): Promise<string> {
  const src = (await db.sessions.get(sessionId))!;
  const sxs = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted).sort((a, b) => a.order - b.order);
  const items = [];
  for (const x of sxs) {
    const n = (await db.sets.where('sxId').equals(x.id).toArray()).filter((w) => !w.deleted && w.kind === 'working').length;
    items.push({ exerciseId: x.exerciseId, sets: n || 3, restSec: x.restSec });
  }
  return startSession({ id: src.templateId ?? undefined, name: src.name, items } as Template);
}
