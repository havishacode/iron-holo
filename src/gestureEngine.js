/* Turns 21 MediaPipe landmarks into the handful of numbers the app needs:
   palm centre, the open/closed amount, pinch distance, wrist roll and a
   named gesture. Everything is normalised by hand size so distance from the
   camera does not matter. */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];
const MCPS = [5, 9, 13, 17];

export class GestureEngine {
  constructor() {
    this.hands = [];
  }

  reset() { this.hands = []; }

  read(lm) {
    const palm = { x: 0, y: 0, z: 0 };
    for (const i of [0, 5, 9, 13, 17]) {
      palm.x += lm[i].x / 5; palm.y += lm[i].y / 5; palm.z += (lm[i].z || 0) / 5;
    }
    const size = Math.max(0.04, dist(lm[0], lm[9]));

    // a finger counts as extended when its tip is further from the wrist than
    // its middle joint, measured in hand-size units
    const ext = TIPS.map((tip, i) => {
      const straight = dist(lm[tip], lm[0]) / dist(lm[PIPS[i]], lm[0]);
      const away = dist(lm[tip], palm) / size;
      return straight > 1.12 && away > 0.85;
    });
    const thumb = dist(lm[4], lm[17]) / size > 0.92 ? 1 : 0;

    const tipSpread = TIPS.reduce((s, t) => s + dist(lm[t], palm) / size, 0) / 4;
    const openness = clamp01((tipSpread - 0.85) / 1.05);

    const pinch = dist(lm[4], lm[8]) / size;
    const point = { x: lm[8].x, y: lm[8].y, z: lm[8].z || 0 };
    const roll = Math.atan2(lm[17].y - lm[5].y, lm[17].x - lm[5].x);

    const extCount = ext.filter(Boolean).length;
    const peace = ext[0] && ext[1] && !ext[2] && !ext[3];
    const pointing = ext[0] && !ext[1] && !ext[2] && !ext[3];

    let gesture = 'MOVE';
    if (pinch < 0.42) gesture = 'PINCH';
    else if (peace) gesture = 'PEACE';
    else if (pointing) gesture = 'POINT';
    else if (openness < 0.24) gesture = 'FIST';
    else if (openness > 0.62) gesture = 'OPEN';

    return { palm, size, openness, pinch, point, roll, fingers: extCount, thumb, gesture };
  }

  /** result: HandLandmarkerResult — returns smoothed hands, nearest first */
  process(result) {
    const raw = result && result.landmarks ? result.landmarks : [];
    const next = [];

    for (let i = 0; i < Math.min(raw.length, 2); i++) {
      const r = this.read(raw[i]);
      const old = this.hands[i];
      const s = old ? 0.55 : 1;

      next.push({
        slot: i,
        palm: {
          x: old ? lerp(old.palm.x, r.palm.x, s) : r.palm.x,
          y: old ? lerp(old.palm.y, r.palm.y, s) : r.palm.y,
        },
        size: old ? lerp(old.size, r.size, 0.3) : r.size,
        openness: old ? lerp(old.openness, r.openness, 0.35) : r.openness,
        pinch: old ? lerp(old.pinch, r.pinch, 0.45) : r.pinch,
        point: r.point,
        roll: old ? lerpAngle(old.roll, r.roll, 0.3) : r.roll,
        fingers: r.fingers,
        thumb: r.thumb,
        gesture: r.gesture,
        landmarks: raw[i],
      });
    }

    this.hands = next;
    const span = next.length === 2 ? dist(next[0].palm, next[1].palm) : 0;
    return { hands: next, span, count: next.length };
  }
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
