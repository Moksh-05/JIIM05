import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TrendChart } from '../components/charts';
import { ExerciseForm } from '../components/ExercisePicker';
import { Empty, Icon, Menu, Sheet, toast, TopBar, ScreenSkeleton } from '../components/ui';
import { db, patch, remove, save, type Exercise, type Goal } from '../lib/db';
import { GROUPS, IMG_BASE, MUSCLE_GROUP } from '../lib/library';
import { formTrend, recurringIssues } from '../lib/form';
import { exerciseHistory, isStalled, STATUS_LABEL, working } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { computePRs, fmtDate, sideBalance } from '../lib/stats';
import { nextTarget, repMaxTable } from '../lib/coach';
import { fmtW } from '../lib/units';
import { statusChip } from './SummaryScreen';

export function ExercisesScreen() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [mine, setMine] = useState(false);
  const all = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const used = useLiveQuery(async () => new Set((await db.sets.toArray()).filter((s) => !s.deleted).map((s) => s.exerciseId)), []) ?? new Set();
  const { list, totalMatches } = useMemo(() => {
    const words = q.toLowerCase().replace(/[-_]/g, ' ').split(/\s+/).filter(Boolean);
    const matches = all
      .filter((e) => !e.deleted && (!mine || used.has(e.id) || e.source === 'custom'))
      .filter((e) => !group || e.primary.some((m) => MUSCLE_GROUP[m] === group))
      .filter((e) => {
        const hay = (e.name + ' ' + e.equipment + ' ' + e.primary.join(' ')).toLowerCase().replace(/[-_]/g, ' ');
        const flat = hay.replace(/[^a-z0-9]+/g, '');
        return words.every((w) => {
          const fw = w.replace(/[^a-z0-9]+/g, '');
          return hay.includes(w) || (fw && (flat.includes(fw) || (fw.length > 3 && fw.endsWith('s') && flat.includes(fw.slice(0, -1)))));
        });
      })
      .sort((a, b) => Number(used.has(b.id) || b.source === 'custom') - Number(used.has(a.id) || a.source === 'custom') || a.name.localeCompare(b.name));
    return { list: matches.slice(0, 200), totalMatches: matches.length };
  }, [all, q, group, mine, used]);
  return (
    <div className="main">
      <TopBar back title="Exercises" right={<button className="btn sm" onClick={() => setCreating(true)}>New</button>} />
      <input className="input search" placeholder={`Search ${all.length} exercises`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips scroll" style={{ margin: '10px -16px' }}>
        <button className={'chip' + (mine ? ' on' : '')} onClick={() => setMine(!mine)}>Mine</button>
        {GROUPS.map((g) => <button key={g} className={'chip' + (group === g ? ' on' : '')} onClick={() => setGroup(group === g ? null : g)}>{g}</button>)}
      </div>
      {list.length === 0 ? (
        <Empty title="No exercises match">Try a different search or create a custom exercise.</Empty>
      ) : (
        <>
          <div className="list">
            {list.map((e) => (
              <Link key={e.id} to={`/exercise/${e.id}`} className="item">
                <div className="grow">
                  <div className="ellipsis t">{e.name}</div>
                  <div className="xs muted">{[e.primary[0], e.equipment, e.source === 'custom' ? 'custom' : '', e.archived ? 'hidden' : ''].filter(Boolean).join(' · ')}</div>
                </div>
                {used.has(e.id) && <span className="sync-dot synced" title="Logged" />}
              </Link>
            ))}
          </div>
          {totalMatches > 200 && <div className="xs faint" style={{ textAlign: 'center', padding: '12px 0' }}>Showing first 200 of {totalMatches} matches — search to narrow</div>}
        </>
      )}
      <Sheet open={creating} onClose={() => setCreating(false)} title="New exercise">
        <ExerciseForm onDone={() => setCreating(false)} />
      </Sheet>
    </div>
  );
}

