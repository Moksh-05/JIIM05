import Papa from 'papaparse';
import { callAI } from './ai';
import { db, SYNCED_TABLES, uid, type Effort, type Exercise, type ExType, type SessionExercise, type Session, type Unit, type WSet } from './db';
import { isCalisthenicsName, MUSCLE_GROUP } from './library';
import { toKg } from './units';

export type Field = 'date' | 'routine' | 'muscle' | 'exercise' | 'setNo' | 'weight' | 'reps' | 'seconds' | 'rpe' | 'notes' | 'ignore';
export const FIELD_LABEL: Record<Field, string> = {
  date: 'Date', routine: 'Workout name', muscle: 'Muscle group', exercise: 'Exercise', setNo: 'Set number',
  weight: 'Weight', reps: 'Reps', seconds: 'Hold (seconds)', rpe: 'RPE / effort', notes: 'Notes', ignore: 'Ignore',
};

export interface Sheet { headers: string[]; rows: string[][] }

export function parseSheetText(text: string): Sheet {
  const rows = (Papa.parse<string[]>(text.trim(), { skipEmptyLines: true }).data as string[][]).map((r) => r.map((c) => String(c ?? '')));
  const headers = (rows.shift() ?? []).map((h) => h.trim());
  return { headers, rows: rows.filter((r) => r.some((c) => c.trim() !== '')) };
}

export async function readSheet(file: File): Promise<Sheet> {
  if (/\.xlsx?$/i.test(file.name)) {
    const { readSheet: readXlsx } = await import('read-excel-file/browser');
    const data = await readXlsx(file);
    const rows = (data as any[]).map((r: any[]) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c == null ? '' : String(c))));
    const headers = (rows.shift() ?? []).map((h) => h.trim());
    return { headers, rows: rows.filter((r) => r.some((c) => c.trim() !== '')) };
  }
  return parseSheetText(await file.text());
}

export function guessMapping(headers: string[]): { map: Field[]; unit: Unit } {
  let unit: Unit = 'kg';
  const map = headers.map((h): Field => {
    const s = h.toLowerCase();
    if (/lb|pound/.test(s)) unit = 'lb';
    if (/date/.test(s)) return 'date';
    if (/routine|workout|session|split/.test(s)) return 'routine';
    if (/muscle/.test(s)) return 'muscle';
    if (/exercise|movement|lift/.test(s)) return 'exercise';
    if (/set/.test(s) && !/total/.test(s)) return 'setNo';
    if (/weight|load|kg|lb/.test(s)) return 'weight';
    if (/rep/.test(s)) return 'reps';
    if (/sec|hold|time/.test(s)) return 'seconds';
    if (/rpe|rir|effort/.test(s)) return 'rpe';
    if (/note|comment/.test(s)) return 'notes';
    return 'ignore';
  });
  return { map, unit };
}

/** Accepts 2026-07-28, 28/07/2026, 07/28/2026 (when unambiguous), Excel serials. */
export function parseDate(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) return Math.round((Number(s) - 25569) * 86400000) + new Date().getTimezoneOffset() * 60000 + 12 * 3600000;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += 2000;
    const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]; // default day/month (UAE format)
    return new Date(y, mo - 1, d, 12).getTime();
  }
  const t = Date.parse(s);
  return isNaN(t) ? null : t;
}

const num = (v: string | undefined) => {
  if (v == null) return null;
  const n = parseFloat(v.replace(',', '.'));
  return isNaN(n) ? null : n;
};

