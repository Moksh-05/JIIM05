// Vercel serverless function: permanently deletes the signed-in person's account and cloud data.
// Needs one extra env var (Vercel > Project > Settings > Environment Variables):
//   SUPABASE_SERVICE_ROLE_KEY   Supabase > Project settings > API > service_role (keep secret, never in the app)
// Also uses VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, same as api/ai.ts.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function POST(request: Request): Promise<Response> {
  const env = process.env;
  const url = env.VITE_SUPABASE_URL;
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return json(501, { error: 'Account deletion is not switched on yet on the server.' });

  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!token) return json(401, { error: 'Sign in again to delete your account.' });
  const u = await fetch(`${url}/auth/v1/user`, { headers: { apikey: env.VITE_SUPABASE_ANON_KEY ?? '', authorization: `Bearer ${token}` } });
  const user = u.ok ? await u.json() : null;
  if (!user?.id) return json(401, { error: 'Sign in again to delete your account.' });
  const id = encodeURIComponent(user.id);

  const admin = { apikey: service, authorization: `Bearer ${service}` };
  // Remove rows first (best effort: tables that do not exist are skipped), then the login itself.
  const rows: [string, string][] = [
    ['records', `user_id=eq.${id}`],
    ['ai_usage', `user_id=eq.${id}`],
    ['nudges', `or=(from_id.eq.${id},to_id.eq.${id})`],
    ['challenges', `or=(creator_id.eq.${id},opponent_id.eq.${id})`],
    ['friendships', `or=(requester_id.eq.${id},addressee_id.eq.${id})`],
    ['profiles', `user_id=eq.${id}`],
  ];
  for (const [table, filter] of rows) await fetch(`${url}/rest/v1/${table}?${filter}`, { method: 'DELETE', headers: admin }).catch(() => {});

  const d = await fetch(`${url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: admin });
  if (!d.ok) return json(502, { error: 'Could not delete the account. Try again, or contact support.' });
  return json(200, { ok: true });
}
