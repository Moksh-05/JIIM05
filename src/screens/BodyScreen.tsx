import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountRow } from './SettingsScreen';
import { TrendChart } from '../components/charts';
import { Icon, plural, Seg, Sheet, toast, TopBar, ScreenSkeleton } from '../components/ui';
import { callAI, photoToBase64 } from '../lib/ai';
import { db, remove, save, type Metric, type Unit } from '../lib/db';
import { useSettings } from '../lib/settings';
import { DAY, fmtDate, trend } from '../lib/stats';
import { fmtNum, fmtW, fromKg, toKg } from '../lib/units';
import { dateInput } from './SessionScreen';

const FIELDS: { k: keyof Metric; l: string; u: string }[] = [
  { k: 'weightKg', l: 'Body weight', u: 'kg' },
  { k: 'bodyFatPct', l: 'Body fat', u: '%' },
  { k: 'muscleKg', l: 'Muscle mass', u: 'kg' },
  { k: 'waistCm', l: 'Waist', u: 'cm' },
  { k: 'neckCm', l: 'Neck', u: 'cm' },
  { k: 'hipsCm', l: 'Hips', u: 'cm' },
  { k: 'heightCm', l: 'Height', u: 'cm' },
];

type Conf = Record<string, 'high' | 'medium' | 'low'>;

