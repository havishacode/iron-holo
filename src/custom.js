/* Custom phrases: matching, reply templates, and parsing "when I say X, say Y".
   Pure functions (no DOM) so they are unit-tested in tests/custom.test.mjs. */

import { normalize, stripWake } from './commands.js';

const MAX = { trigger: 60, reply: 200, step: 60, steps: 12 };
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** the command whose trigger best matches what was said, or null.
    Exact match beats "contains"; multi-word triggers may sit inside a longer sentence. */
export function matchCustom(raw, commands) {
  const t = normalize(raw);
  if (!t) return null;
  const padded = ` ${t} `;
  let best = null, bestScore = 0;
  for (const cmd of commands || []) {
    for (const trig of cmd.triggers || []) {
      const tn = normalize(trig);
      if (tn.length < 3) continue;
      let score = 0;
      if (t === tn) score = 1000 + tn.length;
      else if (tn.includes(' ') && padded.includes(` ${tn} `)) score = tn.length;
      if (score > bestScore) { best = cmd; bestScore = score; }
    }
  }
  return best;
}

/** fill {time} {date} {model} {part}; a list of replies picks one (rng is injectable for tests) */
export function fillReply(reply, vars = {}, rng = Math.random) {
  const text = Array.isArray(reply) ? reply[Math.floor(rng() * reply.length)] : reply;
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars && vars[k] ? String(vars[k]) : k === 'part' ? 'selected part' : m));
}

const splitRun = (s) => s.split(/\s*(?:,|\band then\b|\bthen\b|\band\b)\s*/i).map((x) => clean(x, MAX.step)).filter(Boolean).slice(0, MAX.steps);

/** "when I say X, say Y" | "when I say X, do A and B" | "forget X" | "what have I taught you" */
export function parseTeach(raw) {
  const s = stripWake(String(raw || '')).trim().replace(/[.!?]+$/, '');
  if (!s) return null;

  let m = s.match(/^(?:when|if|whenever) i say ["']?(.+?)["']?,?\s+(?:you |then |jarvis )*(?:say|reply|respond|answer|tell me)(?: with| back)?[:,]?\s+["']?(.+?)["']?$/i);
  if (m) return { kind: 'teach', trigger: clean(m[1], MAX.trigger), reply: clean(m[2], MAX.reply), run: [] };

  m = s.match(/^(?:when|if|whenever) i say ["']?(.+?)["']?,?\s+(?:you |then |jarvis )*(?:do|run|execute|perform)[:,]?\s+(.+)$/i);
  if (m) return { kind: 'teach', trigger: clean(m[1], MAX.trigger), reply: '', run: splitRun(m[2]) };

  m = s.match(/^forget (?:the )?(?:command |phrase )?["']?(.+?)["']?$/i);
  if (m && !/^(it|that|about it|about that)$/i.test(m[1])) return { kind: 'forget', trigger: clean(m[1], MAX.trigger) };

  if (/^(?:list|read|show|what are) (?:me )?(?:my|the) (?:custom|taught) (?:commands|phrases)$|^what have i taught you$/i.test(s)) return { kind: 'list' };
  return null;
}

/** anything read from storage is untrusted: keep only well-formed, size-limited entries */
export function sanitizeCustom(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list.slice(0, 60)) {
    const triggers = (Array.isArray(c?.triggers) ? c.triggers : []).map((t) => clean(t, MAX.trigger)).filter((t) => t.length >= 3).slice(0, 5);
    const reply = clean(Array.isArray(c?.reply) ? c.reply[0] : c?.reply, MAX.reply);
    const run = (Array.isArray(c?.run) ? c.run : []).map((x) => clean(x, MAX.step)).filter(Boolean).slice(0, MAX.steps);
    if (triggers.length && (reply || run.length)) out.push({ triggers, reply, run });
  }
  return out;
}
