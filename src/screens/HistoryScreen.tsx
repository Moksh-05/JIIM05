import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Empty, TopBar } from '../components/ui';
import { db } from '../lib/db';

export default function HistoryScreen() {
  const data = useLiveQuery(async () => {
    const sessions = (await db.sessions.orderBy('startedAt').reverse().toArray()).filter((s) => !s.deleted);
    const sets = (await db.sets.toArray()).filter((s) => !s.deleted && s.done);
    const exNames = new Map((await db.exercises.toArray()).map((e) => [e.id, e.name]));
    const by = new Map<string, { n: number; ex: string[] }>();
    for (const s of sets) {
      const g = by.get(s.sessionId) ?? { n: 0, ex: [] };
      if (s.kind !== 'warmup') g.n++;
      const nm = exNames.get(s.exerciseId) ?? '';
      if (!g.ex.includes(nm)) g.ex.push(nm);
      by.set(s.sessionId, g);
    }
    return sessions.map((s) => ({ s, ...(by.get(s.id) ?? { n: 0, ex: [] }) }));
  }, []);
  if (!data) return null;
  const months = new Map<string, typeof data>();
  for (const d of data) {
    const k = new Date(d.s.startedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (!months.has(k)) months.set(k, []);
    months.get(k)!.push(d);
  }
  return (
    <div className="main">
      <TopBar title="History" sub={`${data.length} workouts`} />
      {data.length === 0 && <Empty title="No workouts yet">Logged, added-later and imported workouts all appear here.</Empty>}
      {[...months].map(([m, list]) => (
        <div key={m}>
          <div className="section-title">{m}</div>
          <div className="list">
            {list.map(({ s, n, ex }) => (
              <Link key={s.id} to={s.endedAt == null ? `/session/${s.id}` : `/session/${s.id}/summary`} className="item">
                <div style={{ width: 40, textAlign: 'center' }}>
                  <div className="xs muted">{new Date(s.startedAt).toLocaleDateString(undefined, { weekday: 'short' })}</div>
                  <div className="mid" style={{ fontSize: 20 }}>{new Date(s.startedAt).getDate()}</div>
                </div>
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 560 }}>{s.name}</div>
                  <div className="xs muted ellipsis">{ex.join(', ') || 'No sets'}</div>
                </div>
                <div className="col" style={{ alignItems: 'flex-end' }}>
                  <span className="small num">{n} sets</span>
                  {s.endedAt == null ? <span className="chip accent">Live</span> : s.source !== 'live' ? <span className="xs faint">{s.source === 'import' ? 'imported' : 'added later'}</span> : null}
                </div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
