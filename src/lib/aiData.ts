import { db } from './db';
import { issueLabel } from './form';
import { bySession, exerciseHistory, isStalled, STATUS_LABEL, working } from './progression';
import { computePRs, DAY, liveSets, startOfWeek, weeklyStats } from './stats';
import { DEFAULTS, type Settings } from './settings';

/** Data for the training review: weekly rates, per-exercise histories (last 8 weeks), body weight, notes. */
const FORM = { 1: 'poor form', 2: 'ok form', 3: 'good form' } as const;

export async function trendData() {
  const from = Date.now() - 56 * DAY;
  const [weeks, sets, exs, metrics] = await Promise.all([weeklyStats(startOfWeek(from)), liveSets(), db.exercises.toArray(), db.metrics.toArray()]);
  const exMap = new Map(exs.map((e) => [e.id, e]));
  const byEx = new Map<string, typeof sets>();
  for (const s of sets) if (s.date >= from) { if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []); byEx.get(s.exerciseId)!.push(s); }
  const notes = (await db.sx.toArray()).filter((x) => !x.deleted && x.note && byEx.has(x.exerciseId));
  return {
    weeks: weeks.map((w) => ({ week: new Date(w.week).toISOString().slice(0, 10), workouts: w.sessions, exercisesProgressed: `${w.progressed}/${w.compared}`, prs: w.prs, setsPerMuscle: w.muscle })),
    exercises: [...byEx].map(([id, ss]) => {
      const ex = exMap.get(id)!;
      const h = exerciseHistory(ss, ex);
      return {
        name: ex.name, stalled: isStalled(h), sessions: bySession(ss).map((g) => ({ date: new Date(g.date).toISOString().slice(0, 10),
          result: STATUS_LABEL[h.find((x) => x.sessionId === g.sessionId)?.status ?? 'first'],
          sets: working(g.sets).map((s) => [s.weightKg == null ? null : Math.round(s.weightKg * 10) / 10, s.reps ?? s.seconds, s.effort == null ? null : s.effort < 0 ? 'F' : s.effort, s.side === 'L' ? 'left' : s.side === 'R' ? 'right' : null, s.form == null ? null : FORM[s.form], (s.issues ?? []).map(issueLabel)]) })),
        notes: notes.filter((n) => n.exerciseId === id).map((n) => n.note).slice(-3),
      };
    }),
    bodyWeightKg: metrics.filter((m) => !m.deleted && m.weightKg && m.date >= from).sort((a, b) => a.date - b.date).map((m) => [new Date(m.date).toISOString().slice(0, 10), Math.round(m.weightKg! * 10) / 10]),
  };
}


/** Context for a chat: the 8-week log plus all-time PRs, latest body measurements and the weekly goal. */
export async function chatContext() {
  const base = await trendData();
  const [sets, exs, metrics, st] = await Promise.all([liveSets(), db.exercises.toArray(), db.metrics.orderBy('date').toArray(), db.kv.get('settings')]);
  const byEx = new Map<string, typeof sets>();
  for (const s of sets) { if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []); byEx.get(s.exerciseId)!.push(s); }
  const prs = exs.filter((e) => byEx.has(e.id)).map((e) => {
    const p = computePRs(byEx.get(e.id)!, e);
    return { name: e.name, heaviestKg: p.heaviest ? Math.round((p.heaviest.weightKg ?? 0) * 10) / 10 : undefined, maxReps: p.maxReps?.reps, longestHoldSec: p.longestHold?.seconds };
  });
  const latest = [...metrics].reverse().find((m) => !m.deleted);
  const settings = { ...DEFAULTS, ...((st?.value as Partial<Settings>) ?? {}) };
  return { today: new Date().toISOString().slice(0, 10), weeklyGoalSessions: settings.weeklyGoal, ...base, allTimePRs: prs,
    latestBody: latest ? { date: new Date(latest.date).toISOString().slice(0, 10), weightKg: latest.weightKg, bodyFatPct: latest.bodyFatPct, waistCm: latest.waistCm } : null };
}
