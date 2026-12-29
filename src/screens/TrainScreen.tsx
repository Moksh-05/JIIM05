import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExercisePicker } from '../components/ExercisePicker';
import { ConfirmSheet, Icon, Menu, Sheet, TopBar, ScreenSkeleton } from '../components/ui';
import { db, patch, remove, save, type Template } from '../lib/db';
import { fmtDate } from '../lib/stats';
import { activeSession, repeatSession, startSession } from '../lib/workout';
import { liveSessions } from '../lib/stats';
import { dateInput } from './SessionScreen';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function TrainScreen() {
  const nav = useNavigate();
  const active = useLiveQuery(() => activeSession(), []);
  const templates = useLiveQuery(async () => (await db.templates.orderBy('order').toArray()).filter((t) => !t.deleted), []);
  const names = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e.name])), []);
  const lastUsed = useLiveQuery(async () => {
    const m = new Map<string, number>();
    for (const s of await db.sessions.toArray()) if (!s.deleted && s.templateId) m.set(s.templateId, Math.max(m.get(s.templateId) ?? 0, s.startedAt));
    return m;
  }, []);
  const recent = useLiveQuery(async () => {
    const seen = new Set<string>();
    return (await liveSessions()).filter((s) => s.endedAt).reverse().filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true))).slice(0, 5);
  }, []);
  const [past, setPast] = useState(false);
  const [pastDate, setPastDate] = useState(() => dateInput(Date.now() - 86400000));
  const [pastTpl, setPastTpl] = useState<string>('');
  const [menuFor, setMenuFor] = useState<Template | null>(null);
  const [delTpl, setDelTpl] = useState<Template | null>(null);
  const [starting, setStarting] = useState(false);
  const [schedFor, setSchedFor] = useState<Template | null>(null);

  const start = async (t: Template | null) => {
    if (starting) return;
    if (active) { nav(`/session/${active.id}`); return; }
    setStarting(true);
    try {
      nav(`/session/${await startSession(t)}`);
    } finally {
      setStarting(false);
    }
  };
  const newTemplate = async () => {
    const t = await save<Partial<Template>>('templates', { name: 'New workout', items: [], order: templates?.length ?? 0 });
    nav(`/template/${t.id}`);
  };
  const move = async (t: Template, d: -1 | 1) => {
    const list = [...(templates ?? [])];
    const i = list.findIndex((x) => x.id === t.id);
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (let k = 0; k < list.length; k++) if (list[k].order !== k) await patch('templates', list[k].id, { order: k });
  };

  return (
    <div className="main">
      <TopBar title="Train" right={<Link to="/exercises" className="btn sm">Exercises</Link>} />
      {active && (
        <Link to={`/session/${active.id}`} className="banner"><Icon name="timer" size={20} /><span className="grow">Resume {active.name}</span><Icon name="chev" size={18} /></Link>
      )}
      <div className="row" style={{ gap: 8, marginBottom: 4 }}>
        <button className="btn primary grow" disabled={starting} onClick={() => start(null)}>{active ? 'Resume workout' : 'Start empty workout'}</button>
        <button className="btn" onClick={() => setPast(true)}>Log a past one</button>
      </div>
      <div style={{ marginTop: 8 }}>
        <Link to="/import" className="xs ember" style={{ display: 'inline-block', padding: '2px 4px' }}>Have a 30-day or past workout sheet? Import CSV / Excel →</Link>
      </div>
      <section className="section">
        <div className="section-title"><span>Saved workouts</span><button onClick={newTemplate}>New</button></div>
        {templates?.length === 0 ? (
          <div className="small muted" style={{ padding: '0 2px' }}>A saved workout is one you repeat, like Shoulders + Biceps. Weights fill in from the last time you did each exercise.</div>
        ) : (
          <div className="list">
            {templates?.map((t) => (
              <div key={t.id} className="item">
                <button className="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => nav(`/template/${t.id}`)}>
                  <div className="t ellipsis">{t.name}</div>
                  <div className="s ellipsis">{t.items.map((i) => names?.get(i.exerciseId)).filter(Boolean).join(', ') || 'No exercises yet'}</div>
                  {(lastUsed?.get(t.id) || t.days?.length) ? <div className="s faint">{[t.days?.length ? DAYS.filter((_, i) => t.days!.includes(i)).join(' ') : '', lastUsed?.get(t.id) ? `Last done ${fmtDate(lastUsed.get(t.id)!)}` : ''].filter(Boolean).join(' · ')}</div> : null}
                </button>
                <button className="icon-btn" onClick={() => setMenuFor(t)} aria-label="Options"><Icon name="more" /></button>
                <button className="btn sm primary" disabled={starting} onClick={() => start(t)}>Start</button>
              </div>
            ))}
          </div>
        )}
      </section>
      {recent && recent.length > 0 && (
        <section className="section">
          <div className="section-title"><span>Do one again</span><span className="note">Same exercises, fresh sets</span></div>
          <div className="list">
            {recent.map((r) => (
              <div key={r.id} className="item">
                <div className="grow">
                  <div className="t ellipsis">{r.name}</div>
                  <div className="s">{fmtDate(r.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                </div>
                <button className="btn sm" onClick={async () => nav(active ? `/session/${active.id}` : `/session/${await repeatSession(r.id)}`)}>Start</button>
              </div>
            ))}
          </div>
        </section>
      )}
      <Menu open={!!menuFor} onClose={() => setMenuFor(null)} items={menuFor ? [
        { label: 'Edit', onClick: () => nav(`/template/${menuFor.id}`) },
        { label: 'Schedule days', hint: menuFor.days?.length ? DAYS.filter((_, i) => menuFor.days!.includes(i)).join(' ') : '', onClick: () => setSchedFor(menuFor) },
        { label: 'Duplicate', onClick: () => save('templates', { name: menuFor.name + ' copy', items: menuFor.items, order: templates?.length ?? 0 }) },
        { label: 'Move up', onClick: () => move(menuFor, -1) },
        { label: 'Move down', onClick: () => move(menuFor, 1) },
        { label: 'Delete', danger: true, onClick: () => setDelTpl(menuFor) },
      ] : []} />
      <Sheet open={!!schedFor} onClose={() => setSchedFor(null)} title={`Schedule ${schedFor?.name ?? ''}`}>
        <p className="small muted" style={{ marginTop: 0 }}>Pick the days you do this workout. It shows up on the dashboard as today's workout, one tap to start.</p>
        <div className="chips">
          {DAYS.map((d, i) => {
            const on = !!templates?.find((x) => x.id === schedFor?.id)?.days?.includes(i);
            return <button key={d} className={'chip' + (on ? ' on' : '')} style={{ height: 44, minWidth: 48, justifyContent: 'center' }} onClick={() => {
              const cur = templates?.find((x) => x.id === schedFor?.id)?.days ?? [];
              if (schedFor) patch('templates', schedFor.id, { days: on ? cur.filter((x) => x !== i) : [...cur, i].sort() });
            }}>{d}</button>;
          })}
        </div>
        <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => setSchedFor(null)}>Done</button>
      </Sheet>
      <ConfirmSheet
        open={!!delTpl}
        onClose={() => setDelTpl(null)}
        title={`Delete “${delTpl?.name ?? ''}”?`}
        message="Past workouts logged from this template will stay in your history."
        confirmLabel="Delete"
        danger
        onConfirm={() => { if (delTpl) remove('templates', delTpl.id); }}
      />
      <Sheet open={past} onClose={() => setPast(false)} title="Add a past workout">
        <p className="small muted" style={{ marginTop: 0 }}>For workouts you forgot to log. It is marked as added later and counts in all charts at its real date.</p>
        <div className="field"><label>Date and time</label><input className="input" type="datetime-local" value={pastDate} onChange={(e) => setPastDate(e.target.value)} max={dateInput(Date.now())} /></div>
        <div className="field"><label>Start from</label>
          <select className="input" value={pastTpl} onChange={(e) => setPastTpl(e.target.value)}>
            <option value="">Empty workout</option>
            {templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <button className="btn primary block" onClick={async () => {
          const t = templates?.find((x) => x.id === pastTpl) ?? null;
          const id = await startSession(t, new Date(pastDate).getTime());
          setPast(false);
          nav(`/session/${id}`);
        }}>Create</button>
      </Sheet>
    </div>
  );
}

export function TemplateScreen() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const t = useLiveQuery(() => db.templates.get(id), [id]);
  const exs = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e])), []);
  const [picker, setPicker] = useState(false);
  const [name, setName] = useState<string | null>(null);
  if (!t || !exs) return <ScreenSkeleton />;
  const items = t.items;
  const setItems = (it: Template['items']) => patch('templates', id, { items: it });
  return (
    <div className="main">
      <TopBar back title="Edit workout" right={<button className="btn sm primary" onClick={async () => nav(`/session/${await startSession(t)}`)}>Start</button>} />
      <div className="field"><label>Name</label>
        <input className="input" value={name ?? t.name} onChange={(e) => setName(e.target.value)} onBlur={() => name != null && name.trim() && patch('templates', id, { name: name.trim() })} />
      </div>
      <div className="section-title">Exercises</div>
      <div className="list">
        {items.length === 0 && <div className="item muted small">No exercises yet. Tap below to build this workout.</div>}
        {items.map((it, i) => (
          <div key={i} className="item">
            <div className="grow">
              <div className="ellipsis t">{exs.get(it.exerciseId)?.name ?? 'Unknown'}</div>
              <div className="row xs muted" style={{ marginTop: 6, gap: 6 }}>
                <button className="btn sm" onClick={() => setItems(items.map((x, k) => (k === i ? { ...x, sets: Math.max(1, x.sets - 1) } : x)))}>−</button>
                <span className="num" style={{ minWidth: 48, textAlign: 'center' }}>{it.sets} {it.sets === 1 ? 'set' : 'sets'}</span>
                <button className="btn sm" onClick={() => setItems(items.map((x, k) => (k === i ? { ...x, sets: x.sets + 1 } : x)))}>+</button>
              </div>
            </div>
            {i > 0 && <button className="icon-btn" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setItems(n); }} aria-label="Move up"><Icon name="up" /></button>}
            <button className="icon-btn" onClick={() => setItems(items.filter((_, k) => k !== i))} aria-label="Remove"><Icon name="close" /></button>
          </div>
        ))}
      </div>
      <button className="btn block" style={{ marginTop: 14 }} onClick={() => setPicker(true)}><Icon name="plus" size={18} /> Add exercises</button>
      <p className="xs muted">Weights and reps are filled in automatically from the last time you did each exercise.</p>
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={(ids) => setItems([...items, ...ids.map((e) => ({ exerciseId: e, sets: 3 }))])} />
    </div>
  );
}