export function GoalSheet({ ex, open, onClose }: { ex: Exercise; open: boolean; onClose: () => void }) {
  const goals = useLiveQuery(async () => (await db.goals.where('exerciseId').equals(ex.id).toArray()).filter((g) => !g.deleted), [ex.id]) ?? [];
  const [metric, setMetric] = useState<Goal['metric']>(ex.type === 'hold' ? 'hold' : 'reps');
  const [target, setTarget] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={`Goal for ${ex.name}`}>
      {goals.map((g) => (
        <div key={g.id} className="row between" style={{ padding: '8px 0' }}>
          <span>{g.metric === 'reps' ? `${g.target} reps` : g.metric === 'hold' ? `${g.target} s hold` : `+${g.target} kg`}</span>
          <button className="btn sm danger" onClick={() => remove('goals', g.id)}>Remove</button>
        </div>
      ))}
      <div className="field"><label>Goal type</label>
        <select className="input" value={metric} onChange={(e) => setMetric(e.target.value as Goal['metric'])}>
          {ex.type !== 'hold' && <option value="reps">Max reps (no added weight)</option>}
          {ex.type === 'hold' && <option value="hold">Longest hold (seconds)</option>}
          <option value="added">Added weight (kg)</option>
        </select>
      </div>
      <div className="field"><label>Target</label><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 15" /></div>
      <button className="btn primary block" disabled={!parseFloat(target)} onClick={async () => { await save('goals', { exerciseId: ex.id, metric, target: parseFloat(target) }); setTarget(''); onClose(); }}>Save goal</button>
    </Sheet>
  );
}

