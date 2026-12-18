import { encode, json, SUPABASE_URL } from '../_jiim';

export default function handler(req: any, res: any) {
  const q = new URL(req.url, 'https://jiim-app.vercel.app').searchParams;
  const redirectUri = q.get('redirect_uri') || '';
  const state = q.get('state') || '';
  const challenge = q.get('code_challenge') || '';
  const method = q.get('code_challenge_method') || 'S256';
  if (!redirectUri.startsWith('https://') && !redirectUri.startsWith('http://localhost')) {
    return json(res, 400, { error: 'Unsupported redirect_uri' });
  }
  const callback = `https://jiim-app.vercel.app/api/oauth/callback`;
  const envelope = encode({ redirectUri, state, challenge, method });
  const target = new URL('/auth/v1/authorize', SUPABASE_URL);
  target.searchParams.set('provider', 'google');
  target.searchParams.set('redirect_to', callback);
  target.searchParams.set('state', envelope);
  if (challenge) {
    target.searchParams.set('code_challenge', challenge);
    target.searchParams.set('code_challenge_method', method);
  }
  return res.redirect(302, target.toString());
}
