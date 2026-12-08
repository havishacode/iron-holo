import { P, I } from './parts.js';
import {
  cylinder, torus, disc, sphere, box, merge, move, rotX, rotZ, scale, rnd,
} from './shapes.js';

/* Iron Man armor, standing in a slight A-pose, front facing +Z.
   Units are roughly "metres x 2": the figure is ~4.7 tall, feet at y = -2.35.
   Left / right pairs are built once on +X and mirrored, so every pair is one
   part with two instances that fly apart in opposite directions. */

const C = {
  red: '#c9402e',
  gold: '#e2b35c',
  arc: '#7fe0ff',
  glow: '#d6f4ff',
  steel: '#7a879c',
};

const mirror = (buf) => {
  const out = new Float32Array(buf);
  for (let i = 0; i < out.length; i += 3) out[i] = -out[i];
  return out;
};

/** keep only the points a predicate accepts */
const keep = (buf, pred) => {
  const out = [];
  for (let i = 0; i < buf.length; i += 3) {
    if (pred(buf[i], buf[i + 1], buf[i + 2])) out.push(buf[i], buf[i + 1], buf[i + 2]);
  }
  return new Float32Array(out);
};

/** a tapered tube between two points in the XY plane: rA at a, rB at b */
function limb([x1, y1], [x2, y2], rA, rB, n, seed, caps = true) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const c = cylinder({ r: rA, r2: rB, h: len, n, seed, caps });
  rotZ(c, Math.atan2(-(x2 - x1) / len, (y2 - y1) / len));
  return move(c, (x1 + x2) / 2, (y1 + y2) / 2, 0);
}

