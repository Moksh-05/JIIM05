const env = (globalThis as any).process?.env ?? {};

export const SUPABASE_URL = env.VITE_SUPABASE_URL || 'https://yohltnqnwxnmotnjysfg.supabase.co';
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5BFgbK0erAQZ_xNtgS7XOw_jE448t8D';

export function json(res: any, status: number, body: unknown, headers: Record<string,string> = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
}

export function redirect(res: any, location: string) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.end();
}

export function bearer(req: any): string | null {
  const value = String(req.headers?.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : null;
}

export function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decode<T>(value: string): T {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
}

export async function supabaseRecords(token: string) {
  const url = new URL('/rest/v1/records', SUPABASE_URL);
  url.searchParams.set('select', 'tbl,id,data,updated_at,deleted,server_ts');
  url.searchParams.set('deleted', 'eq.false');
  url.searchParams.set('order', 'server_ts.desc');
  url.searchParams.set('limit', '1000');
  const response = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase request failed (${response.status}): ${body.slice(0, 300)}`);
  return JSON.parse(body);
}
