import { useLiveQuery } from 'dexie-react-hooks';
import { memo, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExercisePicker } from '../components/ExercisePicker';
import { PlateCalc } from '../components/PlateCalc';
import { primeAudio, startRest, stopRest } from '../components/RestTimer';
import { nextTarget, warmupPlan } from '../lib/coach';
import { ConfirmSheet, Icon, Menu, Sheet, toast, TopBar, ScreenSkeleton } from '../components/ui';
import { db, patch, remove, type Effort, type Exercise, type SessionExercise, type Side, type Unit, type WSet } from '../lib/db';
import { FORM_ISSUES, FORM_LABEL, type Form } from '../lib/form';
import { bySetOrder, isUnilateral, SIDE_LABEL } from '../lib/unilateral';
import { compareSet, working } from '../lib/progression';
import { useSettings } from '../lib/settings';
import { prsHitBy } from '../lib/stats';
import { fmtW, fromKg, inputVal, toKg } from '../lib/units';
import { addExercise, addSet, deleteSession, finishSession, lastSets, addWarmups, moveExercise, replaceExercise, sessionToTemplate, setSessionDate, setUnilateral, toggleSuperset } from '../lib/workout';

export const dateInput = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Elapsed({ from }: { from: number }) {
  const [, f] = useState(0);
  useEffect(() => { const t = setInterval(() => f((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.floor((Date.now() - from) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return <span className="num">{h ? `${h}:${String(m).padStart(2, '0')}` : m}:{String(s % 60).padStart(2, '0')}</span>;
}

/** Keep the screen on during a live workout (Screen Wake Lock API; silently does nothing where unsupported). */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: any = null;
    let stopped = false;
    const get = async () => {
      if (document.visibilityState !== 'visible' || stopped) return;
      try { lock = await (navigator as any).wakeLock.request('screen'); } catch { /* battery saver or denied */ }
    };
    void get();
    document.addEventListener('visibilitychange', get);
    return () => { stopped = true; document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}); };
  }, [on]);
}

export default function SessionScreen() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const sxs = useLiveQuery(async () => (await db.sx.where('sessionId').equals(id).toArray()).filter((x) => !x.deleted).sort((a, b) => a.order - b.order), [id]);
  const sets = useLiveQuery(async () => (await db.sets.where('sessionId').equals(id).toArray()).filter((s) => !s.deleted), [id]);
  const settings = useSettings();
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirmKind, setConfirmKind] = useState<null | 'emptyFinish' | 'delete'>(null);
  const [rirHelp, setRirHelp] = useState(false);
  const [edit, setEdit] = useState<null | 'name' | 'date' | 'notes'>(null);
  const [val, setVal] = useState('');
  const isLive = session != null && !session.deleted && session.endedAt == null;
  useWakeLock(isLive && settings.keepAwake);

  if (session === undefined || !sxs || !sets) return <ScreenSkeleton />;
  if (!session || session.deleted) return <div className="main"><TopBar title="Workout" back /><div className="empty">This workout was deleted.</div></div>;
  const live = session.endedAt == null;
  const doneSets = sets.filter((s) => s.done);
  const doneCount = doneSets.length;
  const totalVolumeKg = doneSets.filter((s) => s.kind !== 'warmup').reduce((a, s) => a + (s.weightKg ?? 0) * (s.reps ?? 0), 0);

  const finish = async () => {
    if (doneCount === 0) { setConfirmKind('emptyFinish'); return; }
    await finishSession(id);
    stopRest();
    nav(`/session/${id}/summary`, { replace: true });
  };
  const add = async (ids: string[]) => { for (const e of ids) await addExercise(id, e); };
  const openEdit = (k: 'name' | 'date' | 'notes') => {
    setVal(k === 'name' ? session.name : k === 'date' ? dateInput(session.startedAt) : session.notes ?? '');
    setEdit(k);
  };
  const saveEdit = async () => {
    if (edit === 'name' && val.trim()) await patch('sessions', id, { name: val.trim() });
    if (edit === 'notes') await patch('sessions', id, { notes: val });
    if (edit === 'date' && val) await setSessionDate(id, new Date(val).getTime());
    setEdit(null);
  };

  return (
    <div className="main">
      <TopBar
        back
        title={session.name}
        sub={live ? <>In progress · <Elapsed from={session.startedAt} /></> : new Date(session.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + (session.source === 'import' ? ', imported' : session.source === 'backfill' ? ', added later' : '')}
        right={<>
          <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Workout options"><Icon name="more" /></button>
          {live ? <button className="btn primary sm" onClick={finish}>Finish</button> : <Link className="btn sm" to={`/session/${id}/summary`}>Summary</Link>}
        </>}
      />
      {session.notes ? <div className="card quiet small muted" onClick={() => openEdit('notes')}>{session.notes}</div> : null}
      {sxs.length > 0 && (
        <div className="session-stats">
          <span><strong>{doneCount}</strong> {doneCount === 1 ? 'set' : 'sets'} done</span>
          <span>·</span>
          <span><strong>{Math.round(fromKg(totalVolumeKg, settings.unit)).toLocaleString()}</strong> {settings.unit} volume</span>
          <span>·</span>
          <span><strong>{sxs.length}</strong> {sxs.length === 1 ? 'exercise' : 'exercises'}</span>
        </div>
      )}
      {sxs.map((x, i) => (
        <ExerciseBlock key={x.id} x={x} sets={sets.filter((s) => s.sxId === x.id)} startedAt={session.startedAt} live={live}
          isFirst={i === 0} isLast={i === sxs.length - 1} onHelpRir={() => setRirHelp(true)}
          groupPos={x.group ? (sxs[i - 1]?.group === x.group ? 'mid' : 'start') : null} />
      ))}
      {sxs.length === 0 && <div className="empty"><div className="t">No exercises yet</div>Add exercises to start logging.</div>}
      <button className="btn block" onClick={() => setPicker(true)} style={{ marginTop: 4 }}><Icon name="plus" size={18} /> Add exercise</button>
      {live && doneCount > 0 && <button className="btn primary block" onClick={finish} style={{ marginTop: 10 }}>Finish workout</button>}
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={add} />
      <Menu open={menu} onClose={() => setMenu(false)} items={[
        { label: 'Rename', onClick: () => openEdit('name') },
        { label: 'Change date and time', onClick: () => openEdit('date') },
        { label: session.notes ? 'Edit workout notes' : 'Add workout notes', onClick: () => openEdit('notes') },
        { label: 'Save as new template', onClick: async () => { await sessionToTemplate(id); toast('Template saved'); } },
        ...(session.templateId ? [{ label: 'Update its template to match', onClick: async () => { const t = await db.templates.get(session.templateId!); if (t) { await sessionToTemplate(id, t); toast('Template updated'); } } }] : []),
        { label: live ? 'Discard workout' : 'Delete workout', danger: true, onClick: () => setConfirmKind('delete') },
      ]} />
      <ConfirmSheet
        open={confirmKind != null}
        onClose={() => setConfirmKind(null)}
        title={confirmKind === 'emptyFinish' ? 'Discard empty workout?' : live ? 'Discard workout?' : 'Delete workout?'}
        message={confirmKind === 'emptyFinish' ? 'No sets have been checked off yet.' : 'This removes the workout and all of its sets.'}
        confirmLabel={live ? 'Discard' : 'Delete'}
        danger
        onConfirm={async () => { await deleteSession(id); stopRest(); nav('/train', { replace: true }); }}
      />
      <Sheet open={rirHelp} onClose={() => setRirHelp(false)} title="Effort (Reps in Reserve)">
        <p className="small muted" style={{ marginTop: 0 }}>Track how close to failure you pushed a set:</p>
        <div className="list">
          <div className="item"><span className="chip">2</span><span className="grow"><span className="t">2 reps left</span><span className="s">Solid working set with 2 reps in the tank</span></span></div>
          <div className="item"><span className="chip">1</span><span className="grow"><span className="t">1 rep left</span><span className="s">Heavy set, one more rep possible</span></span></div>
          <div className="item"><span className="chip">0</span><span className="grow"><span className="t">0 reps left</span><span className="s">Max effort with good form, nothing left</span></span></div>
          <div className="item"><span className="chip down">F</span><span className="grow"><span className="t">Failure</span><span className="s">Pushed until another full rep wasn't possible</span></span></div>
        </div>
      </Sheet>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit === 'name' ? 'Rename' : edit === 'date' ? 'Date and time' : 'Workout notes'}>
        {edit === 'notes' ? <textarea className="input" value={val} onChange={(e) => setVal(e.target.value)} rows={4} autoFocus />
          : <input className="input" type={edit === 'date' ? 'datetime-local' : 'text'} value={val} onChange={(e) => setVal(e.target.value)} autoFocus />}
        <button className="btn primary block" style={{ marginTop: 14 }} onClick={saveEdit}>Save</button>
      </Sheet>
    </div>
  );
}

