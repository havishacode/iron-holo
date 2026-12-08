/* Turns what the user said or typed into an intent object. No DOM, no Three.js,
   so it is unit-tested in tests/commands.test.mjs.

   ctx = {
     assembling: boolean,            // the assembly guide is open
     parts: string[],                // part names of the current model
     models: [{ id, aliases[] }],    // every model and the words that name it
     selected: number,               // selected part index or -1
   } */

const WAKE_RE = /\b(?:(?:hey|ok|okay|yo)\s+)?(?:jarvis|jarvas|jarvus|jervis|garvis|gervais|jarves|jarvice)\b[\s,.:;!-]*/i;

export function stripWake(raw) {
  return String(raw || '').replace(WAKE_RE, '').trim();
}

export function normalize(raw) {
  let t = stripWake(String(raw || '')).toLowerCase();
  t = t.replace(/[’]/g, "'").replace(/[^a-z0-9%'\s-]/g, ' ');
  t = t.replace(/\b(please|kindly|could you|can you|would you|will you|go ahead and|for me|sir|buddy|mate)\b/g, ' ');
  t = t.replace(/\bi(?:'d| would) like (?:you )?to\b|\bi (?:want|need) (?:you )?to\b/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

const NUM_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

/** 0..1 from "50 percent", "halfway", "all the way", "a little" … or null */
export function parseAmount(t) {
  const m = t.match(/(\d{1,3})\s*(?:%|percent)/);
  if (m) return Math.min(100, Number(m[1])) / 100;
  const w = t.match(/\b(zero|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\s*(?:%|percent)/);
  if (w) return NUM_WORDS[w[1]] / 100;
  if (/\b(half ?way|half|middle)\b/.test(t)) return 0.5;
  if (/\b(all the way|fully|completely|entirely|maximum|max|full)\b/.test(t)) return 1;
  if (/\b(a little|a bit|slightly|somewhat)\b/.test(t)) return 0.3;
  return null;
}

const STOP = new Set(['and', 'the', 'of', 'a', 'an']);
const stem = (w) => w.replace(/(es|s)$/, '');
const tokens = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));

/** index of the part named in the utterance, or -1 */
export function matchPart(t, parts) {
  const said = new Set(tokens(t).map(stem));
  let best = -1, bestScore = 0, bestLen = 0;
  parts.forEach((name, i) => {
    const toks = tokens(name);
    let score = 0, len = 0;
    for (const tok of toks) {
      if (tok.length < 2) continue;
      if (said.has(stem(tok))) { score += 1; len += tok.length; }
    }
    if (score > bestScore || (score === bestScore && score > 0 && len > bestLen)) {
      best = i; bestScore = score; bestLen = len;
    }
  });
  return bestScore > 0 ? best : -1;
}

/** id of the model named in the utterance (longest alias wins), or null */
export function matchModel(t, models) {
  let best = null, bestLen = 0;
  for (const m of models || []) {
    for (const a of m.aliases || []) {
      const re = new RegExp(`\\b${a}\\b`);
      if (re.test(t) && a.length > bestLen) { best = m.id; bestLen = a.length; }
    }
  }
  return best;
}

const ON = /\b(show|enable|activate|turn on|switch on|bring up|engage|display|open)\b|\b(?:hud|labels?|skeleton|overlay|feed|camera) on\b/;
const OFF = /\b(hide|disable|deactivate|turn off|switch off|kill|remove|dismiss|close|off)\b/;
const onOff = (t) => (OFF.test(t) ? false : ON.test(t) ? true : null);

export function parseCommand(raw, ctx = {}) {
  const t = normalize(raw);
  const parts = ctx.parts || [];
  const assembling = !!ctx.assembling;
  if (!t) return { type: 'none' };

  /* ---- small talk ---- */
  if (/^(hello|hi|hey|good (morning|afternoon|evening|night)|are you there|you there|wake up|daddy's home)$/.test(t)) return { type: 'greet' };
  if (/^(thanks|thank you|cheers|nice|great|great job|well done|good job|perfect|brilliant)$/.test(t)) return { type: 'thanks' };
  if (/^(help|what can you do|what commands( do you know)?|list (the )?commands|show (me )?(the )?commands|how do i use (this|you))$/.test(t)) return { type: 'help' };
  if (/\b(power up|suit up|boot up|initiali[sz]e (the )?(system|hud|interface))\b/.test(t)) return { type: 'powerup' };
  if (/\b(stop listening|go to sleep|stand ?by|that'?ll be all|that will be all|dismissed|power down)\b/.test(t)) return { type: 'sleep' };

  /* ---- interface toggles ---- */
  if (/\b(hud|heads up display|overlay)\b/.test(t)) return { type: 'toggle', what: 'hud', on: onOff(t) };
  if (/\blabels?\b/.test(t)) return { type: 'toggle', what: 'labels', on: onOff(t) };
  if (/\b(skeleton|hand (overlay|lines|tracking))\b/.test(t)) return { type: 'toggle', what: 'skeleton', on: onOff(t) };
  if (/\b(camera|feed|video|background)\b/.test(t) && onOff(t) !== null && !/\bscan\b/.test(t)) return { type: 'toggle', what: 'feed', on: onOff(t) };
  if (/\bfull ?screen\b/.test(t)) return { type: 'toggle', what: 'fullscreen', on: /\b(exit|leave|close|stop)\b/.test(t) ? false : true };
  if (/\b(unmute|speak to me|start talking|you can talk|voice on)\b/.test(t)) return { type: 'toggle', what: 'voice', on: true };
  if (/\b(mute|be quiet|stop talking|silence|shut up|voice off)\b/.test(t)) return { type: 'toggle', what: 'voice', on: false };

  /* ---- status, scan, share, notes ---- */
  if (/\b(status|diagnostics?|system check|sitrep)\b/.test(t)) return { type: 'status' };
  if (/\b(scan|identify this|recogni[sz]e|what am i (holding|showing)|what('?s| is) in my hand|what do you see)\b/.test(t)) return { type: 'scan' };
  if (/\b(share|copy)\b.*\b(link|view|this)\b|\b(save|bookmark) (this |the )?view\b|\bshare (this|it)\b/.test(t)) return { type: 'share' };
  if (/\b(clear|delete|remove|erase)\b.*\bnote\b/.test(t)) return { type: 'note_clear' };
  const note = stripWake(String(raw)).match(/\bnote(?:\s+(?:that|saying|to self))?\s*[:,]?\s+(.{2,})$/i);
  if (note && /\b(add|save|make|take|write|leave)\b|^\s*note\b/i.test(stripWake(String(raw)))) return { type: 'note', text: note[1].trim() };

  /* ---- assembly guide ---- */
  const stepNo = t.match(/\bstep (\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/);
  if (stepNo && /\b(go to|jump to|show|skip to|take me to)\b/.test(t)) {
    const n = /^\d+$/.test(stepNo[1]) ? Number(stepNo[1]) : NUM_WORDS[stepNo[1]];
    return { type: 'assembly_goto', step: n - 1 };
  }
  if (/\b(exit|stop|end|quit|cancel|leave|close)\b.*\b(assembly|guide|walkthrough|tutorial)\b|\bdone with (the )?assembly\b/.test(t)) return { type: 'assembly_exit' };
  if (/\b(assembly|assemble (it|this|the \w+) (step|with the guide)|walk me through|step by step|how (is|was) it (built|assembled|made)|show me how (it'?s|it is) (built|assembled|made)|build it)\b/.test(t)) {
    return /\b(play|auto|narrate|run)\b/.test(t) ? { type: 'assembly_play', start: true } : { type: 'assembly_start' };
  }
  if (/\b(stop|freeze|halt) (spinning|rotating|turning)|\bdon'?t (spin|rotate)\b/.test(t)) return { type: 'spin', on: false };
  if (/\b(start|resume|keep|begin) (spinning|rotating)|\bauto ?spin\b/.test(t)) return { type: 'spin', on: true };
  if (assembling) {
    if (/\b(play|autoplay|auto play|narrate|do it for me|run (it|the) (whole )?(thing|sequence))\b/.test(t)) return { type: 'assembly_play' };
    if (/\b(pause|hold on|wait|stop)\b/.test(t)) return { type: 'assembly_pause' };
    if (/\b(repeat|again|say that again|what was that)\b/.test(t)) return { type: 'assembly_repeat' };
    if (/\b(previous|prior|go back|back|last step)\b/.test(t) && !/\bmodel\b/.test(t)) return { type: 'assembly_prev' };
    if (/\b(next|continue|go on|proceed|carry on|keep going|advance)\b/.test(t) && !/\bmodel\b/.test(t)) return { type: 'assembly_next' };
  }

  /* ---- explode / assemble ---- */
  if (/\b(put (it|this|everything) (back )?together|re-?assemble|assemble|collapse|close (it )?up|pull (it )?(back )?together|retract|compact|bring (it )?(back )?together)\b/.test(t)) return { type: 'collapse' };
  if (/\b(explod\w*|take (it|this) apart|pull (it )?apart|break (it )?down|disassemble|spread|expand|open (it )?up|separate)\b/.test(t)) {
    const a = parseAmount(t);
    return { type: 'explode', amount: a === null ? 1 : a };
  }

  /* ---- camera ---- */
  if (/\b(zoom (in|closer)|get closer|closer|move in)\b/.test(t)) return { type: 'zoom', dir: -1 };
  if (/\b(zoom out|farther|further away|back up|move back|smaller)\b/.test(t)) return { type: 'zoom', dir: 1 };
  if (/\b(show|let me see|see)( me)? (the )?(back|rear|behind|other side)\b|\bturn around\b/.test(t)) return { type: 'rotate', dir: 'around' };
  const rot = t.match(/\b(rotate|turn|spin|swing|pan)\b.*\b(left|right|up|down|around)\b/);
  if (rot) return { type: 'rotate', dir: rot[2] };
  if (/\b(reset|start over|default view|re-?cent(er|re)|home view)\b/.test(t)) return { type: 'reset' };
  if (/\b(deselect|unselect|clear (the )?selection|never mind)\b/.test(t)) return { type: 'deselect' };

  /* ---- models ---- */
  if (/\b(next|another|different|switch|change) (model|one|object)\b|\bnext one\b/.test(t)) return { type: 'model_next' };
  if (/\b(previous|last|prior) (model|one|object)\b/.test(t)) return { type: 'model_prev' };
  const verbModel = /\b(load|open|switch to|go to|bring up|pull up|display|let'?s see|look at|show( me)?)\b/.test(t);
  const partHit = matchPart(t, parts);
  const modelId = matchModel(t, ctx.models);
  if (modelId && /\b(load|switch to|go to|bring up|pull up|open)\b/.test(t)) return { type: 'model_set', id: modelId };

  /* ---- parts and questions ---- */
  const selected = ctx.selected >= 0 ? ctx.selected : -1;
  const pronoun = /\b(this|it|that|selected|this part|that part)\b/.test(t);
  const deep = /\b(why|how|compare|difference|versus|vs|material|made (of|from)|works?|working|happens?|what if|explain|more|further)\b/.test(t);

  if (deep && (partHit >= 0 || (pronoun && selected >= 0) || /^(why|how|explain|what if)/.test(t))) {
    return { type: 'ask', question: stripWake(String(raw)), part: partHit >= 0 ? partHit : selected };
  }
  if (/\b(what (is|are|does|do)|what'?s|tell me about|describe|purpose of|function of)\b/.test(t)) {
    if (partHit >= 0) return { type: 'describe', part: partHit };
    if (pronoun && selected >= 0) return { type: 'describe', part: selected };
  }
  if (partHit >= 0 && /\b(select|highlight|inspect|focus|find|locate|point (at|to)|show( me)?|look at|zoom (in )?(on|to)|isolate|where'?s|where is|identify)\b/.test(t)) {
    return { type: 'inspect', part: partHit };
  }
  if (modelId && verbModel) return { type: 'model_set', id: modelId };
  if (partHit >= 0 && t.split(' ').length <= 4) return { type: 'inspect', part: partHit };
  if (/^(next|continue)$/.test(t)) return { type: 'model_next' };

  /* ---- anything else that sounds like a question goes to Claude ---- */
  if (/^(what|why|how|when|where|who|which|can|could|is|are|does|do|did|will|would|explain|tell me|describe|compare|give me)\b/.test(t) || /\?\s*$/.test(String(raw).trim())) {
    return { type: 'ask', question: stripWake(String(raw)), part: pronoun && selected >= 0 ? selected : partHit };
  }
  if (t.split(' ').length >= 3) return { type: 'ask', question: stripWake(String(raw)), part: partHit, loose: true };
  return { type: 'unknown' };
}