/** points scattered along a poly-line, for cables and conduits */
function polyline(pts, density, seed) {
  const rand = rnd(seed), out = [];
  for (let s = 0; s < pts.length - 1; s++) {
    const [a, b] = [pts[s], pts[s + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(6, Math.round(len * density));
    for (let i = 0; i < n; i++) {
      const t = rand();
      out.push(
        a[0] + (b[0] - a[0]) * t + (rand() - 0.5) * 0.018,
        a[1] + (b[1] - a[1]) * t + (rand() - 0.5) * 0.018,
        a[2] + (b[2] - a[2]) * t + (rand() - 0.5) * 0.018,
      );
    }
  }
  return new Float32Array(out);
}

/** a ring of points facing +Z (palm repulsor, arc reactor) */
const facingZ = (buf) => rotX(buf, Math.PI / 2);

export default {
  id: 'suit',
  name: 'Iron Man Armor',
  short: 'Iron Man',
  category: 'Prototype',
  subtitle:
    'A prototype of the armor, built around the arc reactor. Open your hand to peel the plates away, or say “Jarvis, start assembly” and watch it go together.',

  /* order the suit is built in, narrated by JARVIS. Parts are named, so
     reordering `build()` never breaks the guide. */
  assembly: [
    { parts: ['Arc reactor'], title: 'Power core', text: 'We begin with the heart of the suit: the arc reactor. Everything else draws its power from here.' },
    { parts: ['Power conduits'], title: 'Power conduits', text: 'Next, route power conduits from the reactor out to every limb, so each actuator has a feed.' },
    { parts: ['Joint actuators'], title: 'Joint actuators', text: 'Fit the actuators at the neck, elbows, wrists, hips and knees. These are what turn a shell into something that moves.' },
    { parts: ['Chest plate', 'Waist & pelvis'], title: 'Torso', text: 'Close the torso: the chest plate over the reactor, with the segmented waist and pelvis below it.' },
    { parts: ['Pauldrons', 'Upper arms', 'Gauntlets'], title: 'Arms', text: 'Now the arms. Pauldrons first, then the upper arm sleeves and the gauntlets.' },
    { parts: ['Thighs', 'Shins', 'Boots'], title: 'Legs', text: 'The legs: thighs, shins and boots. Heavy actuators here do most of the lifting.' },
    { parts: ['Repulsors', 'Boot thrusters'], title: 'Propulsion', text: 'Mount the palm repulsors and the boot thrusters. Together they give you flight and a soft landing.' },
    { parts: ['Helmet', 'Eye optics', 'Faceplate'], title: 'Helmet', text: 'Last, the helmet, the optics behind the eye slits, and the faceplate. All systems online.' },
  ],

  build() {
    /* ---- head: local coordinates around (0,0,0), moved up at the end ---- */
    const skull = sphere({ r: 0.46, sx: 0.9, sy: 1.12, sz: 1.05, n: 1500, seed: 101 });
    const helmetShell = keep(skull, (x, y, z) => !(z > 0.1 && y < 0.1));
    const ears = merge(
      move(rotZ(disc({ r: 0.13, n: 120, seed: 103 }), Math.PI / 2), 0.44, -0.02, 0),
      move(rotZ(disc({ r: 0.13, n: 120, seed: 104 }), Math.PI / 2), -0.44, -0.02, 0),
    );
    const helmet = move(merge(helmetShell, ears), 0, 1.95, 0);

    const faceShell = keep(
      sphere({ r: 0.485, sx: 0.9, sy: 1.12, sz: 1.07, n: 1300, seed: 102 }),
      (x, y, z) => z > 0.1 && y < 0.1 && y > -0.52,
    );
    const ridge = move(box({ w: 0.03, h: 0.3, d: 0.04, n: 70, seed: 105 }), 0, -0.2, 0.49);
    const mouth = move(box({ w: 0.22, h: 0.015, d: 0.03, n: 60, seed: 106 }), 0, -0.38, 0.38);
    const faceplate = move(merge(faceShell, ridge, mouth), 0, 1.95, 0);

    const eye = (sign, seed) => {
      const e = box({ w: 0.15, h: 0.035, d: 0.02, n: 90, seed });
      rotZ(e, -sign * 0.2);
      return move(e, sign * 0.17, 1.97, 0.49);
    };
    const eyes = merge(eye(1, 111), eye(-1, 112));

    /* ---- reactor ---- */
    const arcRing = facingZ(torus({ R: 0.2, r: 0.045, n: 420, seed: 211 }));
    const arcInner = facingZ(torus({ R: 0.11, r: 0.03, n: 240, seed: 212 }));
    const arcCore = facingZ(disc({ r: 0.085, n: 160, seed: 213 }));
    const spokes = [0, 1, 2].map((k) => {
      const s = box({ w: 0.2, h: 0.025, d: 0.02, n: 50, seed: 220 + k });
      return rotZ(s, Math.PI / 2 + (k * Math.PI * 2) / 3);
    });
    const arc = move(merge(arcRing, arcInner, arcCore, ...spokes), 0, 0.85, 0.43);

    /* ---- torso ---- */
    const chest = move(sphere({ r: 1, sx: 0.78, sy: 0.52, sz: 0.42, n: 1600, seed: 201 }), 0, 0.85, 0);

    const band = (y, r, seed) => {
      const c = cylinder({ r, h: 0.17, n: 300, caps: false, seed });
      scale(c, 1, 1, 0.66);
      return move(c, 0, y, 0);
    };
    const pelvis = move(sphere({ r: 1, sx: 0.56, sy: 0.28, sz: 0.38, n: 700, seed: 304 }), 0, -0.52, 0);
    const waist = merge(band(0.16, 0.5, 301), band(-0.03, 0.47, 302), band(-0.22, 0.5, 303), pelvis);

    /* ---- arms (+X side, mirrored) ---- */
    const pauldronR = move(sphere({ r: 0.42, sx: 1.0, sy: 0.78, sz: 0.95, n: 700, seed: 401 }), 1.02, 1.28, 0);
    const upperR = limb([1.05, 1.2], [1.3, 0.35], 0.24, 0.2, 520, 411);
    const forearmR = limb([1.3, 0.35], [1.55, -0.5], 0.27, 0.2, 600, 421);
    const handR = move(sphere({ r: 0.17, n: 260, seed: 422 }), 1.6, -0.68, 0);
    const gauntletR = merge(forearmR, handR);

    const palmR = (() => {
      const d = facingZ(disc({ r: 0.12, n: 160, seed: 431 }));
      const ring = facingZ(torus({ R: 0.13, r: 0.025, n: 260, seed: 432 }));
      return move(merge(d, ring), 1.6, -0.68, 0.16);
    })();

    /* ---- legs ---- */
    const thighR = limb([0.38, -0.55], [0.46, -1.4], 0.3, 0.24, 560, 501);
    const kneeR = move(sphere({ r: 0.2, sx: 1, sy: 0.9, sz: 0.9, n: 220, seed: 502 }), 0.46, -1.4, 0.14);
    const shinR = merge(limb([0.46, -1.4], [0.5, -2.1], 0.25, 0.19, 500, 511), kneeR);
    const bootR = (() => {
      const foot = move(box({ w: 0.42, h: 0.26, d: 0.85, n: 380, seed: 521 }), 0.52, -2.23, 0.16);
      const ankle = move(cylinder({ r: 0.2, h: 0.25, n: 260, caps: false, seed: 522 }), 0.5, -2.05, 0);
      return merge(foot, ankle);
    })();
    const thrusterR = (() => {
      const d = disc({ r: 0.17, n: 200, seed: 531 });
      const ring = torus({ R: 0.17, r: 0.03, n: 300, seed: 532 });
      return move(merge(d, ring), 0.52, -2.37, 0.12);
    })();

    /* ---- joints: one actuator per instance so each flies out on its own ---- */
    const joint = (x, y, z, r, seed) => move(sphere({ r, n: 170, seed }), x, y, z);
    const joints = [
      I(joint(0, 1.45, 0, 0.17, 601), [0, 0.5, -1]),
      I(joint(1.3, 0.35, 0, 0.17, 602), [1, 0, -1]),
      I(joint(-1.3, 0.35, 0, 0.17, 603), [-1, 0, -1]),
      I(joint(1.55, -0.5, 0, 0.14, 604), [1, -0.3, -0.9]),
      I(joint(-1.55, -0.5, 0, 0.14, 605), [-1, -0.3, -0.9]),
      I(joint(0.38, -0.55, 0, 0.2, 606), [0.9, -0.2, -0.6]),
      I(joint(-0.38, -0.55, 0, 0.2, 607), [-0.9, -0.2, -0.6]),
      I(joint(0.46, -1.4, -0.05, 0.18, 608), [0.7, -0.2, -0.9]),
      I(joint(-0.46, -1.4, -0.05, 0.18, 609), [-0.7, -0.2, -0.9]),
    ];

    /* ---- conduits: reactor -> shoulders, arms, hips, legs ---- */
    const arm = (s) => [[s * 1.05, 1.2, 0.05], [s * 1.3, 0.35, 0.05], [s * 1.55, -0.5, 0.05]];
    const leg = (s) => [[s * 0.38, -0.6, 0.2], [s * 0.46, -1.4, 0.15], [s * 0.5, -2.1, 0.12]];
    const conduits = merge(
      polyline([[0, 0.82, 0.4], [0.55, 1.1, 0.25], [1.05, 1.2, 0.05]], 110, 701),
      polyline([[0, 0.82, 0.4], [-0.55, 1.1, 0.25], [-1.05, 1.2, 0.05]], 110, 702),
      polyline(arm(1), 110, 703),
      polyline(arm(-1), 110, 704),
      polyline([[0, 0.82, 0.4], [0, 0.3, 0.35], [0, -0.3, 0.3], [0.38, -0.6, 0.2]], 110, 705),
      polyline([[0, -0.3, 0.3], [-0.38, -0.6, 0.2]], 110, 706),
      polyline(leg(1), 110, 707),
      polyline(leg(-1), 110, 708),
    );

    const pair = (cloud, dir) => [I(cloud, dir), I(mirror(cloud), [-dir[0], dir[1], dir[2]])];

    return [
      P('Helmet', 'Gold-titanium alloy shell around the head. It carries the comms array and the lining that absorbs impacts, and seals against the neck ring.', C.red, [I(helmet, [0, 1, -0.1])]),
      P('Faceplate', 'The articulated mask. It retracts into the helmet in a fraction of a second and doubles as a heat shield at speed.', C.gold, [I(faceplate, [0, 0.3, 1])]),
      P('Eye optics', 'Sensors behind the eye slits: thermal, night vision and target tracking. They feed the heads-up display you are looking at now.', C.arc, [I(eyes, [0, 0.35, 1.15])]),
      P('Arc reactor', 'The miniature reactor at the sternum. It is the suit’s main power source, and its housing ring doubles as the primary power bus.', C.arc, [I(arc, [0, 0, 1.5])]),
      P('Chest plate', 'Armored torso shell wrapped around the reactor. It spreads impact loads out into the shoulders and hips.', C.red, [I(chest, [0, 0.15, 0.8])]),
      P('Power conduits', 'The cable network that carries reactor output to every limb. It is thin enough to hide behind the armor, and hot enough to glow.', C.arc, [I(conduits, [0, 0, -1])]),
      P('Waist & pelvis', 'Segmented abdominal plates let the torso bend and twist. The pelvis carries the hip actuator mounts and the gyro stack.', C.gold, [I(waist, [0, -0.5, 0.7])]),
      P('Pauldrons', 'Shoulder armor that houses the arm servo anchors and the stabilizer fins used in flight.', C.red, pair(pauldronR, [1, 0.6, 0])),
      P('Upper arms', 'Hollow armored sleeves that carry actuator cables from the shoulder down to the elbow joint.', C.red, pair(upperR, [0.9, 0.1, -0.5])),
      P('Gauntlets', 'Forearm armor and hand shells. Micro-servos move each finger, and a targeting computer sits in the wrist.', C.gold, pair(gauntletR, [1, -0.2, 0.3])),
      P('Repulsors', 'Palm-mounted emitters. They fire a focused energy beam in combat and are the main thrust and stabilization source in flight.', C.glow, pair(palmR, [1, -0.4, 1])),
      P('Thighs', 'Heavy leg armor around the large linear actuators that multiply the wearer’s leg strength.', C.red, pair(thighR, [0.6, -0.3, 0.2])),
      P('Shins', 'Armored shin plates and knee guards, with a cavity for the flight coolant lines.', C.gold, pair(shinR, [0.5, -0.6, 0.1])),
      P('Boots', 'Weighted boots with a reinforced ankle ring. The wide flat sole keeps landings stable.', C.red, pair(bootR, [0.4, -1, 0.3])),
      P('Boot thrusters', 'Small repulsor units in the soles for hover control, takeoff and upright landings.', C.arc, pair(thrusterR, [0.3, -1.3, 0])),
      P('Joint actuators', 'Servo-driven joints at the neck, elbows, wrists, hips and knees. Each one reports torque back to JARVIS hundreds of times a second.', C.steel, joints),
    ];
  },
};
