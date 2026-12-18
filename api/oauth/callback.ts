import { decode, encode, json } from '../_jiim.js';
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams; const state = q.get('state') || ''; const error = q.get('error'); if (error) return json(400, { error, error_description: q.get('error_description') || '' });
  const code = q.get('code'); if (!code || !state) return json(400, { error: 'invalid_request' });
  try { const envelope = decode<any>(state); const ourCode = encode({ supabaseCode: code, redirectUri: envelope.redirectUri, challenge: envelope.challenge, method: envelope.method }); const target = new URL(envelope.redirectUri); target.searchParams.set('code', ourCode); if (envelope.state) target.searchParams.set('state', envelope.state); return Response.redirect(target.toString(), 302); } catch { return json(400, { error: 'invalid_state' }); }
}
