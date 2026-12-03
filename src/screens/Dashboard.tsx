import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Brand';
import { Calendar } from '../components/Calendar';
import { Icon, Seg, Sheet } from '../components/ui';
import { db } from '../lib/db';
import { monthConsistency, overload, RANGES, setScoreBodyKg, strengthTrend, VERDICT_LABEL, type Range } from '../lib/periods';
import { PercentArea } from '../components/charts';
import { updateSettings, useSettings } from '../lib/settings';
import { computePRs, fmtDate, latestBodyKg, liveSessions } from '../lib/stats';
import { activeSession } from '../lib/workout';
import { caliData } from './CaliScreen';
import { useSync } from './SettingsScreen';

function SyncDot() {
  const s = useSync();
  if (s.state === 'off' || s.state === 'synced') return null;
  return <span className={'sync-dot ' + s.state} style={{ position: 'absolute', marginLeft: 22, marginTop: -18 }} />;
}

export const verdictChip = (v: string) => (v === 'yes' ? 'up' : v === 'no' ? 'down' : v === 'partly' ? 'warn' : '');

export function useRange(): [Range, (r: Range) => void] {
  const r = useLiveQuery(async () => ((await db.kv.get('range'))?.value as Range) ?? '1m', []);
  return [r ?? '1m', (v: Range) => void db.kv.put({ key: 'range', value: v })];
}

