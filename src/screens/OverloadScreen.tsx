import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Seg, TopBar, ScreenSkeleton } from '../components/ui';
import type { WSet } from '../lib/db';
import { overload, RANGES, VERDICT_LABEL, type ExerciseOverload } from '../lib/periods';
import { useSettings } from '../lib/settings';
import { fmtDate } from '../lib/stats';
import { fmtW } from '../lib/units';
import { useRange } from './Dashboard';

export default function OverloadScreen() {
  const st = useSettings();
  const [range, setRange] = useRange();
  const ov = useLiveQuery(() => overload(range), [range]);
  if (!ov) return <ScreenSkeleton />;
  const groups = ov.groups.filter((g) => g.exercises.length);
  const fmt = (s: WSet | null, x: ExerciseOverload) => {
    if (!s) return '—';
    const t = x.ex.type;
    const load = t === 'weight' ? fmtW(s.weightKg, st.unit) : s.weightKg ? `+${fmtW(s.weightKg, st.unit)}` : '';
    const main = t === 'hold' ? `${s.seconds} s` : `${s.reps} reps`;
    return load ? `${load} × ${main}` : main;
  };
  const Row = ({ x }: { x: ExerciseOverload }) => (
    <Link to={`/exercise/${x.ex.id}`} className="item">
      <div className="grow">
        <div className="ellipsis" style={{ fontWeight: 560 }}>{x.ex.name}</div>
        <div className="xs muted num" style={{ marginTop: 3 }}>
          {x.result == null ? `Best ${fmt(x.latest, x)} · needs one more session to compare` : <>{fmt(x.baseline, x)}  →  <span style={{ color: 'var(--text)' }}>{fmt(x.latest, x)}</span></>}
        </div>
        <div className="xs faint" style={{ marginTop: 2 }}>{x.progressedSessions} of {x.sessions} session{x.sessions > 1 ? 's' : ''} beat the one before</div>
      </div>
      {x.result != null && <span className={'chip ' + (x.result > 0 ? 'up' : x.result < 0 ? 'down' : '')}>{x.result > 0 ? 'Up' : x.result < 0 ? 'Down' : 'Same'}</span>}
    </Link>
  );

  return (
    <div className="main">
      <TopBar back title="Progressive overload" sub={`Best set now against your best set on ${fmtDate(ov.from, { day: 'numeric', month: 'short', year: 'numeric' })}`} />
      <div style={{ margin: '0 0 12px' }}><Seg value={range} onChange={setRange} options={RANGES} /></div>
      {ov.stalled.length > 0 && (
        <section className="section">
          <div className="section-title"><span>Stalled</span><span className="note">No progress in 3 sessions</span></div>
          <div className="list">{ov.stalled.map((x) => <Row key={x.ex.id} x={x} />)}</div>
        </section>
      )}
      {groups.length === 0 && <div className="empty"><div className="t">Nothing to compare yet</div>Log the same exercise in two sessions and it shows up here.</div>}
      {groups.map((g) => (
        <section key={g.group} className="section">
          <div className="section-title" style={{ flexWrap: 'nowrap' }}>
            <span>{g.group}</span>
            <span className="row" style={{ gap: 10 }}>{g.total ? <span className="xs faint num">{g.up}/{g.total}</span> : null}<span className={'ov-label ' + g.verdict} style={{ minWidth: 0 }}>{VERDICT_LABEL[g.verdict]}</span></span>
          </div>
          <div className="list">{g.exercises.map((x) => <Row key={x.ex.id} x={x} />)}</div>
        </section>
      ))}
    </div>
  );
}
