import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Seg, toast, TopBar } from '../components/ui';
import type { Unit } from '../lib/db';
import { aiMatchExercises, distinctExercises, download, FIELD_LABEL, guessMapping, matchExercises, parseSheetText, preview, readSheet, runImport, type Field, type ImportPlan, type Match, type Sheet } from '../lib/importer';
import { fmtDate } from '../lib/stats';

export default function ImportScreen() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Field[]>([]);
  const [unit, setUnit] = useState<Unit>('kg');
  const [step, setStep] = useState<'file' | 'columns' | 'names' | 'done'>('file');
  const [matches, setMatches] = useState<Match[]>([]);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiMatching, setAiMatching] = useState(false);

  const plan: ImportPlan | null = sheet ? { sheet, map, unit, matches } : null;
  const pv = plan ? preview(plan) : null;

  const loadParsed = (s: Sheet) => {
    if (!s.headers.length || !s.rows.length) { toast('No rows found in that sheet'); return; }
    const g = guessMapping(s.headers);
    setSheet(s); setMap(g.map); setUnit(g.unit); setStep('columns');
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    try { loadParsed(await readSheet(f)); } catch (e: any) { toast('Could not read that file: ' + e.message); }
  };
  const onPaste = () => {
    try { loadParsed(parseSheetText(pasted)); } catch (e: any) { toast('Could not parse pasted rows: ' + e.message); }
  };
  const downloadSample = () => {
    download(
      new Blob(['Date,Workout,Exercise,Set,Weight,Reps,RPE,Notes\n2025-11-01,Push,Barbell Bench Press - Medium Grip,1,80,8,8,\n2025-11-01,Push,Push-Up,1,0,20,9,\n'], { type: 'text/csv;charset=utf-8' }),
      'JIIM-import-template.csv',
    );
  };
  const toNames = async () => {
    const { names, muscles } = distinctExercises(plan!);
    setMatches(await matchExercises(names, muscles));
    setStep('names');
  };
  const retryAiMatch = async () => {
    setAiMatching(true);
    try {
      setMatches(await aiMatchExercises(matches));
      toast('Smart matched with AI');
    } catch (e: any) {
      toast(e?.message ?? 'AI match failed');
    }
    setAiMatching(false);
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
        <>
          <div className="card">
            <p className="small muted" style={{ marginTop: 0 }}>Import 30 days, last year, or your entire history from a CSV or Excel (`.xlsx`) file with one row per set. Expected columns (names can differ): Date, Workout, Muscle group, Exercise, Set number, Weight, Reps, RPE, Notes. You can undo the whole import later in Settings.</p>
            <p className="small muted">From Google Sheets: File → Download → CSV or Microsoft Excel.</p>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn primary grow" onClick={() => fileRef.current?.click()}>Choose CSV / Excel</button>
              <button className="btn" onClick={downloadSample}>Sample CSV</button>
            </div>
          </div>
          <div className="card">
            <h3>Or paste rows directly</h3>
            <p className="xs muted" style={{ marginTop: 0 }}>Copy rows (with header row) from Google Sheets, Excel, or Notes and paste below:</p>
            <textarea className="input" rows={5} placeholder={'Date\tWorkout\tExercise\tWeight\tReps\n2025-11-01\tPush\tBench Press\t80\t8'} value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button className="btn block" style={{ marginTop: 12 }} disabled={!pasted.trim()} onClick={onPaste}>Parse pasted rows</button>
          </div>
        </>
      )}
      {step === 'columns' && sheet && pv && (
        <>
          <div className="card">
            <div className="row between" style={{ marginBottom: 12 }}><div><div>Weights in this file are</div><div className="xs muted">They are converted and stored in kg</div></div>
              <Seg value={unit} onChange={setUnit} options={[{ v: 'kg', l: 'kg' }, { v: 'lb', l: 'lb' }]} /></div>
            {sheet.headers.map((h, i) => (
              <div key={i} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--hair)' }}>
                <div className="grow"><div className="small">{h || `Column ${i + 1}`}</div><div className="xs faint ellipsis">{sheet.rows.slice(0, 3).map((r) => r[i]).filter(Boolean).join(' · ')}</div></div>
                <select className="input" style={{ width: 150, height: 38 }} value={map[i]} onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as Field) : m)))}>
                  {(Object.keys(FIELD_LABEL) as Field[]).map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Preview</h3>
            <div className="stat-row">
              <div><div className="v">{pv.sessions}</div><div className="l">Workouts</div></div>
              <div><div className="v">{pv.sets}</div><div className="l">Sets</div></div>
              <div><div className="v">{pv.exercises}</div><div className="l">Exercises</div></div>
            </div>
            {pv.first && <div className="small muted" style={{ marginTop: 10 }}>{fmtDate(pv.first, { day: 'numeric', month: 'short', year: 'numeric' })} to {fmtDate(pv.last!, { day: 'numeric', month: 'short', year: 'numeric' })}</div>}
            {pv.errors.length > 0 && <div className="small warn" style={{ marginTop: 10 }}>{pv.errors.length} rows will be skipped:<br />{pv.errors.slice(0, 5).join('; ')}{pv.errors.length > 5 ? '…' : ''}</div>}
          </div>
          <button className="btn primary block" disabled={!pv.sets || !map.includes('date') || !map.includes('exercise')} onClick={toNames}>Next: match exercise names</button>
        </>
      )}
      {step === 'names' && (
        <>
          <div className="row between" style={{ marginBottom: 10, gap: 8 }}>
            <p className="small muted" style={{ margin: 0 }}>Matched names join your history &amp; PRs. AI maps close variations and cleans up distinct movements.</p>
            {matches.some((m) => !m.exerciseId) && (
              <button className="btn sm" disabled={aiMatching} onClick={retryAiMatch}>{aiMatching ? 'Matching…' : 'AI match'}</button>
            )}
          </div>
          <div className="list">
            {matches.map((m, i) => (
              <div key={m.name} className="item" style={{ flexWrap: 'wrap' }}>
                <div className="grow" style={{ minWidth: 140 }}>
                  <div className="small">{m.name}</div>
                  <div className="xs faint">{m.createMeta ? `New: ${m.createMeta.cleanName} · ${m.createMeta.primary}` : m.muscle}</div>
                </div>
                <select className="input" style={{ width: 210, height: 38, borderColor: m.exerciseId ? undefined : 'var(--warn)' }} value={m.exerciseId ?? ''}
                  onChange={(e) => setMatches(matches.map((x, j) => (j === i ? { ...x, exerciseId: e.target.value || null } : x)))}>
                  <option value="">Create “{m.createMeta?.cleanName ?? m.name}”</option>
                  {m.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ))}
          </div>
          <button className="btn primary block" disabled={busy || aiMatching} onClick={go}>{busy ? 'Importing…' : `Import ${pv?.sets} sets`}</button>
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
