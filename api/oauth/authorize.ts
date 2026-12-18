import { encode, json, SUPABASE_URL } from '../_jiim.js';
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams; const redirectUri = q.get('redirect_uri') || ''; const state = q.get('state') || ''; const challenge = q.get('code_challenge') || ''; const method = q.get('code_challenge_method') || 'S256';
  if (!redirectUri.startsWith('https://') && !redirectUri.startsWith('http://localhost')) return json(400, { error: 'Unsupported redirect_uri' });
  const envelope = encode({ redirectUri, state, challenge, method }); const target = new URL('/auth/v1/authorize', SUPABASE_URL);
  target.searchParams.set('provider', 'google'); target.searchParams.set('redirect_to', 'https://jiim-app.vercel.app/api/oauth/callback'); target.searchParams.set('state', envelope);
  if (challenge) { target.searchParams.set('code_challenge', challenge); target.searchParams.set('code_challenge_method', method); }
  return Response.redirect(target.toString(), 302);
}
