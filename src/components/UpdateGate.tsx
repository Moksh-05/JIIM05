import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Icon } from './icons';

export const APP_VERSION = __APP_VERSION__;
export const BUILD_DATE = __BUILD_DATE__;

let askCheck: (() => Promise<void>) | null = null;
let readState: (() => { ready: boolean; checking: boolean }) | null = null;

/** Ask the service worker to look for a new build. Resolves when the check is done. */
export async function checkForUpdate(): Promise<'update' | 'current' | 'unsupported'> {
  if (!askCheck) return 'unsupported';
  await askCheck();
  return readState?.().ready ? 'update' : 'current';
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
 * Watches for a newer build and offers it, rather than swapping versions underneath
 * a workout in progress. Also powers "Check for updates" in Settings.
 */
export function UpdateGate() {
  const [checking, setChecking] = useState(false);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      askCheck = async () => {
        setChecking(true);
        try { await reg.update(); } catch { /* offline: nothing to check */ }
        setTimeout(() => setChecking(false), 400);
      };
      // a quiet check each time the app is brought back to the foreground
      const onVisible = () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', onVisible);
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { readState = () => ({ ready: needRefresh, checking }); }, [needRefresh, checking]);
  if (!needRefresh || dismissed) return null;
  return (
    <div className="update-bar" role="status">
      <Icon name="update" size={20} />
      <span className="grow">A new version of JIIM is ready</span>
      <button className="btn sm primary" onClick={() => updateServiceWorker(true)}>Update</button>
      <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => setDismissed(true)} aria-label="Later"><Icon name="close" size={18} /></button>
    </div>
  );
}
