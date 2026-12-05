import { db, type Exercise, type Session, type WSet } from './db';
import { MUSCLE_GROUP, GROUPS } from './library';
import { bestSet, bySession, compareSet, exerciseHistory, isStalled, working } from './progression';
import { DAY, startOfWeek } from './stats';

export type Range = '1w' | '1m' | '3m' | '1y' | 'all';
export const RANGES: { v: Range; l: string }[] = [
  { v: '1w', l: '1 wk' }, { v: '1m', l: '1 mo' }, { v: '3m', l: '3 mo' }, { v: '1y', l: '1 yr' }, { v: 'all', l: 'All' },
];

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

/** Start of the selected period: this week, this month, the last 3 or 12 calendar months, or the first session. */
export function rangeStart(r: Range, firstSession?: number): number {
  const now = new Date();
  if (r === '1w') return startOfWeek(Date.now());
  if (r === '1m') return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if (r === '3m') return new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime();
  if (r === '1y') return new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime();
  return dayStart(firstSession ?? Date.now());
}

export interface Consistency {
  from: number;
  days: Map<string, number>; // day -> sessions that day
  sessions: number;
  missed: number; // sessions short of the weekly goal, finished weeks only
  streak: number; // weeks in a row meeting the goal
  thisWeek: number;
}

export async function consistency(r: Range, weeklyGoal: number): Promise<Consistency> {
  const all = (await db.sessions.orderBy('startedAt').toArray()).filter((s: Session) => !s.deleted && s.endedAt);
  const from = rangeStart(r, all[0]?.startedAt);
  const days = new Map<string, number>();
  const perWeek = new Map<number, number>();
  for (const s of all) {
    const w = startOfWeek(s.startedAt);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
    if (s.startedAt >= from) days.set(dayKey(s.startedAt), (days.get(dayKey(s.startedAt)) ?? 0) + 1);
  }
  const thisWeekStart = startOfWeek(Date.now());
  let missed = 0;
  for (let w = startOfWeek(from); w < thisWeekStart; w += 7 * DAY) {
    if (w < startOfWeek(all[0]?.startedAt ?? Date.now())) continue; // before you started logging
    missed += Math.max(0, weeklyGoal - (perWeek.get(w) ?? 0));
  }
  // streak: completed weeks in a row meeting the goal, plus this week once it is met
  let streak = (perWeek.get(thisWeekStart) ?? 0) >= weeklyGoal ? 1 : 0;
  for (let w = thisWeekStart - 7 * DAY; (perWeek.get(w) ?? 0) >= weeklyGoal; w -= 7 * DAY) streak++;
  const sessions = [...days.values()].reduce((a, b) => a + b, 0);
  return { from, days, sessions, missed, streak, thisWeek: perWeek.get(thisWeekStart) ?? 0 };
}

export type Verdict = 'yes' | 'partly' | 'no' | 'none';

export interface ExerciseOverload {
  ex: Exercise;
  group: string;
  baseline: WSet | null; // best set of the last session before the period (or the first in it)
  latest: WSet | null; // best set of the latest session in the period
  result: -1 | 0 | 1 | null; // null = not enough sessions to compare
  sessions: number; // sessions in period
  progressedSessions: number; // sessions in period that beat the one before
  stalled: boolean;
}

export interface GroupOverload { group: string; verdict: Verdict; up: number; total: number; exercises: ExerciseOverload[] }

/** Per muscle group: did each exercise's best set improve across the period? */
export async function overload(r: Range): Promise<{ groups: GroupOverload[]; stalled: ExerciseOverload[]; from: number }> {
  const sessions = (await db.sessions.orderBy('startedAt').toArray()).filter((s) => !s.deleted && s.endedAt);
  const from = rangeStart(r, sessions[0]?.startedAt);
  const [sets, exs] = await Promise.all([db.sets.toArray(), db.exercises.toArray()]);
  const exMap = new Map(exs.map((e) => [e.id, e]));
  const byEx = new Map<string, WSet[]>();
  for (const s of sets) {
    if (s.deleted || !s.done) continue;
    if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []);
    byEx.get(s.exerciseId)!.push(s);
  }
  const rows: ExerciseOverload[] = [];
  for (const [id, ss] of byEx) {
    const ex = exMap.get(id);
    if (!ex) continue;
    const groups = bySession(ss);
    const inP = groups.filter((g) => g.date >= from);
    if (!inP.length) continue;
    const before = groups.filter((g) => g.date < from).pop();
    const base = before ?? (inP.length > 1 ? inP[0] : null);
    const last = inP[inP.length - 1];
    const baseline = base ? bestSet(working(base.sets), ex.type) : null;
    const latest = bestSet(working(last.sets), ex.type);
    const result = baseline && latest && base !== last ? compareSet(latest, baseline, ex.type) : null;
    const hist = exerciseHistory(ss, ex);
    const hp = hist.filter((h) => h.date >= from);
    rows.push({
      ex, group: MUSCLE_GROUP[ex.primary[0]] ?? 'Other', baseline, latest, result, sessions: inP.length,
      progressedSessions: hp.filter((h) => h.status === 'progressed').length, stalled: isStalled(hist),
    });
  }
  const groups: GroupOverload[] = [...GROUPS, 'Other'].map((g) => {
    const exercises = rows.filter((x) => x.group === g).sort((a, b) => b.sessions - a.sessions);
    const judged = exercises.filter((x) => x.result != null);
    const up = judged.filter((x) => x.result! > 0).length;
    const verdict: Verdict = judged.length === 0 ? 'none' : up === judged.length ? 'yes' : up === 0 ? 'no' : 'partly';
    return { group: g, verdict, up, total: judged.length, exercises };
  }).filter((g) => g.group !== 'Other' || g.exercises.length);
  return { groups, stalled: rows.filter((x) => x.stalled), from };
}

