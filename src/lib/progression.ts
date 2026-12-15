import type { Effort, Exercise, ExType, WSet } from './db';
import { bySetOrder } from './unilateral';

/** Reps left in reserve as a number (Failure and 0 both = 0; unknown = 0). */
const rir = (e: Effort) => (e == null || e < 0 ? 0 : e);

/** Epley estimated 1-rep max, crediting reps left in reserve. Only for sets of 12 reps or fewer. */
export function e1rm(weightKg: number | null, reps: number | null, effort: Effort): number | null {
  if (weightKg == null || reps == null || reps <= 0 || weightKg <= 0) return null;
  if (reps > 12) return null;
  return weightKg * (1 + (reps + rir(effort)) / 30);
}

/** The two numbers that define a set's performance for its exercise type. */
function perf(s: WSet, type: ExType): [number, number] {
  if (type === 'cardio') return [s.distanceKm ?? 0, s.seconds ?? 0];
  const load = s.weightKg ?? 0;
  if (type === 'hold') return [load, s.seconds ?? 0];
  return [load, s.reps ?? 0];
}

let bodyKg = 70;
/** Set the body weight used when comparing bodyweight sets with different added loads. */
export const setBodyKg = (kg: number | null | undefined) => { if (kg && kg > 20) bodyKg = kg; };

/** +1 beat, 0 equal, -1 fell behind. */
export function compareSet(cur: WSet, prev: WSet | undefined, type: ExType, useForm = true): -1 | 0 | 1 {
  if (!prev) return 1; // an extra set compared with last time counts as more work
  const [w, r] = perf(cur, type);
  const [pw, pr] = perf(prev, type);
  const eps = 0.01;
  if (Math.abs(w - pw) < eps) {
    if (r !== pr) return r > pr ? 1 : -1;
    // same weight and reps: visibly better form counts as progress (a dip is shown in the form trend, not as a drop)
    return useForm && cur.form != null && prev.form != null && cur.form > prev.form ? 1 : 0;
  }
  if (w > pw && r >= pr) return 1;
  if (w < pw && r <= pr) return -1;
  // weight and reps moved in opposite directions: break the tie with estimated strength
  // for bodyweight moves the body is part of the load; use the latest logged body weight
  const base = type === 'weight' ? 0 : bodyKg;
  const a = (w + base) * (1 + r / 30);
  const b = (pw + base) * (1 + pr / 30);
  if (Math.abs(a - b) / Math.max(Math.abs(b), 1) < 0.005) return 0;
  return a > b ? 1 : -1;
}

export type Status = 'progressed' | 'mixed' | 'held' | 'dropped' | 'first';

export const working = (sets: WSet[]) =>
  sets.filter((s) => s.kind === 'working' && s.done && !s.deleted).sort(bySetOrder);

/** Average form (1 to 3) over rated working sets, null when none are rated. */
export function avgForm(sets: WSet[]): number | null {
  const r = working(sets).filter((s) => s.form != null);
  return r.length ? r.reduce((a, s) => a + (s.form as number), 0) / r.length : null;
}

/** Form must rise by at least this much (1 to 3 scale) between sessions to count as progress. */
export const FORM_STEP = 0.5;

export interface ExerciseResult {
  status: Status;
  /** True when the exercise only counts as progressed because form improved. */
  viaForm?: boolean;
  marks: (-1 | 0 | 1)[]; // per current working set
}

export function compareSessions(cur: WSet[], prev: WSet[] | null, type: ExType): ExerciseResult {
  const c = working(cur);
  if (!prev || working(prev).length === 0) return { status: 'first', marks: c.map(() => 0) };
  const p = working(prev);
  // Left and right are compared with their own side last time (rows without a side compare with each other).
  const marks: (-1 | 0 | 1)[] = new Array(c.length).fill(0);
  let loadUp = false; // some set beat last time on weight or reps alone
  let missing = 0;
  for (const side of ['L', 'R', '']) {
    const idx = c.map((s, i) => [s, i] as const).filter(([s]) => (s.side ?? '') === side);
    const ps = p.filter((s) => (s.side ?? '') === side);
    idx.forEach(([s, i], k) => { marks[i] = compareSet(s, ps[k], type); if (compareSet(s, ps[k], type, false) > 0) loadUp = true; });
    missing += Math.max(0, ps.length - idx.length);
  }
  const up = marks.some((m) => m > 0);
  const down = marks.some((m) => m < 0) || missing > 0;
  let status: Status = up && !down ? 'progressed' : up && down ? 'mixed' : down ? 'dropped' : 'held';
  // same weight and reps, but cleaner form than last time (both sessions rated): that is progress too
  const fc = avgForm(cur), fp = avgForm(prev);
  const formUp = fc != null && fp != null && fc - fp >= FORM_STEP;
  let viaForm = up && !loadUp;
  if (formUp && status === 'held') { status = 'progressed'; viaForm = true; }
  return { status, marks, viaForm };
}

/** Group sets by session, ordered oldest first. */
export function bySession(sets: WSet[]): { sessionId: string; date: number; sets: WSet[] }[] {
  const m = new Map<string, { sessionId: string; date: number; sets: WSet[] }>();
  for (const s of sets) {
    if (s.deleted) continue;
    let g = m.get(s.sessionId);
    if (!g) m.set(s.sessionId, (g = { sessionId: s.sessionId, date: s.date, sets: [] }));
    g.sets.push(s);
  }
  return [...m.values()].filter((g) => working(g.sets).length > 0).sort((a, b) => a.date - b.date);
}

export interface HistoryRow {
  sessionId: string;
  date: number;
  status: Status;
  best: WSet | null;
  e1rm: number | null;
  /** Average form this session (1 to 3), null if unrated. */
  form: number | null;
  /** Counted as progressed because of better form alone. */
  viaForm: boolean;
}

/** Session-by-session history of one exercise with progression status. */
export function exerciseHistory(sets: WSet[], ex: Exercise): HistoryRow[] {
  const groups = bySession(sets);
  return groups.map((g, i) => {
    const res = compareSessions(g.sets, i > 0 ? groups[i - 1].sets : null, ex.type);
    const w = working(g.sets);
    const best = bestSet(w, ex.type);
    const e = Math.max(0, ...w.map((s) => e1rm(s.weightKg, s.reps, s.effort) ?? 0)) || null;
    return { sessionId: g.sessionId, date: g.date, status: res.status, best, e1rm: ex.type === 'weight' ? e : null, form: avgForm(g.sets), viaForm: !!res.viaForm };
  });
}

export function bestSet(sets: WSet[], type: ExType): WSet | null {
  let best: WSet | null = null;
  for (const s of sets) if (!best || compareSet(s, best, type) > 0) best = s;
  return best;
}

/** Stalled: no 'progressed' in the last 3 compared sessions. */
export function isStalled(h: HistoryRow[]): boolean {
  const compared = h.filter((r) => r.status !== 'first');
  if (compared.length < 3) return false;
  return !compared.slice(-3).some((r) => r.status === 'progressed');
}

export const STATUS_LABEL: Record<Status, string> = {
  progressed: 'Progressed', mixed: 'Mixed', held: 'Held', dropped: 'Dropped', first: 'First time',
};
