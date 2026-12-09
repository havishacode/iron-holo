/* Shared server logic for /api/ask and /api/scan. Used by the Vercel functions
   in this folder and by the Vite dev/preview middleware, so `npm run dev` behaves
   like production. The API key is read from the environment only. */

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5-5';
// Two Google back-ends share one request format but differ in address and model availability.
//  - Gemini Developer API: keys from aistudio.google.com, they start with "AIza"
//  - Vertex AI express mode: keys from Google Cloud, they start with "AQ."
const GEMINI_URL = {
  gemini: (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  vertex: (model) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
};
// tried in order; the next one is used if a model is unavailable to your key
const DEFAULT_GEMINI_MODELS = {
  gemini: 'gemini-3.5-flash-lite,gemini-3.5-flash',
  vertex: 'gemini-2.5-flash,gemini-2.5-flash-lite,gemini-3.5-flash-lite,gemini-3.5-flash',
};

const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
/** GEMINI_BACKEND=gemini|vertex forces one; otherwise it is guessed from the key's prefix */
function geminiBackend() {
  const forced = String(process.env.GEMINI_BACKEND || '').toLowerCase();
  if (forced === 'gemini' || forced === 'vertex') return forced;
  return geminiKey().startsWith('AQ.') ? 'vertex' : 'gemini';
}

/* ---- tiny per-instance rate limiter (best effort; use Vercel's firewall for real limits) ---- */
const hits = new Map();
function limited(ip, key, max, windowMs = 60000) {
  const now = Date.now();
  const k = `${key}:${ip}`;
  const list = (hits.get(k) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const fail = (status, code, error) => ({ status, body: { code, error } });

/** which provider to use: AI_PROVIDER forces one, otherwise whichever key is set (Gemini first) */
function provider() {
  const gem = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const ant = process.env.ANTHROPIC_API_KEY;
  const forced = String(process.env.AI_PROVIDER || '').toLowerCase();
  if (forced === 'anthropic' && ant) return 'anthropic';
  if (forced === 'gemini' && gem) return 'gemini';
  if (gem) return 'gemini';
  if (ant) return 'anthropic';
  return null;
}

/* messages are { role: 'user' | 'assistant', text, image?: { mime, data } } */
async function callAnthropic({ system, messages, maxTokens }) {
  let res;
  try {
    res = await fetch(ANTHROPIC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL,
        max_tokens: maxTokens,
        system,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.image
            ? [{ type: 'image', source: { type: 'base64', media_type: m.image.mime, data: m.image.data } }, { type: 'text', text: m.text }]
            : m.text,
        })),
      }),
    });
  } catch {
    return fail(502, 'upstream', 'Could not reach the Anthropic API.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) return fail(502, 'bad_key', data?.error?.message || 'The API key was rejected.');
  if (!res.ok) return fail(res.status === 429 ? 429 : 502, res.status === 429 ? 'rate_limited' : 'upstream', data?.error?.message || `Anthropic API error ${res.status}`);
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return text ? { status: 200, text } : fail(502, 'upstream', 'The model returned no text.');
}

async function callGemini({ system, messages, maxTokens, json }) {
  const key = geminiKey();
  const backend = geminiBackend();
  const models = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODELS[backend]).split(',').map((m) => m.trim()).filter(Boolean);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [...(m.image ? [{ inlineData: { mimeType: m.image.mime, data: m.image.data } }] : []), { text: m.text }],
    })),
    // generous cap: some Gemini models spend part of the budget on hidden reasoning
    generationConfig: { maxOutputTokens: Math.max(maxTokens * 3, 800), temperature: 0.6, ...(json ? { responseMimeType: 'application/json' } : {}) },
  });

  let last = fail(502, 'upstream', 'No Gemini model answered.');
  for (const model of models) {
    let res;
    try {
      res = await fetch(GEMINI_URL[backend](model), { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body });
    } catch {
      return fail(502, 'upstream', 'Could not reach the Gemini API.');
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
      if (text) return { status: 200, text };
      last = fail(502, 'upstream', 'Gemini returned no text (the answer may have been blocked).');
      continue;
    }
    const msg = data?.error?.message || `Gemini API error ${res.status}`;
    if (res.status === 429) return fail(429, 'rate_limited', msg);
    if (res.status === 401 || res.status === 403 || /api key/i.test(msg)) return fail(502, 'bad_key', msg);
    last = fail(502, 'upstream', msg); // 404 / 503 and similar: try the next model
  }
  return last;
}

