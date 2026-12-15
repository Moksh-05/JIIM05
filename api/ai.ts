// Vercel serverless function: the only place the Gemini key lives.
// Env vars (Vercel > Project > Settings > Environment Variables):
//   GEMINI_API_KEY   from Google AI Studio
//   GEMINI_MODEL     optional, defaults to gemini-flash-latest
//   AI_DAILY_LIMIT   optional, AI requests per person per day (default 40)
//   ALLOWED_EMAILS   optional, comma-separated allowlist. Unset = any signed-in account.
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY  (same values the app uses)

const SYSTEM = `You are a precise, practical strength coach reviewing one person's training log.
Rules:
- The progression results given to you (Progressed / Mixed / Held / Dropped / Stalled) were calculated by fixed rules and are facts. Never recompute or contradict them.
- Weights are in kg. "Effort" is reps left before failure: 2, 1, 0, or Failure.
- Be specific and brief. Plain language. No motivational filler, no emoji.
- When notes mention pain or discomfort: give general technique cues and safer alternatives, and say clearly that sharp or lasting pain needs a physiotherapist. Never diagnose an injury.`;

const TASKS: Record<string, string> = {
  summary: `Review this workout. Output, in this order, with these exact headings:
**What progressed** (one line per exercise that progressed, with the numbers)
**What stalled or dropped** (one line each, with the most likely reason from the data: effort already at 0/Failure, fewer sets, less rest, load jumped too fast, etc.)
**Next session** (2 to 3 concrete targets, e.g. "Lateral raise: stay at 12 kg, aim for 10, 9, 9 reps")
**Form and pain** (only if a note mentions it; otherwise omit this heading)
Keep it under 200 words.`,
  trend: `Review the last several weeks of training. Output with these headings:
**Overall** (2 sentences: is progressive overload happening, with the weekly progression rates)
**Stalls** (each stalled exercise and the most likely reason from the data: effort rising at the same load, fewer sessions, body weight dropping, too many exercises for one muscle, etc.)
**Changes to try** (3 specific, testable changes)
**Form and pain** (only if notes mention it)
Keep it under 300 words.`,
  chat: `You are chatting with the user about their training inside their workout app.
DATA below is their own log for the last 8 weeks (weekly progression rates, each exercise's sessions as [kg, reps or seconds, effort, side, form rating, tagged form issues]; better form at the same load and reps counts as progress, and repeated form issues deserve a mention with a fix, stalls, notes, body weight, PRs).
Use DATA for every fact about them; if DATA does not cover something, say so instead of guessing.
Answer the latest message directly. Keep replies under 150 words unless they ask for detail or a plan. Use short paragraphs or a short list. Ask one clarifying question only if you truly need it.`,
  scan: `This is a photo of a body composition scan printout from a gym machine.
Extract every measurement you can read. Return JSON only, no prose, matching:
{"machine": string|null, "date": "YYYY-MM-DD"|null,
 "fields": [{"key": string, "label": string, "value": number, "unit": string, "confidence": "high"|"medium"|"low"}]}
Use these keys when the measurement exists: weightKg, heightCm, bodyFatPct, muscleKg (skeletal muscle mass), fatMassKg, bmi, bmr, visceralFat, waterL, neckCm, waistCm, hipsCm. Convert weights to kg and lengths to cm. Any other measurement: key "other".
Use "low" confidence when a digit is blurred or you are unsure. Never guess a number you cannot see.`,
  match: `You are matching workout spreadsheet exercise names to an exercise database.
DATA contains:
- "queries": array of {"name": string, "muscle": string}
- "library": array of {"id": string, "name": string, "muscle": string, "equipment": string}

For EACH query in "queries", decide:
1. If an exercise in "library" is the same movement or a clear synonym/variation match (e.g. "Bench Press" -> "Barbell Bench Press - Medium Grip", "Lat Pulldown" -> "Wide-Grip Lat Pulldown", "DB Curl" -> "Dumbbell Bicep Curl", "Pushups" -> "Push-Up"), return {"query": string, "action": "map", "exerciseId": string}.
2. Only if NO library exercise is a reasonable match AND it is a distinct common exercise, return {"query": string, "action": "create", "cleanName": string, "type": "weight"|"bodyweight"|"hold", "equipment": string, "primary": string}.

Return JSON only: {"results": [...]}. Every query must have one result.`,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function POST(request: Request): Promise<Response> {
  const env = process.env;
  if (!env.GEMINI_API_KEY) return json(500, { error: 'GEMINI_API_KEY is not set on the server.' });

  // verify the caller is the signed-in owner
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!token) return json(401, { error: 'Sign in to use AI features.' });
  const u = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY ?? '', authorization: `Bearer ${token}` },
  });
  const user = u.ok ? await u.json() : null;
  if (!user?.id) return json(401, { error: 'Sign in again to use AI features.' });

  // optional allowlist; unset means every signed-in account may use the coach
  const allow = (env.ALLOWED_EMAILS ?? env.ALLOWED_EMAIL ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.includes((user.email ?? '').toLowerCase()))
    return json(403, { error: 'This account is not allowed to use AI features.' });

  // fair-use cap per person per day, counted in the database so it works across devices
  const limit = Number(env.AI_DAILY_LIMIT ?? 40);
  const q = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/ai_use`, {
    method: 'POST',
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY ?? '', authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ max_per_day: limit }),
  });
  if (q.ok) {
    const used = Number(await q.json());
    if (used < 0) return json(429, { error: `You have used today's ${limit} AI requests. It resets tomorrow.` });
  }

  let body: { task: string; data?: unknown; image?: { mime: string; base64: string }; messages?: { role: 'user' | 'model'; text: string }[] };
  try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const instr = TASKS[body.task];
  if (!instr) return json(400, { error: 'Unknown task.' });

  const parts: any[] = [{ text: instr }];
  if (body.data !== undefined) parts.push({ text: 'DATA:\n' + JSON.stringify(body.data) });
  if (body.image) parts.push({ inline_data: { mime_type: body.image.mime, data: body.image.base64 } });
  const contents: any[] = [{ role: 'user', parts }];
  if (body.task === 'chat') {
    const msgs = (body.messages ?? []).filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim()).slice(-20);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json(400, { error: 'No message to answer.' });
    contents.push({ role: 'model', parts: [{ text: 'Understood. I will answer from your data.' }] });
    // Gemini expects alternating turns: merge consecutive messages from the same side
    for (const m of msgs) {
      const prev = contents[contents.length - 1];
      if (prev.role === m.role) prev.parts.push({ text: m.text.slice(0, 4000) });
      else contents.push({ role: m.role, parts: [{ text: m.text.slice(0, 4000) }] });
    }
  }

  const model = env.GEMINI_MODEL || 'gemini-flash-latest';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: body.task === 'scan' || body.task === 'match' ? { responseMimeType: 'application/json', temperature: 0 } : { temperature: 0.4 },
    }),
  });
  const out = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = out?.error?.message ?? `Gemini error ${r.status}`;
    return json(r.status === 429 ? 429 : 502, { error: r.status === 429 ? 'Daily AI limit reached. Try again tomorrow.' : msg });
  }
  const text: string = out?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  return json(200, { text, model });
}