export const VERDICT_LABEL: Record<Verdict, string> = { yes: 'Overloading', partly: 'Partly', no: 'Not yet', none: 'Need 2+ sessions' };

// ---------- month calendar ----------

export async function monthConsistency(year: number, month: number, weeklyGoal: number) {
  const all = (await db.sessions.orderBy('startedAt').toArray()).filter((s: Session) => !s.deleted && s.endedAt);
  const from = new Date(year, month, 1).getTime();
  const to = new Date(year, month + 1, 1).getTime();
  const days = new Map<string, number>();
  const perWeek = new Map<number, number>();
  for (const s of all) {
    const w = startOfWeek(s.startedAt);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
    if (s.startedAt >= from && s.startedAt < to) days.set(dayKey(s.startedAt), (days.get(dayKey(s.startedAt)) ?? 0) + 1);
  }
  const thisWeekStart = startOfWeek(Date.now());
  const firstWeek = startOfWeek(all[0]?.startedAt ?? Date.now());
  let missed = 0;
  // finished weeks whose Sunday falls in this month, counted from the week you started logging
  for (let w = startOfWeek(from); w < to; w += 7 * DAY) {
    const sunday = new Date(w + 6 * DAY);
    if (w < firstWeek || w >= thisWeekStart || sunday.getMonth() !== month || sunday.getFullYear() !== year) continue;
    missed += Math.max(0, weeklyGoal - (perWeek.get(w) ?? 0));
  }
  let streak = (perWeek.get(thisWeekStart) ?? 0) >= weeklyGoal ? 1 : 0;
  for (let w = thisWeekStart - 7 * DAY; (perWeek.get(w) ?? 0) >= weeklyGoal; w -= 7 * DAY) streak++;
  const sessions = [...days.values()].reduce((a, b) => a + b, 0);
  return { from, days, sessions, missed, streak, thisWeek: perWeek.get(thisWeekStart) ?? 0, hasAny: all.length > 0 };
}

// ---------- strength trend ----------

let bodyKgForScore = 70;
export const setScoreBodyKg = (kg: number | null) => { if (kg && kg > 20) bodyKgForScore = kg; };

/** One number for how strong a set is: estimated 1-rep max for weighted lifts, load-adjusted reps for bodyweight, seconds for holds. */
function score(s: WSet, type: Exercise['type']): number {
  if (type === 'cardio') return (s.distanceKm ?? 0) * 1000 + (s.seconds ?? 0);
  const reps = s.reps ?? 0;
  const rir = s.effort == null || s.effort < 0 ? 0 : s.effort;
  if (type === 'hold') return (s.seconds ?? 0) * (1 + Math.max(0, s.weightKg ?? 0) / bodyKgForScore);
  const load = type === 'weight' ? s.weightKg ?? 0 : bodyKgForScore + (s.weightKg ?? 0);
  return load * (1 + Math.min(reps + rir, 20) / 30);
}

/** Average change in each exercise's best-set strength since the start of the period, as a % over time. */
export async function strengthTrend(r: Range): Promise<{ points: { t: number; v: number }[]; now: number | null; exercises: number; from: number }> {
  const sessions = (await db.sessions.orderBy('startedAt').toArray()).filter((s) => !s.deleted && s.endedAt);
  const from = rangeStart(r, sessions[0]?.startedAt);
  const [sets, exs] = await Promise.all([db.sets.toArray(), db.exercises.toArray()]);
  const exMap = new Map(exs.map((e) => [e.id, e]));
  const byEx = new Map<string, WSet[]>();
  for (const s of sets) {
    if (s.deleted || !s.done) continue;
    (byEx.get(s.exerciseId) ?? byEx.set(s.exerciseId, []).get(s.exerciseId)!).push(s);
  }
  const events: { t: number; ex: string; ratio: number }[] = [];
  for (const [id, ss] of byEx) {
    const ex = exMap.get(id);
    if (!ex) continue;
    const g = bySession(ss).map((x) => ({ t: x.date, best: Math.max(0, ...working(x.sets).map((s) => score(s, ex.type))) })).filter((x) => Number.isFinite(x.best) && x.best > 0);
    const inP = g.filter((x) => x.t >= from);
    if (!inP.length) continue;
    const before = g.filter((x) => x.t < from).pop();
    const base = before ?? inP[0];
    if (!base || base.best <= 0) continue;
    for (const x of inP) {
      const ratio = x.best / base.best;
      if (Number.isFinite(ratio) && ratio > 0) events.push({ t: x.t, ex: id, ratio });
    }
  }
  events.sort((a, b) => a.t - b.t);
  const cur = new Map<string, number>();
  const points: { t: number; v: number }[] = [];
  for (const e of events) {
    cur.set(e.ex, e.ratio);
    const avg = [...cur.values()].reduce((a, b) => a + b, 0) / cur.size;
    const v = Math.round((avg - 1) * 1000) / 10;
    const last = points[points.length - 1];
    if (last && dayKey(last.t) === dayKey(e.t)) last.v = v; else points.push({ t: e.t, v });
  }
  // anchor the line at 0% on the first day of the period so a single session still draws a trend
  if (points.length && points[0].t > from) points.unshift({ t: from, v: 0 });
  return { points, now: points.length ? points[points.length - 1].v : null, exercises: cur.size, from };
}
