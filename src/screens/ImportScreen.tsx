import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Seg, toast, TopBar } from '../components/ui';
import type { Unit } from '../lib/db';
import { distinctExercises, FIELD_LABEL, guessMapping, matchExercises, preview, readSheet, runImport, type Field, type ImportPlan, type Match, type Sheet } from '../lib/importer';
import { fmtDate } from '../lib/stats';

export default function ImportScreen() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Field[]>([]);
  const [unit, setUnit] = useState<Unit>('kg');
  const [step, setStep] = useState<'file' | 'columns' | 'names' | 'done'>('file');
  const [matches, setMatches] = useState<Match[]>([]);
  const [busy, setBusy] = useState(false);

  const plan: ImportPlan | null = sheet ? { sheet, map, unit, matches } : null;
  const pv = plan ? preview(plan) : null;

  const onFile = async (f?: File) => {
    if (!f) return;
    try {
      const s = await readSheet(f);
      const g = guessMapping(s.headers);
      setSheet(s); setMap(g.map); setUnit(g.unit); setStep('columns');
    } catch (e: any) { toast('Could not read that file: ' + e.message); }
  };
  const toNames = async () => {
    const { names, muscles } = distinctExercises(plan!);
    setMatches(await matchExercises(names, muscles));
    setStep('names');
  };
  const go = async () => {
    setBusy(true);
    const r = await runImport(plan!);
    setBusy(false);
    toast(`Imported ${r.sessions} workouts, ${r.sets} sets`);
    setStep('done');
  };

  return (
    <div className="main">
      <TopBar back title="Import spreadsheet" sub={step === 'columns' ? 'Step 1 of 2 · columns' : step === 'names' ? 'Step 2 of 2 · exercise names' : undefined} />
      <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
      {step === 'file' && (
        <div className="card">
          <p className="small muted" style={{ marginTop: 0 }}>Pick a CSV or Excel (.xlsx) file with one row per set. Expected columns (names can differ): Date, Workout, Muscle group, Exercise, Set number, Weight, Reps, RPE, Notes. “Warmup” in Notes marks a warm-up set and “Failure” marks effort as Failure. You can undo the whole import later in Settings.</p>
          <p className="small muted">From Google Sheets: File → Download → CSV or Microsoft Excel.</p>
          <button className="btn primary block" onClick={() => fileRef.current?.click()}>Choose file</button>
        </div>
      )}
      {step === 'columns' && sheet && pv && (
        <>
          <div className="card">
            <div className="row between" style={{ marginBottom: 12 }}><div><div>Weights in this file are</div><div className="xs muted">They are converted and stored in kg</div></div>
              <Seg value={unit} onChange={setUnit} options={[{ v: 'kg', l: 'kg' }, { v: 'lb', l: 'lb' }]} /></div>
            {sheet.headers.map((h, i) => (
              <div key={i} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <div className="grow"><div className="small">{h || `Column ${i + 1}`}</div><div className="xs faint ellipsis">{sheet.rows.slice(0, 3).map((r) => r[i]).filter(Boolean).join(' · ')}</div></div>
                <select className="input" style={{ width: 150, height: 38 }} value={map[i]} onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as Field) : m)))}>
                  {(Object.keys(FIELD_LABEL) as Field[]).map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Preview</h3>
            <div className="stats">
              <div className="stat"><div className="mid">{pv.sessions}</div><div className="label">Workouts</div></div>
              <div className="stat"><div className="mid">{pv.sets}</div><div className="label">Sets</div></div>
              <div className="stat"><div className="mid">{pv.exercises}</div><div className="label">Exercises</div></div>
            </div>
            {pv.first && <div className="small muted" style={{ marginTop: 10 }}>{fmtDate(pv.first, { day: 'numeric', month: 'short', year: 'numeric' })} to {fmtDate(pv.last!, { day: 'numeric', month: 'short', year: 'numeric' })}</div>}
            {pv.errors.length > 0 && <div className="small warn" style={{ marginTop: 10 }}>{pv.errors.length} rows will be skipped:<br />{pv.errors.slice(0, 5).join('; ')}{pv.errors.length > 5 ? '…' : ''}</div>}
          </div>
          <button className="btn primary block" disabled={!pv.sets || !map.includes('date') || !map.includes('exercise')} onClick={toNames}>Next: match exercise names</button>
        </>
      )}
      {step === 'names' && (
        <>
          <p className="small muted">Each name in your file is linked to an exercise in the app so history and PRs join up. Unmatched names become new custom exercises.</p>
          <div className="list">
            {matches.map((m, i) => (
              <div key={m.name} className="item" style={{ flexWrap: 'wrap' }}>
                <div className="grow" style={{ minWidth: 140 }}><div className="small">{m.name}</div><div className="xs faint">{m.muscle}</div></div>
                <select className="input" style={{ width: 210, height: 38, borderColor: m.exerciseId ? undefined : 'var(--warn)' }} value={m.exerciseId ?? ''}
                  onChange={(e) => setMatches(matches.map((x, j) => (j === i ? { ...x, exerciseId: e.target.value || null } : x)))}>
                  <option value="">Create “{m.name}”</option>
                  {m.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ))}
          </div>
          <button className="btn primary block" disabled={busy} onClick={go}>{busy ? 'Importing…' : `Import ${pv?.sets} sets`}</button>
        </>
      )}
      {step === 'done' && (
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Import complete</div>
          <div className="small muted" style={{ marginBottom: 12 }}>Your history, charts and PRs now include these workouts.</div>
          <div className="row"><button className="btn primary" onClick={() => nav('/history')}>View history</button><button className="btn" onClick={() => nav('/')}>Dashboard</button></div>
        </div>
      )}
    </div>
  );
}
