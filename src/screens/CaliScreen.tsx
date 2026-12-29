import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExercisePicker } from '../components/ExercisePicker';
import { Empty, Sheet, toast, TopBar, ScreenSkeleton } from '../components/ui';
import { db, patch, save, type Effort, type Exercise, type Goal, type Session, type SessionExercise, type Unit, type WSet } from '../lib/db';
import { isTrueCalisthenics } from '../lib/library';
import { dayKey } from '../lib/periods';
import { bySession, working } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { computePRs, fmtDate, prsHitBy } from '../lib/stats';
import { fmtW, toKg } from '../lib/units';
import { GoalSheet } from './ExerciseScreens';

const MAIN_FOUR = ['Pull-Up', 'Dip', 'Push-Up', 'Muscle-Up'];
const PINNED = ['Pull-Up', 'Dip', 'Push-Up', 'Muscle-Up', 'Neutral-Grip Pull-Up', 'Chin-Up', 'Diamond Push-Up'];
const EFFORTS: { v: Effort; l: string }[] = [{ v: 2, l: '2' }, { v: 1, l: '1' }, { v: 0, l: '0' }, { v: -1, l: 'F' }];

export async function caliData() {
  const exs = (await db.exercises.toArray()).filter((e) => !e.deleted);
  const goals = (await db.goals.toArray()).filter((g) => !g.deleted);
  const out: { ex: Exercise; sets: WSet[]; goals: Goal[] }[] = [];
  for (const ex of exs) {
    if (!isTrueCalisthenics(ex)) continue;
    const sets = (await db.sets.where('exerciseId').equals(ex.id).toArray()).filter((s) => !s.deleted && s.done);
    const g = goals.filter((x) => x.exerciseId === ex.id);
    if (sets.length || g.length || ex.calisthenics === 1 || PINNED.includes(ex.name)) out.push({ ex, sets, goals: g });
  }
  return out.sort((a, b) => {
    const am = MAIN_FOUR.indexOf(a.ex.name);
    const bm = MAIN_FOUR.indexOf(b.ex.name);
    if (am !== -1 || bm !== -1) return (am === -1 ? 99 : am) - (bm === -1 ? 99 : bm);
    return Math.max(0, ...b.sets.map((s) => s.date)) - Math.max(0, ...a.sets.map((s) => s.date)) || PINNED.indexOf(a.ex.name) - PINNED.indexOf(b.ex.name);
  });
}

