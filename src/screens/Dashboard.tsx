import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Brand';
import { Calendar } from '../components/Calendar';
import { PercentArea, WeekBars } from '../components/charts';
import { Icon, Seg, Sheet, ScreenSkeleton } from '../components/ui';
import { db } from '../lib/db';
import { monthConsistency, overload, RANGES, setScoreBodyKg, strengthTrend, VERDICT_LABEL, type Range } from '../lib/periods';
import { updateSettings, useSettings } from '../lib/settings';
import { computePRs, fmtDate, latestBodyKg, liveSessions, liveSets, muscleSets, startOfWeek, DAY } from '../lib/stats';
import { startSession } from '../lib/workout';
import { fromKg } from '../lib/units';
import { activeSession } from '../lib/workout';
import { caliData } from './CaliScreen';

export const verdictChip = (v: string) => (v === 'yes' ? 'up' : v === 'no' ? 'down' : v === 'partly' ? 'warn' : '');

export function useRange(): [Range, (r: Range) => void] {
  const r = useLiveQuery(async () => ((await db.kv.get('range'))?.value as Range) ?? '3m', []);
  return [r ?? '3m', (v: Range) => void db.kv.put({ key: 'range', value: v })];
}

const sinceLabel = (t: number) => fmtDate(t, { day: 'numeric', month: 'short', year: new Date(t).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });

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
  const vol = useLiveQuery(async () => {
    const from = startOfWeek(Date.now()) - 11 * 7 * DAY;
    const m = new Map<number, number>();
    for (const x of await liveSets()) {
      if (x.kind === 'warmup' || x.date < from) continue;
      const w = startOfWeek(x.date);
      m.set(w, (m.get(w) ?? 0) + (x.weightKg ?? 0) * (x.reps ?? 0));
    }
    return Array.from({ length: 12 }, (_, i) => { const t = from + i * 7 * DAY; return { t, kg: m.get(t) ?? 0 }; });
  }, []);
  const muscles = useLiveQuery(() => muscleSets(), []);
  const today = useLiveQuery(async () => {
    const dow = (new Date().getDay() + 6) % 7;
    const planned = (await db.templates.toArray()).filter((t) => !t.deleted && t.days?.includes(dow));
    if (!planned.length) return null;
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const doneToday = new Set((await db.sessions.where('startedAt').aboveOrEqual(d0.getTime()).toArray()).filter((x) => !x.deleted && x.endedAt).map((x) => x.templateId));
    return planned.map((t) => ({ t, done: doneToday.has(t.id) }));
  }, []);
  const nav = useNavigate();
  if (!cons || !ov || !cali || !recent || !tr) return <ScreenSkeleton />;
  const empty = recent.length === 0 && !active;
  const groups = ov.groups.filter((g) => g.exercises.length > 0);
  const trendColor = tr.now == null ? 'var(--muted)' : tr.now > 0 ? 'var(--up)' : tr.now < 0 ? 'var(--down)' : 'var(--text)';

  return (
    <div className="main">
      <div className="topbar">
        <div className="grow">
          <span className="hide-wide"><Logo size={15} /></span>
          <h1 className="show-wide">Dashboard</h1>
          <div className="sub">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
      </div>

      {active && <Link to={`/session/${active.id}`} className="banner"><Icon name="timer" size={20} /><span className="grow">Resume {active.name}</span><Icon name="chev" size={18} /></Link>}
      {!active && today?.filter((p) => !p.done).map(({ t }) => (
        <button key={t.id} className="banner quiet" style={{ width: '100%', textAlign: 'left' }} onClick={async () => nav(`/session/${await startSession(t)}`)}>
          <Icon name="calendar" size={20} /><span className="grow">Today: {t.name}</span><span className="btn sm primary">Start</span>
        </button>
      ))}
      {empty && (
        <div className="card">
          <div style={{ fontWeight: 680, marginBottom: 6 }}>Log your first workout</div>
          <div className="small muted" style={{ marginBottom: 14 }}>Build a workout in Train, or bring in your old spreadsheet.</div>
          <div className="row"><Link className="btn primary sm" to="/train">Go to Train</Link><Link className="btn sm" to="/import">Import spreadsheet</Link></div>
        </div>
      )}

      <div className="dash">
        {/* training calendar */}
        <section>
          <div className="section-title" style={{ marginTop: 6 }}>
            <span>{new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
            <span className="row" style={{ gap: 0 }}>
              <button className="icon-btn" style={{ width: 34, height: 30 }} onClick={() => shiftMonth(-1)} aria-label="Previous month"><Icon name="back" size={18} /></button>
              <button className="icon-btn" style={{ width: 34, height: 30, opacity: isCurrentMonth ? 0.3 : 1 }} onClick={() => shiftMonth(1)} disabled={isCurrentMonth} aria-label="Next month"><Icon name="chev" size={18} /></button>
            </span>
          </div>
          <div className="card" style={{ padding: '12px 10px 14px', marginBottom: 0 }}>
            <Calendar year={ym.y} month={ym.m} days={cons.days} />
            <div className="stat-row" style={{ margin: '16px 6px 0', paddingTop: 15, borderTop: '1px solid var(--hair)' }}>
              <div><div className="v">{cons.sessions}</div><div className="l">Sessions</div></div>
              <div><div className="v" style={cons.missed ? { color: 'var(--down)' } : undefined}>{cons.missed}</div><div className="l">Missed</div></div>
              <div><div className="v" style={cons.streak ? { color: 'var(--ember)' } : undefined}>{cons.streak}<span className="unit">wk</span></div><div className="l">Streak</div></div>
            </div>
          </div>
          <button className="xs muted" style={{ display: 'block', padding: '10px 4px 2px', textAlign: 'left' }} onClick={() => setGoalOpen(true)}>
            {cons.thisWeek} of {st.weeklyGoal} sessions this week · <span className="ember">change goal</span>
          </button>
        </section>

        {/* main progress graph: the focal point */}
        <section>
          <div className="section-title" style={{ marginTop: 6 }}><span>Strength</span></div>
          <div className="hero">
            <span className="big" style={{ color: trendColor }}>{tr.now == null ? '—' : `${tr.now > 0 ? '+' : ''}${tr.now}%`}</span>
            <span className="small muted">since {sinceLabel(tr.from)}</span>
          </div>
          <div className="hero-cap">Average change in your best set, across {tr.exercises} exercise{tr.exercises === 1 ? '' : 's'}</div>
          <PercentArea data={tr.points} height={200} />
          <div className="row"><Seg value={range} onChange={setRange} options={RANGES} /></div>
        </section>

        {vol && vol.some((v) => v.kg > 0) && (
          <section className="full">
            <div className="section-title"><span>Weekly volume</span><span className="note">{st.unit} lifted, last 12 weeks</span></div>
            <div className="card" style={{ padding: '14px 10px 8px' }}>
              <WeekBars data={vol.map((v) => ({ t: v.t, v: Math.round(fromKg(v.kg, st.unit)) }))} height={150} fmt={(n) => (n >= 1000 ? Math.round(n / 100) / 10 + 'k' : String(n))} />
            </div>
          </section>
        )}

        {muscles && muscles.length > 0 && (
          <section className="full">
            <div className="section-title"><span>Sets per muscle this week</span><span className="note">grey = last week</span></div>
            <div className="card">
              {muscles.slice(0, 12).map((m) => (
                <div key={m.muscle} className="mrow">
                  <span className="mname">{m.muscle}</span>
                  <span className="mbar">
                    <span className="band" />
                    <span className="last" style={{ width: `${Math.min(m.last / 24, 1) * 100}%` }} />
                    <span className={'now' + (m.now >= 10 ? ' ok' : '')} style={{ width: `${Math.min(m.now / 24, 1) * 100}%` }} />
                  </span>
                  <span className="mval num">{Math.round(m.now * 10) / 10}</span>
                </div>
              ))}
              <div className="xs muted" style={{ marginTop: 10 }}>Shaded band: 10 to 20 sets a week, a common target for growth (Schoenfeld et al., 2017). Secondary muscles count half.</div>
            </div>
          </section>
        )}

        <div className="full dash-lists">
          <section>
            <div className="section-title"><span>Progressive overload</span><Link to="/overload">Details</Link></div>
            {groups.length === 0 ? <div className="small muted" style={{ padding: '0 2px' }}>Log an exercise in two sessions to see if it's going up.</div> : (
              <Link to="/overload" className="list" style={{ display: 'block' }}>
                {groups.map((g) => (
                  <div key={g.group} className="item">
                    <span className={'ov-dot ' + g.verdict} />
                    <span className="grow t">{g.group}</span>
                    <span className="xs faint num">{g.total ? `${g.up}/${g.total}` : ''}</span>
                    <span className={'ov-label ' + g.verdict}>{VERDICT_LABEL[g.verdict]}</span>
                  </div>
                ))}
              </Link>
            )}
            {ov.stalled.length > 0 && <Link to="/overload" className="xs ember" style={{ display: 'block', padding: '10px 4px 0' }}>{ov.stalled.length} stalled exercise{ov.stalled.length > 1 ? 's' : ''} — see why</Link>}
          </section>

          <section>
            <div className="section-title"><span>Calisthenics PRs</span><Link to="/cali">All</Link></div>
            {cali.length === 0 ? <div className="small muted" style={{ padding: '0 2px' }}>Log pull-ups, dips or push-ups to see your PRs here.</div> : (
              <div className="list">
                {cali.map(({ ex, sets }) => {
                  const pr = computePRs(sets, ex);
                  return (
                    <Link key={ex.id} to={`/exercise/${ex.id}`} className="item">
                      <span className="grow ellipsis t">{ex.name}</span>
                      <span className="value">{ex.type === 'hold' ? `${pr.longestHold?.seconds ?? '—'} s` : `${pr.maxReps?.reps ?? '—'}`}</span>
                      <span className="xs faint" style={{ width: 28 }}>{ex.type === 'hold' ? '' : 'reps'}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <div className="section-title"><span>Recent workouts</span><Link to="/history">History</Link></div>
            {recent.length === 0 ? <div className="small muted" style={{ padding: '0 2px' }}>Finished workouts show up here.</div> : (
              <div className="list">
                {recent.map((s) => (
                  <Link key={s.id} to={`/session/${s.id}/summary`} className="item">
                    <span className="grow ellipsis t">{s.name}</span>
                    <span className="xs muted">{fmtDate(s.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="Weekly goal">
        <p className="small muted" style={{ marginTop: 0 }}>Sessions you aim for each week. Missed and streak count against it.</p>
        <div className="chips">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <button key={n} className={'chip' + (n === st.weeklyGoal ? ' on' : '')} style={{ height: 44, minWidth: 44, justifyContent: 'center', fontSize: 15 }}
              onClick={() => { updateSettings({ weeklyGoal: n }); setGoalOpen(false); }}>{n}</button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
