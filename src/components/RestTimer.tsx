import { useEffect, useState } from 'react';

let endAt = 0;
let total = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function startRest(sec: number) {
  total = sec;
  endAt = Date.now() + sec * 1000;
  emit();
}
const adjust = (d: number) => { endAt += d * 1000; total = Math.max(total + d, 1); emit(); };
export const stopRest = () => { endAt = 0; emit(); };
const stop = stopRest;

export function RestTimer() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    const t = setInterval(() => {
      if (endAt && Date.now() >= endAt) {
        endAt = 0;
        navigator.vibrate?.([250, 120, 250]);
      }
      f();
    }, 500);
    return () => { subs.delete(f); clearInterval(t); };
  }, []);
  if (!endAt) return null;
  const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return (
    <div className="timer">
      <div className="grow">
        <div className="xs muted">Rest</div>
        <div className="mid">{m}:{s}</div>
      </div>
      <button className="btn sm" onClick={() => adjust(-15)}>−15</button>
      <button className="btn sm" onClick={() => adjust(15)}>+15</button>
      <button className="btn sm ghost" onClick={stop}>Skip</button>
      <div className="bar" style={{ width: `${(left / total) * 100}%` }} />
    </div>
  );
}