async function quickLogCaliSet(ex: Exercise, unit: Unit, vals: { reps: number | null; seconds: number | null; weightKg: number | null; effort: Effort }) {
  const now = Date.now();
  const today = dayKey(now);
  const allSessions = (await db.sessions.toArray()).filter((s) => !s.deleted && s.endedAt != null && s.name === 'Calisthenics' && dayKey(s.startedAt) === today);
  let session = allSessions[0];
  if (!session) {
    session = (await save<Partial<Session>>('sessions', {
      name: 'Calisthenics', templateId: null, startedAt: now, endedAt: now, source: 'live', notes: '',
    })) as Session;
  } else {
    await patch('sessions', session.id, { endedAt: now });
  }
  const sxs = (await db.sx.where('sessionId').equals(session.id).toArray()).filter((x) => !x.deleted);
  let sx = sxs.find((x) => x.exerciseId === ex.id);
  if (!sx) {
    sx = (await save<Partial<SessionExercise>>('sx', {
      sessionId: session.id, exerciseId: ex.id, order: sxs.length, unit, note: '', group: null,
    })) as SessionExercise;
  }
  const existingSets = (await db.sets.where('sxId').equals(sx.id).toArray()).filter((s) => !s.deleted);
  const earlier = (await db.sets.where('exerciseId').equals(ex.id).toArray()).filter((s) => !s.deleted && s.done && s.kind === 'working');
  const rec = (await save<Partial<WSet>>('sets', {
    sxId: sx.id, sessionId: session.id, exerciseId: ex.id, date: now, order: existingSets.length + 1,
    kind: 'working', weightKg: vals.weightKg, reps: vals.reps, seconds: vals.seconds, effort: vals.effort, unit, done: 1,
  })) as WSet;
  const prs = prsHitBy(rec, earlier, ex);
  return prs;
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
  const [logFor, setLogFor] = useState<{ ex: Exercise; sets: WSet[] } | null>(null);
  const [showMore, setShowMore] = useState(false);
  if (!data) return <ScreenSkeleton />;
  const main = data.filter((d) => MAIN_FOUR.includes(d.ex.name));
  const more = data.filter((d) => !MAIN_FOUR.includes(d.ex.name));

  const renderRow = ({ ex, sets, goals }: { ex: Exercise; sets: WSet[]; goals: Goal[] }) => {
    const pr = computePRs(sets, ex);
    const hold = ex.type === 'hold';
    const series = bySession(sets).map((g) => {
      const w = working(g.sets);
      return hold ? Math.max(...w.map((s) => s.seconds ?? 0)) : Math.max(0, ...w.filter((s) => (s.weightKg ?? 0) <= 0).map((s) => s.reps ?? 0));
    }).filter((v) => v > 0).slice(-12);
    const last = Math.max(0, ...sets.map((s) => s.date));
    return (
      <div key={ex.id} className="item" style={{ display: 'block', paddingTop: 14, paddingBottom: 14 }}>
        <div className="row" style={{ gap: 10 }}>
          <Link to={`/exercise/${ex.id}`} className="row grow" style={{ minWidth: 0 }}>
            <div className="grow">
              <div className="ellipsis t">{ex.name}</div>
              <div className="xs muted" style={{ marginTop: 2 }}>
                {pr.heaviest ? `Most added +${fmtW(pr.heaviest.weightKg, st.unit)}` : last ? `Last ${fmtDate(last)}` : 'Tap Log to record a set'}
              </div>
            </div>
            <Spark values={series} />
            <div style={{ textAlign: 'right', minWidth: 48 }}>
              <div className="mid" style={{ fontSize: 22 }}>{hold ? (pr.longestHold?.seconds ?? '—') : (pr.maxReps?.reps ?? '—')}</div>
              <div className="xs faint">{hold ? 'sec' : 'reps'}</div>
            </div>
          </Link>
          <button className={'btn sm' + (sets.length === 0 ? ' primary' : '')} onClick={() => setLogFor({ ex, sets })}>Log</button>
        </div>
        {goals.map((g) => {
          const p = goalProgress(g, sets, ex);
          return (
            <button key={g.id} onClick={() => setGoalFor(ex)} style={{ display: 'block', width: '100%', marginTop: 10, textAlign: 'left' }}>
              <div className="row between xs muted"><span>Goal</span><span className="num">{g.metric === 'added' ? `+${fmtW(p.cur, 'kg', false)} of +${g.target} kg` : `${p.cur} of ${g.target}${g.metric === 'hold' ? ' s' : ' reps'}`}</span></div>
              <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${p.pct}%` }} /></div>
            </button>
          );
        })}
        {goals.length === 0 && (
          <button className="xs ember" style={{ marginTop: 8 }} onClick={() => setGoalFor(ex)}>+ Set goal</button>
        )}
      </div>
    );
  };

  return (
    <div className="main">
      <TopBar title="Calisthenics" sub="Bodyweight & weighted calisthenics PRs" right={<button className="btn sm primary" onClick={() => setPicker(true)}>Add</button>} />
      {main.length > 0 ? (
        <section className="section" style={{ marginTop: 6 }}>
          <div className="section-title"><span>Core movements</span><span className="note">Main 4</span></div>
          <div className="list">{main.map(renderRow)}</div>
        </section>
      ) : (
        <Empty title="No calisthenics exercises yet">Tap Add to pick Pull-Up, Dip, Push-Up, or Muscle-Up.</Empty>
      )}
      {more.length > 0 && (
        <section className="section">
          <div className="section-title">
            <span>More calisthenics ({more.length})</span>
            <button onClick={() => setShowMore(!showMore)}>{showMore ? 'Hide' : 'Show'}</button>
          </div>
          {showMore && <div className="list">{more.map(renderRow)}</div>}
        </section>
      )}
      <ExercisePicker open={picker} calisthenicsOnly onClose={() => setPicker(false)} onPick={async (ids) => {
        for (const id of ids) await patch('exercises', id, { calisthenics: 1 });
        toast(`Added ${ids.length} exercise${ids.length === 1 ? '' : 's'} to Calisthenics`);
      }} />
      {goalFor && <GoalSheet ex={goalFor} open onClose={() => setGoalFor(null)} />}
      {logFor && <QuickLogSheet ex={logFor.ex} sets={logFor.sets} unit={st.unit} onClose={() => setLogFor(null)} />}
    </div>
  );
}

function QuickLogSheet({ ex, sets, unit, onClose }: { ex: Exercise; sets: WSet[]; unit: Unit; onClose: () => void }) {
  const hold = ex.type === 'hold';
  const pr = computePRs(sets, ex);
  const [main, setMain] = useState('');
  const [added, setAdded] = useState('');
  const [effort, setEffort] = useState<Effort>(null);
  const [saving, setSaving] = useState(false);

  const val = parseFloat(main.replace(',', '.'));
  const valid = !isNaN(val) && val > 0;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    const w = parseFloat(added.replace(',', '.'));
    const weightKg = !isNaN(w) && w > 0 ? toKg(w, unit) : null;
    const prs = await quickLogCaliSet(ex, unit, {
      reps: hold ? null : val,
      seconds: hold ? val : null,
      weightKg,
      effort,
    });
    setSaving(false);
    toast(prs.length ? `New PR · ${prs.join(', ')}` : `Logged ${val}${hold ? 's' : ' reps'}`);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={`Log ${ex.name}`}>
      <p className="xs muted" style={{ marginTop: 0, marginBottom: 14 }}>
        {hold
          ? (pr.longestHold ? `Current PR: ${pr.longestHold.seconds}s` : 'Record your first timed hold.')
          : (pr.maxReps ? `Current PR: ${pr.maxReps.reps} reps` : 'Record your first set.')}
      </p>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="field">
          <label>{hold ? 'Seconds' : 'Reps'}</label>
          <input className="input num" inputMode="decimal" placeholder={hold ? 'e.g. 45' : 'e.g. 15'} value={main} onChange={(e) => setMain(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Added weight ({unit})</label>
          <input className="input num" inputMode="decimal" placeholder="0" value={added} onChange={(e) => setAdded(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Effort (RIR)</label>
        <div className="effort" style={{ width: 160 }}>
          {EFFORTS.map((o) => (
            <button key={o.l} type="button" className={(effort === o.v ? 'on' : '') + (o.v === -1 ? ' f' : '')} onClick={() => setEffort(effort === o.v ? null : o.v)}>{o.l}</button>
          ))}
        </div>
      </div>
      <button className="btn primary block" disabled={!valid || saving} onClick={submit}>{saving ? 'Saving…' : 'Save set'}</button>
    </Sheet>
  );
}
