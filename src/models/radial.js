import { P, I } from './parts.js';
import {
  cylinder, tube, cone, torus, box, merge, move, rotX, rotY, rotZ, alongX,
} from './shapes.js';

const TAU = Math.PI * 2;
const N = 9;
const C = {
  case: '#7a869c',
  cyl: '#94a4bd',
  piston: '#d8e0ee',
  rod: '#b9c3d4',
  crank: '#8d7b62',
  exhaust: '#c38a5f',
  blower: '#6d7b91',
  hub: '#e0c294',
};

const radial = (angle) => rotX(angle);

export default {
  id: 'radial',
  name: 'Radial Aircraft Engine',
  category: 'Machines',
  subtitle:
    'Nine cylinders in a ring around one crankshaft — how a 1940s aero engine packed 1,200 hp into a drum you could hug.',
  build() {
    const crankcase = tube({ rOut: 0.64, rIn: 0.56, h: 1.05, n: 1200, seed: 101 });
    alongX(crankcase); move(crankcase, 0.18, 0, 0);

    const barrels = [], heads = [], pistons = [], rods = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;

      const barrel = tube({ rOut: 0.26, rIn: 0.21, h: 0.78, n: 620, seed: 110 + i });
      move(barrel, 0, 0.92, 0); radial(a); move(barrel, 0.18, 0, 0); barrels.push(barrel);

      const head = cylinder({ r: 0.3, r2: 0.25, h: 0.14, n: 260, seed: 130 + i });
      move(head, 0, 1.36, 0); radial(a); move(head, 0.18, 0, 0); heads.push(head);

      const piston = cylinder({ r: 0.185, h: 0.24, n: 300, seed: 150 + i });
      move(piston, 0, 0.86, 0); radial(a); move(piston, 0.18, 0, 0); pistons.push(piston);

      const rod = box({ w: 0.09, h: 0.52, d: 0.05, n: 140, seed: 170 + i });
      move(rod, 0, 0.42, 0); radial(a); move(rod, 0.18, 0, 0); rods.push(rod);
    }

    const crank = merge(
      cylinder({ r: 0.13, h: 1.9, n: 700, seed: 201 }),
      (() => {
        const pin = cylinder({ r: 0.09, h: 0.5, n: 260, seed: 202 });
        move(pin, 0, 0.24, 0);
        return alongX(pin);
      })(),
      (() => {
        const web = box({ w: 0.1, h: 0.6, d: 0.16, n: 200, seed: 203 });
        return alongX(web);
      })(),
    );
    alongX(crank); move(crank, 0.18, 0, 0);

    const ring = torus({ R: 0.86, r: 0.075, n: 1000, seed: 301 });
    const pipes = [];
    for (let i = 0; i < N; i++) {
      const p = cylinder({ r: 0.05, h: 0.26, n: 100, seed: 320 + i });
      move(p, 0, 0.9, 0); rotX((i / N) * TAU + 0.35); pipes.push(p);
    }
    const exhaust = merge(ring, ...pipes);
    alongX(exhaust); move(exhaust, -0.28, 0, 0);

    const blower = merge(
      cylinder({ r: 0.36, r2: 0.3, h: 0.42, n: 700, seed: 401 }),
      (() => {
        const imp = torus({ R: 0.22, r: 0.1, n: 320, seed: 402 });
        move(imp, 0, 0.24, 0);
        return imp;
      })(),
    );
    alongX(blower); move(blower, -0.78, 0, 0);

    const hub = cone({ r: 0.3, h: 0.34, n: 380, seed: 451 });
    alongX(hub); move(hub, 0.85, 0, 0);

    return [
      P('Crankcase', 'The drum that carries all nine barrel mountings and the main bearing for the crankshaft.', C.case, [I(crankcase, [0, 0, 0])]),
      P('Barrels', 'Nine finned steel cylinders, each a single-cylinder engine sharing the crank.', C.cyl, barrels.map((b) => I(b))),
      P('Cylinder heads', 'Air-cooled hemispherical heads with two valves and a pushrod tube each.', C.cyl, heads.map((h) => I(h))),
      P('Pistons', 'One per barrel, firing in sequence around the ring so the engine smooths itself out.', C.piston, pistons.map((p) => I(p))),
      P('Connecting rods', 'Link each piston to a single crank pin — the master-and-articulated layout that makes fire order simple.', C.rod, rods.map((r) => I(r))),
      P('Crankshaft', 'One throw, nine customers: every rod works the same pin, 80° apart in fire order.', C.crank, [I(crank, [0.9, 0, 0])]),
      P('Exhaust ring', 'Collects nine exhaust stubs into one collector ring around the nose.', C.exhaust, [I(exhaust, [-0.9, 0.2, 0])]),
      P('Supercharger', 'A gear-driven blower on the back that keeps manifold pressure up as the aircraft climbs.', C.blower, [I(blower, [-1.6, 0, 0])]),
      P('Prop hub', 'Carries the propeller and the front bearing; everything ahead of the firewall hangs off it.', C.hub, [I(hub, [1.9, 0, 0])]),
    ];
  },
};
