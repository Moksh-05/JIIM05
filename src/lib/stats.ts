import { db, type Exercise, type Metric, type Session, type WSet } from './db';
import { compareSessions, e1rm, exerciseHistory, isStalled, working, type Status } from './progression';
import { MUSCLE_GROUP } from './library';

export const DAY = 86400000;
export const startOfWeek = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday start
  return d.getTime() - dow * DAY;
};

export async function liveSessions(): Promise<Session[]> {
  return (await db.sessions.orderBy('startedAt').toArray()).filter((s) => !s.deleted);
}
export async function liveSets(): Promise<WSet[]> {
  return (await db.sets.toArray()).filter((s) => !s.deleted && s.done);
}

export interface PRs {
  heaviest?: WSet; // weight: heaviest load; bodyweight/hold: heaviest added load
  bestE1rm?: { set: WSet; value: number };
  maxReps?: WSet; // most reps with no added load (bodyweight) or in any set (weight)
  longestHold?: WSet;
}

export function computePRs(sets: WSet[], ex: Exercise): PRs {
  const pr: PRs = {};
  for (const s of sets) {
    if (s.kind === 'warmup' || !s.done || s.deleted) continue;
    const load = s.weightKg ?? 0;
    if (ex.type === 'weight') {
      if (!pr.heaviest || load > (pr.heaviest.weightKg ?? 0)) pr.heaviest = s;
      const e = e1rm(s.weightKg, s.reps, s.effort);
      if (e && (!pr.bestE1rm || e > pr.bestE1rm.value)) pr.bestE1rm = { set: s, value: e };
      if (!pr.maxReps || (s.reps ?? 0) > (pr.maxReps.reps ?? 0)) pr.maxReps = s;
    } else if (ex.type === 'bodyweight') {
      if (load <= 0 && (!pr.maxReps || (s.reps ?? 0) > (pr.maxReps.reps ?? 0))) pr.maxReps = s;
      if (load > 0 && (!pr.heaviest || load > (pr.heaviest.weightKg ?? 0))) pr.heaviest = s;
    } else {
      if (!pr.longestHold || (s.seconds ?? 0) > (pr.longestHold.seconds ?? 0)) pr.longestHold = s;
      if (load > 0 && (!pr.heaviest || load > (pr.heaviest.weightKg ?? 0))) pr.heaviest = s;
    }
  }
  return pr;
}

/** Which PR types a set newly sets, compared with all earlier sets of the exercise. */
export function prsHitBy(set: WSet, earlier: WSet[], ex: Exercise): string[] {
  const before = computePRs(earlier, ex);
  const after = computePRs([...earlier, set], ex);
  const out: string[] = [];
  if (after.heaviest && after.heaviest.id === set.id && before.heaviest) out.push(ex.type === 'weight' ? 'Heaviest' : 'Heaviest added');
  if (after.bestE1rm && after.bestE1rm.set.id === set.id && before.bestE1rm) out.push('Est. 1RM');
  if (after.maxReps && after.maxReps.id === set.id && before.maxReps) out.push('Most reps');
  if (after.longestHold && after.longestHold.id === set.id && before.longestHold) out.push('Longest hold');
  return out;
}

export interface SessionSummary {
  results: { ex: Exercise; status: Status; marks: (-1 | 0 | 1)[]; prs: string[]; stalled: boolean }[];
  progressed: number;
  compared: number;
}

/** Progression summary of one session versus each exercise's previous session. */
export async function summarizeSession(sessionId: string): Promise<SessionSummary> {
  const session = await db.sessions.get(sessionId);
  const sxs = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted).sort((a, b) => a.order - b.order);
  const results: SessionSummary['results'] = [];
  for (const x of sxs) {
    const ex = await db.exercises.get(x.exerciseId);
    if (!ex) continue;
    const all = (await db.sets.where('exerciseId').equals(x.exerciseId).toArray()).filter((s) => !s.deleted && s.done);
    const cur = all.filter((s) => s.sessionId === sessionId);
    if (working(cur).length === 0) continue;
    const earlier = all.filter((s) => s.date < (session?.startedAt ?? 0));
    const prevSessionId = [...earlier].filter((s) => s.kind === 'working').sort((a, b) => b.date - a.date)[0]?.sessionId;
    const prev = prevSessionId ? earlier.filter((s) => s.sessionId === prevSessionId) : null;
    const r = compareSessions(cur, prev, ex.type);
    const prs = new Set<string>();
    const run = [...earlier];
    for (const s of working(cur)) {
      prsHitBy(s, run, ex).forEach((p) => prs.add(p));
      run.push(s);
    }
    const hist = exerciseHistory([...earlier, ...cur], ex);
    results.push({ ex, status: r.status, marks: r.marks, prs: [...prs], stalled: isStalled(hist) });
  }
  const compared = results.filter((r) => r.status !== 'first').length;
  const progressed = results.filter((r) => r.status === 'progressed').length;
  return { results, progressed, compared };
}

/** Weekly share of exercises progressed, PRs, and working sets per muscle group. */
export async function weeklyStats(fromTs: number) {
  const [sessions, sets, exercises] = await Promise.all([liveSessions(), liveSets(), db.exercises.toArray()]);
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const bySx = new Map<string, WSet[]>();
  for (const s of sets) {
    const k = s.exerciseId;
    if (!bySx.has(k)) bySx.set(k, []);
    bySx.get(k)!.push(s);
  }
  const weeks = new Map<number, { week: number; progressed: number; compared: number; prs: number; sessions: number; muscle: Record<string, number> }>();
  const wk = (t: number) => {
    const w = startOfWeek(t);
    if (!weeks.has(w)) weeks.set(w, { week: w, progressed: 0, compared: 0, prs: 0, sessions: 0, muscle: {} });
    return weeks.get(w)!;
  };
  for (const s of sessions) if (s.startedAt >= fromTs && s.endedAt) wk(s.startedAt).sessions++;
  for (const [exId, exSets] of bySx) {
    const ex = exMap.get(exId);
    if (!ex) continue;
    const hist = exerciseHistory(exSets, ex);
    for (const h of hist) {
      if (h.date < fromTs) continue;
      if (h.status !== 'first') {
        const w = wk(h.date);
        w.compared++;
        if (h.status === 'progressed') w.progressed++;
      }
    }
    const sorted = [...exSets].sort((a, b) => a.date - b.date || a.order - b.order);
    const run: WSet[] = [];
    for (const s of sorted) {
      if (s.kind !== 'working') { continue; }
      if (s.date >= fromTs && run.length && prsHitBy(s, run, ex).length) wk(s.date).prs++;
      run.push(s);
      if (s.date >= fromTs) {
        const g = MUSCLE_GROUP[ex.primary[0]] ?? 'Other';
        const w = wk(s.date);
        w.muscle[g] = (w.muscle[g] ?? 0) + 1;
      }
    }
  }
  return [...weeks.values()].sort((a, b) => a.week - b.week);
}

/** Time-based 7-day trailing average for a metric series. */
export function trend(points: { t: number; v: number }[], days = 7) {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  return sorted.map((p) => {
    const win = sorted.filter((q) => q.t <= p.t && q.t > p.t - days * DAY);
    return { t: p.t, v: p.v, avg: win.reduce((a, q) => a + q.v, 0) / win.length };
  });
}

export async function latestBodyKg(): Promise<number | null> {
  const ms = (await db.metrics.orderBy('date').reverse().toArray()).filter((m: Metric) => !m.deleted && m.weightKg);
  return ms[0]?.weightKg ?? null;
}

export const fmtDate = (t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(t).toLocaleDateString(undefined, opts);
