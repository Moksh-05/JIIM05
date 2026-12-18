import { bearer, json, supabaseRecords } from './_jiim';

const fitnessTables = ['exercises', 'templates', 'sessions', 'sx', 'sets', 'metrics', 'goals'];

function rpc(id: unknown, result: unknown) { return { jsonrpc: '2.0', id, result }; }
function error(id: unknown, code: number, message: string) { return { jsonrpc: '2.0', id, error: { code, message } }; }

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type,mcp-session-id');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    return res.end();
  }
  if (req.method === 'GET') return json(res, 200, { name: 'JIIM Fitness Data', version: '1.0.0', transport: 'streamable-http' });
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, POST, OPTIONS' });

  let message: any;
  try { message = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
  catch { return json(res, 400, { error: 'Invalid JSON' }); }
  const id = message.id;

  if (message.method === 'notifications/initialized') return res.status(202).end();
  if (message.method === 'initialize') return json(res, 200, rpc(id, {
    protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'jiim-fitness', version: '1.0.0' },
  }));
  if (message.method === 'tools/list') return json(res, 200, rpc(id, {
    tools: [{
      name: 'get_fitness_data',
      description: 'Read the signed-in user’s JIIM workout data from Supabase. This tool is read-only.',
      inputSchema: { type: 'object', properties: {
        start_date: { type: 'string', description: 'Optional inclusive ISO date, such as 2026-01-01.' },
        end_date: { type: 'string', description: 'Optional inclusive ISO date, such as 2026-12-31.' },
        tables: { type: 'array', items: { type: 'string', enum: fitnessTables }, description: 'Optional tables to return.' },
      }},
    }],
  }));
  if (message.method === 'tools/call') {
    const token = bearer(req);
    if (!token) return json(res, 401, { error: 'Sign-in required' }, { 'WWW-Authenticate': 'Bearer' });
    if (message.params?.name !== 'get_fitness_data') return json(res, 200, error(id, -32601, 'Unknown tool'));
    try {
      const args = message.params?.arguments || {};
      const allowed = Array.isArray(args.tables) && args.tables.length ? args.tables.filter((t: string) => fitnessTables.includes(t)) : fitnessTables;
      const rows = (await supabaseRecords(token)).filter((row: any) => allowed.includes(row.tbl));
      const start = typeof args.start_date === 'string' ? args.start_date : '';
      const end = typeof args.end_date === 'string' ? args.end_date : '';
      const filtered = rows.filter((row: any) => {
        const date = String(row.data?.date || row.data?.startedAt || row.data?.updatedAt || row.updated_at || '');
        return (!start || date >= start) && (!end || date.slice(0, 10) <= end);
      });
      return json(res, 200, rpc(id, { content: [{ type: 'text', text: JSON.stringify({ source: 'JIIM', read_only: true, count: filtered.length, records: filtered }) }] }));
    } catch (e: any) {
      return json(res, 200, rpc(id, { content: [{ type: 'text', text: `Unable to read JIIM data: ${e?.message || String(e)}` }], isError: true }));
    }
  }
  return json(res, 200, error(id, -32601, 'Method not found'));
}
