import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db, save, type Exercise, type ExType } from '../lib/db';
import { GROUPS, isCalisthenicsName, isTrueCalisthenics, MUSCLE_GROUP, MUSCLES } from '../lib/library';
import { isUnilateral } from '../lib/unilateral';
import { Icon, Seg, Sheet, Toggle } from './ui';

export function ExercisePicker({ open, onClose, onPick, multi = true, calisthenicsOnly = false }: { open: boolean; onClose: () => void; onPick: (ids: string[]) => void; multi?: boolean; calisthenicsOnly?: boolean }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [caliFilter, setCaliFilter] = useState(calisthenicsOnly);
  const [sel, setSel] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const all = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const recentIds = useLiveQuery(async () => {
    const sets = await db.sets.orderBy('date').reverse().limit(400).toArray();
    return [...new Set(sets.filter((s) => !s.deleted).map((s) => s.exerciseId))];
  }, []) ?? [];

  const list = useMemo(() => {
    const words = q.toLowerCase().replace(/[-_]/g, ' ').split(/\s+/).filter(Boolean);
    const rank = new Map(recentIds.map((id, i) => [id, i]));
    return all
      .filter((e) => !e.deleted && !e.archived)
      .filter((e) => !caliFilter || isTrueCalisthenics(e))
      .filter((e) => !group || e.primary.some((m) => MUSCLE_GROUP[m] === group))
      .filter((e) => {
        const hay = (e.name + ' ' + e.equipment + ' ' + e.primary.join(' ')).toLowerCase().replace(/[-_]/g, ' ');
        const flat = hay.replace(/[^a-z0-9]+/g, '');
        return words.every((w) => {
          const fw = w.replace(/[^a-z0-9]+/g, '');
          return hay.includes(w) || (fw && (flat.includes(fw) || (fw.length > 3 && fw.endsWith('s') && flat.includes(fw.slice(0, -1)))));
        });
      })
      .sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6) || (a.source === 'custom' ? -1 : 0) - (b.source === 'custom' ? -1 : 0) || a.name.localeCompare(b.name))
      .slice(0, 120);
  }, [all, q, group, caliFilter, recentIds]);

  const close = () => { setSel([]); setQ(''); setCreating(false); setCaliFilter(calisthenicsOnly); onClose(); };
  const toggle = (id: string) => {
    if (!multi) { onPick([id]); close(); return; }
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  return (
    <Sheet open={open} onClose={close} title={creating ? 'New exercise' : 'Add exercise'}>
      {creating ? (
        <ExerciseForm initialName={q} onDone={(id) => { setCreating(false); if (id) toggle(id); }} />
      ) : (
        <>
          <div className="row" style={{ position: 'sticky', top: 0, background: 'var(--l3)', paddingBottom: 8, zIndex: 2 }}>
            <input className="input search" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={window.innerWidth >= 840} />
          </div>
          <div className="chips scroll" style={{ marginBottom: 8 }}>
            <button className={'chip' + (group == null && !caliFilter ? ' on' : '')} onClick={() => { setGroup(null); setCaliFilter(false); }}>All</button>
            {calisthenicsOnly && <button className={'chip' + (caliFilter ? ' on' : '')} onClick={() => setCaliFilter(!caliFilter)}>Bodyweight</button>}
            {GROUPS.map((g) => <button key={g} className={'chip' + (group === g ? ' on' : '')} onClick={() => setGroup(group === g ? null : g)}>{g}</button>)}
          </div>
          <button className="item" onClick={() => setCreating(true)} style={{ color: 'var(--ember)' }}>
            <Icon name="plus" size={20} /><span className="grow">Create {q ? `"${q}"` : 'custom exercise'}</span>
          </button>
          {list.map((e) => (
            <button key={e.id} className="item" onClick={() => toggle(e.id)} style={{ padding: '12px 6px' }}>
              <div className="grow">
                <div className="ellipsis t">{e.name}</div>
                <div className="xs muted">{[e.primary[0], e.equipment, e.source === 'custom' ? 'custom' : ''].filter(Boolean).join(' · ')}</div>
              </div>
              {sel.includes(e.id) && <span className="ember"><Icon name="check" size={20} /></span>}
            </button>
          ))}
          {multi && sel.length > 0 && (
            <div style={{ position: 'sticky', bottom: 0, paddingTop: 10, paddingBottom: 4, background: 'var(--l3)' }}>
              <button className="btn primary block" onClick={() => { onPick(sel); close(); }}>Add {sel.length} exercise{sel.length > 1 ? 's' : ''}</button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

export function ExerciseForm({ initialName = '', existing, onDone }: { initialName?: string; existing?: Exercise; onDone: (id: string | null) => void }) {
  const [name, setName] = useState(existing?.name ?? initialName);
  const [type, setType] = useState<ExType>(existing?.type ?? 'weight');
  const [muscle, setMuscle] = useState(existing?.primary[0] ?? 'chest');
  const [equipment, setEquipment] = useState(existing?.equipment ?? 'machine');
  const [cali, setCali] = useState(existing ? !!existing.calisthenics : isCalisthenicsName(initialName));
  const [uni, setUni] = useState(existing ? isUnilateral(existing) : isUnilateral({ name: initialName }));
  const [uniTouched, setUniTouched] = useState(!!existing);
  const submit = async () => {
    if (!name.trim()) return;
    const rec = await save<Partial<Exercise>>('exercises', {
      ...(existing ?? { source: 'custom', secondary: [], archived: 0 }),
      name: name.trim(), type, primary: [muscle, ...(existing?.primary.slice(1) ?? [])], equipment, calisthenics: cali ? 1 : 0, unilateral: uni ? 1 : 0,
    });
    onDone(rec.id);
  };
  return (
    <div>
      <div className="field"><label>Name</label><input className="input" value={name} onChange={(e) => { setName(e.target.value); if (!existing) setCali(isCalisthenicsName(e.target.value)); if (!uniTouched) setUni(isUnilateral({ name: e.target.value })); }} /></div>
      <div className="field"><label>What you log</label>
        <Seg value={type} onChange={setType} options={[{ v: 'weight', l: 'Weight × reps' }, { v: 'bodyweight', l: 'Bodyweight' }, { v: 'hold', l: 'Hold' }, { v: 'cardio', l: 'Cardio' }]} />
      </div>
      <div className="field"><label>Main muscle</label>
        <select className="input" value={muscle} onChange={(e) => setMuscle(e.target.value)}>
          {MUSCLES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>
      <div className="field"><label>Equipment</label>
        <select className="input" value={equipment} onChange={(e) => setEquipment(e.target.value)}>
          {['machine', 'cable', 'barbell', 'dumbbell', 'body only', 'kettlebells', 'bands', 'e-z curl bar', 'other'].map((m) => <option key={m}>{m}</option>)}
        </select>
      </div>
      <div className="row between" style={{ margin: '6px 0 18px' }}>
        <div><div>Calisthenics</div><div className="xs muted">Shows in the Calisthenics tab with its PRs</div></div>
        <Toggle on={cali} onChange={setCali} label="Calisthenics" />
      </div>
      <div className="row between" style={{ margin: '0 0 18px' }}>
        <div><div>Unilateral (one side at a time)</div><div className="xs muted">Log sets, reps and effort for left and right separately</div></div>
        <Toggle on={uni} onChange={(v) => { setUni(v); setUniTouched(true); }} label="Unilateral" />
      </div>
      <div className="row">
        <button className="btn ghost" onClick={() => onDone(null)}>Cancel</button>
        <button className="btn primary grow" onClick={submit} disabled={!name.trim()}>{existing ? 'Save' : 'Create'}</button>
      </div>
    </div>
  );
}
