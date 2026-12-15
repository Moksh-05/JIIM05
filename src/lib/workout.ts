import { db, patch, remove, save, uid, type Session, type SessionExercise, type SetKind, type Side, type Template, type Unit, type WSet } from './db';
import { bySetOrder, isUnilateral } from './unilateral';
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
  const ex = await db.exercises.get(exerciseId);
  const uni = isUnilateral(ex);
  const existing = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted);
  const prev = await lastSets(exerciseId, session.startedAt);
  const unit: Unit = prev.sx?.unit ?? st.unit;
  const x = await save<Partial<SessionExercise>>('sx', {
    sessionId, exerciseId, order: existing.length, unit, note: '', group: null, restSec: restSec ?? prev.sx?.restSec,
  });
  const rows = prev.sets.filter((s) => s.kind !== 'drop').sort(bySetOrder);
  // one entry per logical set: both sides of a unilateral set collapse into one position
  const positions: { L?: WSet; R?: WSet; any: WSet }[] = [];
  for (const r of rows) {
    let pos = positions.find((p) => (r.pair && p.any.pair === r.pair) || (!r.pair && p.any.id === r.id));
    if (!pos) positions.push((pos = { any: r }));
    if (r.side === 'L' || r.side === 'R') pos[r.side] = r;
  }
  const count = Math.max(nSets ?? 0, positions.length) || 3;
  for (let i = 0; i < count; i++) {
    const p = positions[i] ?? positions[positions.length - 1];
    const mk = (src: WSet | undefined, side: Side | null, pair: string | null) => save<Partial<WSet>>('sets', {
      sxId: x.id, sessionId, exerciseId, date: session.startedAt, order: i + 1, kind: src?.kind ?? 'working',
      weightKg: src?.weightKg ?? null, reps: src?.reps ?? null, seconds: src?.seconds ?? null, effort: null, unit, done: 0, side, pair,
    });
    if (uni) {
      const pair = uid().slice(0, 8);
      await mk(p?.L ?? p?.any, 'L', pair);
      await mk(p?.R ?? p?.any, 'R', pair);
    } else await mk(p?.L ?? p?.any, null, null);
  }
  return x.id;
}

export async function addSet(x: SessionExercise, kind: SetKind = 'working') {
  const ex = await db.exercises.get(x.exerciseId);
  const uni = isUnilateral(ex);
  const sets = (await db.sets.where('sxId').equals(x.id).toArray()).filter((s) => !s.deleted).sort(bySetOrder);
  const lastOf = (side: Side | null) => {
    const own = side ? sets.filter((s) => s.side === side) : sets;
    return [...own].reverse().find((s) => s.kind !== 'warmup') ?? own[own.length - 1] ?? sets[sets.length - 1];
  };
  const session = (await db.sessions.get(x.sessionId))!;
  const order = kind === 'warmup' ? 1 : (sets[sets.length - 1]?.order ?? 0) + 1;
  if (kind === 'warmup') for (const s of sets) await patch('sets', s.id, { order: s.order + 1 });
  const mk = (last: WSet | undefined, side: Side | null, pair: string | null) => save<Partial<WSet>>('sets', {
    sxId: x.id, sessionId: x.sessionId, exerciseId: x.exerciseId, date: session.startedAt, order, kind,
    weightKg: kind === 'drop' && last?.weightKg ? Math.round(last.weightKg * 0.8 * 2) / 2 : last?.weightKg ?? null,
    reps: last?.reps ?? null, seconds: last?.seconds ?? null, effort: null, unit: x.unit, done: 0, side, pair,
  });
  if (uni) {
    const pair = uid().slice(0, 8);
    await mk(lastOf('L'), 'L', pair);
    await mk(lastOf('R') ?? lastOf('L'), 'R', pair);
  } else await mk(lastOf(null), null, null);
}

/** Switch an exercise between ordinary and left/right logging. Sets already ticked off are left alone;
 * unticked ones in this workout are converted so the change shows up straight away. */
export async function setUnilateral(x: SessionExercise, on: boolean) {
  await patch('exercises', x.exerciseId, { unilateral: on ? 1 : 0 });
  const sets = (await db.sets.where('sxId').equals(x.id).toArray()).filter((s) => !s.deleted);
  for (const s of sets) {
    if (s.done) continue;
    if (on && !s.side) {
      const pair = uid().slice(0, 8);
      await patch('sets', s.id, { side: 'L', pair });
      await save<Partial<WSet>>('sets', { ...s, id: undefined, side: 'R', pair, done: 0, effort: null, form: null, issues: [] });
    } else if (!on) {
      if (s.side === 'R') await remove('sets', s.id);
      else if (s.side === 'L') await patch('sets', s.id, { side: null, pair: null });
    }
  }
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
    const n = new Set((await db.sets.where('sxId').equals(x.id).toArray()).filter((w) => !w.deleted && w.kind === 'working').map((w) => w.pair ?? w.id)).size;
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
    const n = new Set((await db.sets.where('sxId').equals(x.id).toArray()).filter((w) => !w.deleted && w.kind === 'working').map((w) => w.pair ?? w.id)).size;
    items.push({ exerciseId: x.exerciseId, sets: n || 3, restSec: x.restSec });
  }
  return startSession({ id: src.templateId ?? undefined, name: src.name, items } as Template);
}

/** Insert a calculated warm-up ramp before the working sets (both sides for unilateral exercises). */
export async function addWarmups(x: SessionExercise, plan: { weightKg: number; reps: number }[]) {
  if (!plan.length) return;
  const ex = await db.exercises.get(x.exerciseId);
  const uni = isUnilateral(ex);
  const session = (await db.sessions.get(x.sessionId))!;
  const sets = (await db.sets.where('sxId').equals(x.id).toArray()).filter((s) => !s.deleted);
  for (const s of sets) await patch('sets', s.id, { order: s.order + plan.length });
  for (let i = 0; i < plan.length; i++) {
    const pair = uni ? uid().slice(0, 8) : null;
    for (const side of uni ? (['L', 'R'] as Side[]) : [null]) {
      await save<Partial<WSet>>('sets', {
        sxId: x.id, sessionId: x.sessionId, exerciseId: x.exerciseId, date: session.startedAt, order: i + 1, kind: 'warmup',
        weightKg: plan[i].weightKg, reps: plan[i].reps, seconds: null, effort: null, unit: x.unit, done: 0, side, pair,
      });
    }
  }
}

/** Swap an exercise that has nothing logged yet for another, keeping its place, set count, rest and superset. */
export async function replaceExercise(x: SessionExercise, exerciseId: string): Promise<boolean> {
  const sets = (await db.sets.where('sxId').equals(x.id).toArray()).filter((s) => !s.deleted);
  if (sets.some((s) => s.done)) return false;
  const n = new Set(sets.filter((s) => s.kind === 'working').map((s) => s.pair ?? s.id)).size || 3;
  for (const s of sets) await remove('sets', s.id);
  await remove('sx', x.id);
  const id = await addExercise(x.sessionId, exerciseId, n, x.restSec);
  await patch('sx', id, { order: x.order, group: x.group ?? null });
  return true;
}
