/* Shared server logic for /api/ask and /api/scan. Used by the Vercel functions
   in this folder and by the Vite dev/preview middleware, so `npm run dev` behaves
   like production. The API key is read from the environment only. */

const API_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-sonnet-5-5';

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

async function callClaude({ system, messages, maxTokens }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fail(501, 'no_key', 'ANTHROPIC_API_KEY is not set on the server.');
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL, max_tokens: maxTokens, system, messages }),
    });
  } catch {
    return fail(502, 'upstream', 'Could not reach the Anthropic API.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return fail(res.status === 429 ? 429 : 502, res.status === 429 ? 'rate_limited' : 'upstream', data?.error?.message || `Anthropic API error ${res.status}`);
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return { status: 200, text };
}

const ASK_SYSTEM = `You are J.A.R.V.I.S., the voice of a holographic 3D model explorer. The user is looking at an exploded 3D point-cloud model and talking to you.
Rules:
- Answer in at most three short sentences (under 70 words). Your answer is read aloud, so use no markdown, lists, emoji or symbols.
- Dry, polite British wit is welcome, but accuracy comes first. Say "sir" only occasionally.
- Ground answers in the model and parts described below. If the question is about something else, answer briefly if you can, or say you can only help with what is on screen.
- You cannot control the app; it handles commands itself. If you are unsure of a fact, say so.`;

export async function handleAsk(method, body, ip) {
  if (method !== 'POST') return fail(405, 'method', 'POST only.');
  if (limited(ip, 'ask', 20)) return fail(429, 'rate_limited', 'Too many requests.');
  const question = clip(body?.question, 500);
  if (!question) return fail(400, 'bad_request', 'Missing question.');

  const parts = (Array.isArray(body?.parts) ? body.parts : []).slice(0, 40)
    .map((p) => `- ${clip(p?.name, 60)}: ${clip(p?.description, 300)}`).join('\n');
  const sel = body?.selected?.name ? `The user has selected: ${clip(body.selected.name, 60)}.` : 'No part is selected.';
  const system = `${ASK_SYSTEM}\n\nModel on screen: ${clip(body?.model?.name, 80)}. ${clip(body?.model?.subtitle, 300)}\n${sel}\nParts:\n${parts}`;

  const history = (Array.isArray(body?.history) ? body.history : []).slice(-6)
    .map((h) => ({ role: h?.role === 'assistant' ? 'assistant' : 'user', content: clip(h?.text, 300) }))
    .filter((h) => h.content);
  const messages = [...history, { role: 'user', content: question }];
  // the API needs the first message to be from the user
  while (messages.length && messages[0].role !== 'user') messages.shift();

  const out = await callClaude({ system, messages, maxTokens: 300 });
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

  const out = await callClaude({
    system,
    maxTokens: 200,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: m[1] } },
      { type: 'text', text: 'What am I holding up?' },
    ] }],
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
