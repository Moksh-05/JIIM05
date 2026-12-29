import { useEffect, useState } from 'react';
import { useSettings } from '../lib/settings';

let endAt = 0;
let total = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

let cfg = { sound: true, notify: false };
let timeout: ReturnType<typeof setTimeout> | undefined;

/** Fires once when rest ends. A plain timeout is used besides the 500ms tick because the tick is throttled when the page is hidden. */
function finish() {
  if (!endAt || Date.now() < endAt) return;
  endAt = 0;
  navigator.vibrate?.([250, 120, 250]);
  if (cfg.sound) beep();
  if (cfg.notify && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const opts: NotificationOptions = { body: 'Time for your next set', tag: 'jiim-rest', icon: '/icon-192.png' };
    navigator.serviceWorker?.ready
      .then((r) => r.showNotification('Rest is over', opts))
      .catch(() => { try { new Notification('Rest is over', opts); } catch { /* not allowed here */ } });
  }
  emit();
}
function schedule() {
  clearTimeout(timeout);
  if (endAt) timeout = setTimeout(finish, Math.max(0, endAt - Date.now()) + 20);
}

export function startRest(sec: number) {
  total = sec;
  endAt = Date.now() + sec * 1000;
  schedule();
  emit();
}
const adjust = (d: number) => { endAt += d * 1000; total = Math.max(total + d, 1); schedule(); emit(); };
export const stopRest = () => { endAt = 0; clearTimeout(timeout); emit(); };
const stop = stopRest;

let audio: AudioContext | null = null;
/** Short double beep. The AudioContext is created on the first tap (startRest), as browsers require. */
function beep() {
  try {
    if (!audio) return;
    for (const at of [0, 0.22]) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, audio.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + 0.16);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + at);
      o.stop(audio.currentTime + at + 0.18);
    }
  } catch { /* no audio: vibration still fires */ }
}
/** Call from a tap so the beep is allowed to play later. */
export function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!audio && AC) audio = new AC();
    if (audio?.state === 'suspended') void audio.resume();
  } catch { /* ignore */ }
}

export function RestTimer() {
  const [, force] = useState(0);
  const { restSound, restNotify } = useSettings();
  cfg = { sound: restSound, notify: restNotify };
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    const t = setInterval(() => { finish(); f(); }, 500);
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
