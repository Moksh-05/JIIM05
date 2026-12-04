import { lazy, Suspense, useEffect, useState } from 'react';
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
import HistoryScreen from './screens/HistoryScreen';
import SessionScreen from './screens/SessionScreen';
import SettingsScreen, { useSync } from './screens/SettingsScreen';
import SummaryScreen from './screens/SummaryScreen';
import TrainScreen, { TemplateScreen } from './screens/TrainScreen';

const ImportScreen = lazy(() => import('./screens/ImportScreen'));

const TABS = [
  { to: '/', icon: 'dash', label: 'Dashboard' },
  { to: '/train', icon: 'train', label: 'Train' },
  { to: '/ai', icon: 'coach', label: 'Coach' },
  { to: '/cali', icon: 'cali', label: 'Calisthenics' },
  { to: '/profile', icon: 'profile', label: 'Profile' },
];

function Shell() {
  const wide = useWide();
  const loc = useLocation();
  const sync = useSync();
  const inSession = /^\/session\/[^/]+$/.test(loc.pathname);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className={'app' + (wide ? ' wide' : '')}>
      <nav className="sidebar">
        <div className="brand"><Logo size={15} /></div>
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
            {({ isActive }) => <><Icon name={t.icon} solid={isActive} />{t.label}</>}
          </NavLink>
        ))}
        <div style={{ flex: 1 }} />
        <div className="xs muted row" style={{ padding: '0 12px', gap: 8 }}><span className={'sync-dot ' + sync.state} />{sync.state === 'synced' ? 'Synced' : sync.state === 'off' ? 'Local only' : sync.state === 'signed-out' ? 'Not signed in' : sync.state}</div>
      </nav>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/train" element={<TrainScreen />} />
        <Route path="/template/:id" element={<TemplateScreen />} />
        <Route path="/session/:id" element={<SessionScreen />} />
        <Route path="/session/:id/summary" element={<SummaryScreen />} />
        <Route path="/history" element={<HistoryScreen />} />
        <Route path="/cali" element={<CaliScreen />} />
        <Route path="/body" element={<BodyScreen />} />
        <Route path="/profile" element={<BodyScreen />} />
        <Route path="/ai" element={<AIScreen />} />
        <Route path="/overload" element={<OverloadScreen />} />
        <Route path="/exercises" element={<ExercisesScreen />} />
        <Route path="/exercise/:id" element={<ExerciseDetail />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/import" element={<Suspense fallback={null}><ImportScreen /></Suspense>} />
        <Route path="*" element={<Dashboard />} />
      </Routes>
      {!inSession && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
              {({ isActive }) => <><Icon name={t.icon} size={25} solid={isActive} />{t.label}</>}
            </NavLink>
          ))}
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
    <HashRouter>
      {err && <div className="banner" style={{ margin: 12 }}>{err}</div>}
      <Shell />
    </HashRouter>
  );
}
