import { db } from './db';
import { consistency } from './periods';
import { DEFAULTS, type Settings } from './settings';
import { computePRs, DAY, liveSessions, startOfWeek } from './stats';
import { getAuth, supabase } from './sync';

export interface SocialPR {
  name: string;
  label: string;
}

export interface SocialProfile {
  user_id: string;
  username: string;
  display_name: string;
  weekly_goal: number;
  streak_weeks: number;
  week_sessions: number;
  total_sessions: number;
  week_volume_kg: number;
  last_workout_at: number | null;
  last_workout_name: string | null;
  top_prs: SocialPR[];
  updated_at: string;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted';
  created_at: string;
}

export type ChallengeMetric = 'sessions' | 'volume' | 'streak';

export interface Challenge {
  id: string;
  creator_id: string;
  opponent_id: string;
  title: string;
  metric: ChallengeMetric;
  target: number;
  starts_at: number;
  ends_at: number;
  status: 'pending' | 'active' | 'declined' | 'completed';
  created_at: string;
}

export interface Nudge {
  id: string;
  from_id: string;
  to_id: string;
  message: string;
  created_at: string;
}

export const cleanUsername = (s: string) => s.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '');
export const isValidUsername = (s: string) => /^[a-z0-9_]{3,20}$/.test(s);

export async function buildMyStatsSnapshot() {
  const st = { ...DEFAULTS, ...(((await db.kv.get('settings'))?.value as Partial<Settings>) ?? {}) };
  const cons = await consistency('1w', st.weeklyGoal);
  const sessions = (await liveSessions()).filter((s) => s.endedAt != null);
  const last = sessions[sessions.length - 1] ?? null;
  const weekStart = startOfWeek(Date.now());
  const sets = (await db.sets.toArray()).filter((s) => !s.deleted && s.done);
  const weekVolumeKg = Math.round(
    sets
      .filter((s) => s.date >= weekStart && s.kind !== 'warmup')
      .reduce((acc, s) => acc + (s.weightKg ?? 0) * (s.reps ?? 0), 0),
  );

  const exs = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const byEx = new Map<string, typeof sets>();
  for (const s of sets) {
    (byEx.get(s.exerciseId) ?? byEx.set(s.exerciseId, []).get(s.exerciseId)!).push(s);
  }
  const prCandidates: { count: number; pr: SocialPR }[] = [];
  for (const [id, ss] of byEx) {
    const ex = exs.get(id);
    if (!ex) continue;
    const pr = computePRs(ss, ex);
    let label = '';
    if (ex.type === 'hold' && pr.longestHold?.seconds) label = `${pr.longestHold.seconds}s`;
    else if (ex.type === 'bodyweight' && pr.maxReps?.reps) label = `${pr.maxReps.reps} reps`;
    else if (pr.heaviest?.weightKg) label = `${Math.round(pr.heaviest.weightKg * 10) / 10} kg × ${pr.heaviest.reps ?? 1}`;
    if (label) prCandidates.push({ count: ss.length, pr: { name: ex.name, label } });
  }
  const top_prs = prCandidates
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map((x) => x.pr);

  return {
    weekly_goal: st.weeklyGoal,
    streak_weeks: cons.streak,
    week_sessions: cons.thisWeek,
    total_sessions: sessions.length,
    week_volume_kg: weekVolumeKg,
    last_workout_at: last?.startedAt ?? null,
    last_workout_name: last?.name ?? null,
    top_prs,
  };
}

export async function getMyProfile(): Promise<SocialProfile | null> {
  if (!supabase) return null;
  const auth = await getAuth();
  if (!auth) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('user_id', auth.user.id).maybeSingle();
  if (error) throw error;
  return (data as SocialProfile | null) ?? null;
}

