import { decode, encode, json, redirect } from '../_jiim';

export default function handler(req: any, res: any) {
  const q = new URL(req.url, 'https://jiim-app.vercel.app').searchParams;
  const state = q.get('state') || '';
  const error = q.get('error');
  if (error) return json(res, 400, { error, error_description: q.get('error_description') || '' });
  const code = q.get('code');
  if (!code || !state) return json(res, 400, { error: 'invalid_request' });
  try {
    const envelope = decode<any>(state);
    const ourCode = encode({ supabaseCode: code, redirectUri: envelope.redirectUri, challenge: envelope.challenge, method: envelope.method });
    const target = new URL(envelope.redirectUri);
    target.searchParams.set('code', ourCode);
    if (envelope.state) target.searchParams.set('state', envelope.state);
    return redirect(res, target.toString());
  } catch { return json(res, 400, { error: 'invalid_state' }); }
}