/** Effort from an RPE/RIR cell or from Notes text. */
function effortFrom(rpe: string, notes: string): Effort {
  if (/fail/i.test(notes) || /fail/i.test(rpe)) return -1;
  const n = num(rpe);
  if (n == null) return null;
  if (n >= 6) { const rirV = Math.round(10 - n); return rirV <= 0 ? 0 : rirV >= 2 ? 2 : (rirV as 1); } // RPE scale
  return n <= 0 ? 0 : n >= 2 ? 2 : 1; // RIR scale
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface Match {
  name: string;
  exerciseId: string | null;
  candidates: Exercise[];
  muscle: string;
  createMeta?: { cleanName: string; type: ExType; equipment: string; primary: string };
}

const ABBR: [RegExp, string][] = [
  [/\bdb\b/g, 'dumbbell'], [/\bbb\b/g, 'barbell'], [/\bohp\b/g, 'overhead shoulder press'],
  [/\brdl\b/g, 'romanian deadlift'], [/\bez\b/g, 'e-z'], [/\bpullups?\b/g, 'pull-up'],
  [/\bpushups?\b/g, 'push-up'], [/\bchinups?\b/g, 'chin-up'], [/\bpec deck\b/g, 'butterfly'],
  [/\bcable fly(es)?\b/g, 'cable crossover'], [/\blat pulldowns?\b/g, 'wide-grip lat pulldown'],
  [/\bbench press\b/g, 'barbell bench press - medium grip'],
];

const expandAbbr = (s: string) => {
  let out = s.toLowerCase();
  for (const [re, rep] of ABBR) out = out.replace(re, rep);
  return out;
};

/** Suggest library matches for each distinct exercise name (exact, alias, then token overlap). */
export async function matchExercises(names: string[], muscles: Map<string, string>): Promise<Match[]> {
  const all = (await db.exercises.toArray()).filter((e) => !e.deleted);
  return names.map((name) => {
    const exp = expandAbbr(name);
    const n = norm(exp);
    const exact = all.find((e) => norm(e.name) === n || norm(e.name) === n + 's' || norm(e.name) + 's' === n);
    const toks = exp.split(/[^a-z]+/).filter((t) => t.length > 2);
    const scored = all
      .map((e) => {
        const en = e.name.toLowerCase();
        let sc = toks.filter((t) => en.includes(t.replace(/s$/, ''))).length / Math.max(toks.length, 1);
        if (norm(e.name).startsWith(n) || n.startsWith(norm(e.name))) sc += 0.5;
        if (e.source === 'custom') sc += 0.05;
        return { e, sc };
      })
      .filter((x) => x.sc >= 0.5)
      .sort((a, b) => b.sc - a.sc)
      .slice(0, 6)
      .map((x) => x.e);
    const best = exact ?? (scored[0] && norm(scored[0].name).includes(n) ? scored[0] : undefined);
    return { name, exerciseId: best?.id ?? null, candidates: best ? [best, ...scored.filter((c) => c.id !== best.id)] : scored, muscle: muscles.get(name) ?? '' };
  });
}

export async function aiMatchExercises(matches: Match[]): Promise<Match[]> {
  const unmatched = matches.filter((m) => !m.exerciseId);
  if (!unmatched.length) return matches;
  const all = (await db.exercises.toArray()).filter((e) => !e.deleted && !e.archived);
  const byId = new Map(all.map((e) => [e.id, e]));
  // Keep payload small & fast: send top local candidates + core exercises instead of all 760+
  const picked = new Map<string, { id: string; name: string; muscle: string; equipment: string }>();
  for (const m of unmatched) {
    const qToks = m.name.toLowerCase().split(/[^a-z]+/).filter((t) => t.length > 2);
    const ranked = all
      .map((e) => {
        const en = e.name.toLowerCase();
        const hits = qToks.filter((t) => en.includes(t.replace(/s$/, ''))).length;
        return { e, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 8);
    for (const c of m.candidates) picked.set(c.id, { id: c.id, name: c.name, muscle: c.primary[0] ?? '', equipment: c.equipment });
    for (const r of ranked) picked.set(r.e.id, { id: r.e.id, name: r.e.name, muscle: r.e.primary[0] ?? '', equipment: r.e.equipment });
  }
  const raw = await callAI('match', {
    queries: unmatched.map((m) => ({ name: m.name, muscle: m.muscle })),
    library: [...picked.values()].slice(0, 120),
  });
  const parsed = JSON.parse(raw.replace(/^```json|```$/g, '').trim()) as {
    results?: { query: string; action: 'map' | 'create'; exerciseId?: string; cleanName?: string; type?: ExType; equipment?: string; primary?: string }[];
  };
  const resMap = new Map((parsed.results ?? []).map((r) => [r.query.toLowerCase(), r]));
  return matches.map((m) => {
    if (m.exerciseId) return m;
    const r = resMap.get(m.name.toLowerCase());
    if (!r) return m;
    if (r.action === 'map' && r.exerciseId && byId.has(r.exerciseId)) {
      const ex = byId.get(r.exerciseId)!;
      const candidates = [ex, ...m.candidates.filter((c) => c.id !== ex.id)];
      return { ...m, exerciseId: ex.id, candidates };
    }
    if (r.action === 'create') {
      return {
        ...m,
        createMeta: {
          cleanName: r.cleanName?.trim() || m.name,
          type: r.type === 'bodyweight' || r.type === 'hold' ? r.type : 'weight',
          equipment: r.equipment?.trim() || 'other',
          primary: r.primary?.trim() || m.muscle || 'other',
        },
      };
    }
    return m;
  });
}

/** Merge/fix custom exercises created by earlier imports (like past 26 sessions) into matching library exercises. */
export async function fixImportedExercises(useAI: boolean): Promise<{ merged: number; updated: number }> {
  const allEx = (await db.exercises.toArray()).filter((e) => !e.deleted);
  const importedCustom = allEx.filter((e) => e.source === 'custom' && e.importBatch);
  if (!importedCustom.length) return { merged: 0, updated: 0 };

  const muscles = new Map(importedCustom.map((e) => [e.name, e.primary[0] ?? '']));
  let matches = await matchExercises(importedCustom.map((e) => e.name), muscles);
  // Prevent matching to the same custom record itself
  const libOnly = new Set(allEx.filter((e) => e.source === 'library').map((e) => e.id));
  matches = matches.map((m) => ({
    ...m,
    exerciseId: m.exerciseId && libOnly.has(m.exerciseId) ? m.exerciseId : null,
  }));
  if (useAI) matches = await aiMatchExercises(matches);

  const now = Date.now();
  let merged = 0;
  let updated = 0;
  const matchByName = new Map(matches.map((m) => [m.name, m]));

  for (const oldEx of importedCustom) {
    const m = matchByName.get(oldEx.name);
    if (!m) continue;
    if (m.exerciseId && m.exerciseId !== oldEx.id) {
      const targetId = m.exerciseId;
      const [sxs, sets, goals, templates] = await Promise.all([
        db.sx.where('exerciseId').equals(oldEx.id).toArray(),
        db.sets.where('exerciseId').equals(oldEx.id).toArray(),
        db.goals.where('exerciseId').equals(oldEx.id).toArray(),
        db.templates.toArray(),
      ]);
      await db.transaction('rw', [db.sx, db.sets, db.goals, db.templates, db.exercises], async () => {
        if (sxs.length) await db.sx.bulkPut(sxs.map((x) => ({ ...x, exerciseId: targetId, updatedAt: now, dirty: 1 })));
        if (sets.length) await db.sets.bulkPut(sets.map((s) => ({ ...s, exerciseId: targetId, updatedAt: now, dirty: 1 })));
        if (goals.length) await db.goals.bulkPut(goals.map((g) => ({ ...g, exerciseId: targetId, updatedAt: now, dirty: 1 })));
        for (const t of templates) {
          if (t.items.some((it) => it.exerciseId === oldEx.id)) {
            await db.templates.put({
              ...t,
              items: t.items.map((it) => (it.exerciseId === oldEx.id ? { ...it, exerciseId: targetId } : it)),
              updatedAt: now,
              dirty: 1,
            });
          }
        }
        await db.exercises.put({ ...oldEx, deleted: 1, updatedAt: now, dirty: 1 });
      });
      merged++;
    } else if (m.createMeta) {
      const prim = muscleFromGroup(m.createMeta.primary);
      await db.exercises.put({
        ...oldEx,
        name: m.createMeta.cleanName,
        type: m.createMeta.type,
        equipment: m.createMeta.equipment,
        primary: [prim],
        calisthenics: isCalisthenicsName(m.createMeta.cleanName) ? 1 : 0,
        updatedAt: now,
        dirty: 1,
      });
      updated++;
    }
  }
  return { merged, updated };
}

export interface ImportPlan {
  sheet: Sheet; map: Field[]; unit: Unit; matches: Match[];
}

export interface ImportPreview { sessions: number; sets: number; exercises: number; errors: string[]; first?: number; last?: number }

function rowsOf(plan: ImportPlan) {
  const col = (f: Field) => plan.map.indexOf(f);
  const c = Object.fromEntries((['date', 'routine', 'muscle', 'exercise', 'setNo', 'weight', 'reps', 'seconds', 'rpe', 'notes'] as Field[]).map((f) => [f, col(f)]));
  return plan.sheet.rows.map((r, i) => {
    const g = (f: Field) => (c[f] >= 0 ? (r[c[f]] ?? '').trim() : '');
    return { line: i + 2, date: parseDate(g('date')), routine: g('routine'), muscle: g('muscle'), exercise: g('exercise'),
      setNo: num(g('setNo')), weight: num(g('weight')), reps: num(g('reps')), seconds: num(g('seconds')), rpe: g('rpe'), notes: g('notes') };
  });
}

export function preview(plan: ImportPlan): ImportPreview {
  const errors: string[] = [];
  const rows = rowsOf(plan);
  const sess = new Set<string>();
  const ex = new Set<string>();
  let sets = 0, first = Infinity, last = 0;
  for (const r of rows) {
    if (!r.date) { errors.push(`Row ${r.line}: date not recognised`); continue; }
    if (!r.exercise) { errors.push(`Row ${r.line}: no exercise name`); continue; }
    if (r.reps == null && r.seconds == null) { errors.push(`Row ${r.line}: no reps or seconds`); continue; }
    sess.add(r.date + '|' + r.routine);
    ex.add(r.exercise);
    sets++;
    first = Math.min(first, r.date);
    last = Math.max(last, r.date);
  }
  return { sessions: sess.size, sets, exercises: ex.size, errors, first: sets ? first : undefined, last: sets ? last : undefined };
}

export function distinctExercises(plan: ImportPlan): { names: string[]; muscles: Map<string, string> } {
  const names: string[] = [];
  const muscles = new Map<string, string>();
  for (const r of rowsOf(plan)) {
    if (!r.exercise) continue;
    if (!names.includes(r.exercise)) names.push(r.exercise);
    if (r.muscle && !muscles.has(r.exercise)) muscles.set(r.exercise, r.muscle);
  }
  return { names, muscles };
}

const MUSCLE_WORDS: Record<string, string> = {
  shoulder: 'shoulders', delt: 'shoulders', chest: 'chest', pec: 'chest', back: 'lats', lat: 'lats', bicep: 'biceps',
  tricep: 'triceps', arm: 'biceps', leg: 'quadriceps', quad: 'quadriceps', hamstring: 'hamstrings', glute: 'glutes',
  calf: 'calves', calves: 'calves', core: 'abdominals', ab: 'abdominals', forearm: 'forearms', trap: 'traps',
};
const muscleFromGroup = (g: string) => {
  const s = g.toLowerCase();
  for (const [k, v] of Object.entries(MUSCLE_WORDS)) if (s.includes(k)) return v;
  return MUSCLE_GROUP[s] ? s : 'other';
};

/** Write the import. Every record is tagged with one batch id so the whole import can be undone. */
export async function runImport(plan: ImportPlan): Promise<{ batch: string; sessions: number; sets: number }> {
  const batch = 'imp_' + Date.now();
  const now = Date.now();
  const base = { updatedAt: now, deleted: 0 as const, dirty: 1 as const, importBatch: batch };
  const exIds = new Map<string, string>();
  const newEx: Exercise[] = [];
  for (const m of plan.matches) {
    if (m.exerciseId) { exIds.set(m.name, m.exerciseId); continue; }
    const id = uid();
    const meta = m.createMeta;
    const finalName = meta?.cleanName || m.name;
    const prim = muscleFromGroup(meta?.primary || m.muscle);
    newEx.push({
      ...base,
      id,
      name: finalName,
      type: meta?.type ?? 'weight',
      equipment: meta?.equipment ?? 'other',
      primary: [prim],
      secondary: [],
      source: 'custom',
      calisthenics: isCalisthenicsName(finalName) ? 1 : 0,
      archived: 0,
    });
    exIds.set(m.name, id);
  }
  const sessions = new Map<string, Session>();
  const sxs = new Map<string, SessionExercise>();
  const sets: WSet[] = [];
  const counters = new Map<string, number>();
  for (const r of rowsOf(plan)) {
    if (!r.date || !r.exercise || (r.reps == null && r.seconds == null)) continue;
    const sk = r.date + '|' + r.routine;
    let s = sessions.get(sk);
    if (!s) {
      s = { ...base, id: uid(), name: r.routine || 'Imported workout', startedAt: r.date, endedAt: r.date + 3600000, source: 'import', templateId: null };
      sessions.set(sk, s);
    }
    const exId = exIds.get(r.exercise)!;
    const xk = s.id + '|' + exId;
    let x = sxs.get(xk);
    if (!x) {
      x = { ...base, id: uid(), sessionId: s.id, exerciseId: exId, order: [...sxs.values()].filter((y) => y.sessionId === s!.id).length, unit: plan.unit, note: '' };
      sxs.set(xk, x);
    }
    const isWarm = /warm/i.test(r.notes);
    const isDrop = /drop/i.test(r.notes);
    const other = r.notes.replace(/warm\s*-?\s*up|failure|fail(ed)?|drop\s*set/gi, '').trim().replace(/^[,;.\s]+|[,;.\s]+$/g, '');
    if (other && !(x.note ?? '').includes(other)) x.note = x.note ? `${x.note}; ${other}` : other;
    const order = counters.get(x.id) ?? 0;
    counters.set(x.id, order + 1);
    sets.push({ ...base, id: uid(), sxId: x.id, sessionId: s.id, exerciseId: exId, date: s.startedAt, order: r.setNo ?? order + 1,
      kind: isWarm ? 'warmup' : isDrop ? 'drop' : 'working', weightKg: r.weight == null ? null : toKg(r.weight, plan.unit),
      reps: r.reps, seconds: r.seconds, effort: effortFrom(r.rpe, r.notes), unit: plan.unit, done: 1 });
  }
  await db.transaction('rw', [db.exercises, db.sessions, db.sx, db.sets], async () => {
    await db.exercises.bulkPut(newEx);
    await db.sessions.bulkPut([...sessions.values()]);
    await db.sx.bulkPut([...sxs.values()]);
    await db.sets.bulkPut(sets);
  });
  const hist = (await db.kv.get('imports'))?.value as any[] ?? [];
  await db.kv.put({ key: 'imports', value: [...hist, { batch, at: now, sessions: sessions.size, sets: sets.length, file: '' }] });
  return { batch, sessions: sessions.size, sets: sets.length };
}

export async function undoImport(batch: string) {
  const now = Date.now();
  for (const name of SYNCED_TABLES) {
    const table = (db as any)[name];
    const recs = (await table.toArray()).filter((r: any) => r.importBatch === batch);
    await table.bulkPut(recs.map((r: any) => ({ ...r, deleted: 1, updatedAt: now, dirty: 1 })));
  }
  const hist = ((await db.kv.get('imports'))?.value as any[] ?? []).filter((h) => h.batch !== batch);
  await db.kv.put({ key: 'imports', value: hist });
}

// ---------- full backup export / import ----------

export async function exportJSON(): Promise<Blob> {
  const out: Record<string, unknown> = { app: 'jiim', version: 1, exportedAt: new Date().toISOString() };
  for (const name of SYNCED_TABLES) {
    const recs = await (db as any)[name].toArray();
    out[name] = name === 'exercises' ? recs.filter((r: any) => r.source === 'custom' || r.updatedAt > 0) : recs;
  }
  return new Blob([JSON.stringify(out)], { type: 'application/json' });
}

export async function exportCSV(): Promise<Blob> {
  const [sets, sessions, exercises, sxs] = await Promise.all([db.sets.toArray(), db.sessions.toArray(), db.exercises.toArray(), db.sx.toArray()]);
  const S = new Map(sessions.map((s) => [s.id, s]));
  const E = new Map(exercises.map((e) => [e.id, e]));
  const X = new Map(sxs.map((x) => [x.id, x]));
  const eff = (e: Effort) => (e == null ? '' : e < 0 ? 'Failure' : String(e));
  const rows = sets
    .filter((s) => !s.deleted && s.done && !S.get(s.sessionId)?.deleted)
    .sort((a, b) => a.date - b.date || (X.get(a.sxId)?.order ?? 0) - (X.get(b.sxId)?.order ?? 0) || a.order - b.order)
    .map((s) => ({
      Date: new Date(s.date).toISOString().slice(0, 10), Workout: S.get(s.sessionId)?.name ?? '', Exercise: E.get(s.exerciseId)?.name ?? '',
      Set: s.order, Side: s.side === 'L' ? 'Left' : s.side === 'R' ? 'Right' : '', Kind: s.kind, 'Weight (kg)': s.weightKg == null ? '' : Math.round(s.weightKg * 100) / 100,
      'Weight (lb)': s.weightKg == null ? '' : Math.round((s.weightKg / 0.45359237) * 10) / 10, Reps: s.reps ?? '', Seconds: s.seconds ?? '',
      Effort: eff(s.effort), 'Exercise note': X.get(s.sxId)?.note ?? '',
    }));
  return new Blob([Papa.unparse(rows)], { type: 'text/csv' });
}

export async function importJSON(file: File): Promise<number> {
  const data = JSON.parse(await file.text());
  if (data.app !== 'jiim') throw new Error('This is not a JIIM backup file.');
  let n = 0;
  for (const name of SYNCED_TABLES) {
    const table = (db as any)[name];
    for (const r of data[name] ?? []) {
      const local = await table.get(r.id);
      if (!local || (local.updatedAt ?? 0) < r.updatedAt) { await table.put({ ...r, dirty: 1 }); n++; }
    }
  }
  return n;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
