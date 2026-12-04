import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExercisePicker } from '../components/ExercisePicker';
import { Empty, Icon, TopBar } from '../components/ui';
import { db, patch, type Exercise, type Goal, type WSet } from '../lib/db';
import { bySession, working } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { computePRs, fmtDate } from '../lib/stats';
import { fmtW } from '../lib/units';
import { GoalSheet } from './ExerciseScreens';

const PINNED = ['Pull-Up', 'Neutral-Grip Pull-Up', 'Chin-Up', 'Dip', 'Push-Up', 'Diamond Push-Up'];

export async function caliData() {
  const exs = (await db.exercises.toArray()).filter((e) => !e.deleted);
  const goals = (await db.goals.toArray()).filter((g) => !g.deleted);
  const out: { ex: Exercise; sets: WSet[]; goals: Goal[] }[] = [];
  for (const ex of exs) {
    const sets = (await db.sets.where('exerciseId').equals(ex.id).toArray()).filter((s) => !s.deleted && s.done);
    const g = goals.filter((x) => x.exerciseId === ex.id);
    // Bodyweight and hold exercises belong here even when the calisthenics flag was never set,
    // so logged reps from Train always show up as PRs.
    const isCali = ex.calisthenics === 1 || (ex.type !== 'weight' && sets.length > 0);
    if (isCali && (sets.length || g.length || PINNED.includes(ex.name))) out.push({ ex, sets, goals: g });
  }
  return out.sort((a, b) => Math.max(0, ...b.sets.map((s) => s.date)) - Math.max(0, ...a.sets.map((s) => s.date)) || PINNED.indexOf(a.ex.name) - PINNED.indexOf(b.ex.name));
}

export function goalProgress(g: Goal, sets: WSet[], ex: Exercise) {
  const pr = computePRs(sets, ex);
  const cur = g.metric === 'reps' ? pr.maxReps?.reps ?? 0 : g.metric === 'hold' ? pr.longestHold?.seconds ?? 0 : pr.heaviest?.weightKg ?? 0;
  return { cur, pct: Math.min(100, (cur / g.target) * 100) };
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span style={{ width: 64 }} />;
  const w = 64, h = 24, min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`).join(' ');
  return <svg width={w} height={h} aria-hidden><polyline points={pts} fill="none" stroke="var(--ember)" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export default function CaliScreen() {
  const st = useSettings();
  const data = useLiveQuery(caliData, []);
  const [picker, setPicker] = useState(false);
  const [goalFor, setGoalFor] = useState<Exercise | null>(null);
  if (!data) return null;
  const logged = data.filter((d) => d.sets.length || d.goals.length);
  const notYet = data.filter((d) => !d.sets.length && !d.goals.length);
  return (
    <div className="main">
      <TopBar title="Calisthenics" sub="PRs update from your workouts" right={<button className="btn sm" onClick={() => setPicker(true)}>Add</button>} />
      {logged.length === 0 && <Empty title="Nothing logged yet">Log pull-ups, dips or push-ups in any workout and their PRs appear here.</Empty>}
      {logged.length > 0 && (
        <div className="list">
          {logged.map(({ ex, sets, goals }) => {
            const pr = computePRs(sets, ex);
            const hold = ex.type === 'hold';
            const series = bySession(sets).map((g) => {
              const w = working(g.sets);
              return hold ? Math.max(...w.map((s) => s.seconds ?? 0)) : Math.max(0, ...w.filter((s) => (s.weightKg ?? 0) <= 0).map((s) => s.reps ?? 0));
            }).filter((v) => v > 0).slice(-12);
            const last = Math.max(0, ...sets.map((s) => s.date));
            return (
              <div key={ex.id} className="item" style={{ display: 'block', paddingTop: 14, paddingBottom: 14 }}>
                <Link to={`/exercise/${ex.id}`} className="row">
                  <div className="grow">
                    <div className="ellipsis" style={{ fontWeight: 620 }}>{ex.name}</div>
                    <div className="xs muted" style={{ marginTop: 2 }}>
                      {pr.heaviest ? `Most added +${fmtW(pr.heaviest.weightKg, st.unit)}` : last ? `Last ${fmtDate(last)}` : 'No sets yet'}
                    </div>
                  </div>
                  <Spark values={series} />
                  <div style={{ textAlign: 'right', minWidth: 52 }}>
                    <div className="mid" style={{ fontSize: 24 }}>{hold ? (pr.longestHold?.seconds ?? '—') : (pr.maxReps?.reps ?? '—')}</div>
                    <div className="xs faint">{hold ? 'sec' : 'reps'}</div>
                  </div>
                </Link>
                {goals.map((g) => {
                  const p = goalProgress(g, sets, ex);
                  return (
                    <button key={g.id} onClick={() => setGoalFor(ex)} style={{ display: 'block', width: '100%', marginTop: 10, textAlign: 'left' }}>
                      <div className="row between xs muted"><span>Goal</span><span className="num">{g.metric === 'added' ? `+${fmtW(p.cur, 'kg', false)} of +${g.target} kg` : `${p.cur} of ${g.target}${g.metric === 'hold' ? ' s' : ' reps'}`}</span></div>
                      <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${p.pct}%` }} /></div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      {notYet.length > 0 && (
        <section className="section">
          <div className="section-title"><span>Not logged yet</span></div>
          <div className="list">
            {notYet.map(({ ex }) => (
              <Link key={ex.id} to={`/exercise/${ex.id}`} className="item"><span className="grow muted">{ex.name}</span><Icon name="chev" size={18} /></Link>
            ))}
          </div>
        </section>
      )}
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={async (ids) => { for (const id of ids) await patch('exercises', id, { calisthenics: 1 }); if (ids[0]) { const e = await db.exercises.get(ids[0]); if (e) setGoalFor(e); } }} />
      {goalFor && <GoalSheet ex={goalFor} open onClose={() => setGoalFor(null)} />}
    </div>
  );
}
