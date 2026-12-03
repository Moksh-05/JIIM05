import { dayKey } from '../lib/periods';
import { DAY, startOfWeek } from '../lib/stats';

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Month calendar: green days are days you trained, today is outlined. */
export function Calendar({ year, month, days }: { year: number; month: number; days: Map<string, number> }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t0 = today.getTime();
  const first = new Date(year, month, 1).getTime();
  const last = new Date(year, month + 1, 0).getTime();
  const cells: number[] = [];
  for (let t = startOfWeek(first); t <= last || new Date(t).getDay() !== 1; t += DAY) {
    cells.push(new Date(new Date(t).setHours(0, 0, 0, 0)).getTime());
    if (cells.length > 42) break;
  }
  return (
    <div className="cal" role="grid" aria-label="Training days">
      {WD.map((d, i) => <div key={i} className="cal-h">{d}</div>)}
      {cells.map((t) => {
        const d = new Date(t);
        const n = days.get(dayKey(t)) ?? 0;
        const outside = d.getMonth() !== month;
        const cls = ['cal-d', n && !outside ? 'on' : '', t === t0 ? 'today' : '', t > t0 ? 'future' : '', outside ? 'outside' : ''].join(' ');
        return (
          <div key={t} className={cls} title={outside ? undefined : `${d.toLocaleDateString()}${n ? `: ${n} workout${n > 1 ? 's' : ''}` : ''}`}>
            {outside ? '' : <span>{d.getDate()}</span>}
          </div>
        );
      })}
    </div>
  );
}
