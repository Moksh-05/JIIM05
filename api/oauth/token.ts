import { decode, json, SUPABASE_ANON_KEY, SUPABASE_URL } from '../_jiim';

function formBody(req: any) {
  if (typeof req.body === 'string') return new URLSearchParams(req.body);
  return new URLSearchParams(Object.entries(req.body || {}).map(([k, v]) => [k, String(v)]));
}

async function validPkce(verifier: string, challenge: string) {
  if (!challenge) return true;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const bytes = new Uint8Array(digest);
  let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
  const actual = Buffer.from(binary, 'binary').toString('base64url');
  return actual === challenge;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const form = formBody(req);
  const code = form.get('code') || '';
  const verifier = form.get('code_verifier') || '';
  const redirectUri = form.get('redirect_uri') || '';
  if (!code || !verifier) return json(res, 400, { error: 'invalid_request' });
  try {
    const envelope = decode<any>(code);
    if (envelope.redirectUri !== redirectUri || !(await validPkce(verifier, envelope.challenge || ''))) {
      return json(res, 400, { error: 'invalid_grant' });
    }
    const upstream = await fetch(new URL('/auth/v1/token?grant_type=pkce', SUPABASE_URL), {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: envelope.supabaseCode, code_verifier: verifier }),
    });
    const body = await upstream.text();
    return res.status(upstream.status).set({ 'Content-Type': 'application/json' }).send(body);
  } catch {
    return json(res, 400, { error: 'invalid_grant' });
  }
}