async function callModel(args) {
  const which = provider();
  if (!which) return fail(501, 'no_key', 'No API key is set on the server. Add GEMINI_API_KEY (free tier) or ANTHROPIC_API_KEY.');
  return which === 'gemini' ? callGemini(args) : callAnthropic(args);
}

const ASK_SYSTEM = `You are J.A.R.V.I.S., the voice of a holographic 3D model explorer. The user is looking at an exploded 3D point-cloud model and talking to you.
Rules:
- Answer in at most three short sentences (under 70 words). Your answer is read aloud, so use no markdown, lists, emoji or symbols.
- Dry, polite British wit is welcome, but accuracy comes first. Say "sir" only occasionally.
- Ground answers in the model and parts described below. If the question is about something else, answer briefly if you can, or say you can only help with what is on screen.
- You cannot control the app; it handles commands itself. If you are unsure of a fact, say so.`;

export async function handleAsk(method, body, ip) {
  // GET is a harmless status check: it reports which provider is configured, never the key
  if (method === 'GET') return { status: 200, body: { ok: true, configured: !!provider(), provider: provider(), backend: provider() === 'gemini' ? geminiBackend() : provider() } };
  if (method !== 'POST') return fail(405, 'method', 'POST only.');
  if (limited(ip, 'ask', 20)) return fail(429, 'rate_limited', 'Too many requests.');
  const question = clip(body?.question, 500);
  if (!question) return fail(400, 'bad_request', 'Missing question.');

  const parts = (Array.isArray(body?.parts) ? body.parts : []).slice(0, 40)
    .map((p) => `- ${clip(p?.name, 60)}: ${clip(p?.description, 300)}`).join('\n');
  const sel = body?.selected?.name ? `The user has selected: ${clip(body.selected.name, 60)}.` : 'No part is selected.';
  const system = `${ASK_SYSTEM}\n\nModel on screen: ${clip(body?.model?.name, 80)}. ${clip(body?.model?.subtitle, 300)}\n${sel}\nParts:\n${parts}`;

  const history = (Array.isArray(body?.history) ? body.history : []).slice(-6)
    .map((h) => ({ role: h?.role === 'assistant' ? 'assistant' : 'user', text: clip(h?.text, 300) }))
    .filter((h) => h.text);
  const messages = [...history, { role: 'user', text: question }];
  // the API needs the first message to be from the user
  while (messages.length && messages[0].role !== 'user') messages.shift();

  const out = await callModel({ system, messages, maxTokens: 300 });
  if (out.status !== 200) return out;
  return { status: 200, body: { answer: out.text.replace(/[*_#`]/g, '') } };
}

const SCAN_SYSTEM = `You identify the main physical object a person is holding up to a webcam. Reply with ONLY a JSON object, no other text:
{"label": "2-5 word name of the object", "match": "<id of the matching 3D model, or null>", "comment": "one short sentence in the voice of JARVIS, under 25 words"}
Set "match" to one of the provided ids only when the object is clearly that thing, or a toy, model or picture of it. Otherwise use null. If you cannot see a clear object, use label "nothing clear" and match null.`;

export async function handleScan(method, body, ip) {
  if (method !== 'POST') return fail(405, 'method', 'POST only.');
  if (limited(ip, 'scan', 6)) return fail(429, 'rate_limited', 'Too many requests.');
  const image = String(body?.image || '');
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(image);
  if (!m || image.length > 2_000_000) return fail(400, 'bad_request', 'Send a JPEG data URL under 2 MB.');

  const models = (Array.isArray(body?.models) ? body.models : []).slice(0, 20)
    .map((x) => ({ id: clip(x?.id, 30), name: clip(x?.name, 60) })).filter((x) => x.id);
  const system = `${SCAN_SYSTEM}\n\nAvailable models:\n${models.map((x) => `- ${x.id}: ${x.name}`).join('\n')}`;

  const out = await callModel({
    system,
    maxTokens: 200,
    json: true,
    messages: [{ role: 'user', text: 'What am I holding up?', image: { mime: 'image/jpeg', data: m[1] } }],
  });
  if (out.status !== 200) return out;

  try {
    const json = JSON.parse(out.text.replace(/^```(?:json)?|```$/g, '').trim());
    const match = models.some((x) => x.id === json.match) ? json.match : null;
    return { status: 200, body: { label: clip(json.label, 60) || 'unknown object', match, comment: clip(json.comment, 200) } };
  } catch {
    return fail(502, 'upstream', 'The scanner returned something unreadable.');
  }
}

export const clientIp = (req) =>
  String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();

/** works for Vercel's response object and plain Node/Connect responses */
export function respond(res, out) {
  res.statusCode = out.status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(out.body));
}