const ExerciseBlock = memo(function ExerciseBlock({ x, sets, startedAt, live, groupPos, isFirst, isLast, onHelpRir }: {
  x: SessionExercise; sets: WSet[]; startedAt: number; live: boolean; groupPos: 'start' | 'mid' | null; isFirst: boolean; isLast: boolean; onHelpRir: () => void;
}) {
  const ex = useLiveQuery(() => db.exercises.get(x.exerciseId), [x.exerciseId]);
  const prev = useLiveQuery(() => lastSets(x.exerciseId, startedAt), [x.exerciseId, startedAt]);
  const settings = useSettings();
  const [menu, setMenu] = useState(false);
  const [restEdit, setRestEdit] = useState(false);
  const [plates, setPlates] = useState(false);
  const [swap, setSwap] = useState(false);
  const [note, setNote] = useState(x.note ?? '');
  useEffect(() => { setNote(x.note ?? ''); }, [x.note]);
  const sorted = useMemo(() => [...sets].sort(bySetOrder), [sets]);
  // left and right rows of one set share a `pair` id and are shown together
  const groups = useMemo(() => {
    const out: { key: string; rows: WSet[] }[] = [];
    for (const s of sorted) {
      const key = s.pair ?? s.id;
      const g = out.find((o) => o.key === key);
      if (g) g.rows.push(s); else out.push({ key, rows: [s] });
    }
    return out;
  }, [sorted]);
  if (!ex) return null;
  const uni = isUnilateral(ex);
  const prevWorking = prev ? working(prev.sets) : [];
  const prevWarm = prev ? prev.sets.filter((s) => s.kind === 'warmup') : [];
  let wi = 0, wu = 0;
  const rest = x.restSec ?? settings.restSec;
  // cheap: a handful of rows, so computed per render rather than with a hook after the early return
  const target = (() => {
    if (!prev || !live) return null;
    const sides = uni ? (['L', 'R'] as const) : [null];
    const out = sides.map((sd) => {
      const rows = sd ? prev.sets.filter((p) => p.side === sd || !p.side) : prev.sets;
      const t = nextTarget(rows, ex, x.unit);
      return t ? { side: sd, t } : null;
    }).filter(Boolean) as { side: 'L' | 'R' | null; t: NonNullable<ReturnType<typeof nextTarget>> }[];
    return out.length ? out : null;
  })();
  const firstWorkKg = sorted.find((r) => r.kind === 'working' && r.weightKg)?.weightKg ?? null;
  /** Same side last time; falls back to rows logged without a side. */
  const pick = (list: WSet[], idx: number, side: Side | null | undefined) => {
    if (!side) return list.filter((p) => !p.side || p.side === 'L')[idx];
    const own = list.filter((p) => p.side === side);
    return (own.length ? own : list.filter((p) => !p.side))[idx];
  };

  return (
    <div className="ex-card" style={groupPos === 'mid' ? { marginTop: -8, borderTop: '1px dashed var(--hair)', borderTopLeftRadius: 0, borderTopRightRadius: 0 } : undefined}>
      <div className="ex-head">
        <Link to={`/exercise/${ex.id}`} className="name">{ex.name}</Link>
        {uni && <span className="chip ember" title="Left and right are logged separately">L / R</span>}
        {x.group && <span className="group-tag">Superset</span>}
        {ex.type !== 'hold' && ex.type !== 'cardio' || sets.some((s) => s.weightKg) ? (
          <button className="unit-toggle" onClick={() => patch('sx', x.id, { unit: (x.unit === 'kg' ? 'lb' : 'kg') as Unit })} aria-label={`Switch to ${x.unit === 'kg' ? 'lb' : 'kg'}`}>{x.unit}</button>
        ) : null}
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Exercise options"><Icon name="more" /></button>
      </div>
      {target && (
        <div className="target-line" title={target[0].t.why}>
          <span className="lbl">Next</span>
          {target.map(({ side, t }) => (
            <span key={side ?? 'x'} className="num">
              {side && <b className={'side-' + side}>{side}</b>}
              {t.weightKg != null && ex.type !== 'bodyweight' ? `${fmtW(t.weightKg, x.unit, false)} × ` : t.weightKg ? `+${fmtW(t.weightKg, x.unit, false)} × ` : ''}
              {ex.type === 'hold' ? `${t.seconds}s` : t.reps}
            </span>
          ))}
          <span className="why">{target[0].t.why}</span>
        </div>
      )}
      <div className="set-grid set-head">
        <div>Set</div>
        <div>{ex.type === 'cardio' ? (x.unit === 'lb' ? 'mi' : 'km') : ex.type === 'weight' ? x.unit : `+${x.unit}`}</div>
        <div>{ex.type === 'cardio' ? 'min' : ex.type === 'hold' ? 'sec' : 'reps'}</div>
        <button type="button" className="rir-help" onClick={onHelpRir} aria-label="Explain Effort RIR">Effort <span className="rir-dot">?</span></button>
        <div />
      </div>
      {groups.map((g) => {
        const first = g.rows[0];
        let label: string, idx = 0, list: WSet[] = [];
        if (first.kind === 'warmup') { label = 'W'; idx = wu++; list = prevWarm; }
        else if (first.kind === 'drop') { label = 'D'; }
        else { label = String(++wi); idx = wi - 1; list = prevWorking; }
        const rows = g.rows.map((s) => (
          <SetRow key={s.id} s={s} ex={ex} unit={x.unit} label={label} side={s.side} mate={g.rows.find((o) => o.id !== s.id)}
            prev={first.kind === 'drop' ? undefined : pick(list, idx, s.side)} rest={settings.restOn ? rest : 0} live={live} />
        ));
        return g.rows.length > 1 || first.side ? <div key={g.key} className="uni-set">{rows}</div> : rows;
      })}
      <div className="row" style={{ marginTop: 6 }}>
        <button className="btn sm ghost" onClick={() => addSet(x)}><Icon name="plus" size={16} /> Set</button>
        <span className="grow" />
        {settings.restOn && <button className="xs faint row" style={{ gap: 4 }} onClick={() => setRestEdit(true)}><Icon name="timer" size={14} />{Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}</button>}
      </div>
      <textarea className="ex-note" placeholder="Note for this exercise" value={note} rows={1}
        onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (x.note ?? '') && patch('sx', x.id, { note })} />
      <Menu open={menu} onClose={() => setMenu(false)} items={[
        { label: uni ? 'Log as one side (not left/right)' : 'Track left and right separately', onClick: () => setUnilateral(x, !uni) },
        ...(ex.type === 'weight' && firstWorkKg ? [{ label: 'Add warm-up ramp', hint: 'auto', onClick: async () => {
          const plan = warmupPlan(firstWorkKg, ex, x.unit);
          if (!plan.length) { toast('Working weight is too light for a ramp'); return; }
          await addWarmups(x, plan);
        } }] : []),
        { label: 'Add warm-up set', onClick: () => addSet(x, 'warmup') },
        { label: 'Add drop set', onClick: () => addSet(x, 'drop') },
        ...(!isLast || x.group ? [{ label: x.group ? 'Remove superset' : 'Superset with next exercise', onClick: async () => { if ((await toggleSuperset(x)) === false) toast('Add another exercise below first'); } }] : []),
        ...(ex.type === 'weight' ? [{ label: 'Plate calculator', onClick: () => setPlates(true) }] : []),
        { label: 'Rest timer for this exercise', hint: `${rest}s`, onClick: () => setRestEdit(true) },
        ...(!isFirst ? [{ label: 'Move up', onClick: () => moveExercise(x, -1) }] : []),
        ...(!isLast ? [{ label: 'Move down', onClick: () => moveExercise(x, 1) }] : []),
        { label: 'Replace exercise', onClick: () => { if (sets.some((s) => s.done)) toast('Untick or delete logged sets first'); else setSwap(true); } },
        { label: 'Remove exercise', danger: true, onClick: async () => { for (const s of sets) await remove('sets', s.id); await remove('sx', x.id); } },
      ]} />
      <ExercisePicker open={swap} multi={false} onClose={() => setSwap(false)} onPick={async ([id]) => { if (id && id !== x.exerciseId) await replaceExercise(x, id); }} />
      <PlateCalc open={plates} onClose={() => setPlates(false)} unit={x.unit}
        initial={(() => { const w = sorted.find((r) => r.kind === 'working' && r.weightKg)?.weightKg; return w ? fromKg(w, x.unit) : null; })()} />
      <Sheet open={restEdit} onClose={() => setRestEdit(false)} title={`Rest after ${ex.name}`}>
        <div className="chips">
          {[30, 45, 60, 90, 120, 150, 180, 240, 300].map((sec) => (
            <button key={sec} className={'chip' + (sec === rest ? ' on' : '')} style={{ height: 38, padding: '0 14px', fontSize: 14 }}
              onClick={() => { patch('sx', x.id, { restSec: sec }); setRestEdit(false); }}>
              {sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`}
            </button>
          ))}
        </div>
        <p className="xs muted">Default for new exercises is set in Settings.</p>
      </Sheet>
    </div>
  );
});

const EFFORTS: { v: Effort; l: string }[] = [{ v: 2, l: '2' }, { v: 1, l: '1' }, { v: 0, l: '0' }, { v: -1, l: 'F' }];
const effLabel = (e: Effort) => (e == null ? '' : e < 0 ? 'F' : String(e));

function SetRow({ s, ex, unit, label, prev, rest, live, side, mate }: { s: WSet; ex: Exercise; unit: Unit; label: string; prev?: WSet; rest: number; live: boolean; side?: Side | null; mate?: WSet }) {
  const isCardio = ex.type === 'cardio';
  const distDisp = (km: number | null | undefined) => km == null ? '' : String(Math.round((unit === 'lb' ? km / 1.60934 : km) * 100) / 100);
  const [w, setW] = useState(isCardio ? distDisp(s.distanceKm) : inputVal(s.weightKg, unit));
  const [r, setR] = useState(isCardio ? (s.seconds != null ? String(Math.round((s.seconds / 60) * 10) / 10) : '') : ex.type === 'hold' ? String(s.seconds ?? '') : String(s.reps ?? ''));
  const [menu, setMenu] = useState(false);
  const [issues, setIssues] = useState(false);
  useEffect(() => { setW(isCardio ? distDisp(s.distanceKm) : inputVal(s.weightKg, unit)); }, [s.weightKg, s.distanceKm, unit, isCardio]);
  useEffect(() => { setR(isCardio ? (s.seconds != null ? String(Math.round((s.seconds / 60) * 10) / 10) : '') : ex.type === 'hold' ? String(s.seconds ?? '') : String(s.reps ?? '')); }, [s.reps, s.seconds, ex.type, isCardio]);

  const parsed = () => {
    const wn = w.trim() === '' ? null : parseFloat(w.replace(',', '.'));
    const rn = r.trim() === '' ? null : parseFloat(r.replace(',', '.'));
    if (isCardio) {
      return {
        distanceKm: wn == null || isNaN(wn) ? null : unit === 'lb' ? wn * 1.60934 : wn,
        seconds: rn == null || isNaN(rn) ? null : Math.round(rn * 60),
      } as Partial<WSet>;
    }
    return {
      weightKg: wn == null || isNaN(wn) ? null : toKg(wn, unit),
      [ex.type === 'hold' ? 'seconds' : 'reps']: rn == null || isNaN(rn) ? null : rn,
    } as Partial<WSet>;
  };
  const commit = () => {
    const p = parsed();
    const changed = Object.entries(p).some(([k, v]) => (s as any)[k] !== v);
    if (changed) patch('sets', s.id, { ...p, unit });
  };
  const tick = async () => {
    if (s.done) { await patch('sets', s.id, { done: 0 }); return; }
    const p = parsed();
    const main = ex.type === 'hold' || isCardio ? p.seconds : p.reps;
    if (main == null) { toast(isCardio ? 'Enter minutes first' : ex.type === 'hold' ? 'Enter seconds first' : 'Enter reps first'); return; }
    await patch('sets', s.id, { ...p, unit, done: 1 });
    // the other side usually uses the same load: fill it in if it is still empty
    if (mate && !mate.done && mate.weightKg == null && p.weightKg != null) await patch('sets', mate.id, { weightKg: p.weightKg, unit });
    navigator.vibrate?.(15);
    if (live && rest > 0) { primeAudio(); startRest(rest); }
    if (s.kind === 'working') {
      const earlier = (await db.sets.where('exerciseId').equals(ex.id).toArray()).filter((o) => !o.deleted && o.done && o.kind === 'working' && (o.date < s.date || (o.sessionId === s.sessionId && o.order < s.order)));
      const prs = prsHitBy({ ...s, ...p, done: 1 }, earlier, ex);
      if (prs.length) toast(`New PR · ${prs.join(', ')}`);
    }
  };
  const setKind = async (kind: WSet['kind']) => { await patch('sets', s.id, { kind }); if (mate) await patch('sets', mate.id, { kind }); };
  const mark = s.done && s.kind === 'working' && prev ? compareSet(s, prev, ex.type) : null;
  const pv = prev
    ? isCardio
      ? `${prev.distanceKm ? distDisp(prev.distanceKm) + (unit === 'lb' ? ' mi · ' : ' km · ') : ''}${prev.seconds ? Math.round(prev.seconds / 60) + ' min' : ''}`
      : `${ex.type === 'weight' ? fmtW(prev.weightKg, unit, false) + ' × ' : prev.weightKg ? '+' + fmtW(prev.weightKg, unit, false) + ' × ' : ''}${ex.type === 'hold' ? prev.seconds + 's' : prev.reps}${prev.effort != null ? ' · ' + effLabel(prev.effort) : ''}`
    : null;

  return (
    <div className={'set-row' + (s.done ? ' done' : '')}>
      <div className="set-grid">
        <button className={'set-no ' + s.kind} onClick={() => setMenu(true)} aria-label={side ? `Set ${label}, ${SIDE_LABEL[side]}` : 'Set options'}>
          <span>{label}</span>{side && <i className={'side side-' + side}>{side}</i>}
        </button>
        <input className="set-in" aria-label={ex.type === 'weight' ? 'Weight' : 'Added weight'} inputMode="decimal" value={w} placeholder={ex.type === 'weight' ? '0' : '–'} onChange={(e) => setW(e.target.value)} onBlur={commit} onFocus={(e) => e.target.select()} />
        <input className="set-in" aria-label="Reps" inputMode="decimal" value={r} placeholder="0" onChange={(e) => setR(e.target.value)} onBlur={commit} onFocus={(e) => e.target.select()} />
        <div className="effort">
          {EFFORTS.map((o) => (
            <button key={o.l} className={(s.effort === o.v ? 'on' : '') + (o.v === -1 ? ' f' : '')} onClick={() => patch('sets', s.id, { effort: s.effort === o.v ? null : o.v })} aria-pressed={s.effort === o.v} aria-label={o.v === -1 ? 'Effort: failure' : `Effort: ${o.v} reps left`}>{o.l}</button>
          ))}
        </div>
        <button className={'tick' + (s.done ? ' on' : '')} onClick={tick} aria-label="Log set"><Icon name="check" /></button>
        {(pv || !side) && <div />}
        {(pv || !side) && (
          <div className="prev">
            {pv ? <span>Last {pv}</span> : <span>&nbsp;</span>}
            {mark != null && <span className={'mark ' + (mark > 0 ? 'up' : mark < 0 ? 'down' : 'faint')}>{mark > 0 ? '▲' : mark < 0 ? '▼' : '='}</span>}
          </div>
        )}
      </div>
      {s.kind === 'working' && (
        <div className="form-line">
          <span className="lbl">Form</span>
          {([1, 2, 3] as Form[]).map((f) => (
            <button key={f} className={'fm f' + f + (s.form === f ? ' on' : '')} onClick={() => patch('sets', s.id, { form: s.form === f ? null : f })}>{FORM_LABEL[f]}</button>
          ))}
          <button className={'fm iss' + (s.issues?.length ? ' on' : '')} onClick={() => setIssues(true)}>{s.issues?.length ? `${s.issues.length} issue${s.issues.length > 1 ? 's' : ''}` : '+ Issue'}</button>
        </div>
      )}
      <Sheet open={issues} onClose={() => setIssues(false)} title="What went wrong?">
        <div className="chips">
          {FORM_ISSUES.map((i) => {
            const on = s.issues?.includes(i.id);
            return <button key={i.id} className={'chip' + (on ? ' on' : '')} onClick={() => patch('sets', s.id, { issues: on ? (s.issues ?? []).filter((x) => x !== i.id) : [...(s.issues ?? []), i.id] })}>{i.label}</button>;
          })}
        </div>
        <p className="xs muted">Tag it here or write it in the exercise note. Both feed the recurring issues list.</p>
      </Sheet>
      <Menu open={menu} onClose={() => setMenu(false)} items={[
        { label: 'Working set', hint: s.kind === 'working' ? '✓' : '', onClick: () => setKind('working') },
        { label: 'Warm-up set', hint: s.kind === 'warmup' ? '✓' : '', onClick: () => setKind('warmup') },
        { label: 'Drop set', hint: s.kind === 'drop' ? '✓' : '', onClick: () => setKind('drop') },
        { label: mate ? `Delete ${side === 'R' ? 'right' : 'left'} side only` : 'Delete set', danger: true, onClick: () => remove('sets', s.id) },
        ...(mate ? [{ label: 'Delete both sides', danger: true, onClick: async () => { await remove('sets', s.id); await remove('sets', mate.id); } }] : []),
      ]} />
    </div>
  );
}
