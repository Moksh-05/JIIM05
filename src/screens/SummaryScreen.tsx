import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AiText, Icon, TopBar } from '../components/ui';
import { callAI } from '../lib/ai';
import { db, save, type Effort, type WSet } from '../lib/db';
import { bySession, STATUS_LABEL, working, type Status } from '../lib/progression';
import { fmtDate, summarizeSession } from '../lib/stats';

export const statusChip = (s: Status) => (s === 'progressed' ? 'up' : s === 'dropped' ? 'down' : s === 'mixed' ? 'warn' : '');
const eff = (e: Effort) => (e == null ? null : e < 0 ? 'F' : e);
const setTxt = (s: WSet) => ({ kg: s.weightKg == null ? null : Math.round(s.weightKg * 10) / 10, reps: s.reps, sec: s.seconds, effort: eff(s.effort), kind: s.kind });

/** Data sent to the AI: this session, the last 4 sessions per exercise, and the rule-based results. */
export async function aiSessionData(sessionId: string) {
  const session = (await db.sessions.get(sessionId))!;
  const sum = await summarizeSession(sessionId);
  const sxs = (await db.sx.where('sessionId').equals(sessionId).toArray()).filter((x) => !x.deleted);
  const exercises = [];
  for (const r of sum.results) {
    const all = (await db.sets.where('exerciseId').equals(r.ex.id).toArray()).filter((s) => !s.deleted && s.done && s.date <= session.startedAt);
    const hist = bySession(all).slice(-5);
    exercises.push({
      name: r.ex.name, type: r.ex.type, result: STATUS_LABEL[r.status], stalled: r.stalled, newPRs: r.prs,
      note: sxs.find((x) => x.exerciseId === r.ex.id)?.note || undefined,
      sessions: hist.map((h) => ({ date: new Date(h.date).toISOString().slice(0, 10), sets: h.sets.sort((a, b) => a.order - b.order).map(setTxt) })),
    });
  }
  return { workout: session.name, date: new Date(session.startedAt).toISOString().slice(0, 10), notes: session.notes || undefined,
    progressed: `${sum.progressed} of ${sum.compared} compared exercises`, exercises };
}

export default function SummaryScreen() {
  const { id = '' } = useParams();
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const sum = useLiveQuery(() => summarizeSession(id), [id]);
  const ai = useLiveQuery(() => db.ai.where('scope').equals('session:' + id).toArray(), [id]);
  const sets = useLiveQuery(async () => (await db.sets.where('sessionId').equals(id).toArray()).filter((s) => !s.deleted && s.done), [id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!session || !sum || !sets) return null;
  const note = ai?.filter((a) => !a.deleted).sort((a, b) => b.createdAt - a.createdAt)[0];
  const volume = sets.filter((s) => s.kind !== 'warmup').reduce((a, s) => a + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
  const mins = session.endedAt ? Math.round((session.endedAt - session.startedAt) / 60000) : null;

  const runAI = async () => {
    setBusy(true); setErr('');
    try {
      const text = await callAI('summary', await aiSessionData(id));
      await save('ai', { scope: 'session:' + id, text, createdAt: Date.now() });
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="main">
      <TopBar back title={session.name} sub={fmtDate(session.startedAt, { weekday: 'long', day: 'numeric', month: 'long' })}
        right={<Link className="btn sm" to={`/session/${id}`}>Edit</Link>} />
      <div className="card">
        <div className="big">{sum.compared ? `${sum.progressed} of ${sum.compared}` : '—'}</div>
        <div className="muted small" style={{ marginTop: 4 }}>{sum.compared ? 'exercises beat last session' : 'First time logging these exercises. Next session will be compared.'}</div>
        <div className="stats" style={{ marginTop: 18 }}>
          <div className="stat"><div className="mid">{working(sets).length}</div><div className="label">Working sets</div></div>
          <div className="stat"><div className="mid">{Math.round(volume).toLocaleString()}</div><div className="label">Volume kg</div></div>
          <div className="stat"><div className="mid">{mins ?? '—'}</div><div className="label">Minutes</div></div>
        </div>
      </div>
      <div className="list">
        {sum.results.map((r) => (
          <Link key={r.ex.id} to={`/exercise/${r.ex.id}`} className="item">
            <div className="grow">
              <div className="ellipsis">{r.ex.name}</div>
              <div className="xs muted row" style={{ gap: 6, marginTop: 3 }}>
                {r.marks.map((m, i) => <span key={i} className={m > 0 ? 'up' : m < 0 ? 'down' : 'faint'}>{m > 0 ? '▲' : m < 0 ? '▼' : '='}</span>)}
                {r.prs.length > 0 && <span className="accent">PR · {r.prs.join(', ')}</span>}
                {r.stalled && <span className="warn">Stalled 3 sessions</span>}
              </div>
            </div>
            <span className={'chip ' + statusChip(r.status)}>{STATUS_LABEL[r.status]}</span>
          </Link>
        ))}
      </div>
      <div className="card">
        <h3><Icon name="spark" size={16} /> Coach review</h3>
        {note ? <><div className="tag-ai">AI-generated</div><AiText text={note.text} /></> : <div className="small muted">Get an AI review of this workout: what progressed, what stalled and why, and targets for next time. Needs internet.</div>}
        {err && <div className="small down" style={{ marginTop: 8 }}>{err}</div>}
        <button className="btn block" style={{ marginTop: 12 }} onClick={runAI} disabled={busy}>{busy ? 'Reviewing…' : note ? 'Review again' : 'Review this workout'}</button>
      </div>
      <Link to="/" className="btn primary block">Done</Link>
    </div>
  );
}