export async function saveMyProfile(usernameRaw: string, displayName?: string): Promise<SocialProfile> {
  if (!supabase) throw new Error('Cloud sync is not configured.');
  const auth = await getAuth();
  if (!auth) throw new Error('Sign in with Google in Profile first.');
  const username = cleanUsername(usernameRaw);
  if (!isValidUsername(username)) throw new Error('Username must be 3–20 lowercase letters, numbers, or underscores.');
  const snap = await buildMyStatsSnapshot();
  const display_name = (displayName ?? (auth.user.user_metadata?.full_name as string) ?? username).trim();
  const { data, error } = await supabase
    .from('profiles')
    .upsert({ user_id: auth.user.id, username, display_name, ...snap, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') throw new Error(`@${username} is already taken.`);
    throw error;
  }
  return data as SocialProfile;
}

export async function publishMyStats(): Promise<void> {
  if (!supabase) return;
  const auth = await getAuth();
  if (!auth) return;
  const { data: existing } = await supabase.from('profiles').select('username,display_name').eq('user_id', auth.user.id).maybeSingle();
  if (!existing) return;
  const snap = await buildMyStatsSnapshot();
  await supabase.from('profiles').update({ ...snap, updated_at: new Date().toISOString() }).eq('user_id', auth.user.id);
}

export async function findByUsername(usernameRaw: string): Promise<SocialProfile | null> {
  if (!supabase) throw new Error('Cloud sync is not configured.');
  const username = cleanUsername(usernameRaw);
  if (!username) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('username', username).maybeSingle();
  if (error) throw error;
  return (data as SocialProfile | null) ?? null;
}

export interface SocialHub {
  me: SocialProfile | null;
  profiles: Map<string, SocialProfile>;
  friendships: Friendship[];
  challenges: Challenge[];
  nudges: Nudge[];
  schemaMissing?: boolean;
}

export async function loadSocialHub(): Promise<SocialHub> {
  const empty: SocialHub = { me: null, profiles: new Map(), friendships: [], challenges: [], nudges: [] };
  if (!supabase) return empty;
  const auth = await getAuth();
  if (!auth) return empty;
  try {
    const uid = auth.user.id;
    const [meRes, frRes, chRes, nuRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', uid).maybeSingle(),
      supabase.from('friendships').select('*').or(`requester_id.eq.${uid},addressee_id.eq.${uid}`).order('created_at', { ascending: false }),
      supabase.from('challenges').select('*').or(`creator_id.eq.${uid},opponent_id.eq.${uid}`).order('created_at', { ascending: false }),
      supabase.from('nudges').select('*').or(`from_id.eq.${uid},to_id.eq.${uid}`).order('created_at', { ascending: false }).limit(20),
    ]);
    for (const r of [meRes, frRes, chRes, nuRes]) {
      if (r.error) {
        if (r.error.code === '42P01' || r.error.code === 'PGRST205' || /schema cache|does not exist/i.test(r.error.message)) {
          return { ...empty, schemaMissing: true };
        }
        throw r.error;
      }
    }
    const friendships = (frRes.data ?? []) as Friendship[];
    const challenges = (chRes.data ?? []) as Challenge[];
    const nudges = (nuRes.data ?? []) as Nudge[];
    const ids = new Set<string>([uid]);
    for (const f of friendships) { ids.add(f.requester_id); ids.add(f.addressee_id); }
    for (const c of challenges) { ids.add(c.creator_id); ids.add(c.opponent_id); }
    for (const n of nudges) { ids.add(n.from_id); ids.add(n.to_id); }

    const profiles = new Map<string, SocialProfile>();
    if (ids.size) {
      const { data: profs } = await supabase.from('profiles').select('*').in('user_id', [...ids]);
      for (const p of (profs ?? []) as SocialProfile[]) profiles.set(p.user_id, p);
    }
    return { me: (meRes.data as SocialProfile | null) ?? null, profiles, friendships, challenges, nudges };
  } catch (e: any) {
    if (e?.code === '42P01' || e?.code === 'PGRST205' || /schema cache|does not exist/i.test(e?.message ?? '')) {
      return { ...empty, schemaMissing: true };
    }
    throw e;
  }
}

export async function sendFriendRequest(usernameRaw: string): Promise<SocialProfile> {
  if (!supabase) throw new Error('Cloud sync is not configured.');
  const auth = await getAuth();
  if (!auth) throw new Error('Sign in with Google first.');
  const target = await findByUsername(usernameRaw);
  if (!target) throw new Error(`No user found with @${cleanUsername(usernameRaw)}.`);
  if (target.user_id === auth.user.id) throw new Error("You can't add yourself.");
  const { data: existing } = await supabase
    .from('friendships')
    .select('*')
    .or(`and(requester_id.eq.${auth.user.id},addressee_id.eq.${target.user_id}),and(requester_id.eq.${target.user_id},addressee_id.eq.${auth.user.id})`)
    .maybeSingle();
  if (existing) {
    if ((existing as Friendship).status === 'accepted') throw new Error(`You are already friends with @${target.username}.`);
    throw new Error(`Friend request with @${target.username} is already pending.`);
  }
  const { error } = await supabase.from('friendships').insert({ requester_id: auth.user.id, addressee_id: target.user_id, status: 'pending' });
  if (error) throw error;
  return target;
}

export async function respondFriend(id: string, accept: boolean) {
  if (!supabase) return;
  if (accept) {
    const { error } = await supabase.from('friendships').update({ status: 'accepted' }).eq('id', id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('friendships').delete().eq('id', id);
    if (error) throw error;
  }
}

export async function removeFriend(id: string) {
  if (!supabase) return;
  const { error } = await supabase.from('friendships').delete().eq('id', id);
  if (error) throw error;
}

export async function createChallenge(input: { opponentId: string; title: string; metric: ChallengeMetric; target: number; days: number }) {
  if (!supabase) throw new Error('Cloud sync is not configured.');
  const auth = await getAuth();
  if (!auth) throw new Error('Sign in with Google first.');
  const starts_at = Date.now();
  const ends_at = starts_at + input.days * DAY;
  const { error } = await supabase.from('challenges').insert({
    creator_id: auth.user.id,
    opponent_id: input.opponentId,
    title: input.title.trim(),
    metric: input.metric,
    target: input.target,
    starts_at,
    ends_at,
    status: 'pending',
  });
  if (error) throw error;
}

export async function respondChallenge(id: string, accept: boolean) {
  if (!supabase) return;
  const { error } = await supabase.from('challenges').update({ status: accept ? 'active' : 'declined' }).eq('id', id);
  if (error) throw error;
}

export async function sendNudge(toId: string, message: string) {
  if (!supabase) throw new Error('Cloud sync is not configured.');
  const auth = await getAuth();
  if (!auth) throw new Error('Sign in with Google first.');
  const { error } = await supabase.from('nudges').insert({ from_id: auth.user.id, to_id: toId, message: message.trim() });
  if (error) throw error;
}
