import { dayKey, type Range } from '../lib/periods';
import { DAY, startOfWeek } from '../lib/stats';

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Training calendar: a month-style grid for 1 week / 1 month, a compact heatmap for longer periods. */
export function Calendar({ range, from, days }: { range: Range; from: number; days: Map<string, number> }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t0 = today.getTime();

  if (range === '1w' || range === '1m') {
    const first = new Date(from);
    const gridStart = startOfWeek(from);
    const end = range === '1w' ? gridStart + 7 * DAY : (() => {
      const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getTime();
      return startOfWeek(last) + 7 * DAY;
    })();
    const cells: number[] = [];
    for (let t = gridStart; t < end; t += DAY) cells.push(new Date(new Date(t).setHours(0, 0, 0, 0)).getTime());
    return (
      <div className="cal" role="grid" aria-label="Training days">
        {WD.map((d, i) => <div key={i} className="cal-h">{d}</div>)}
        {cells.map((t) => {
          const d = new Date(t);
          const n = days.get(dayKey(t)) ?? 0;
          const outside = range === '1m' && d.getMonth() !== first.getMonth();
          const cls = ['cal-d', n ? 'on' : '', t === t0 ? 'today' : '', t > t0 ? 'future' : '', outside ? 'outside' : ''].join(' ');
          return (
            <div key={t} className={cls} title={`${d.toLocaleDateString()}${n ? ` · ${n} workout${n > 1 ? 's' : ''}` : ''}`}>
              {outside ? '' : d.getDate()}
            </div>
          );
        })}
      </div>
    );
  }

  // heatmap: one column per week, Monday at the top
  const start = startOfWeek(from);
  const weeks = Math.max(1, Math.ceil((startOfWeek(t0) - start) / (7 * DAY)) + 1);
  const cell = 11, gap = 3;
  const W = weeks * (cell + gap), H = 7 * (cell + gap) + 14;
  const months: { x: number; label: string }[] = [];
  let lastM = -1;
  for (let w = 0; w < weeks; w++) {
    const m = new Date(start + w * 7 * DAY).getMonth();
    if (m !== lastM) { months.push({ x: w * (cell + gap), label: new Date(start + w * 7 * DAY).toLocaleDateString(undefined, { month: 'short' }) }); lastM = m; }
  }
  return (
    <div className="heat-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="heat" role="img" aria-label="Training days heatmap">
        {months.filter((m, i) => i === 0 || m.x - months[i - 1].x > 28).map((m) => <text key={m.x} x={m.x} y={9} className="heat-m">{m.label}</text>)}
        {Array.from({ length: weeks }).flatMap((_, w) => Array.from({ length: 7 }).map((__, d) => {
          const t = start + (w * 7 + d) * DAY;
          if (t > t0) return null;
          const n = days.get(dayKey(t)) ?? 0;
          return <rect key={`${w}-${d}`} x={w * (cell + gap)} y={14 + d * (cell + gap)} width={cell} height={cell} rx={2.5}
            fill={n ? 'var(--green)' : t < from ? 'transparent' : 'var(--s2)'} />;
        }))}
      </svg>
    </div>
  );
}
