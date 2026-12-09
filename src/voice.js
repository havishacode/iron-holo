/* Voice in (Web Speech recognition with a "Jarvis" wake word) and voice out
   (speech synthesis, British male voice where the browser has one).

   states: off | listening (waiting for the wake word) | awake (next phrase is a
   command) | speaking

   Recognition is paused while JARVIS talks, so it never hears itself. */

import { stripWake } from './commands.js';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

export const voiceSupport = { listen: !!SR, speak: !!synth };

const WAKE = /\b(?:jarvis|jarvas|jarvus|jervis|garvis|gervais|jarves|jarvice)\b/i;
const AWAKE_MS = 7000;
const FOLLOW_UP_MS = 6000;

const PREFERRED = [/Google UK English Male/i, /\bDaniel\b/i, /\bArthur\b/i, /\bOliver\b/i, /UK English Male/i];

export class Voice {
  constructor({ onState, onHeard, onWake, onCommand, onError, onVoices } = {}) {
    this.cb = { onState, onHeard, onWake, onCommand, onError, onVoices };
    this.voiceName = '';
    this.unlocked = false;
    this.errored = false;
    this.state = 'off';
    this.wanted = false;
    this.rec = null;
    this.awakeUntil = 0;
    this.speaking = false;
    this.voiceOut = true;
    this.token = 0;
    this.netErrors = 0;
    this.heardAt = 0;
    this.voice = null;
    if (synth) {
      const load = () => { this.voice = this._pick(); this.cb.onVoices?.(this.listVoices()); };
      load();
      synth.addEventListener?.('voiceschanged', load);
      // some browsers never fire voiceschanged: look again shortly after load
      setTimeout(load, 600);
      setTimeout(load, 2200);
    }
  }

  /** English voices first (British, then Indian, then the rest); any voice if there is no English one */
  listVoices() {
    if (!synth) return [];
    const all = synth.getVoices();
    const en = all.filter((v) => /^en/i.test(v.lang));
    const rank = (v) => (/en[-_]GB/i.test(v.lang) ? 0 : /en[-_]IN/i.test(v.lang) ? 1 : 2);
    return (en.length ? en : all).slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }

  setVoiceByName(name) {
    this.voiceName = name || '';
    this.voice = this._pick();
  }

  /** browsers (iOS Safari especially) only allow speech after a tap: do a silent utterance on the first one */
  unlock() {
    if (!synth || this.unlocked) return;
    this.unlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch { /* ignore */ }
  }

  _pick() {
    const list = synth.getVoices();
    if (this.voiceName) { const chosen = list.find((v) => v.name === this.voiceName); if (chosen) return chosen; }
    for (const re of PREFERRED) { const v = list.find((x) => re.test(x.name)); if (v) return v; }
    return list.find((v) => /en[-_]GB/i.test(v.lang)) || list.find((v) => /^en/i.test(v.lang)) || null;
  }

  _set(state) {
    if (this.state === state) return;
    this.state = state;
    this.cb.onState?.(state);
  }

  _idleState() {
    if (!this.wanted) return 'off';
    return performance.now() < this.awakeUntil ? 'awake' : 'listening';
  }

  /** start listening. `arm` skips the wake word for the first phrase (mic button) */
  start({ arm = false } = {}) {
    if (!SR) { this.cb.onError?.('Voice input needs Chrome, Edge or Safari. You can still type commands.'); return false; }
    this.wanted = true;
    this.netErrors = 0;
    if (arm) this.awakeUntil = performance.now() + AWAKE_MS;
    this._open();
    if (!this.speaking) this._set(this._idleState());
    return true;
  }

  stop() {
    this.wanted = false;
    this.awakeUntil = 0;
    try { this.rec?.abort(); } catch { /* already stopped */ }
    this.rec = null;
    if (!this.speaking) this._set('off');
  }

  /** open the next phrase to commands without a wake word */
  arm(ms = AWAKE_MS) {
    this.awakeUntil = performance.now() + ms;
    if (!this.speaking) this._set(this._idleState());
  }

