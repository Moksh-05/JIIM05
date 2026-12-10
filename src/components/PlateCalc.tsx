import { useEffect, useState } from 'react';
import type { Unit } from '../lib/db';
import { Sheet } from './ui';

const PLATES: Record<Unit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
const BARS: Record<Unit, number[]> = { kg: [20, 15, 10], lb: [45, 35] };
const COLORS: Record<string, string> = { '25': '#ff5f5f', '20': '#4f8cff', '15': '#f5b74e', '10': '#45d483', '5': '#e7e3da', '45': '#4f8cff', '35': '#f5b74e' };

/** Greedy plate split for one side of the bar. */
export function platesFor(target: number, bar: number, unit: Unit) {
  let left = Math.max(0, (target - bar) / 2);
  const out: { plate: number; n: number }[] = [];
  for (const p of PLATES[unit]) {
    const n = Math.floor((left + 1e-6) / p);
    if (n > 0) { out.push({ plate: p, n }); left -= n * p; }
  }
  return { perSide: out, leftover: Math.round(left * 2 * 100) / 100 };
}

export function PlateCalc({ open, onClose, unit, initial }: { open: boolean; onClose: () => void; unit: Unit; initial?: number | null }) {
  const [target, setTarget] = useState('');
  const [bar, setBar] = useState(BARS[unit][0]);
  useEffect(() => { if (open) { setTarget(initial ? String(Math.round(initial * 100) / 100) : ''); setBar(BARS[unit][0]); } }, [open, initial, unit]);
  const t = parseFloat(target.replace(',', '.'));
  const valid = !isNaN(t) && t > 0;
  const res = valid && t >= bar ? platesFor(t, bar, unit) : null;
  return (
    <Sheet open={open} onClose={onClose} title="Plate calculator">
      <div className="field"><label>Target weight ({unit})</label>
        <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={unit === 'kg' ? 'e.g. 100' : 'e.g. 225'} autoFocus />
      </div>
      <div className="field"><label>Bar</label>
        <div className="chips">
          {BARS[unit].map((b) => <button key={b} className={'chip' + (b === bar ? ' on' : '')} onClick={() => setBar(b)}>{b} {unit}</button>)}
        </div>
      </div>
      {valid && t < bar && <p className="small down">Target is lighter than the bar.</p>}
      {res && (
        <>
          <div className="bar-viz" aria-hidden>
            <div className="sleeve" />
            {res.perSide.flatMap(({ plate, n }) => Array.from({ length: n }, (_, i) => (
              <div key={plate + '-' + i} className="plate" style={{ height: 26 + Math.min(plate, 25) * (unit === 'kg' ? 1.6 : 0.9), background: COLORS[String(plate)] ?? '#8d95a5' }} />
            )))}
          </div>
          <div className="small muted" style={{ margin: '4px 0 8px' }}>Load each side with:</div>
          {res.perSide.length === 0 ? <div>Just the bar.</div> : (
            <div className="list">
              {res.perSide.map(({ plate, n }) => (
                <div key={plate} className="item" style={{ minHeight: 46 }}>
                  <span className="grow t">{plate} {unit}</span><span className="value">× {n}</span>
                </div>
              ))}
            </div>
          )}
          {res.leftover > 0 && <p className="small warn">Closest with standard plates is {Math.round((t - res.leftover) * 100) / 100} {unit} ({res.leftover} {unit} short).</p>}
        </>
      )}
    </Sheet>
  );
}
