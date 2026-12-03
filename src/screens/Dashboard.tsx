import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TrendChart, WeekBars } from '../components/charts';
import { AiText, Icon, Seg, Sheet, Toggle } from '../components/ui';
import { callAI } from '../lib/ai';
import { db, save, type Exercise } from '../lib/db';
import { GROUPS, MUSCLE_GROUP } from '../lib/library';
import { LoadedBar, Logo, PLATE } from '../components/Brand';
import { exerciseHistory, isStalled, STATUS_LABEL, bySession, working } from '../lib/progression';
import { CARD_NAMES, updateSettings, useSettings } from '../lib/settings';
import { computePRs, DAY, fmtDate, liveSessions, liveSets, startOfWeek, trend, weeklyStats } from '../lib/stats';
import { fmtNum, fromKg } from '../lib/units';
import { activeSession } from '../lib/workout';
import { useSync } from './SettingsScreen';

function SyncDot() {
  const s = useSync();
  if (s.state === 'off' || s.state === 'synced') return null;
  return <span className={'sync-dot ' + s.state} style={{ position: 'absolute', marginLeft: 22, marginTop: -18 }} />;
}
import { caliData } from './CaliScreen';

const RANGES = { '4w': 28, '3m': 91, '1y': 365, all: 100000 } as const;
type Range = keyof typeof RANGES;

async function loadDash(range: Range) {
  const from = range === 'all' ? 0 : startOfWeek(Date.now() - RANGES[range] * DAY);
  const [weeks, sessions, sets, exs, metrics, cali] = await Promise.all([
    weeklyStats(from), liveSessions(), liveSets(), db.exercises.toArray(), db.metrics.orderBy('date').toArray(), caliData(),
  ]);
  const exMap = new Map(exs.map((e) => [e.id, e]));
  const byEx = new Map<string, typeof sets>();
  for (const s of sets) { if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []); byEx.get(s.exerciseId)!.push(s); }
  const stalled: { ex: Exercise; last: number }[] = [];
  const plates: { group: string; name: string }[] = [];
  const recentCut = Date.now() - 45 * DAY;
  const wkStart = startOfWeek(Date.now());
  for (const [id, ss] of byEx) {
    const ex = exMap.get(id);
    if (!ex) continue;
    const h = exerciseHistory(ss, ex);
    if (h.length && h[h.length - 1].date > recentCut && isStalled(h)) stalled.push({ ex, last: h[h.length - 1].date });
    if (h.some((r) => r.date >= wkStart && r.status === 'progressed')) plates.push({ name: ex.name, group: MUSCLE_GROUP[ex.primary[0]] ?? 'Other' });
  }
  const order = ['Legs', 'Back', 'Chest', 'Shoulders', 'Arms', 'Core', 'Other'];
  plates.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  const weekSets = sets.filter((x) => x.date >= wkStart && x.kind === 'working').length;
  const thisWeek = weeks.find((w) => w.week === startOfWeek(Date.now()));
  const muscle: Record<string, number> = {};
  const recentWeeks = weeks.filter((w) => w.week >= startOfWeek(Date.now() - 27 * DAY));
  for (const w of recentWeeks) for (const [g, n] of Object.entries(w.muscle)) muscle[g] = (muscle[g] ?? 0) + n;
  const nWeeks = Math.max(1, recentWeeks.length);
  return {
    weeks, thisWeek, stalled, muscle, nWeeks, from, plates, weekSets,
    recent: sessions.filter((s) => s.endedAt).slice(-5).reverse(),
    weight: metrics.filter((m) => !m.deleted && m.weightKg != null && m.date >= from).map((m) => ({ t: m.date, v: m.weightKg! })),
    cali: cali.filter((c) => c.sets.length).slice(0, 4),
    total: sessions.length,
  };
}

/** Data for the AI trend review: weekly rates, per-exercise histories (last 8 weeks), body weight. */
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

