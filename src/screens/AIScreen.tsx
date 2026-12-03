import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AiText, Icon, TopBar } from '../components/ui';
import { callAI } from '../lib/ai';
import { db, save } from '../lib/db';
import { bySession, exerciseHistory, isStalled, STATUS_LABEL, working } from '../lib/progression';
import { DAY, fmtDate, liveSessions, liveSets, startOfWeek, weeklyStats } from '../lib/stats';
import { aiSessionData } from './SummaryScreen';

/** Data for the training review: weekly rates, per-exercise histories (last 8 weeks), body weight, notes. */
async function trendData() {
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
          sets: working(g.sets).map((s) => [s.weightKg == null ? null : Math.round(s.weightKg * 10) / 10, s.reps ?? s.seconds, s.effort == null ? null : s.effort < 0 ? 'F' : s.effort]) })),
        notes: notes.filter((n) => n.exerciseId === id).map((n) => n.note).slice(-3),
      };
    }),
    bodyWeightKg: metrics.filter((m) => !m.deleted && m.weightKg && m.date >= from).sort((a, b) => a.date - b.date).map((m) => [new Date(m.date).toISOString().slice(0, 10), Math.round(m.weightKg! * 10) / 10]),
  };
}

export default function AIScreen() {
  const notes = useLiveQuery(async () => (await db.ai.toArray()).filter((a) => !a.deleted).sort((a, b) => b.createdAt - a.createdAt), []);
  const last = useLiveQuery(async () => (await liveSessions()).filter((s) => s.endedAt).pop(), []);
  const [busy, setBusy] = useState<'' | 'trend' | 'last'>('');
  const [err, setErr] = useState('');
  if (!notes) return null;
  const trend = notes.find((n) => n.scope.startsWith('trend'));
  const workoutNotes = notes.filter((n) => n.scope.startsWith('session:'));
  const lastReviewed = last && workoutNotes.some((n) => n.scope === 'session:' + last.id);

  const run = async (kind: 'trend' | 'last') => {
    setBusy(kind); setErr('');
    try {
      if (kind === 'trend') {
        const text = await callAI('trend', await trendData());
        await save('ai', { scope: 'trend:' + new Date().toISOString().slice(0, 10), text, createdAt: Date.now() });
      } else if (last) {
        const text = await callAI('summary', await aiSessionData(last.id));
        await save('ai', { scope: 'session:' + last.id, text, createdAt: Date.now() });
      }
    } catch (e: any) { setErr(e.message); }
    setBusy('');
  };

  return (
    <div className="main">
      <TopBar title="Coach" sub="AI reviews of your training. Needs internet." />
      {err && <div className="card small down">{err}</div>}

      <div className="card">
        <h3><Icon name="spark" size={16} /> Training review<span className="note">Last 8 weeks: is overload happening, why lifts stall, what to change</span></h3>
        {trend ? <><div className="tag-ai">AI-generated on {fmtDate(trend.createdAt)}</div><AiText text={trend.text} /></> : null}
        <button className="btn block" style={{ marginTop: 14 }} onClick={() => run('trend')} disabled={!!busy}>{busy === 'trend' ? 'Reviewing…' : trend ? 'Review again' : 'Review my training'}</button>
      </div>

      {last && !lastReviewed && (
        <div className="card">
          <h3>Last workout<span className="note">{last.name}, {fmtDate(last.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}</span></h3>
          <button className="btn block" onClick={() => run('last')} disabled={!!busy}>{busy === 'last' ? 'Reviewing…' : 'Review this workout'}</button>
        </div>
      )}

      {workoutNotes.length > 0 && <div className="section-title">Workout reviews</div>}
      {workoutNotes.map((n) => <WorkoutNote key={n.id} scope={n.scope} text={n.text} at={n.createdAt} />)}
      {notes.length === 0 && !last && <div className="empty"><div className="t">Nothing to review yet</div>Finish a workout, then ask for a review here or on its summary.</div>}
    </div>
  );
}

function WorkoutNote({ scope, text, at }: { scope: string; text: string; at: number }) {
  const id = scope.slice(8);
  const s = useLiveQuery(() => db.sessions.get(id), [id]);
  const [open, setOpen] = useState(false);
  if (!s || s.deleted) return null;
  return (
    <div className="card">
      <button className="row between" style={{ width: '100%' }} onClick={() => setOpen(!open)}>
        <span style={{ fontWeight: 650 }}>{s.name}</span>
        <span className="xs faint">{fmtDate(s.startedAt)} {open ? '−' : '+'}</span>
      </button>
      {open && <div style={{ marginTop: 10 }}>
        <div className="tag-ai">AI-generated on {fmtDate(at)}</div>
        <AiText text={text} />
        <Link to={`/session/${id}/summary`} className="small accent" style={{ display: 'inline-block', marginTop: 10 }}>Open workout</Link>
      </div>}
    </div>
  );
}
