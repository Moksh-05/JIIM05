import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { APP_VERSION, applyUpdate, checkForUpdate, useUpdateInfo } from '../components/UpdateGate';
import { ConfirmSheet, Icon, Menu, Seg, toast, Toggle, TopBar } from '../components/ui';
import { db, getKV } from '../lib/db';
import { download, exportCSV, exportJSON, fixImportedExercises, importJSON, undoImport } from '../lib/importer';
import { updateSettings, useSettings } from '../lib/settings';
import { fmtDate } from '../lib/stats';
import { deleteAccount, getAuth, onSync, pendingCount, signIn, signOut, supabase, syncNow, syncState } from '../lib/sync';

export function useSync() {
  const [s, setS] = useState(syncState());
  useEffect(() => onSync(() => setS(syncState())), []);
  return s;
}

/** The signed-in account, or null when working on this device only. */
export function useAccount() {
  const sync = useSync();
  const [a, setA] = useState<{ email: string; name: string } | null>(null);
  useEffect(() => {
    getAuth().then((s) => setA(s ? { email: s.user.email ?? '', name: (s.user.user_metadata?.full_name as string) ?? s.user.email ?? '' } : null));
  }, [sync.state]);
  return a;
}

export const initials = (s: string) => (s.trim()[0] ?? '?').toUpperCase();

export function AccountRow() {
  const sync = useSync();
  const account = useAccount();
  const pending = useLiveQuery(() => pendingCount(), [sync.state]);
  const [menu, setMenu] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [del, setDel] = useState(false);
  if (!supabase) {
    return (
      <div className="card">
        <div className="t" style={{ fontWeight: 680, marginBottom: 4 }}>This device only</div>
        <div className="small muted">Cloud sync is not set up yet, so everything stays on this phone. The setup guide explains how to switch it on.</div>
      </div>
    );
  }
  if (!account) {
    return (
      <div className="card">
        <div style={{ fontWeight: 680, marginBottom: 5 }}>Sign in to sync</div>
        <div className="small muted" style={{ marginBottom: 14 }}>Back up your training and pick it up on any device. Everyone who signs in gets their own private log. Logging works without an account.</div>
        {sync.lastError && <div className="xs down" style={{ marginBottom: 10 }}>{sync.lastError}</div>}
        <button className="btn primary block" disabled={!navigator.onLine || signingIn} onClick={async () => {
          setSigningIn(true);
          const err = await signIn();
          if (err) { toast(err); setSigningIn(false); }
        }}>{signingIn ? 'Opening Google…' : 'Continue with Google'}</button>
      </div>
    );
  }
  return (
    <>
      <div className="list">
        <button className="item" onClick={() => setMenu(true)}>
          <span className="avatar">{initials(account.name)}</span>
          <span className="grow">
            <span className="t ellipsis" style={{ display: 'block' }}>{account.name}</span>
            <span className="s row" style={{ gap: 6 }}><span className={'sync-dot ' + sync.state} />{labelOf(sync.state)}{pending ? ` · ${pending} waiting` : ''}</span>
          </span>
          <Icon name="more" size={20} />
        </button>
      </div>
      <Menu open={menu} onClose={() => setMenu(false)} items={[
        { label: 'Sync now', onClick: () => { syncNow(); toast('Syncing'); } },
        { label: 'Switch account', hint: 'Keeps each log separate', onClick: () => signIn() },
        { label: 'Sign out', danger: true, onClick: () => signOut() },
        { label: 'Delete account and data', danger: true, onClick: () => setDel(true) },
      ]} />
      <ConfirmSheet open={del} onClose={() => setDel(false)} title="Delete your account?" danger confirmLabel="Delete everything"
        message="This permanently deletes your sign-in and everything synced to the cloud: workouts, body metrics, friends and challenges. Data on this device is erased too. It cannot be undone. Download a backup first if you want to keep it."
        onConfirm={async () => { try { await deleteAccount(); toast('Account deleted'); } catch (e: any) { toast(e.message ?? 'Could not delete the account'); } setDel(false); }} />
    </>
  );
}

