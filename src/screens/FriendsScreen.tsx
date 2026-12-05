import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Empty, Icon, plural, Seg, Sheet, toast, TopBar } from '../components/ui';
import { useSettings } from '../lib/settings';
import {
  cleanUsername,
  createChallenge,
  findByUsername,
  loadSocialHub,
  removeFriend,
  respondChallenge,
  respondFriend,
  saveMyProfile,
  sendFriendRequest,
  sendNudge,
  type ChallengeMetric,
  type SocialHub,
  type SocialProfile,
} from '../lib/social';
import { DAY, fmtDate } from '../lib/stats';
import { signIn, supabase } from '../lib/sync';
import { fromKg } from '../lib/units';
import { useAccount } from './SettingsScreen';

const QUICK_NUDGES = ['Time to hit the gym!', 'Match my workout today', 'Nice PR! Keep pushing'];

export default function FriendsScreen() {
  const st = useSettings();
  const account = useAccount();
  const loc = useLocation();
  const [hub, setHub] = useState<SocialHub | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // username claim form
  const [handleInput, setHandleInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [savingHandle, setSavingHandle] = useState(false);

  // add / challenge by @username
  const [searchHandle, setSearchHandle] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // modals
  const [selectedFriend, setSelectedFriend] = useState<SocialProfile | null>(null);
  const [challengeTarget, setChallengeTarget] = useState<SocialProfile | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      setHub(await loadSocialHub());
    } catch (e: any) {
      setErr(e?.message ?? 'Could not load friends.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh, account?.email]);

  // Pre-fill @username if opened via ?challenge=@username
  useEffect(() => {
    const q = new URLSearchParams(loc.search).get('challenge');
    if (q) setSearchHandle(cleanUsername(q));
  }, [loc.search]);

  useEffect(() => {
    if (account && !nameInput) setNameInput(account.name);
  }, [account, nameInput]);

  const myId = hub?.me?.user_id ?? '';

  const acceptedFriends = useMemo(() => {
    if (!hub || !myId) return [];
    return hub.friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => {
        const fid = f.requester_id === myId ? f.addressee_id : f.requester_id;
        return { friendshipId: f.id, profile: hub.profiles.get(fid) };
      })
      .filter((x): x is { friendshipId: string; profile: SocialProfile } => !!x.profile);
  }, [hub, myId]);

  const incomingRequests = useMemo(() => {
    if (!hub || !myId) return [];
    return hub.friendships
      .filter((f) => f.status === 'pending' && f.addressee_id === myId)
      .map((f) => ({ friendship: f, profile: hub.profiles.get(f.requester_id) }))
      .filter((x): x is { friendship: typeof hub.friendships[number]; profile: SocialProfile } => !!x.profile);
  }, [hub, myId]);

  const leaderboard = useMemo(() => {
    if (!hub?.me) return [];
    const all = [hub.me, ...acceptedFriends.map((f) => f.profile)];
    return all.sort((a, b) => b.week_sessions - a.week_sessions || b.streak_weeks - a.streak_weeks || b.week_volume_kg - a.week_volume_kg);
  }, [hub?.me, acceptedFriends]);

  const shareLink = hub?.me ? `${window.location.origin}/#/friends?challenge=@${hub.me.username}` : '';

  const copyShare = async () => {
    if (!shareLink) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Challenge me on JIIM', text: `Add me on JIIM (@${hub?.me?.username}) and let's keep each other accountable!`, url: shareLink });
        return;
      } catch { /* fallback to clipboard */ }
    }
    await navigator.clipboard.writeText(shareLink);
    toast('Challenge link copied');
  };

  const claimUsername = async () => {
    setSavingHandle(true);
    try {
      await saveMyProfile(handleInput, nameInput);
      toast('Username saved');
      await refresh();
    } catch (e: any) {
      toast(e?.message ?? 'Could not save username');
    }
    setSavingHandle(false);
  };

  const addByUsername = async () => {
    if (!searchHandle.trim() || busyAction) return;
    setBusyAction(true);
    try {
      const p = await sendFriendRequest(searchHandle);
      toast(`Friend request sent to @${p.username}`);
      setSearchHandle('');
      await refresh();
    } catch (e: any) {
      toast(e?.message ?? 'Could not send request');
    }
    setBusyAction(false);
  };

  const openChallengeByUsername = async () => {
    if (!searchHandle.trim() || busyAction) return;
    setBusyAction(true);
    try {
      const p = await findByUsername(searchHandle);
      if (!p) throw new Error(`No user found with @${cleanUsername(searchHandle)}.`);
      if (p.user_id === myId) throw new Error("You can't challenge yourself.");
      setChallengeTarget(p);
    } catch (e: any) {
      toast(e?.message ?? 'User not found');
    }
    setBusyAction(false);
  };

  const metricVal = (p: SocialProfile, m: ChallengeMetric) =>
    m === 'sessions' ? p.week_sessions : m === 'streak' ? p.streak_weeks : Math.round(fromKg(Number(p.week_volume_kg || 0), st.unit));

  const metricUnit = (m: ChallengeMetric) => (m === 'sessions' ? 'sessions' : m === 'streak' ? 'wk' : st.unit);

  return (
    <div className="main">
      <TopBar title="Friends" sub="Accountability, stats & head-to-head challenges" right={hub?.me ? <button className="btn sm" onClick={refresh} disabled={loading}>Refresh</button> : undefined} />

      {!supabase ? (
        <div className="card">
          <div className="t" style={{ fontWeight: 680, marginBottom: 4 }}>Cloud sync not configured</div>
          <div className="small muted">Add your Supabase keys to use Friends & Challenges.</div>
        </div>
      ) : !account ? (
        <div className="card">
          <div style={{ fontWeight: 680, marginBottom: 6 }}>Sign in to challenge friends</div>
          <div className="small muted" style={{ marginBottom: 14 }}>Sign in with Google to claim a `@username`, compare weekly workouts & PRs, and challenge friends to stay accountable.</div>
          <button className="btn primary block" onClick={() => signIn()} disabled={!navigator.onLine}>Continue with Google</button>
        </div>
      ) : loading && !hub ? (
        <div className="empty">Loading friends…</div>
      ) : hub?.schemaMissing ? (
        <div className="card">
          <div style={{ fontWeight: 680, marginBottom: 6 }}>Database setup needed</div>
          <div className="small muted">Run the updated `supabase/schema.sql` in your Supabase SQL Editor to enable profiles, friends, and challenges.</div>
        </div>
      ) : !hub?.me ? (
        <div className="card">
          <div style={{ fontWeight: 680, marginBottom: 6 }}>Claim your @username</div>
          <div className="small muted" style={{ marginBottom: 14 }}>Share your handle with friends so they can add you, track your consistency, and send challenges.</div>
          <div className="field"><label>Username</label><input className="input" placeholder="e.g. moksh" value={handleInput} onChange={(e) => setHandleInput(cleanUsername(e.target.value))} /></div>
          <div className="field"><label>Display name</label><input className="input" placeholder="Your name" value={nameInput} onChange={(e) => setNameInput(e.target.value)} /></div>
          <button className="btn primary block" disabled={savingHandle || handleInput.length < 3} onClick={claimUsername}>{savingHandle ? 'Saving…' : 'Create profile'}</button>
        </div>
      ) : (
        <>
          {err && <div className="banner quiet down">{err}</div>}

          {/* My handle & share link */}
          <div className="card">
            <div className="row between" style={{ gap: 12 }}>
              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                <span className="avatar">{(hub.me.display_name || hub.me.username)[0].toUpperCase()}</span>
                <div className="grow">
                  <div className="t ellipsis">{hub.me.display_name || hub.me.username}</div>
                  <div className="xs ember">@{hub.me.username}</div>
                </div>
              </div>
              <button className="btn sm primary" onClick={copyShare}>Share link</button>
            </div>
            <div className="stat-row" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--hair)' }}>
              <div><div className="v">{hub.me.week_sessions}/{hub.me.weekly_goal}</div><div className="l">This week</div></div>
              <div><div className="v" style={{ color: 'var(--ember)' }}>{hub.me.streak_weeks}<span className="unit">wk</span></div><div className="l">Streak</div></div>
              <div><div className="v">{Math.round(fromKg(Number(hub.me.week_volume_kg || 0), st.unit)).toLocaleString()}</div><div className="l">Vol ({st.unit})</div></div>
            </div>
          </div>

          {/* Add or challenge by username */}
          <section className="section">
            <div className="section-title"><span>Challenge or add a friend</span></div>
            <div className="card">
              <div className="row" style={{ gap: 8 }}>
                <input className="input search grow" placeholder="Enter friend's @username" value={searchHandle} onChange={(e) => setSearchHandle(cleanUsername(e.target.value))} />
              </div>
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button className="btn grow" disabled={!searchHandle || busyAction} onClick={addByUsername}>Add friend</button>
                <button className="btn primary grow" disabled={!searchHandle || busyAction} onClick={openChallengeByUsername}>Challenge</button>
              </div>
            </div>
          </section>

          {/* Incoming friend requests */}
          {incomingRequests.length > 0 && (
            <section className="section">
              <div className="section-title"><span>Friend requests</span><span className="note">{incomingRequests.length}</span></div>
              <div className="list">
                {incomingRequests.map(({ friendship, profile }) => (
                  <div key={friendship.id} className="item">
                    <span className="avatar">{(profile.display_name || profile.username)[0].toUpperCase()}</span>
                    <div className="grow">
                      <div className="t ellipsis">{profile.display_name || profile.username}</div>
                      <div className="s">@{profile.username}</div>
                    </div>
                    <button className="btn sm" onClick={async () => { await respondFriend(friendship.id, false); await refresh(); }}>Decline</button>
                    <button className="btn sm primary" onClick={async () => { await respondFriend(friendship.id, true); toast(`Added @${profile.username}`); await refresh(); }}>Accept</button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Challenges */}
          <section className="section">
            <div className="section-title"><span>Challenges</span><span className="note">{hub.challenges.filter((c) => c.status === 'active' || c.status === 'pending').length} active</span></div>
            {hub.challenges.filter((c) => c.status !== 'declined').length === 0 ? (
              <div className="card quiet small muted">No challenges yet. Enter a friend's `@username` above or tap any friend below to start one.</div>
            ) : (
              <div className="col" style={{ gap: 10 }}>
                {hub.challenges.filter((c) => c.status !== 'declined').map((c) => {
                  const otherId = c.creator_id === myId ? c.opponent_id : c.creator_id;
                  const opp = hub.profiles.get(otherId);
                  if (!opp || !hub.me) return null;
                  const myVal = metricVal(hub.me, c.metric);
                  const oppVal = metricVal(opp, c.metric);
                  const targetDisp = c.metric === 'volume' ? Math.round(fromKg(Number(c.target), st.unit)) : Number(c.target);
                  const daysLeft = Math.max(0, Math.ceil((c.ends_at - Date.now()) / DAY));
                  const isIncoming = c.status === 'pending' && c.opponent_id === myId;
                  return (
                    <div key={c.id} className="card" style={{ marginBottom: 0 }}>
                      <div className="row between" style={{ marginBottom: 8 }}>
                        <div>
                          <div className="t" style={{ fontWeight: 680 }}>{c.title}</div>
                          <div className="xs muted">vs @{opp.username} · {daysLeft > 0 ? `${daysLeft}d left` : 'Ended'}</div>
                        </div>
                        <span className={'chip ' + (c.status === 'active' ? (myVal >= oppVal ? 'up' : 'ember') : '')}>
                          {c.status === 'pending' ? (isIncoming ? 'Invited you' : 'Pending') : myVal > oppVal ? 'Leading' : myVal === oppVal ? 'Tied' : 'Behind'}
                        </span>
                      </div>
                      <div className="col" style={{ gap: 8, marginTop: 10 }}>
                        <div>
                          <div className="row between xs"><span>You</span><span className="num">{myVal} / {targetDisp} {metricUnit(c.metric)}</span></div>
                          <div className="progress" style={{ marginTop: 4 }}><div style={{ width: `${Math.min(100, (myVal / Math.max(1, targetDisp)) * 100)}%` }} /></div>
                        </div>
                        <div>
                          <div className="row between xs muted"><span>@{opp.username}</span><span className="num">{oppVal} / {targetDisp} {metricUnit(c.metric)}</span></div>
                          <div className="progress" style={{ marginTop: 4 }}><div style={{ width: `${Math.min(100, (oppVal / Math.max(1, targetDisp)) * 100)}%`, background: 'var(--faint)' }} /></div>
                        </div>
                      </div>
                      {isIncoming && (
                        <div className="row" style={{ gap: 8, marginTop: 12 }}>
                          <button className="btn sm grow" onClick={async () => { await respondChallenge(c.id, false); await refresh(); }}>Decline</button>
                          <button className="btn sm primary grow" onClick={async () => { await respondChallenge(c.id, true); toast('Challenge accepted!'); await refresh(); }}>Accept challenge</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Friends Leaderboard & Stats */}
          <section className="section">
            <div className="section-title"><span>Leaderboard &amp; friend stats</span><span className="note">This week</span></div>
            {acceptedFriends.length === 0 ? (
              <Empty title="No friends added yet">Share your link above or enter a friend's `@username` to compare workouts, streaks, and PRs.</Empty>
            ) : (
              <div className="list">
                {leaderboard.map((p, idx) => {
                  const isMe = p.user_id === myId;
                  return (
                    <button key={p.user_id} className="item" onClick={() => !isMe && setSelectedFriend(p)}>
                      <span className="num muted" style={{ width: 20, textAlign: 'center', fontWeight: 700 }}>{idx + 1}</span>
                      <span className="avatar">{(p.display_name || p.username)[0].toUpperCase()}</span>
                      <div className="grow">
                        <div className="t ellipsis">{p.display_name || p.username}{isMe ? ' (You)' : ''}</div>
                        <div className="s ellipsis">@{p.username} · {p.streak_weeks}w streak · {plural(p.total_sessions, 'workout')}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="value">{p.week_sessions}/{p.weekly_goal}</div>
                        <div className="xs faint">this wk</div>
                      </div>
                      {!isMe && <Icon name="chev" size={16} />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Accountability Nudges */}
          {hub.nudges.length > 0 && (
            <section className="section">
              <div className="section-title"><span>Accountability feed</span></div>
              <div className="list">
                {hub.nudges.slice(0, 8).map((n) => {
                  const from = hub.profiles.get(n.from_id);
                  const to = hub.profiles.get(n.to_id);
                  const isMine = n.from_id === myId;
                  return (
                    <div key={n.id} className="item">
                      <div className="grow">
                        <div className="t">{isMine ? `You → @${to?.username ?? 'friend'}` : `@${from?.username ?? 'friend'} nudged you`}</div>
                        <div className="s">{n.message}</div>
                      </div>
                      <span className="xs faint">{fmtDate(new Date(n.created_at).getTime())}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Friend Detail & Accountability Sheet */}
      {selectedFriend && (
        <Sheet open onClose={() => setSelectedFriend(null)} title={`@${selectedFriend.username}`}>
          <div className="row" style={{ gap: 12, marginBottom: 14 }}>
            <span className="avatar">{(selectedFriend.display_name || selectedFriend.username)[0].toUpperCase()}</span>
            <div className="grow">
              <div className="t">{selectedFriend.display_name || selectedFriend.username}</div>
              <div className="xs muted">
                {selectedFriend.last_workout_at
                  ? `Last: ${selectedFriend.last_workout_name || 'Workout'} · ${fmtDate(selectedFriend.last_workout_at)}`
                  : 'No workouts logged yet'}
              </div>
            </div>
          </div>
          <div className="stat-row" style={{ padding: '12px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)' }}>
            <div><div className="v">{selectedFriend.week_sessions}/{selectedFriend.weekly_goal}</div><div className="l">This week</div></div>
            <div><div className="v" style={{ color: 'var(--ember)' }}>{selectedFriend.streak_weeks}<span className="unit">wk</span></div><div className="l">Streak</div></div>
            <div><div className="v">{selectedFriend.total_sessions}</div><div className="l">Total</div></div>
            <div><div className="v">{Math.round(fromKg(Number(selectedFriend.week_volume_kg || 0), st.unit)).toLocaleString()}</div><div className="l">Vol ({st.unit})</div></div>
          </div>

          {Array.isArray(selectedFriend.top_prs) && selectedFriend.top_prs.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="xs muted" style={{ marginBottom: 8 }}>Top PRs</div>
              <div className="list">
                {selectedFriend.top_prs.map((pr, i) => (
                  <div key={i} className="item">
                    <span className="grow ellipsis t">{pr.name}</span>
                    <span className="value">{pr.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <div className="xs muted" style={{ marginBottom: 8 }}>Send accountability nudge</div>
            <div className="chips">
              {QUICK_NUDGES.map((msg) => (
                <button key={msg} className="chip" style={{ height: 34 }} onClick={async () => {
                  await sendNudge(selectedFriend.user_id, msg);
                  toast(`Nudged @${selectedFriend.username}`);
                  setSelectedFriend(null);
                  await refresh();
                }}>{msg}</button>
              ))}
            </div>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 18 }}>
            <button className="btn primary grow" onClick={() => { const p = selectedFriend; setSelectedFriend(null); setChallengeTarget(p); }}>Challenge @{selectedFriend.username}</button>
            {acceptedFriends.find((f) => f.profile.user_id === selectedFriend.user_id) && (
              <button className="btn danger" onClick={async () => {
                const f = acceptedFriends.find((x) => x.profile.user_id === selectedFriend.user_id);
                if (f) await removeFriend(f.friendshipId);
                setSelectedFriend(null);
                toast('Removed friend');
                await refresh();
              }}>Remove</button>
            )}
          </div>
        </Sheet>
      )}

      {/* Create Challenge Sheet */}
      {challengeTarget && (
        <ChallengeSheet
          opponent={challengeTarget}
          unit={st.unit}
          onClose={() => setChallengeTarget(null)}
          onCreated={async () => { setChallengeTarget(null); await refresh(); }}
        />
      )}
    </div>
  );
}

function ChallengeSheet({ opponent, unit, onClose, onCreated }: { opponent: SocialProfile; unit: 'kg' | 'lb'; onClose: () => void; onCreated: () => void }) {
  const [metric, setMetric] = useState<ChallengeMetric>('sessions');
  const [title, setTitle] = useState('4 workouts this week');
  const [target, setTarget] = useState('4');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);

  const onMetric = (m: ChallengeMetric) => {
    setMetric(m);
    if (m === 'sessions') { setTitle('4 workouts this week'); setTarget('4'); }
    else if (m === 'volume') { setTitle(`Lift 10,000 ${unit} this week`); setTarget('10000'); }
    else { setTitle('4-week consistency streak'); setTarget('4'); }
  };

  const submit = async () => {
    const t = parseFloat(target);
    const d = parseInt(days, 10) || 7;
    if (!title.trim() || isNaN(t) || t <= 0 || busy) return;
    setBusy(true);
    try {
      const targetKg = metric === 'volume' && unit === 'lb' ? Math.round(t * 0.45359237) : t;
      await createChallenge({ opponentId: opponent.user_id, title, metric, target: targetKg, days: d });
      toast(`Challenge sent to @${opponent.username}`);
      onCreated();
    } catch (e: any) {
      toast(e?.message ?? 'Could not create challenge');
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title={`Challenge @${opponent.username}`}>
      <div className="field">
        <label>Challenge type</label>
        <Seg value={metric} onChange={onMetric} options={[{ v: 'sessions', l: 'Workouts' }, { v: 'volume', l: `Volume (${unit})` }, { v: 'streak', l: 'Streak' }]} />
      </div>
      <div className="field"><label>Title</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="field"><label>Target ({metric === 'sessions' ? 'workouts' : metric === 'streak' ? 'weeks' : unit})</label><input className="input num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></div>
        <div className="field"><label>Duration (days)</label><input className="input num" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></div>
      </div>
      <button className="btn primary block" disabled={busy || !title.trim()} onClick={submit}>{busy ? 'Sending…' : 'Send challenge'}</button>
    </Sheet>
  );
}
