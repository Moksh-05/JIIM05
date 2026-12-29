import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AiText, TopBar, ScreenSkeleton } from '../components/ui';
import { callAI } from '../lib/ai';
import { issueLabel } from '../lib/form';
import { db, save, type Effort, type WSet } from '../lib/db';
import { bySession, STATUS_LABEL, working, type Status } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { fmtDate, summarizeSession } from '../lib/stats';
import { fmtW, fromKg } from '../lib/units';
import { toast } from '../components/ui';
import { bySetOrder } from '../lib/unilateral';

export const statusChip = (s: Status) => (s === 'progressed' ? 'up' : s === 'dropped' ? 'down' : s === 'mixed' ? 'warn' : '');
const eff = (e: Effort) => (e == null ? null : e < 0 ? 'F' : e);
const setTxt = (s: WSet) => ({ kg: s.weightKg == null ? null : Math.round(s.weightKg * 10) / 10, reps: s.reps, sec: s.seconds, effort: eff(s.effort), kind: s.kind, side: s.side === 'L' ? 'left' : s.side === 'R' ? 'right' : undefined, form: s.form == null ? undefined : (['', 'poor', 'ok', 'good'] as const)[s.form], issues: s.issues?.length ? s.issues.map(issueLabel) : undefined });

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
  const st = useSettings();
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const sum = useLiveQuery(() => summarizeSession(id), [id]);
  const ai = useLiveQuery(() => db.ai.where('scope').equals('session:' + id).toArray(), [id]);
  const sets = useLiveQuery(async () => (await db.sets.where('sessionId').equals(id).toArray()).filter((s) => !s.deleted && s.done), [id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!session || !sum || !sets) return <ScreenSkeleton />;
  const note = ai?.filter((a) => !a.deleted).sort((a, b) => b.createdAt - a.createdAt)[0];
  const volume = sets.filter((s) => s.kind !== 'warmup').reduce((a, s) => a + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
  const displayVol = Math.round(fromKg(volume, st.unit));
  const mins = session.endedAt ? Math.max(1, Math.round((session.endedAt - session.startedAt) / 60000)) : null;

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
        <div className={sum.compared ? 'big' : 'mid'} style={sum.compared ? undefined : { fontStretch: '100%' }}>
          {sum.compared ? `${sum.progressed} of ${sum.compared}` : 'Workout logged'}
        </div>
        <div className="muted small" style={{ marginTop: 6 }}>
          {sum.compared ? 'exercises beat your last session' : 'Baseline saved. Your next session with these exercises will compare automatically.'}
        </div>
        <div className="stat-row" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--hair)' }}>
          <div><div className="v">{working(sets).length}</div><div className="l">{working(sets).length === 1 ? 'Working set' : 'Working sets'}</div></div>
          <div><div className="v">{displayVol.toLocaleString()}</div><div className="l">Volume {st.unit}</div></div>
          <div><div className="v">{mins ?? '—'}</div><div className="l">{mins === 1 ? 'Minute' : 'Minutes'}</div></div>
        </div>
      </div>
      <div className="list">
        {sum.results.map((r) => (
          <Link key={r.ex.id} to={`/exercise/${r.ex.id}`} className="item">
            <div className="grow">
              <div className="t ellipsis">{r.ex.name}</div>
              {(r.marks.length > 0 || r.prs.length > 0 || r.stalled) && (
                <div className="xs muted row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  {r.marks.map((m, i) => <span key={i} className={m > 0 ? 'up' : m < 0 ? 'down' : 'faint'}>{m > 0 ? '▲' : m < 0 ? '▼' : '•'}</span>)}
                  {r.prs.length > 0 && <span className="chip ember" style={{ height: 20 }}>PR · {r.prs.join(', ')}</span>}
                  {r.stalled && <span className="chip warn" style={{ height: 20 }}>Stalled 3 sessions</span>}
                </div>
              )}
            </div>
            <span className={'chip ' + statusChip(r.status)}>{STATUS_LABEL[r.status]}</span>
          </Link>
        ))}
      </div>
      <div className="card">
        <h3>Coach review</h3>
        {note ? <><div className="tag-ai">AI-generated</div><AiText text={note.text} /></> : <div className="small muted">Get an AI review of this workout: what progressed, what stalled and why, and targets for next time. Needs internet.</div>}
        {err && (
          <div className="small down" style={{ marginTop: 10 }}>
            {err}
            {err.includes('Profile') && <div style={{ marginTop: 8 }}><Link to="/profile" className="btn sm">Open Profile</Link></div>}
          </div>
        )}
        <button className="btn block" style={{ marginTop: 14 }} onClick={runAI} disabled={busy}>{busy ? 'Reviewing…' : note ? 'Review again' : 'Review this workout'}</button>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" onClick={async () => {
          const lines = [`${session.name} · ${fmtDate(session.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}`,
            `${working(sets).length} working sets · ${displayVol.toLocaleString()} ${st.unit}${mins ? ` · ${mins} min` : ''}${sum.compared ? ` · ${sum.progressed}/${sum.compared} progressed` : ''}`, ''];
          for (const r of sum.results) {
            const w = working(sets.filter((x) => x.exerciseId === r.ex.id)).sort(bySetOrder);
            const txt = w.map((x) => `${x.side ? x.side + ' ' : ''}${x.weightKg ? fmtW(x.weightKg, st.unit, false) + '×' : ''}${r.ex.type === 'hold' ? x.seconds + 's' : x.reps}`).join(', ');
            lines.push(`${r.ex.name}${r.prs.length ? ' (PR)' : ''}: ${txt}`);
          }
          lines.push('', 'Logged with JIIM');
          const text = lines.join('\n');
          try {
            if (navigator.share) await navigator.share({ text });
            else { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
          } catch { /* share sheet closed */ }
        }}>Share</button>
        <Link to="/" className="btn primary grow">Done</Link>
      </div>
    </div>
  );
}