export default function SettingsScreen() {
  const st = useSettings();
  const sync = useSync();
  const account = useAccount();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const updateInfo = useUpdateInfo();
  const [fixing, setFixing] = useState(false);
  const [undoBatch, setUndoBatch] = useState<string | null>(null);
  const lastSync = useLiveQuery(() => getKV<number>('lastSync', 0), [sync.state]);
  const imports = useLiveQuery(async () => ((await db.kv.get('imports'))?.value as any[]) ?? [], []);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted); }, []);
  const stamp = new Date().toISOString().slice(0, 10);

  const update = async () => {
    setChecking(true);
    const r = await checkForUpdate();
    if (r === 'update') {
      toast('Updating JIIM…');
      setTimeout(() => window.location.reload(), 500);
      return; // keep the button disabled until the reload
    }
    setChecking(false);
    toast(r === 'current' ? "You're on the latest version" : r === 'offline' ? 'You are offline. Connect to the internet to check.' : 'Updates need the installed app or a browser with offline support');
  };

  return (
    <div className="main">
      <TopBar back title="Settings" />

      <section className="section">
        <div className="section-title"><span>Account</span></div>
        <AccountRow />
        {account && lastSync ? <div className="xs faint" style={{ padding: '8px 2px 0' }}>Last synced {new Date(lastSync).toLocaleString()}</div> : null}
        {sync.lastError && <div className="xs down" style={{ padding: '8px 2px 0' }}>{sync.lastError}</div>}
      </section>

      <section className="section">
        <div className="section-title"><span>Training</span></div>
        <div className="list">
          <div className="item"><span className="grow"><span className="t">Weight unit</span></span><Seg value={st.unit} onChange={(v) => updateSettings({ unit: v })} options={[{ v: 'kg', l: 'kg' }, { v: 'lb', l: 'lb' }]} /></div>
          <div className="item"><span className="grow"><span className="t">Weekly goal</span><span className="s">Sessions you aim for each week</span></span>
            <select className="input" style={{ width: 86, height: 40 }} value={st.weeklyGoal} onChange={(e) => updateSettings({ weeklyGoal: +e.target.value })}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="item"><span className="grow"><span className="t">Rest timer</span><span className="s">Starts when you tick a set</span></span><Toggle label="Rest timer" on={st.restOn} onChange={(v) => updateSettings({ restOn: v })} /></div>
          {st.restOn && (
            <div className="item"><span className="grow"><span className="t">Default rest</span></span>
              <select className="input" style={{ width: 110, height: 40 }} value={st.restSec} onChange={(e) => updateSettings({ restSec: +e.target.value })}>
                {[30, 45, 60, 90, 120, 150, 180, 240, 300].map((s) => <option key={s} value={s}>{s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</option>)}
              </select>
            </div>
          )}
          {st.restOn && <div className="item"><span className="grow"><span className="t">Rest timer sound</span><span className="s">Short beep plus vibration when rest ends</span></span><Toggle label="Rest timer sound" on={st.restSound} onChange={(v) => updateSettings({ restSound: v })} /></div>}
          {st.restOn && 'Notification' in window && <div className="item"><span className="grow"><span className="t">Rest alert when app is in background</span><span className="s">Notification when rest ends. May be late if the phone locks, so keep the screen on</span></span><Toggle label="Rest alert notification" on={st.restNotify} onChange={async (v) => {
            if (v && Notification.permission !== 'granted') {
              const p = await Notification.requestPermission();
              if (p !== 'granted') { toast('Notifications are blocked for this app'); return; }
            }
            updateSettings({ restNotify: v });
          }} /></div>}
          <div className="item"><span className="grow"><span className="t">Keep screen on during workouts</span><span className="s">Stops the phone locking between sets</span></span><Toggle label="Keep screen on" on={st.keepAwake} onChange={(v) => updateSettings({ keepAwake: v })} /></div>
        </div>
      </section>

      <section className="section">
        <div className="section-title"><span>Data</span></div>
        <div className="list">
          <Link to="/import" className="item"><span className="grow"><span className="t">Import a spreadsheet</span><span className="s">CSV or Excel, one row per set</span></span><Icon name="chev" size={18} /></Link>
          <Link to="/exercises" className="item"><span className="grow"><span className="t">Exercise library</span></span><Icon name="chev" size={18} /></Link>
          <button className="item" onClick={async () => download(await exportJSON(), `JIIM-backup-${stamp}.json`)}><span className="grow"><span className="t">Back up everything</span><span className="s">JSON file you can restore from</span></span><Icon name="update" size={18} /></button>
          <button className="item" onClick={async () => download(await exportCSV(), `JIIM-sets-${stamp}.csv`)}><span className="grow"><span className="t">Export sets</span><span className="s">CSV, opens in Excel or Sheets</span></span><Icon name="update" size={18} /></button>
          <button className="item" onClick={() => fileRef.current?.click()}><span className="grow"><span className="t">Restore from a backup</span></span><Icon name="chev" size={18} /></button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try { toast(`Restored ${await importJSON(f)} records`); } catch (err: any) { toast(err.message); }
        }} />
      </section>

      {imports && imports.length > 0 && (
        <section className="section">
          <div className="section-title">
            <span>Spreadsheet imports</span>
            <button disabled={fixing} onClick={async () => {
              setFixing(true);
              try {
                const r = await fixImportedExercises(false);
                toast(`Merged ${r.merged} exercise${r.merged === 1 ? '' : 's'}`);
              } catch (e: any) { toast(e?.message ?? 'Could not fix imports'); }
              setFixing(false);
            }}>{fixing ? 'Fixing…' : 'Fix past names'}</button>
          </div>
          <div className="list">
            {imports.map((i) => (
              <div key={i.batch} className="item">
                <span className="grow"><span className="t">{fmtDate(i.at, { day: 'numeric', month: 'short', year: 'numeric' })}</span><span className="s">{i.sessions} workouts, {i.sets} sets</span></span>
                <button className="btn sm danger" onClick={() => setUndoBatch(i.batch)}>Undo</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-title"><span>App</span></div>
        <div className="list">
          <button className="item" onClick={updateInfo.ready ? applyUpdate : update} disabled={checking}>
            <span className="grow"><span className="t">{checking ? 'Checking…' : updateInfo.ready ? 'Install available update' : 'Check for updates'}</span><span className="s">Version {APP_VERSION}</span></span>
            {updateInfo.ready ? <span className="btn sm primary">Update</span> : <Icon name="sync" size={18} />}
          </button>
          <button className="item" onClick={async () => {
            try {
              const regs = await navigator.serviceWorker?.getRegistrations();
              if (regs) for (const r of regs) await r.unregister();
              if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
            } catch { /* ignore */ }
            window.location.reload();
          }}>
            <span className="grow"><span className="t">Force reload app</span><span className="s">Clears cached app files (keeps all your workouts)</span></span>
            <Icon name="sync" size={18} />
          </button>
          <div className="item"><span className="grow"><span className="t">Offline storage</span><span className="s">{persisted == null ? 'Checking' : persisted ? 'Protected from automatic clearing' : 'Install the app to protect it'}</span></span></div>
        </div>
        <p className="xs faint" style={{ padding: '12px 2px 0', lineHeight: 1.6 }}>
          Coach answers come from Google Gemini's free tier, where Google may use what is sent to improve its products. Only your workout numbers, exercise notes and any scan photo you take are sent. Exercise library: free-exercise-db, public domain.
        </p>
      </section>

      <ConfirmSheet
        open={!!undoBatch}
        onClose={() => setUndoBatch(null)}
        title="Undo spreadsheet import?"
        message="This will remove all workouts and sets added by this import."
        confirmLabel="Remove import"
        danger
        onConfirm={async () => { if (undoBatch) { await undoImport(undoBatch); toast('Import removed'); } }}
      />
    </div>
  );
}

export const labelOf = (s: string) => ({ off: 'On this device', 'signed-out': 'Not signed in', synced: 'Synced', pending: 'Changes waiting', syncing: 'Syncing', error: 'Sync error', offline: 'Offline, will sync later' } as Record<string, string>)[s] ?? s;
