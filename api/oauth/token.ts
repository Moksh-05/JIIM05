import { decode, json, SUPABASE_ANON_KEY, SUPABASE_URL } from '../_jiim.js';
async function validPkce(verifier: string, challenge: string) { if (!challenge) return true; const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)); const bytes = new Uint8Array(digest); let binary = ''; for (const b of bytes) binary += String.fromCharCode(b); return Buffer.from(binary, 'binary').toString('base64url') === challenge; }
export async function POST(request: Request) {
  const form = new URLSearchParams(await request.text()); const code = form.get('code') || ''; const verifier = form.get('code_verifier') || ''; const redirectUri = form.get('redirect_uri') || '';
  if (!code || !verifier) return json(400, { error: 'invalid_request' });
  try { const envelope = decode<any>(code); if (envelope.redirectUri !== redirectUri || !(await validPkce(verifier, envelope.challenge || ''))) return json(400, { error: 'invalid_grant' });
    const upstream = await fetch(new URL('/auth/v1/token?grant_type=pkce', SUPABASE_URL), { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: envelope.supabaseCode, code_verifier: verifier }) });
    return new Response(await upstream.text(), { status: upstream.status, headers: { 'content-type': 'application/json' } });
  } catch { return json(400, { error: 'invalid_grant' }); }
}
