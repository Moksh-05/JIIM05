import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Empty, TopBar, ScreenSkeleton } from '../components/ui';
import { db, type WSet } from '../lib/db';
import { useSettings } from '../lib/settings';
import { computePRs, fmtDate, liveSets } from '../lib/stats';
import { fmtW } from '../lib/units';

/** Every exercise's personal records, most recently beaten first. */
export default function PRScreen() {
  const st = useSettings();
  const rows = useLiveQuery(async () => {
    const [sets, exs] = await Promise.all([liveSets(), db.exercises.toArray()]);
    const by = new Map<string, WSet[]>();
    for (const s of sets) { if (!by.has(s.exerciseId)) by.set(s.exerciseId, []); by.get(s.exerciseId)!.push(s); }
    return exs.filter((e) => by.has(e.id) && e.type !== 'cardio').map((ex) => {
      const pr = computePRs(by.get(ex.id)!, ex);
      const main = ex.type === 'weight' ? pr.bestE1rm?.set : ex.type === 'hold' ? pr.longestHold : pr.maxReps ?? pr.heaviest;
      const value = ex.type === 'weight'
        ? pr.bestE1rm ? `${fmtW(pr.bestE1rm.value, st.unit)} est. 1RM` : ''
        : ex.type === 'hold' ? `${pr.longestHold?.seconds ?? 0} s` : `${pr.maxReps?.reps ?? pr.heaviest?.reps ?? 0} reps`;
      const sub = ex.type === 'weight' && pr.heaviest ? `Heaviest ${fmtW(pr.heaviest.weightKg, st.unit)} × ${pr.heaviest.reps}` : pr.heaviest?.weightKg ? `Most added +${fmtW(pr.heaviest.weightKg, st.unit)}` : '';
      return { ex, value, sub, date: main?.date ?? 0 };
    }).filter((r) => r.value).sort((a, b) => b.date - a.date);
  }, [st.unit]);
  if (!rows) return <ScreenSkeleton />;
  return (
    <div className="main">
      <TopBar back title="Personal records" sub={`${rows.length} exercises`} />
      {rows.length === 0 ? <Empty title="No records yet">Log a few workouts and your bests show up here.</Empty> : (
        <div className="list">
          {rows.map((r) => (
            <Link key={r.ex.id} to={`/exercise/${r.ex.id}`} className="item">
              <span className="grow"><span className="t ellipsis">{r.ex.name}</span><span className="s">{[r.sub, r.date ? fmtDate(r.date, { day: 'numeric', month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(' · ')}</span></span>
              <span className="value">{r.value}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