  _open() {
    if (this.rec || !this.wanted || this.speaking) return;
    const rec = new SR();
    rec.lang = navigator.language && /^en/i.test(navigator.language) ? navigator.language : 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => this._result(e);
    rec.onerror = (e) => {
      const err = e.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        this.wanted = false;
        this.cb.onError?.('Microphone blocked. Allow it in the address bar and try again.');
      } else if (err === 'audio-capture') {
        this.wanted = false;
        this.cb.onError?.('No microphone found.');
      } else if (err === 'network') {
        if (++this.netErrors >= 3) {
          this.wanted = false;
          this.cb.onError?.('The speech service is unreachable. Chrome needs an internet connection for voice recognition.');
        }
      }
    };
    rec.onend = () => {
      if (this.rec === rec) this.rec = null;
      if (this.wanted && !this.speaking) setTimeout(() => this._open(), 350);
      else if (!this.wanted && !this.speaking) this._set('off');
    };

    try { rec.start(); this.rec = rec; } catch { /* start() throws if already running */ }
  }

  _result(e) {
    if (this.speaking) return;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const text = (r[0]?.transcript || '').trim();
      if (!text) continue;
      const now = performance.now();
      const awake = now < this.awakeUntil;
      const heard = awake || WAKE.test(text);

      if (!r.isFinal) {
        this.heardAt = now;
        if (heard) this.cb.onHeard?.(stripWake(text), false);
        continue;
      }
      if (!heard) { this.cb.onHeard?.('', true); continue; }

      const command = stripWake(text).replace(/^[\s,.:;!-]+/, '');
      if (!command) {
        this.arm();
        this.cb.onWake?.();
        continue;
      }
      this.awakeUntil = now + FOLLOW_UP_MS;
      this.cb.onHeard?.(command, true);
      this.cb.onCommand?.(command);
    }
  }

  /** say something. `onend` fires when done (or after a reading-time delay if voice is muted). */
  speak(text, { onend } = {}) {
    const my = ++this.token;
    let done = false;
    const finish = () => {
      if (done || my !== this.token) return;
      done = true;
      if (this.speaking) {
        this.speaking = false;
        if (this.wanted) this.awakeUntil = Math.max(this.awakeUntil, performance.now() + FOLLOW_UP_MS);
        this._open();
        this._set(this._idleState());
      }
      onend?.();
    };

    synth?.cancel();
    if (!this.voiceOut || !synth) {
      if (onend) setTimeout(() => { if (my === this.token) onend(); }, Math.min(7000, 1800 + text.length * 45));
      return;
    }

    const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, ''));
    if (!this.voice) this.voice = this._pick();
    if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang; } else u.lang = 'en-GB';
    u.rate = 1.03;
    u.pitch = 0.9;

    this.speaking = true;
    try { this.rec?.abort(); } catch { /* ignore */ }
    this.rec = null;
    this._set('speaking');

    u.onend = finish;
    u.onerror = (e) => {
      const code = e?.error;
      if (!this.errored && code && code !== 'interrupted' && code !== 'canceled') {
        this.errored = true;
        this.cb.onError?.(code === 'not-allowed'
          ? 'The browser blocked speech. Click the page once, then press Test voice.'
          : 'The browser could not speak. Pick another voice, or check that your device has a text-to-speech voice installed.');
      }
      finish();
    };
    // some browsers never fire onend (hidden tab, voice change): don't stay deaf
    setTimeout(finish, Math.min(25000, 1500 + text.length * 95));
    // speaking in the same tick as cancel() is silently dropped by Chrome
    setTimeout(() => {
      if (my !== this.token) return;
      try { synth.resume(); } catch { /* ignore */ }
      synth.speak(u);
    }, 60);
  }

  cancelSpeech() {
    this.token++;
    synth?.cancel();
    if (this.speaking) {
      this.speaking = false;
      this._open();
      this._set(this._idleState());
    }
  }

  setVoiceOut(on) {
    this.voiceOut = on;
    if (!on) this.cancelSpeech();
  }
}
