/* Point-cloud primitives.
   Every shape returns a flat Float32Array of [x,y,z, x,y,z, ...] positions.
   Shapes are built around the origin; use the transforms to place them. */

const TAU = Math.PI * 2;

export function rnd(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const count = (buf) => buf.length / 3;

/* ---------------- primitives ---------------- */

export function cylinder({ r = 1, r2 = r, h = 2, n = 900, caps = true, seed = 1 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const t = rand(), a = rand() * TAU, rr = r + (r2 - r) * t;
    out.push(Math.cos(a) * rr, t * h - h / 2, Math.sin(a) * rr);
  }
  if (caps) {
    const m = Math.max(8, Math.round(n * 0.28));
    for (let i = 0; i < m; i++) {
      const a = rand() * TAU, rr = Math.sqrt(rand()) * r;
      out.push(Math.cos(a) * rr, -h / 2, Math.sin(a) * rr);
    }
    for (let i = 0; i < m; i++) {
      const a = rand() * TAU, rr = Math.sqrt(rand()) * r2;
      out.push(Math.cos(a) * rr, h / 2, Math.sin(a) * rr);
    }
  }
  return new Float32Array(out);
}

export function tube({ rOut = 1, rIn = 0.7, h = 1, n = 900, seed = 2 } = {}) {
  const rand = rnd(seed), out = [], per = Math.round(n / 2);
  for (let i = 0; i < per; i++) {
    const t = rand(), a = rand() * TAU;
    out.push(Math.cos(a) * rOut, t * h - h / 2, Math.sin(a) * rOut);
  }
  for (let i = 0; i < per; i++) {
    const t = rand(), a = rand() * TAU;
    out.push(Math.cos(a) * rIn, t * h - h / 2, Math.sin(a) * rIn);
  }
  const rim = Math.max(8, Math.round(n * 0.16));
  for (let i = 0; i < rim; i++) {
    const a = rand() * TAU, rr = rIn + (rOut - rIn) * rand(), y = rand() < 0.5 ? -h / 2 : h / 2;
    out.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
  }
  return new Float32Array(out);
}

export function disc({ r = 1, n = 700, seed = 3 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, rr = Math.sqrt(rand()) * r;
    out.push(Math.cos(a) * rr, 0, Math.sin(a) * rr);
  }
  return new Float32Array(out);
}

export function annulus({ rOut = 1, rIn = 0.6, n = 600, seed = 4 } = {}) {
  const rand = rnd(seed), out = [];
  const lo = rIn * rIn, hi = rOut * rOut;
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, rr = Math.sqrt(lo + rand() * (hi - lo));
    out.push(Math.cos(a) * rr, 0, Math.sin(a) * rr);
  }
  return new Float32Array(out);
}

export function sphere({ r = 1, n = 900, seed = 5, sx = 1, sy = 1, sz = 1 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1, th = rand() * TAU, s = Math.sqrt(1 - u * u);
    out.push(r * sx * s * Math.cos(th), r * sy * u, r * sz * s * Math.sin(th));
  }
  return new Float32Array(out);
}

export function box({ w = 1, h = 1, d = 1, n = 800, seed = 6 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const face = rand(), sign = rand() < 0.5 ? -1 : 1, u = rand() - 0.5, v = rand() - 0.5;
    if (face < 1 / 3) out.push(sign * w / 2, u * h, v * d);
    else if (face < 2 / 3) out.push(u * w, sign * h / 2, v * d);
    else out.push(u * w, v * h, sign * d / 2);
  }
  return new Float32Array(out);
}

export function torus({ R = 1, r = 0.2, n = 900, seed = 7 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, b = rand() * TAU, rr = R + r * Math.cos(b);
    out.push(rr * Math.cos(a), r * Math.sin(b), rr * Math.sin(a));
  }
  return new Float32Array(out);
}

export function helix({ R = 1, r = 0.06, turns = 2, h = 2, n = 700, seed = 8 } = {}) {
  const rand = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    const t = rand(), a = t * TAU * turns;
    out.push(Math.cos(a) * R + (rand() - 0.5) * r, t * h - h / 2, Math.sin(a) * R + (rand() - 0.5) * r);
  }
  return new Float32Array(out);
}

export const cone = (o = {}) => cylinder({ ...o, r2: 0 });

/* ---------------- transforms ---------------- */

export function rotX(buf, a) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < buf.length; i += 3) {
    const y = buf[i + 1], z = buf[i + 2];
    buf[i + 1] = y * c - z * s; buf[i + 2] = y * s + z * c;
  }
  return buf;
}
export function rotY(buf, a) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < buf.length; i += 3) {
    const x = buf[i], z = buf[i + 2];
    buf[i] = x * c + z * s; buf[i + 2] = -x * s + z * c;
  }
  return buf;
}
export function rotZ(buf, a) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < buf.length; i += 3) {
    const x = buf[i], y = buf[i + 1];
    buf[i] = x * c - y * s; buf[i + 1] = x * s + y * c;
  }
  return buf;
}
export function scale(buf, sx, sy = sx, sz = sx) {
  for (let i = 0; i < buf.length; i += 3) { buf[i] *= sx; buf[i + 1] *= sy; buf[i + 2] *= sz; }
  return buf;
}
export function move(buf, x, y, z) {
  for (let i = 0; i < buf.length; i += 3) { buf[i] += x; buf[i + 1] += y; buf[i + 2] += z; }
  return buf;
}
export function merge(...bufs) {
  const flat = bufs.flat();
  let len = 0;
  for (const b of flat) len += b.length;
  const out = new Float32Array(len);
  let o = 0;
  for (const b of flat) { out.set(b, o); o += b.length; }
  return out;
}
/** build a shape along Y, then lay it along X so it points right */
export const alongX = (buf) => rotZ(buf, -Math.PI / 2);
/** lay a shape along Z */
export const alongZ = (buf) => rotX(buf, Math.PI / 2);

/** centroid of a cloud */
export function centroid(buf) {
  let x = 0, y = 0, z = 0;
  const n = buf.length / 3;
  for (let i = 0; i < buf.length; i += 3) { x += buf[i]; y += buf[i + 1]; z += buf[i + 2]; }
  return { x: x / n, y: y / n, z: z / n };
}
