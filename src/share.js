/* Share links: the view (model, explode, angle, zoom, selected part) and the
   notes on that model are packed into the URL hash as base64url JSON.
   Everything read back from a link is untrusted, so decode() clamps and trims it. */

const b64url = (bytes) => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export function encodeShare(view) {
  return b64url(new TextEncoder().encode(JSON.stringify(view)));
}

const num = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
const text = (v, max) => String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

/** returns a clean view object, or null if the string is not a valid share payload */
export function decodeShare(str, { modelIds = [], partCount = 99 } = {}) {
  try {
    const raw = JSON.parse(new TextDecoder().decode(fromB64url(String(str))));
    if (!raw || typeof raw !== 'object' || typeof raw.m !== 'string') return null;
    if (modelIds.length && !modelIds.includes(raw.m)) return null;
    const notes = {};
    if (raw.n && typeof raw.n === 'object') {
      for (const [k, v] of Object.entries(raw.n).slice(0, 24)) {
        if (typeof v === 'string' && v.trim()) notes[text(k, 60)] = text(v, 400);
      }
    }
    const p = Number.isInteger(raw.p) && raw.p >= 0 && raw.p < partCount ? raw.p : -1;
    return {
      m: raw.m,
      e: num(raw.e, 0, 1, 0),
      ry: num(raw.ry, -7, 7, 0),
      rx: num(raw.rx, -1.1, 1.1, 0),
      d: num(raw.d, 0.5, 1.7, 1),
      p,
      n: notes,
    };
  } catch {
    return null;
  }
}

/** '#v=…' -> payload string, or null */
export function payloadFromHash(hash) {
  const m = /^#?v=([A-Za-z0-9_-]+)$/.exec(String(hash || ''));
  return m ? m[1] : null;
}