export default function BodyScreen() {
  const st = useSettings();
  const metrics = useLiveQuery(async () => (await db.metrics.orderBy('date').toArray()).filter((m) => !m.deleted), []);
  const [field, setField] = useState<keyof Metric>('weightKg');
  const [form, setForm] = useState<Partial<Metric> | null>(null);
  const [conf, setConf] = useState<Conf>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  if (!metrics) return <ScreenSkeleton />;

  const u = st.unit;
  const isKg = (k: keyof Metric) => k === 'weightKg' || k === 'muscleKg';
  const show = (k: keyof Metric, v: number) => (isKg(k) ? fmtNum(fromKg(v, u), 1) : fmtNum(v, 1));
  const unitOf = (k: keyof Metric) => (isKg(k) ? u : FIELDS.find((f) => f.k === k)?.u ?? '');
  const series = metrics.filter((m) => m[field] != null).map((m) => ({ t: m.date, v: Number(show(field, m[field] as number)) }));
  const data = field === 'weightKg' ? trend(series) : series;
  const latest = (k: keyof Metric) => [...metrics].reverse().find((m) => m[k] != null);
  const wk = metrics.filter((m) => m.weightKg != null);
  const lastAvg = data.length ? (data[data.length - 1] as any).avg : null;
  const weekAgo = field === 'weightKg' ? (data as any[]).filter((d) => d.t <= Date.now() - 7 * DAY).pop()?.avg : null;

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const img = await photoToBase64(f);
      setPhoto(img.url);
      const text = await callAI('scan', undefined, { mime: img.mime, base64: img.base64 });
      const res = JSON.parse(text.replace(/^```json|```$/g, '').trim());
      const next: Partial<Metric> = { date: Date.now(), source: 'scan', extra: [] };
      const c: Conf = {};
      for (const fl of res.fields ?? []) {
        if (typeof fl.value !== 'number') continue;
        if (FIELDS.some((x) => x.k === fl.key)) { (next as any)[fl.key] = fl.value; c[fl.key] = fl.confidence; }
        else next.extra!.push({ label: fl.label, value: fl.value, unit: fl.unit ?? '' });
      }
      if (res.date) { const d = new Date(res.date + 'T12:00'); if (!isNaN(d.getTime())) next.date = d.getTime(); }
      setConf(c);
      setForm(next);
    } catch (e: any) {
      toast(e.message ?? 'Could not read the photo');
    }
    setBusy(false);
  };

  return (
    <div className="main">
      <TopBar title="Profile" />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />

      <AccountRow />

      <div className="list" style={{ marginTop: 12 }}>
        <Link to="/friends" className="item"><Icon name="friends" size={21} /><span className="grow">Friends &amp; Challenges</span><Icon name="chev" size={18} /></Link>
        <Link to="/prs" className="item"><Icon name="medal" size={21} /><span className="grow">Personal records</span><Icon name="chev" size={18} /></Link>
        <Link to="/history" className="item"><Icon name="history" size={21} /><span className="grow">Workout history</span><Icon name="chev" size={18} /></Link>
        <Link to="/exercises" className="item"><Icon name="list" size={21} /><span className="grow">Exercise library</span><Icon name="chev" size={18} /></Link>
        <Link to="/settings" className="item"><Icon name="settings" size={21} /><span className="grow">Settings</span><Icon name="chev" size={18} /></Link>
      </div>

      <section className="section">
        <div className="section-title">
          <span>Body</span>
          <span className="row" style={{ gap: 4 }}>
            <button className="icon-btn" onClick={() => fileRef.current?.click()} aria-label="Read a scan printout" disabled={busy}><Icon name="camera" size={21} /></button>
            <button className="btn sm primary" onClick={() => { setConf({}); setPhoto(null); setForm({ date: Date.now(), source: 'manual' }); }}>Log</button>
          </span>
        </div>
        {busy && <div className="banner">Reading the scan printout…</div>}
        {metrics.length === 0 ? (
          <div className="card">
            <div style={{ fontWeight: 680, marginBottom: 5 }}>Track your weight</div>
            <div className="small muted">Weigh in most days and the trend line smooths out the daily noise. The camera reads your gym's body-scan printout and fills the fields in for you.</div>
          </div>
        ) : (
          <>
            <div className="hero">
              <span className="display">{lastAvg != null && field === 'weightKg' ? fmtNum(lastAvg, 1) : latest(field) ? show(field, latest(field)![field] as number) : '—'}</span>
              <span className="unit" style={{ fontSize: 16 }}>{unitOf(field)}</span>
              {weekAgo != null && lastAvg != null && (
                <span className="small" style={{ color: lastAvg - weekAgo === 0 ? 'var(--muted)' : 'var(--text)' }}>
                  {lastAvg - weekAgo > 0 ? '+' : ''}{fmtNum(lastAvg - weekAgo, 1)} this week
                </span>
              )}
            </div>
            <div className="hero-cap">{field === 'weightKg' ? '7-day trend, so one heavy meal does not move it' : FIELDS.find((f) => f.k === field)?.l}</div>
            <TrendChart data={data} height={200} name={FIELDS.find((f) => f.k === field)?.l} trendName="7-day trend" />
            <div className="chips scroll" style={{ margin: '14px -16px 0' }}>
              {FIELDS.map((f) => <button key={f.k} className={'chip' + (field === f.k ? ' on' : '')} onClick={() => setField(f.k)}>{f.l}</button>)}
            </div>
          </>
        )}
      </section>

      {metrics.length > 0 && (
        <section className="section">
          <div className="section-title"><span>Entries</span><span className="note">{wk.length ? plural(wk.length, 'weigh-in') : plural(metrics.length, 'entry', 'entries')}</span></div>
          <div className="list">
            {[...metrics].reverse().slice(0, 60).map((m) => (
              <button key={m.id} className="item" onClick={() => { setConf({}); setPhoto(null); setForm(m); }}>
                <div className="grow">
                  <div className="t">{fmtDate(m.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}{m.source === 'scan' ? <span className="chip ember" style={{ marginLeft: 8, height: 20 }}>scan</span> : null}</div>
                  <div className="s ellipsis">{FIELDS.filter((f) => f.k !== 'weightKg' && m[f.k] != null).map((f) => `${f.l} ${show(f.k, m[f.k] as number)}${unitOf(f.k)}`).join(' · ') || 'Body weight only'}</div>
                </div>
                {m.weightKg != null && <span className="value">{fmtW(m.weightKg, u)}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {form && <MetricForm initial={form} conf={conf} photo={photo} unit={u} onClose={() => setForm(null)} />}
    </div>
  );
}

function MetricForm({ initial, conf, photo, unit, onClose }: { initial: Partial<Metric>; conf: Conf; photo: string | null; unit: Unit; onClose: () => void }) {
  const [wu, setWu] = useState<Unit>(unit);
  const [date, setDate] = useState(dateInput(initial.date ?? Date.now()));
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const f of FIELDS) {
      const v = initial[f.k] as number | null | undefined;
      if (v != null) o[f.k] = f.k === 'weightKg' || f.k === 'muscleKg' ? fmtNum(fromKg(v, unit), 2) : fmtNum(v, 1);
    }
    return o;
  });
  const [extra, setExtra] = useState(initial.extra ?? []);
  const hasAny = FIELDS.some((f) => !isNaN(parseFloat((vals[f.k] ?? '').replace(',', '.')))) || extra.some((x) => !isNaN(x.value));
  const submit = async () => {
    if (!hasAny) { toast('Enter at least one measurement'); return; }
    const rec: Partial<Metric> = { ...initial, date: new Date(date).getTime(), extra, source: initial.source ?? 'manual' };
    for (const f of FIELDS) {
      const n = parseFloat((vals[f.k] ?? '').replace(',', '.'));
      (rec as any)[f.k] = isNaN(n) ? null : f.k === 'weightKg' || f.k === 'muscleKg' ? toKg(n, wu) : n;
    }
    await save('metrics', rec);
    onClose();
  };
  const low = Object.entries(conf).filter(([, c]) => c !== 'high').map(([k]) => k);
  return (
    <Sheet open onClose={onClose} title={initial.source === 'scan' && !initial.id ? 'Check the scan' : initial.id ? 'Edit entry' : 'Log measurements'}>
      {photo && <img src={photo} alt="Scan" style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 12, marginBottom: 12, background: '#000' }} />}
      {initial.source === 'scan' && !initial.id && <p className="small warn" style={{ marginTop: 0 }}>AI-read values. Check every number against the paper before saving{low.length ? '; highlighted ones were hard to read' : ''}.</p>}
      <div className="field"><label>Date</label><input className="input" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="row between" style={{ marginBottom: 10 }}><span className="small muted">Weight unit</span><Seg value={wu} onChange={setWu} options={[{ v: 'kg', l: 'kg' }, { v: 'lb', l: 'lb' }]} /></div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {FIELDS.map((f) => (
          <div key={f.k} className="field" style={{ marginBottom: 4 }}>
            <label>{f.l} ({f.k === 'weightKg' || f.k === 'muscleKg' ? wu : f.u})</label>
            <input className="input" inputMode="decimal" value={vals[f.k] ?? ''} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })}
              style={low.includes(f.k) ? { borderColor: 'var(--warn)' } : undefined} />
          </div>
        ))}
      </div>
      {extra.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div className="small muted" style={{ marginBottom: 6 }}>Other readings</div>
          {extra.map((x, i) => (
            <div key={i} className="row" style={{ marginBottom: 6 }}>
              <span className="grow small">{x.label}</span>
              <input className="input" style={{ width: 100, height: 38 }} inputMode="decimal" value={x.value} onChange={(e) => setExtra(extra.map((y, j) => (j === i ? { ...y, value: parseFloat(e.target.value) || 0 } : y)))} />
              <span className="xs muted" style={{ width: 34 }}>{x.unit}</span>
              <button className="icon-btn" aria-label="Remove measurement" onClick={() => setExtra(extra.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        {initial.id && <button className="btn danger" onClick={async () => { await remove('metrics', initial.id!); onClose(); }}>Delete</button>}
        <button className="btn primary grow" onClick={submit} disabled={!hasAny}>Save</button>
      </div>
    </Sheet>
  );
}
