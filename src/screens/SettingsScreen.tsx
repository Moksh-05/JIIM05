import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Seg, toast, Toggle, TopBar } from '../components/ui';
import { db, getKV } from '../lib/db';
import { download, exportCSV, exportJSON, importJSON, undoImport } from '../lib/importer';
import { updateSettings, useSettings } from '../lib/settings';
import { fmtDate } from '../lib/stats';
import { getAuth, onSync, pendingCount, signIn, signOut, supabase, syncNow, syncState } from '../lib/sync';

export function useSync() {
  const [s, setS] = useState(syncState());
  useEffect(() => onSync(() => setS(syncState())), []);
  return s;
}

export default function SettingsScreen() {
  const st = useSettings();
  const sync = useSync();
  const [email, setEmail] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const pending = useLiveQuery(() => pendingCount(), [sync.state]);
  const lastSync = useLiveQuery(() => getKV<number>('lastSync', 0), [sync.state]);
  const imports = useLiveQuery(async () => ((await db.kv.get('imports'))?.value as any[]) ?? [], []);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { getAuth().then((a) => setEmail(a?.user.email ?? null)); }, [sync.state]);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted); }, []);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <div className="main">
      <TopBar back title="Settings" />
      <div className="section-title">Account and sync</div>
      <div className="card">
        {!supabase ? (
          <div className="small muted">Cloud sync is not set up yet. Everything is saved on this device. Follow the setup guide to add Supabase, then sign in here.</div>
        ) : email ? (
          <>
            <div className="row between"><div><div>{email}</div><div className="xs muted row" style={{ gap: 6 }}><span className={'sync-dot ' + sync.state} />{labelOf(sync.state)}{pending ? ` · ${pending} changes waiting` : ''}</div></div>
              <button className="btn sm" onClick={() => syncNow()}>Sync now</button></div>
            {lastSync ? <div className="xs faint" style={{ marginTop: 8 }}>Last synced {new Date(lastSync).toLocaleString()}</div> : null}
            {sync.lastError && <div className="xs down" style={{ marginTop: 6 }}>{sync.lastError}</div>}
            <button className="btn sm ghost" style={{ marginTop: 8, paddingLeft: 0 }} onClick={() => signOut()}>Sign out</button>
          </>
        ) : (
          <>
            <div className="small muted" style={{ marginBottom: 12 }}>Sign in to back up your data and see it on your PC. Logging works without signing in.</div>
            <button className="btn primary block" onClick={() => signIn()} disabled={!navigator.onLine}>Sign in with Google</button>
          </>
        )}
      </div>

      <div className="section-title">Preferences</div>
      <div className="card">
        <div className="row between" style={{ marginBottom: 14 }}><span>Default weight unit</span><Seg value={st.unit} onChange={(v) => updateSettings({ unit: v })} options={[{ v: 'kg', l: 'kg' }, { v: 'lb', l: 'lb' }]} /></div>
        <div className="row between" style={{ marginBottom: 14 }}><div><div>Rest timer</div><div className="xs muted">Starts when you tick a set</div></div><Toggle on={st.restOn} onChange={(v) => updateSettings({ restOn: v })} /></div>
        {st.restOn && (
          <div className="row between"><span>Default rest</span>
            <select className="input" style={{ width: 120, height: 40 }} value={st.restSec} onChange={(e) => updateSettings({ restSec: +e.target.value })}>
              {[30, 45, 60, 90, 120, 150, 180, 240, 300].map((s) => <option key={s} value={s}>{s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="section-title">Data</div>
      <div className="list">
        <Link to="/import" className="item"><span className="grow">Import workout spreadsheet</span><Icon name="chev" size={18} /></Link>
        <Link to="/exercises" className="item"><span className="grow">Exercise library</span><Icon name="chev" size={18} /></Link>
        <button className="item" onClick={async () => download(await exportJSON(), `overload-backup-${stamp}.json`)}><span className="grow">Back up everything (JSON)</span></button>
        <button className="item" onClick={async () => download(await exportCSV(), `overload-sets-${stamp}.csv`)}><span className="grow">Export sets (CSV, opens in Excel)</span></button>
        <button className="item" onClick={() => fileRef.current?.click()}><span className="grow">Restore from backup</span></button>
      </div>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try { toast(`Restored ${await importJSON(f)} records`); } catch (err: any) { toast(err.message); }
      }} />
      {imports && imports.length > 0 && (
        <div className="card">
          <h3>Spreadsheet imports</h3>
          {imports.map((i) => (
            <div key={i.batch} className="row between" style={{ padding: '6px 0' }}>
              <span className="small">{fmtDate(i.at, { day: 'numeric', month: 'short', year: 'numeric' })} · {i.sessions} workouts, {i.sets} sets</span>
              <button className="btn sm danger" onClick={async () => { if (confirm('Remove everything from this import?')) { await undoImport(i.batch); toast('Import removed'); } }}>Undo</button>
            </div>
          ))}
        </div>
      )}

      <div className="section-title">About</div>
      <div className="card small muted">
        <p style={{ marginTop: 0 }}>Storage on this device: {persisted == null ? 'unknown' : persisted ? 'protected from automatic clearing' : 'not yet protected (install the app to the home screen)'}.</p>
        <p>AI features use Google Gemini's free tier. On the free tier Google may use what is sent to improve its products. Only workout numbers, your exercise notes and scan photos you choose are sent.</p>
        <p style={{ marginBottom: 0 }}>Exercise library: free-exercise-db (public domain).</p>
      </div>
    </div>
  );
}

export const labelOf = (s: string) => ({ off: 'Not set up', 'signed-out': 'Signed out', synced: 'Synced', pending: 'Changes waiting', syncing: 'Syncing…', error: 'Sync error', offline: 'Offline, will sync later' } as Record<string, string>)[s] ?? s;