export default function Dashboard() {
  const st = useSettings();
  const [range, setRange] = useState<Range>('3m');
  const d = useLiveQuery(() => loadDash(range), [range]);
  const active = useLiveQuery(() => activeSession(), []);
  const ai = useLiveQuery(async () => (await db.ai.toArray()).filter((a) => a.scope.startsWith('trend') && !a.deleted).sort((a, b) => b.createdAt - a.createdAt)[0], []);
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!d) return null;
  const u = st.unit;
  const tw = d.thisWeek;

  const cards: Record<string, ReactNode> = {
    week: (
      <div className="card loaded">
        <div className="headline">
          {tw?.compared ? `${tw.progressed} of ${tw.compared} exercises beat last session this week` : d.plates.length ? 'This week so far' : 'Beat a lift from last session to load your first plate'}
        </div>
        <LoadedBar plates={d.plates} />
        {d.plates.length > 0 && (
          <div className="legend" style={{ marginBottom: 14 }}>
            {[...new Set(d.plates.map((p) => p.group))].map((g) => <span key={g}><i style={{ background: PLATE[g] }} />{g}</span>)}
          </div>
        )}
        <div className="stats-line">
          <div className="stat"><div className="mid">{tw?.sessions ?? 0}</div><div className="label">Workouts</div></div>
          <div className="stat"><div className="mid">{d.weekSets}</div><div className="label">Working sets</div></div>
          <div className="stat"><div className="mid">{tw?.prs ?? 0}</div><div className="label">PRs</div></div>
        </div>
      </div>
    ),
    rate: (
      <div className="card">
        <h3>Progressive overload <span className="note">share of exercises that beat last session, by week</span></h3>
        <WeekBars data={d.weeks.filter((w) => w.compared).map((w) => ({ t: w.week, v: Math.round((w.progressed / w.compared) * 100) }))} fmt={(n) => n + '%'} max={100} />
      </div>
    ),
    muscles: (
      <div className="card">
        <h3>Weekly sets by muscle <span className="note">last 4 weeks</span></h3>
        <div className="bars">
          {GROUPS.map((g) => {
            const v = (d.muscle[g] ?? 0) / d.nWeeks;
            const max = Math.max(1, ...Object.values(d.muscle).map((n) => n / d.nWeeks));
            return <div key={g} className="hbar"><span className="muted">{g}</span><div className="track"><div className="fill" style={{ width: `${(v / max) * 100}%`, background: PLATE[g] }} /></div><span className="num small" style={{ textAlign: 'right' }}>{fmtNum(v, 0)}</span></div>;
          })}
        </div>
      </div>
    ),
    stalled: (
      <div className="card">
        <h3>Stalled <span className="note">no progress in 3 sessions</span></h3>
        {d.stalled.length === 0 ? <div className="small muted">Nothing stalled. Every recent exercise progressed at least once in its last 3 sessions.</div> :
          d.stalled.map(({ ex, last }) => <Link key={ex.id} to={`/exercise/${ex.id}`} className="row between" style={{ padding: '8px 0' }}><span>{ex.name}</span><span className="xs faint">{fmtDate(last)}</span></Link>)}
      </div>
    ),
    bodyweight: (
      <div className="card">
        <Link to="/body" className="row between"><h3>Body weight <span className="note">7-day trend</span></h3><Icon name="chev" size={16} /></Link>
        <TrendChart data={trend(d.weight.map((p) => ({ t: p.t, v: Math.round(fromKg(p.v, u) * 10) / 10 })))} height={150} name="Weight" />
      </div>
    ),
    cali: (
      <div className="card">
        <Link to="/cali" className="row between"><h3>Calisthenics PRs</h3><Icon name="chev" size={16} /></Link>
        {d.cali.length === 0 ? <div className="small muted">Log pull-ups, dips or push-ups to see PRs here.</div> :
          d.cali.map(({ ex, sets }) => {
            const pr = computePRs(sets, ex);
            return <div key={ex.id} className="row between" style={{ padding: '7px 0' }}><span>{ex.name}</span><span className="num">{ex.type === 'hold' ? (pr.longestHold?.seconds ?? '—') + ' s' : (pr.maxReps?.reps ?? '—') + ' reps'}</span></div>;
          })}
      </div>
    ),
    recent: (
      <div className="card">
        <Link to="/history" className="row between"><h3>Recent workouts</h3><Icon name="chev" size={16} /></Link>
        {d.recent.length === 0 ? <div className="small muted">No finished workouts yet.</div> :
          d.recent.map((s) => <Link key={s.id} to={`/session/${s.id}/summary`} className="row between" style={{ padding: '7px 0' }}><span>{s.name}</span><span className="xs faint">{fmtDate(s.startedAt)}</span></Link>)}
      </div>
    ),
  };

  const runAI = async () => {
    setBusy(true); setErr('');
    try {
      const text = await callAI('trend', await trendData());
      await save('ai', { scope: 'trend:' + new Date().toISOString().slice(0, 10), text, createdAt: Date.now() });
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="main">
      <div className="topbar">
        <div className="grow">
          <span className="hide-wide"><Logo size={16} /></span>
          <h1 className="show-wide">This week</h1>
          <div className="sub">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
          <button className="icon-btn" onClick={() => setCustom(true)} aria-label="Customise"><Icon name="list" /></button>
          <Link className="icon-btn hide-wide" to="/settings" aria-label="Settings"><Icon name="settings" /><SyncDot /></Link>
      </div>
      {active && <Link to={`/session/${active.id}`} className="banner"><Icon name="timer" size={20} /><span className="grow">Resume {active.name}</span><Icon name="chev" size={18} /></Link>}
      {d.total === 0 && !active && (
        <div className="card" style={{ background: 'var(--accent-soft)' }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Start here</div>
          <div className="small muted" style={{ marginBottom: 12 }}>Build a workout (e.g. Shoulders + Biceps) in Train, or import your old spreadsheet from Settings.</div>
          <div className="row"><Link className="btn primary sm" to="/train">Go to Train</Link><Link className="btn sm" to="/import">Import spreadsheet</Link></div>
        </div>
      )}
      <div style={{ margin: '0 0 12px' }}><Seg value={range} onChange={setRange} options={[{ v: '4w', l: '4 wk' }, { v: '3m', l: '3 mo' }, { v: '1y', l: '1 yr' }, { v: 'all', l: 'All' }]} /></div>
      <div className="grid dash">
        {st.cards.filter((c) => c.on).map((c) => <div key={c.id} className={c.id === 'week' || c.id === 'rate' ? 'span2' : ''}>{cards[c.id]}</div>)}
        <div className="card span2">
          <h3><Icon name="spark" size={16} /> Coach review <span className="note">last 8 weeks</span></h3>
          {ai ? <><div className="tag-ai">AI-generated on {fmtDate(ai.createdAt)}</div><AiText text={ai.text} /></> : <div className="small muted">An AI review of your recent training: whether overload is happening, why lifts stall, and what to change. Needs internet.</div>}
          {err && <div className="small down" style={{ marginTop: 8 }}>{err}</div>}
          <button className="btn block" style={{ marginTop: 12 }} onClick={runAI} disabled={busy}>{busy ? 'Reviewing…' : ai ? 'Review again' : 'Review my training'}</button>
        </div>
      </div>
      <Sheet open={custom} onClose={() => setCustom(false)} title="Dashboard cards">
        {st.cards.map((c, i) => (
          <div key={c.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <span className="grow">{CARD_NAMES[c.id]}</span>
            <button className="icon-btn" disabled={i === 0} onClick={() => { const n = [...st.cards]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; updateSettings({ cards: n }); }}><Icon name="up" size={18} /></button>
            <Toggle on={c.on} onChange={(v) => updateSettings({ cards: st.cards.map((x) => (x.id === c.id ? { ...x, on: v } : x)) })} />
          </div>
        ))}
      </Sheet>
    </div>
  );
}