export function ExerciseDetail() {
  const { id = '' } = useParams();
  const st = useSettings();
  const ex = useLiveQuery(() => db.exercises.get(id), [id]);
  const sets = useLiveQuery(async () => (await db.sets.where('exerciseId').equals(id).toArray()).filter((s) => !s.deleted && s.done), [id]);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [goal, setGoal] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const sxs = useLiveQuery(async () => (await db.sx.where('exerciseId').equals(id).toArray()).filter((x) => !x.deleted), [id]);
  if (!ex || !sets || !sxs) return <ScreenSkeleton />;
  const formPts = formTrend(sets);
  const issueInfo = recurringIssues(sets, sxs);
  const recurring = issueInfo.issues.filter((i) => i.sessions >= 2);
  const oneOff = issueInfo.issues.filter((i) => i.sessions < 2);
  const hist = exerciseHistory(sets, ex);
  const pr = computePRs(sets, ex);
  const stalled = isStalled(hist);
  const bal = sideBalance(sets, ex);
  const lastSession = hist.length ? sets.filter((s) => s.sessionId === hist[hist.length - 1].sessionId) : [];
  const next = nextTarget(lastSession, ex, st.unit);
  const u = st.unit;
  const series = hist.map((h) => {
    const w = working(sets.filter((s) => s.sessionId === h.sessionId));
    let v: number | null = null;
    if (ex.type === 'weight') v = h.e1rm ? Math.round((u === 'lb' ? h.e1rm / 0.45359237 : h.e1rm) * 10) / 10 : null;
    else if (ex.type === 'bodyweight') v = Math.max(...w.map((s) => s.reps ?? 0));
    else v = Math.max(...w.map((s) => s.seconds ?? 0));
    return { t: h.date, v };
  }).filter((p) => p.v != null) as { t: number; v: number }[];
  const progressedPct = hist.filter((h) => h.status !== 'first').length
    ? Math.round((hist.filter((h) => h.status === 'progressed').length / hist.filter((h) => h.status !== 'first').length) * 100) : null;

  const prTiles: { l: string; v: string; d?: number }[] = [];
  if (pr.heaviest) prTiles.push({ l: ex.type === 'weight' ? 'Heaviest' : 'Most added', v: `${ex.type === 'weight' ? '' : '+'}${fmtW(pr.heaviest.weightKg, u)} × ${pr.heaviest.reps ?? pr.heaviest.seconds}`, d: pr.heaviest.date });
  if (pr.bestE1rm) prTiles.push({ l: 'Est. 1-rep max', v: fmtW(pr.bestE1rm.value, u), d: pr.bestE1rm.set.date });
  if (pr.maxReps) prTiles.push({ l: ex.type === 'weight' ? 'Most reps' : 'Max reps', v: `${pr.maxReps.reps}`, d: pr.maxReps.date });
  if (pr.longestHold) prTiles.push({ l: 'Longest hold', v: `${pr.longestHold.seconds} s`, d: pr.longestHold.date });

  return (
    <div className="main">
      <TopBar back title={ex.name} sub={[ex.primary.join(', '), ex.equipment].filter(Boolean).join(' · ')} right={<button className="icon-btn" aria-label="Exercise options" onClick={() => setMenu(true)}><Icon name="more" /></button>} />
      {stalled && <div className="banner" style={{ background: 'rgba(245,183,78,.12)', color: 'var(--warn)' }}>No progress in the last 3 sessions.</div>}
      {prTiles.length > 0 ? (
        <div className="card">
          <h3>Personal records</h3>
          <div className="stat-row" style={{ gridTemplateColumns: `repeat(${Math.min(prTiles.length, 3)}, 1fr)` }}>
            {prTiles.slice(0, 3).map((p) => <div key={p.l}><div className="v">{p.v}</div><div className="l">{p.l}{p.d ? ` · ${fmtDate(p.d)}` : ''}</div></div>)}
          </div>
        </div>
      ) : <Empty title="Not logged yet">PRs and charts appear after your first session.</Empty>}
      {next && (
        <div className="card">
          <h3>Next session target</h3>
          <div className="mid">{ex.type === 'hold' ? `${next.seconds} s` : `${next.weightKg && ex.type === 'weight' ? fmtW(next.weightKg, u) + ' × ' : next.weightKg ? '+' + fmtW(next.weightKg, u) + ' × ' : ''}${next.reps} reps`}</div>
          <div className="small muted" style={{ marginTop: 6 }}>{next.why}. Based on your best set last session and how many reps you had left.</div>
        </div>
      )}
      {bal && (
        <div className="card">
          <h3>Left vs right</h3>
          <div className="lr-grid">
            {(['L', 'R'] as const).map((sd) => (
              <div key={sd} className={'lr-col' + (bal.weaker === sd ? ' weak' : '')}>
                <div className="l">{sd === 'L' ? 'Left' : 'Right'}</div>
                <div className="v">{ex.type === 'weight' ? fmtW(bal[sd].best, u) : bal[sd].best}{ex.type === 'hold' ? ' s' : ''}</div>
                <div className="xs muted">{ex.type === 'weight' ? 'best est. 1RM' : ex.type === 'hold' ? 'longest hold' : 'most reps'}</div>
                <div className="xs muted" style={{ marginTop: 6 }}>Last: {bal[sd].lastSets} {bal[sd].lastSets === 1 ? 'set' : 'sets'}, {bal[sd].lastReps} {ex.type === 'hold' ? 's' : 'reps'}</div>
              </div>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 12 }}>
            {bal.weaker ? <>Your {bal.weaker === 'L' ? 'left' : 'right'} side is {bal.gapPct}% behind in the last session ({fmtDate(bal.lastDate)}). {bal.gapPct >= 10 ? 'Start with the weaker side and match its reps on the stronger one.' : 'That is a small gap.'}</> : 'Both sides matched in the last session.'}
          </div>
        </div>
      )}
      {ex.type === 'weight' && pr.bestE1rm && (
        <div className="card">
          <h3>Rep maxes</h3>
          <div className="rm-grid">
            {repMaxTable(pr.bestE1rm.value).map((r) => <div key={r.reps}><div className="v num">{fmtW(r.kg, u, false)}</div><div className="l">{r.reps} rep{r.reps > 1 ? 's' : ''}</div></div>)}
          </div>
          <div className="xs muted" style={{ marginTop: 10 }}>Estimated from your best set ({fmtW(pr.bestE1rm.value, u)} est. 1RM, Epley formula). Estimates get less accurate above about 10 reps.</div>
        </div>
      )}
      {series.length > 1 && (
        <div className="card">
          <h3>{ex.type === 'weight' ? `Estimated 1-rep max (${u})` : ex.type === 'bodyweight' ? 'Best set (reps)' : 'Longest hold (s)'}</h3>
          <TrendChart data={series} name={ex.type === 'weight' ? 'Est. 1RM' : 'Best'} />
        </div>
      )}
      {formPts.length > 1 && (
        <div className="card">
          <h3>Form trend</h3>
          <TrendChart data={formPts.map((p) => ({ t: p.date, v: p.form }))} name="Form" fmt={(n) => ['', 'Poor', 'OK', 'Good'][Math.round(n)] ?? String(n)} />
          <div className="xs muted" style={{ marginTop: 6 }}>Average of rated working sets. Better form at the same weight and reps counts as progress.</div>
        </div>
      )}
      {(issueInfo.issues.length > 0 || issueInfo.notes.length > 0) && (
        <div className="card">
          <h3>What goes wrong</h3>
          {recurring.length > 0 && <div className="list" style={{ marginBottom: 8 }}>{recurring.map((i) => (
            <div key={i.id} className="item"><span className="grow small">{i.label}</span><span className={'chip ' + (i.recent ? 'warn' : '')}>{i.sessions} of {i.of} sessions</span></div>
          ))}</div>}
          {oneOff.length > 0 && <div className="xs muted" style={{ marginBottom: 8 }}>Seen once: {oneOff.map((i) => i.label.toLowerCase()).join(', ')}</div>}
          {issueInfo.notes.slice(0, 3).map((n, i) => <div key={i} className="xs muted" style={{ marginTop: 4 }}>{fmtDate(n.date)}: {n.text}</div>)}
          {recurring.length === 0 && issueInfo.issues.length === 0 && <div className="xs faint" style={{ marginTop: 6 }}>No known issues found in notes yet.</div>}
        </div>
      )}
      {hist.length > 0 && (
        <section className="section">
          <div className="section-title row between"><span>Sessions</span>{progressedPct != null && <span className="note">{progressedPct}% progressed</span>}</div>
          <div className="list">
            {[...hist].reverse().map((h) => {
              const w = working(sets.filter((s) => s.sessionId === h.sessionId));
              return (
                <Link key={h.sessionId} to={`/session/${h.sessionId}/summary`} className="item">
                  <div className="grow">
                    <div className="small">{fmtDate(h.date, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                    <div className="xs muted num">{w.map((s) => `${s.side ? s.side + ' ' : ''}${ex.type === 'weight' ? fmtW(s.weightKg, u, false) + '×' : s.weightKg ? '+' + fmtW(s.weightKg, u, false) + '×' : ''}${ex.type === 'hold' ? s.seconds + 's' : s.reps}${s.effort == null ? '' : s.effort < 0 ? 'F' : ''}${s.form === 1 ? '↓' : s.form === 3 ? '✓' : ''}`).join('  ')}</div>
                  </div>
                  <span className={'chip ' + statusChip(h.status)}>{STATUS_LABEL[h.status]}{h.viaForm ? ' (form)' : ''}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      {(ex.img?.length || ex.how?.length) ? (
        <div className="card">
          <button className="row between" style={{ width: '100%' }} onClick={() => setShowHow(!showHow)}><h3 style={{ margin: 0 }}>How to</h3><span className="faint">{showHow ? '−' : '+'}</span></button>
          {showHow && <>
            {navigator.onLine && ex.img?.length ? <div className="row" style={{ gap: 8, margin: '12px 0' }}>{ex.img.map((i) => <img key={i} src={IMG_BASE + i} alt="" style={{ width: '50%', borderRadius: 10, filter: 'grayscale(.3) brightness(.9)' }} loading="lazy" />)}</div> : null}
            <ol className="small muted" style={{ paddingLeft: 18 }}>{ex.how?.map((h, i) => <li key={i} style={{ marginBottom: 6 }}>{h}</li>)}</ol>
          </>}
        </div>
      ) : null}
      <Menu open={menu} onClose={() => setMenu(false)} items={[
        { label: 'Edit exercise', onClick: () => setEditing(true) },
        { label: ex.calisthenics ? 'Remove from Calisthenics' : 'Add to Calisthenics', onClick: () => patch('exercises', ex.id, { calisthenics: ex.calisthenics ? 0 : 1 }) },
        ...(ex.type !== 'weight' ? [{ label: 'Set a goal', onClick: () => setGoal(true) }] : []),
        { label: ex.archived ? 'Show in exercise lists' : 'Hide from exercise lists', onClick: () => { patch('exercises', ex.id, { archived: ex.archived ? 0 : 1 }); toast(ex.archived ? 'Shown' : 'Hidden'); } },
      ]} />
      <Sheet open={editing} onClose={() => setEditing(false)} title="Edit exercise">
        <ExerciseForm existing={ex} onDone={() => setEditing(false)} />
      </Sheet>
      <GoalSheet ex={ex} open={goal} onClose={() => setGoal(false)} />
    </div>
  );
}
