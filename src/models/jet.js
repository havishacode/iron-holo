import { P, I } from './parts.js';
import {
  cylinder, tube, cone, disc, annulus, torus, box, merge,
  move, rotX, rotY, rotZ, alongX,
} from './shapes.js';

const TAU = Math.PI * 2;
const C = {
  fan: '#c3d3ec',
  vane: '#8b9cba',
  comp: '#7f95bb',
  hot: '#eda06a',
  turb: '#e2b681',
  shaft: '#6f7c92',
  case: '#5d6b82',
  nozzle: '#9dabc2',
};

/* radial row of blades around the Y axis, laid out along X afterwards */
function bladeRow({ blades = 20, radius = 0.52, w = 0.07, h = 0.8, d = 0.3, twist = 0.35, n = 110, seed = 300 }) {
  const parts = [];
  for (let i = 0; i < blades; i++) {
    const b = box({ w, h, d, n, seed: seed + i });
    move(b, 0, radius, 0);
    rotZ(b, twist);
    rotY(b, (i / blades) * TAU);
    parts.push(b);
  }
  return merge(...parts);
}

function stage(x, { rOut, rIn, h, n = 800, seed }) {
  const c = tube({ rOut, rIn, h, n, seed });
  alongX(c); move(c, x, 0, 0);
  return c;
}

function ring(x, { R, r, seed }) {
  const t = torus({ R, r, n: 900, seed });
  alongX(t); move(t, x, 0, 0);
  return t;
}

function axCyl(x, o) {
  const c = cylinder(o);
  alongX(c); move(c, x, 0, 0);
  return c;
}

export default {
  id: 'jet',
  name: 'Turbofan Jet Engine',
  category: 'Machines',
  subtitle:
    'Two spools, nine stages, one shaft. Open your hand slowly to peel the casings away and follow the air from fan to nozzle.',
  build() {
    const fanHub = merge(
      disc({ r: 0.42, n: 320, seed: 11 }),
      bladeRow({ blades: 20, radius: 0.55, h: 0.78, d: 0.34, twist: 0.4, n: 120, seed: 300 }),
    );
    alongX(fanHub); move(fanHub, 2.05, 0, 0);

    const spinner = cone({ r: 0.3, h: 0.55, n: 380, seed: 21 });
    alongX(spinner); move(spinner, 2.55, 0, 0);

    const vanes = bladeRow({ blades: 26, radius: 0.74, w: 0.05, h: 0.52, d: 0.11, twist: 1.15, n: 80, seed: 600 });
    alongX(vanes); move(vanes, 1.52, 0, 0);

    const lpComp = merge(
      stage(1.05, { rOut: 0.66, rIn: 0.6, h: 0.3, seed: 31 }),
      stage(0.7, { rOut: 0.6, rIn: 0.54, h: 0.28, seed: 32 }),
    );
    const hpComp = merge(
      stage(0.35, { rOut: 0.54, rIn: 0.48, h: 0.26, seed: 33 }),
      stage(0.04, { rOut: 0.48, rIn: 0.42, h: 0.24, seed: 34 }),
    );

    const combustor = merge(
      ring(-0.36, { R: 0.58, r: 0.18, seed: 41 }),
      ring(-0.36, { R: 0.26, r: 0.09, seed: 42 }),
    );

    const hpBlades = bladeRow({ blades: 22, radius: 0.3, w: 0.05, h: 0.3, d: 0.13, twist: 0.7, n: 55, seed: 760 });
    alongX(hpBlades); move(hpBlades, -0.82, 0, 0);
    const hpTurb = merge(
      stage(-0.82, { rOut: 0.52, rIn: 0.45, h: 0.22, seed: 51 }),
      hpBlades,
    );
    const lpTurb = merge(
      stage(-1.24, { rOut: 0.62, rIn: 0.55, h: 0.22, seed: 52 }),
      stage(-1.6, { rOut: 0.7, rIn: 0.63, h: 0.2, seed: 53 }),
    );

    const shaft = axCyl(0, { r: 0.085, h: 4.6, n: 700, seed: 61 });

    const nozzle = cylinder({ r: 0.52, r2: 0.8, h: 0.95, n: 700, caps: false, seed: 71 });
    alongX(nozzle); move(nozzle, -2.15, 0, 0);

    const casing = tube({ rOut: 0.99, rIn: 0.95, h: 4.35, n: 1600, seed: 81 });
    alongX(casing); move(casing, -0.1, 0, 0);
    const cowl = tube({ rOut: 1.04, rIn: 0.99, h: 0.55, n: 700, seed: 82 });
    alongX(cowl); move(cowl, 1.95, 0, 0);

    const pylon = box({ w: 0.9, h: 0.5, d: 0.14, n: 260, seed: 91 });
    move(pylon, 0.1, 1.05, 0);

    return [
      P('Fan', 'Twenty wide-chord titanium blades. One turn moves about a tonne of air a second — most of it bypasses the core.', C.fan, [I(fanHub, [1.9, 0.2, 0])]),
      P('Spinner', 'The cone that splits the incoming air and hides the fan’s bolted hub.', C.fan, [I(spinner, [2.6, 0, 0])]),
      P('Fan exit guide vanes', 'Straighten the swirling bypass air so it leaves as thrust instead of turbulence.', C.vane, [I(vanes, [1.0, 0.9, 0])]),
      P('LP compressor', 'Boosts the core airflow before it reaches the high-pressure stages.', C.comp, [I(lpComp, [0.55, 0, 0])]),
      P('HP compressor', 'Squeezes the air to roughly 40 atmospheres; the blades get too hot to touch.', C.comp, [I(hpComp, [0.15, 0, 0])]),
      P('Combustor', 'Fuel burns here at around 1,700 °C — the ring of flame cans that turns compressed air into energy.', C.hot, [I(combustor, [0, -1.5, 0])]),
      P('HP turbine', 'Extracts the power that drives the high-pressure compressor on the inner shaft.', C.turb, [I(hpTurb, [-0.5, 1.0, 0])]),
      P('LP turbine', 'Takes what is left and drives the big fan at the front through the long inner shaft.', C.turb, [I(lpTurb, [-1.1, 0.3, 0])]),
      P('Shaft', 'Two concentric spools running the length of the engine at different speeds.', C.shaft, [I(shaft, [0.2, -1.7, 0])]),
      P('Nozzle', 'Accelerates the hot core exhaust to produce the final slice of thrust.', C.nozzle, [I(nozzle, [-2.2, 0, 0])]),
      P('Casing and cowl', 'The nacelle: structural skin, containment ring and the bypass duct between them.', C.case, [I(merge(casing, cowl), [0, 2.0, 0])]),
      P('Pylon', 'The mount that hangs the whole engine under the wing and carries fuel and bleed lines.', C.case, [I(pylon, [0, 2.4, 0])]),
    ];
  },
};
