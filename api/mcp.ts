import { bearer, json, supabaseRecords } from './_jiim.js';

const fitnessTables = ['exercises', 'templates', 'sessions', 'sx', 'sets', 'metrics', 'goals'];
function rpc(id: unknown, result: unknown) { return { jsonrpc: '2.0', id, result }; }
function error(id: unknown, code: number, message: string) { return { jsonrpc: '2.0', id, error: { code, message } }; }
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,mcp-session-id', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };

export async function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }
export async function GET() { return json(200, { name: 'JIIM Fitness Data', version: '1.0.0', transport: 'streamable-http' }, cors); }
export async function POST(request: Request) {
  let message: any;
  try { message = await request.json(); } catch { return json(400, { error: 'Invalid JSON' }, cors); }
  const id = message.id;
  if (message.method === 'notifications/initialized') return new Response(null, { status: 202, headers: cors });
  if (message.method === 'initialize') return json(200, rpc(id, { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'jiim-fitness', version: '1.0.0' } }), cors);
  if (message.method === 'tools/list') return json(200, rpc(id, { tools: [{ name: 'get_fitness_data', description: 'Read the signed-in user’s JIIM workout data from Supabase. This tool is read-only.', inputSchema: { type: 'object', properties: { start_date: { type: 'string' }, end_date: { type: 'string' }, tables: { type: 'array', items: { type: 'string', enum: fitnessTables } } } } }] }), cors);
  if (message.method === 'tools/call') {
    const token = bearer(request);
    if (!token) return json(401, { error: 'Sign-in required' }, { ...cors, 'WWW-Authenticate': 'Bearer' });
    if (message.params?.name !== 'get_fitness_data') return json(200, error(id, -32601, 'Unknown tool'), cors);
    try {
      const args = message.params?.arguments || {};
      const allowed = Array.isArray(args.tables) && args.tables.length ? args.tables.filter((t: string) => fitnessTables.includes(t)) : fitnessTables;
      const rows = (await supabaseRecords(token)).filter((row: any) => allowed.includes(row.tbl));
      const start = typeof args.start_date === 'string' ? args.start_date : ''; const end = typeof args.end_date === 'string' ? args.end_date : '';
      const filtered = rows.filter((row: any) => { const date = String(row.data?.date || row.data?.startedAt || row.data?.updatedAt || row.updated_at || ''); return (!start || date >= start) && (!end || date.slice(0, 10) <= end); });
      return json(200, rpc(id, { content: [{ type: 'text', text: JSON.stringify({ source: 'JIIM', read_only: true, count: filtered.length, records: filtered }) }] }), cors);
    } catch (e: any) {
      return json(200, rpc(id, { content: [{ type: 'text', text: `Unable to read JIIM data: ${e?.message || String(e)}` }], isError: true }), cors);
    }
  }
  return json(200, error(id, -32601, 'Method not found'), cors);
}
