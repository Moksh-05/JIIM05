import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { RestTimer } from './components/RestTimer';
import { UpdateGate } from './components/UpdateGate';
import { Logo } from './components/Brand';
import { Icon, ToastHost, useWide } from './components/ui';
import { ensureLibrary } from './lib/library';
import { setBodyKg } from './lib/progression';
import { latestBodyKg } from './lib/stats';
import { startSyncLoop } from './lib/sync';
import AIScreen from './screens/AIScreen';
import BodyScreen from './screens/BodyScreen';
import OverloadScreen from './screens/OverloadScreen';
import CaliScreen from './screens/CaliScreen';
import Dashboard from './screens/Dashboard';
import { ExerciseDetail, ExercisesScreen } from './screens/ExerciseScreens';
import FriendsScreen from './screens/FriendsScreen';
import HistoryScreen from './screens/HistoryScreen';
import SessionScreen from './screens/SessionScreen';
import SettingsScreen, { useSync } from './screens/SettingsScreen';
import SummaryScreen from './screens/SummaryScreen';
import PRScreen from './screens/PRScreen';
import TrainScreen, { TemplateScreen } from './screens/TrainScreen';

const ImportScreen = lazy(() => import('./screens/ImportScreen'));

const RECOVERY_FLAG = 'jiim-auto-recovered';

/**
 * Unregisters any service worker and clears every Cache Storage entry, then reloads.
 * A plain reload re-fetches through the very same (possibly broken, stale) service
 * worker, so it does nothing for a build that's stuck — this is what actually gets a
 * phone off a bad cached version without someone uninstalling and reinstalling the app.
 */
async function hardReset() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch { /* best effort */ }
  window.location.reload();
}

class ErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null; recovering: boolean }> {
  state: { err: Error | null; recovering: boolean } = { err: null, recovering: false };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch() {
    // First crash this boot: assume a stale cached build and self-heal silently,
    // rather than making the person dig through uninstall/reinstall steps. If it
    // crashes again after that, it's not a caching issue, so show the real message.
    if (!sessionStorage.getItem(RECOVERY_FLAG)) {
      sessionStorage.setItem(RECOVERY_FLAG, '1');
      this.setState({ recovering: true });
      void hardReset();
    }
  }
  render() {
    if (!this.state.err) return this.props.children;
    if (this.state.recovering) {
      return <div className="empty" style={{ paddingTop: '40vh' }}>Fixing a stale update…</div>;
    }
    return (
      <div className="main" style={{ paddingTop: 48 }}>
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>Something went wrong</div>
          <div className="small muted" style={{ marginBottom: 14 }}>{this.state.err.message || 'An unexpected error occurred.'}</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary grow" onClick={() => void hardReset()}>Fix &amp; reload</button>
            <button className="btn grow" onClick={() => { sessionStorage.removeItem(RECOVERY_FLAG); this.setState({ err: null }); window.location.hash = '#/train'; }}>Go to Train</button>
          </div>
        </div>
      </div>
    );
  }
}

const TABS = [
  { to: '/', icon: 'dash', label: 'Dashboard' },
  { to: '/train', icon: 'train', label: 'Train' },
  { to: '/ai', icon: 'coach', label: 'Coach' },
  { to: '/cali', icon: 'cali', label: 'Calisthenics' },
  { to: '/friends', icon: 'friends', label: 'Friends' },
  { to: '/profile', icon: 'profile', label: 'Profile' },
];

function isTabActive(tabTo: string, pathname: string) {
  if (tabTo === '/') return pathname === '/' || pathname === '/overload';
  if (tabTo === '/train') return pathname === '/train' || pathname.startsWith('/template/') || pathname.startsWith('/exercises') || pathname.startsWith('/exercise/');
  if (tabTo === '/profile') return pathname === '/profile' || pathname === '/body' || pathname === '/settings' || pathname === '/history' || pathname === '/import';
  return pathname === tabTo;
}

function Shell() {
  const wide = useWide();
  const loc = useLocation();
  const sync = useSync();
  const inSession = /^\/session\/[^/]+$/.test(loc.pathname);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className={'app' + (wide ? ' wide' : '')}>
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><Logo size={15} /></div>
        {TABS.map((t) => {
          const active = isTabActive(t.to, loc.pathname);
          return (
            <NavLink key={t.to} to={t.to} className={() => (active ? 'on' : '')}>
              <Icon name={t.icon} solid={active} />{t.label}
            </NavLink>
          );
        })}
        <div style={{ flex: 1 }} />
        <div className="xs muted row" style={{ padding: '0 12px', gap: 8 }}><span className={'sync-dot ' + sync.state} />{sync.state === 'synced' ? 'Synced' : sync.state === 'off' ? 'Local only' : sync.state === 'signed-out' ? 'Not signed in' : sync.state}</div>
      </nav>
      <ErrorBoundary>
        <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/train" element={<TrainScreen />} />
        <Route path="/template/:id" element={<TemplateScreen />} />
        <Route path="/session/:id" element={<SessionScreen />} />
        <Route path="/session/:id/summary" element={<SummaryScreen />} />
        <Route path="/history" element={<HistoryScreen />} />
        <Route path="/cali" element={<CaliScreen />} />
        <Route path="/friends" element={<FriendsScreen />} />
        <Route path="/body" element={<BodyScreen />} />
        <Route path="/profile" element={<BodyScreen />} />
        <Route path="/ai" element={<AIScreen />} />
        <Route path="/prs" element={<PRScreen />} />
        <Route path="/overload" element={<OverloadScreen />} />
        <Route path="/exercises" element={<ExercisesScreen />} />
        <Route path="/exercise/:id" element={<ExerciseDetail />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/import" element={<Suspense fallback={<div className="main"><div className="empty" style={{ paddingTop: '30vh' }}>Loading…</div></div>}><ImportScreen /></Suspense>} />
        <Route path="*" element={<Dashboard />} />
        </Routes>
      </ErrorBoundary>
      {!inSession && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) => {
            const active = isTabActive(t.to, loc.pathname);
            return (
              <NavLink key={t.to} to={t.to} className={() => (active ? 'on' : '')}>
                <Icon name={t.icon} size={25} solid={active} />{t.label}
              </NavLink>
            );
          })}
        </nav>
      )}
      <RestTimer />
      <UpdateGate />
      <ToastHost />
    </div>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      try {
        await ensureLibrary();
      } catch (e: any) {
        setErr('The exercise library could not load. Open the app once with internet so it can be saved for offline use.');
      }
      navigator.storage?.persist?.().catch(() => {});
      setBodyKg(await latestBodyKg());
      startSyncLoop();
      setReady(true);
    })();
  }, []);
  if (!ready) return <div className="empty" style={{ paddingTop: '40vh' }}>Loading…</div>;
  return (
    <ErrorBoundary>
      <HashRouter>
        {err && <div className="banner" style={{ margin: 12 }}>{err}</div>}
        <Shell />
      </HashRouter>
    </ErrorBoundary>
  );
}
