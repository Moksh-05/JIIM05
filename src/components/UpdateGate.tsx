import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Icon } from './icons';

export const APP_VERSION = __APP_VERSION__;
export const BUILD_DATE = __BUILD_DATE__;

let readState: (() => { ready: boolean; checking: boolean }) | null = null;
let applyFn: (() => void) | null = null;

export function applyUpdate() {
  applyFn?.();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Look for a newer build and wait until it has actually taken over.
 * `registration.update()` resolves as soon as the new worker starts installing, long before it is
 * usable, and the worker skips the "waiting" step on its own, so the old code reported "latest
 * version" while the update was still downloading. This waits for the new worker to activate.
 * Resolves 'update' when a new version is now active (the caller should reload).
 */
export async function checkForUpdate(): Promise<'update' | 'current' | 'offline' | 'unsupported'> {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 'unsupported';
  if (!navigator.onLine) return 'offline';
  try { await reg.update(); } catch { return navigator.onLine ? 'current' : 'offline'; }
  await sleep(600);
  const w = reg.installing ?? reg.waiting;
  if (!w) return 'current';
  if (w.state !== 'activated') {
    await new Promise<void>((resolve) => {
      const check = () => {
        if (w.state === 'installed') w.postMessage({ type: 'SKIP_WAITING' });
        if (w.state === 'activated' || w.state === 'redundant') { w.removeEventListener('statechange', check); resolve(); }
      };
      w.addEventListener('statechange', check);
      setTimeout(resolve, 45000);
      check();
    });
  }
  return w.state === 'redundant' ? 'current' : 'update';
}

export function useUpdateInfo() {
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return readState?.() ?? { ready: false, checking: false };
}

/**
 * Watches for a newer build. Mid-session (a workout in progress) it only offers the
 * update, so a background swap can't lose an unsaved set. Everywhere else — which is
 * almost all the time an update is actually waiting — it applies it immediately on
 * mount instead of waiting for someone to notice a banner. A phone that's only ever
 * backgrounded, never fully closed, across several deploys can sit on a stale cached
 * build indefinitely otherwise, which is the single biggest cause of "it just stopped
 * working" and isn't fixed by a reload (the stale service worker just reloads itself).
 * Also powers "Check for updates" in Settings.
 */
export function UpdateGate() {
  const checking = false;
  const [dismissed, setDismissed] = useState(false);
  const loc = useLocation();
  const inSession = /^\/session\/[^/]+$/.test(loc.pathname);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // a quiet check each time the app is brought back to the foreground
      const onVisible = () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', onVisible);
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });
  const autoApplied = useRef(false);
  useEffect(() => {
    readState = () => ({ ready: needRefresh, checking });
    applyFn = () => { void updateServiceWorker(true); };
  }, [needRefresh, checking, updateServiceWorker]);
  useEffect(() => {
    if (needRefresh && !inSession && !autoApplied.current) {
      autoApplied.current = true;
      void updateServiceWorker(true);
    }
  }, [needRefresh, inSession, updateServiceWorker]);
  // The service worker itself can take over (skipWaiting + clientsClaim) without ever
  // flipping needRefresh — that's the path that actually un-sticks a client that was
  // already running an old build before this logic existed. Reload once that happens,
  // same as any other update, unless a workout is in progress right now.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onControllerChange = () => {
      if (!/^#\/session\/[^/]+$/.test(window.location.hash)) window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);
  if (!needRefresh || dismissed || !inSession) return null;
  return (
    <div className="update-bar" role="status">
      <Icon name="update" size={20} />
      <span className="grow">A new version of JIIM is ready</span>
      <button className="btn sm primary" onClick={() => updateServiceWorker(true)}>Update</button>
      <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => setDismissed(true)} aria-label="Later"><Icon name="close" size={18} /></button>
    </div>
  );
}
