/* Calls to the small server-side proxy (api/ask.js, api/scan.js). The API key
   never reaches the browser. If the server is missing or has no key, questions
   fall back to the part descriptions that ship with the models. */

import { matchPart } from './commands.js';

export class AiUnavailable extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

async function post(path, body, ms = 25000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiUnavailable(data.code || `http_${res.status}`, data.error || `Server said ${res.status}`);
    return data;
  } catch (err) {
    if (err instanceof AiUnavailable) throw err;
    if (err.name === 'AbortError') throw new AiUnavailable('timeout', 'The request timed out.');
    throw new AiUnavailable('offline', 'Could not reach the server.');
  } finally {
    clearTimeout(timer);
  }
}

/** ctx: { model:{name,subtitle}, parts:[{name,description}], selected:{name,description}|null, history:[{role,text}] } */
export async function askClaude(question, ctx) {
  const data = await post('/api/ask', { question, ...ctx });
  return String(data.answer || '').trim();
}

/** image: a data:image/jpeg;base64 URL; models: [{id,name}] */
export async function scanImage(image, models) {
  return post('/api/scan', { image, models }, 30000);
}

/** best answer without a language model: read the part card */
export function localAnswer(question, { parts, selected }) {
  const hit = matchPart(question, parts.map((p) => p.name));
  const part = hit >= 0 ? parts[hit] : selected;
  if (part) return `${part.name}. ${part.description}`;
  return 'I can only read out part descriptions while my language core is offline. Name a part, or select one, and I will tell you what it does.';
}

export const friendlyError = (err) => {
  switch (err.code) {
    case 'no_key': return 'My language core is not configured, sir. Add a GEMINI_API_KEY, which has a free tier, or an ANTHROPIC_API_KEY, on the server.';
    case 'http_404': return 'The /api routes are not deployed, sir. The api folder needs to be in the repository root.';
    case 'bad_key': return `The server rejected its API key, sir. ${String(err.message || '').slice(0, 160)}`.trim();
    case 'rate_limited': return 'My language core is at its limit for the moment, sir. Free tiers allow only a few requests a minute. Try again shortly.';
    case 'timeout': return 'That took too long. Try again in a moment.';
    case 'offline': return 'I cannot reach the server. Questions and scanning need the /api routes running.';
    default: return `I hit a snag: ${err.message}`;
  }
};