export default function Dashboard() {
  const st = useSettings();
  const [range, setRange] = useRange();
  const [goalOpen, setGoalOpen] = useState(false);
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const isCurrentMonth = ym.y === now.getFullYear() && ym.m === now.getMonth();
  const shiftMonth = (d: number) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() }; });
  const cons = useLiveQuery(() => monthConsistency(ym.y, ym.m, st.weeklyGoal), [ym.y, ym.m, st.weeklyGoal]);
  const ov = useLiveQuery(() => overload(range), [range]);
  const tr = useLiveQuery(async () => { setScoreBodyKg(await latestBodyKg()); return strengthTrend(range); }, [range]);
  const cali = useLiveQuery(async () => (await caliData()).filter((c) => c.sets.length).slice(0, 4), []);
  const recent = useLiveQuery(async () => (await liveSessions()).filter((s) => s.endedAt).slice(-4).reverse(), []);
  const active = useLiveQuery(() => activeSession(), []);
  if (!cons || !ov || !cali || !recent || !tr) return null;
  const empty = recent.length === 0 && !active;
  const shownGroups = ov.groups.filter((g) => g.exercises.length > 0);

  return (
    <div className="main">
      <div className="topbar">
        <div className="grow">
          <span className="hide-wide"><Logo size={16} /></span>
          <h1 className="show-wide">Dashboard</h1>
          <div className="sub">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
        <Link className="icon-btn hide-wide" to="/profile" aria-label="Profile and settings"><Icon name="settings" /><SyncDot /></Link>
      </div>

      {active && <Link to={`/session/${active.id}`} className="banner"><Icon name="timer" size={20} /><span className="grow">Resume {active.name}</span><Icon name="chev" size={18} /></Link>}
      {empty && (
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Log your first workout</div>
          <div className="small muted" style={{ marginBottom: 14 }}>Build a workout in Train, or bring in your old spreadsheet.</div>
          <div className="row"><Link className="btn primary sm" to="/train">Go to Train</Link><Link className="btn sm" to="/import">Import spreadsheet</Link></div>
        </div>
      )}

      <div className="card">
        <div className="row between" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}><span className="badge green"><Icon name="calendar" size={16} /></span>{new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
          <div className="row" style={{ gap: 2 }}>
            <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month"><Icon name="back" size={18} /></button>
            <button className="icon-btn" onClick={() => shiftMonth(1)} disabled={isCurrentMonth} style={isCurrentMonth ? { opacity: 0.3 } : undefined} aria-label="Next month"><Icon name="chev" size={18} /></button>
          </div>
        </div>
        <Calendar year={ym.y} month={ym.m} days={cons.days} />
        <div className="stats-line" style={{ marginTop: 16 }}>
          <div className="stat"><div className="mid">{cons.sessions}</div><div className="label">Sessions</div></div>
          <div className="stat"><div className="mid" style={cons.missed ? { color: 'var(--red)' } : undefined}>{cons.missed}</div><div className="label">Missed</div></div>
          <div className="stat"><div className="mid" style={cons.streak ? { color: 'var(--yellow)' } : undefined}>{cons.streak}<span className="unit">wk</span></div><div className="label">Streak</div></div>
        </div>
        <button className="xs muted" style={{ marginTop: 12, textAlign: 'left' }} onClick={() => setGoalOpen(true)}>
          Goal {st.weeklyGoal} sessions a week. This week {cons.thisWeek} of {st.weeklyGoal}. <span className="accent">Change</span>
        </button>
      </div>

      <div className="section-title row between" style={{ flexWrap: 'nowrap', marginTop: 22 }}>
        <span>Progress</span>
        <Seg value={range} onChange={setRange} options={RANGES} />
      </div>

      <div className="grid dash">
        <div className="card span2">
          <h3><span className="badge blue"><Icon name="up" size={16} /></span>Strength</h3>
          <div className="row" style={{ alignItems: 'baseline', gap: 10, marginBottom: 2 }}>
            <span className="big" style={{ color: tr.now == null ? 'var(--muted)' : tr.now > 0 ? 'var(--green)' : tr.now < 0 ? 'var(--red)' : 'var(--text)' }}>
              {tr.now == null ? '—' : `${tr.now > 0 ? '+' : ''}${tr.now}%`}
            </span>
            <span className="small muted">since {fmtDate(tr.from, { day: 'numeric', month: 'short', year: tr.from < Date.now() - 300 * 86400000 ? 'numeric' : undefined })}</span>
          </div>
          <div className="xs faint" style={{ marginBottom: 12 }}>Average change in your best set across {tr.exercises} exercise{tr.exercises === 1 ? '' : 's'}</div>
          <PercentArea data={tr.points} />
        </div>

        <Link to="/overload" className="card" style={{ display: 'block' }}>
          <h3 className="row between" style={{ flexWrap: 'nowrap' }}><span className="row" style={{ gap: 8 }}><span className="badge yellow"><Icon name="train" size={16} /></span>Progressive overload</span><span className="faint"><Icon name="chev" size={16} /></span></h3>
          {shownGroups.length === 0 ? <div className="small muted">Log the same exercise twice to see if you're getting stronger.</div> : (
            <div className="ov-list">
              {shownGroups.map((g) => (
                <div key={g.group} className="ov-row">
                  <span className="grow">{g.group}</span>
                  {g.total > 0 && <span className="xs faint num">{g.up} of {g.total}</span>}
                  <span className={'chip ' + verdictChip(g.verdict)}>{VERDICT_LABEL[g.verdict]}</span>
                </div>
              ))}
            </div>
          )}
          {ov.stalled.length > 0 && <div className="xs warn" style={{ marginTop: 12 }}>{ov.stalled.length} stalled exercise{ov.stalled.length > 1 ? 's' : ''}</div>}
        </Link>

        <div className="card">
          <Link to="/cali" className="row between"><h3><span className="badge red"><Icon name="cali" size={16} /></span>Calisthenics PRs</h3><span className="faint"><Icon name="chev" size={16} /></span></Link>
          {cali.length === 0 ? <div className="small muted">Log pull-ups, dips or push-ups to see your PRs here.</div> :
            cali.map(({ ex, sets }) => {
              const pr = computePRs(sets, ex);
              return <div key={ex.id} className="row between" style={{ padding: '7px 0' }}><span>{ex.name}</span><span className="num" style={{ fontWeight: 650 }}>{ex.type === 'hold' ? (pr.longestHold?.seconds ?? '—') + ' s' : (pr.maxReps?.reps ?? '—') + ' reps'}</span></div>;
            })}
        </div>

        <div className="card">
          <Link to="/history" className="row between"><h3><span className="badge"><Icon name="history" size={16} /></span>Recent workouts</h3><span className="faint"><Icon name="chev" size={16} /></span></Link>
          {recent.length === 0 ? <div className="small muted">Finished workouts show up here.</div> :
            recent.map((s) => <Link key={s.id} to={`/session/${s.id}/summary`} className="row between" style={{ padding: '7px 0' }}><span>{s.name}</span><span className="xs faint">{fmtDate(s.startedAt)}</span></Link>)}
        </div>
      </div>

      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="Weekly goal">
        <p className="small muted" style={{ marginTop: 0 }}>Sessions you aim for each week. Missed and streak are counted against it.</p>
        <div className="chips">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <button key={n} className={'chip' + (n === st.weeklyGoal ? ' on' : '')} style={{ height: 42, minWidth: 42, justifyContent: 'center', fontSize: 15 }}
              onClick={() => { updateSettings({ weeklyGoal: n }); setGoalOpen(false); }}>{n}</button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
