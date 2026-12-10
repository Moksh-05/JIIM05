import { createClient, type Session as AuthSession, type SupabaseClient } from '@supabase/supabase-js';
import { db, getKV, setKV, setSyncHook, SYNCED_TABLES, type SyncedTable } from './db';
import { ensureLibrary } from './library';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null =
  URL && KEY ? createClient(URL, KEY, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true } }) : null;

export type SyncState = 'off' | 'signed-out' | 'synced' | 'pending' | 'syncing' | 'error' | 'offline';
let state: SyncState = supabase ? 'signed-out' : 'off';
let lastError = '';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const onSync = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const syncState = () => ({ state, lastError });
const set = (s: SyncState, err = '') => { state = s; lastError = err; emit(); };

export async function getAuth(): Promise<AuthSession | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function signIn(): Promise<string | null> {
  if (!supabase) return 'Cloud sync is not configured.';
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + '/',
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) {
    set('error', error.message);
    return error.message;
  }
  return null;
}
export async function signOut() {
  await supabase?.auth.signOut();
  set('signed-out');
}

/** Who this device last synced as. Keeps two accounts on one phone from mixing. */
export async function currentOwner(): Promise<string | null> {
  return getKV<string | null>('ownerId', null);
}

async function ensureAccount(user: string) {
  const prev = await getKV<string | null>('ownerId', null);
  if (prev === user) return;
  if (prev) {
    // a different account signed in on this device: start clean, then pull their data
    for (const name of SYNCED_TABLES) await (db as any)[name].clear();
    await db.kv.delete('libVersion');
    await setKV('pullCursor', '1970-01-01T00:00:00Z');
    await setKV('lastSync', 0);
    await ensureLibrary();
  }
  await setKV('ownerId', user);
}

let running: Promise<void> | null = null;

/** Push local changes, then pull remote changes. Last edit wins per record. */
export function syncNow(): Promise<void> {
  if (running) return running;
  running = doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  if (!supabase) return set('off');
  const auth = await getAuth();
  if (!auth) return set('signed-out');
  if (!navigator.onLine) return set('offline');
  set('syncing');
  try {
    const user = auth.user.id;
    await ensureAccount(user);
    // pull first so a newer remote edit is not overwritten by an older local one
    await pull(user);
    for (const name of SYNCED_TABLES) {
      const table = (db as any)[name];
      const dirty: any[] = await table.where('dirty').equals(1).toArray();
      for (let i = 0; i < dirty.length; i += 400) {
        const chunk = dirty.slice(i, i + 400);
        const rows = chunk.map((r) => {
          const { dirty: _d, ...data } = r;
          return { user_id: user, tbl: name, id: r.id, data, updated_at: r.updatedAt, deleted: !!r.deleted };
        });
        const { error } = await supabase.from('records').upsert(rows, { onConflict: 'user_id,tbl,id' });
        if (error) throw error;
        // clear dirty only if the record was not edited again while uploading
        await db.transaction('rw', table, async () => {
          for (const r of chunk) {
            const now = await table.get(r.id);
            if (now && now.updatedAt === r.updatedAt) await table.update(r.id, { dirty: 0 });
          }
        });
      }
    }
    await setKV('lastSync', Date.now());
    set('synced');
    import('./social').then((m) => m.publishMyStats()).catch(() => {});
  } catch (e: any) {
    set('error', e?.message ?? String(e));
  }
}

async function pull(user: string) {
  const since = await getKV<string>('pullCursor', '1970-01-01T00:00:00Z');
  let cursor = since;
  for (;;) {
    const { data, error } = await supabase!
      .from('records')
      .select('tbl,id,data,updated_at,deleted,server_ts')
      .eq('user_id', user)
      .gt('server_ts', cursor)
      .order('server_ts', { ascending: true })
      .limit(1000);
    if (error) throw error;
    if (!data?.length) break;
    for (const row of data) {
      const table = (db as any)[row.tbl as SyncedTable];
      if (!table) continue;
      const local = await table.get(row.id);
      if (!local || (local.updatedAt ?? 0) < row.updated_at || (!local.dirty && local.updatedAt <= row.updated_at)) {
        await table.put({ ...row.data, deleted: row.deleted ? 1 : 0, updatedAt: row.updated_at, dirty: 0 });
      }
    }
    cursor = data[data.length - 1].server_ts;
    await setKV('pullCursor', cursor);
    if (data.length < 1000) break;
  }
}

export async function pendingCount(): Promise<number> {
  let n = 0;
  for (const name of SYNCED_TABLES) n += await (db as any)[name].where('dirty').equals(1).count();
  return n;
}

export function startSyncLoop() {
  setSyncHook(() => void syncNow());
  if (!supabase) return;
  const params = new URLSearchParams(window.location.search);
  const authErr = params.get('error_description') || params.get('error');
  if (authErr) set('error', authErr);
  supabase.auth.onAuthStateChange((_e, s) => { if (s) void syncNow(); else set('signed-out'); });
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => set('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow(); }, 60000);
  void syncNow();
}

/** Access token for calling the AI function. */
export async function accessToken(): Promise<string | null> {
  return (await getAuth())?.access_token ?? null;
}

/** Delete the signed-in account and its cloud data, then wipe this device. Throws with a readable message. */
export async function deleteAccount(): Promise<void> {
  const token = await accessToken();
  if (!token) throw new Error('Sign in first.');
  const r = await fetch('/api/delete-account', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.error ?? `Could not delete the account (${r.status}).`);
  for (const name of SYNCED_TABLES) await (db as any)[name].clear();
  await db.kv.delete('ownerId');
  await db.kv.delete('libVersion');
  await setKV('pullCursor', '1970-01-01T00:00:00Z');
  await ensureLibrary();
  await supabase?.auth.signOut();
  set('signed-out');
}
