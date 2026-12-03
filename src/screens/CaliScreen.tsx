import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendChart } from '../components/charts';
import { ExercisePicker } from '../components/ExercisePicker';
import { Empty, TopBar } from '../components/ui';
import { db, patch, type Exercise, type Goal, type WSet } from '../lib/db';
import { bySession, working } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { computePRs, fmtDate } from '../lib/stats';
import { fmtW } from '../lib/units';
import { GoalSheet } from './ExerciseScreens';

const PINNED = ['Pull-Up', 'Neutral-Grip Pull-Up', 'Chin-Up', 'Dip', 'Push-Up', 'Diamond Push-Up'];

export async function caliData() {
  const exs = (await db.exercises.where('calisthenics').equals(1).toArray()).filter((e) => !e.deleted);
  const goals = (await db.goals.toArray()).filter((g) => !g.deleted);
  const out: { ex: Exercise; sets: WSet[]; goals: Goal[] }[] = [];
  for (const ex of exs) {
    const sets = (await db.sets.where('exerciseId').equals(ex.id).toArray()).filter((s) => !s.deleted && s.done);
    const g = goals.filter((x) => x.exerciseId === ex.id);
    if (sets.length || g.length || PINNED.includes(ex.name)) out.push({ ex, sets, goals: g });
  }
  return out.sort((a, b) => Math.max(0, ...b.sets.map((s) => s.date)) - Math.max(0, ...a.sets.map((s) => s.date)) || PINNED.indexOf(a.ex.name) - PINNED.indexOf(b.ex.name));
}

export function goalProgress(g: Goal, sets: WSet[], ex: Exercise) {
  const pr = computePRs(sets, ex);
  const cur = g.metric === 'reps' ? pr.maxReps?.reps ?? 0 : g.metric === 'hold' ? pr.longestHold?.seconds ?? 0 : pr.heaviest?.weightKg ?? 0;
  return { cur, pct: Math.min(100, (cur / g.target) * 100) };
}

export default function CaliScreen() {
  const st = useSettings();
  const data = useLiveQuery(caliData, []);
  const [picker, setPicker] = useState(false);
  const [goalFor, setGoalFor] = useState<Exercise | null>(null);
  if (!data) return null;
  return (
    <div className="main">
      <TopBar title="Calisthenics" sub="PRs update automatically from your workouts" right={<button className="btn sm" onClick={() => setPicker(true)}>Add</button>} />
      {data.length === 0 && <Empty title="Nothing logged yet">Log pull-ups, dips, push-ups or any bodyweight move in a workout and its PRs appear here. Use “Add” to track another exercise.</Empty>}
      <div className="grid dash">
        {data.map(({ ex, sets, goals }) => {
          const pr = computePRs(sets, ex);
          const series = bySession(sets).map((g) => {
            const w = working(g.sets);
            return { t: g.date, v: ex.type === 'hold' ? Math.max(...w.map((s) => s.seconds ?? 0)) : Math.max(...w.filter((s) => (s.weightKg ?? 0) <= 0).map((s) => s.reps ?? 0), 0) };
          }).filter((p) => p.v > 0);
          const last = Math.max(0, ...sets.map((s) => s.date));
          return (
            <div key={ex.id} className="card">
              <Link to={`/exercise/${ex.id}`} className="row between" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 600 }}>{ex.name}</div>
                <span className="xs faint">{last ? fmtDate(last) : ''}</span>
              </Link>
              <div className="stats">
                <div className="stat"><div className="mid">{ex.type === 'hold' ? (pr.longestHold ? `${pr.longestHold.seconds}s` : '—') : pr.maxReps?.reps ?? '—'}</div><div className="label">{ex.type === 'hold' ? 'Longest hold' : 'Max reps'}</div></div>
                <div className="stat"><div className="mid">{pr.heaviest ? `+${fmtW(pr.heaviest.weightKg, st.unit, false)}` : '—'}</div><div className="label">Most added {st.unit}</div></div>
                <div className="stat"><div className="mid">{bySession(sets).length}</div><div className="label">Sessions</div></div>
              </div>
              {series.length > 1 && <div style={{ marginTop: 10 }}><TrendChart data={series} height={110} name={ex.type === 'hold' ? 'Seconds' : 'Reps'} /></div>}
              {goals.map((g) => {
                const p = goalProgress(g, sets, ex);
                return (
                  <div key={g.id} style={{ marginTop: 12 }}>
                    <div className="row between small"><span className="muted">Goal</span><span className="num">{g.metric === 'added' ? `+${fmtW(p.cur, 'kg', false)} / +${g.target} kg` : `${p.cur} / ${g.target}${g.metric === 'hold' ? ' s' : ' reps'}`}</span></div>
                    <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${p.pct}%` }} /></div>
                  </div>
                );
              })}
              <button className="btn sm ghost" style={{ marginTop: 8, paddingLeft: 0 }} onClick={() => setGoalFor(ex)}>{goals.length ? 'Edit goal' : 'Set a goal'}</button>
            </div>
          );
        })}
      </div>
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={async (ids) => { for (const id of ids) await patch('exercises', id, { calisthenics: 1 }); if (ids[0]) { const e = await db.exercises.get(ids[0]); if (e) setGoalFor(e); } }} />
      {goalFor && <GoalSheet ex={goalFor} open onClose={() => setGoalFor(null)} />}
    </div>
  );
}
