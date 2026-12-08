import { P, I } from './parts.js';
import {
  cylinder, disc, annulus, torus, box, merge, move, rotX, rotY, rotZ, alongX, alongZ, scale,
} from './shapes.js';

const C = {
  body: '#c4694c',
  glass: '#9fc6d8',
  chassis: '#6d7787',
  engine: '#a8b3c4',
  drive: '#b08a5c',
  seat: '#8a7f74',
  tyre: '#5d6573',
  brake: '#e7c489',
  susp: '#8794a8',
};

const wheelAt = (x, z, seed) => {
  const tyre = cylinder({ r: 0.44, h: 0.3, n: 900, seed });
  alongZ(tyre); move(tyre, x, -0.06, z);
  const rim = cylinder({ r: 0.27, r2: 0.2, h: 0.31, n: 400, seed: seed + 1 });
  alongZ(rim); move(rim, x, -0.06, z);
  return merge(tyre, rim);
};

const brakeAt = (x, z, seed) => {
  const d = annulus({ rOut: 0.26, rIn: 0.1, n: 320, seed });
  rotX(d, Math.PI / 2); move(d, x, -0.06, z);
  return d;
};

export default {
  id: 'car',
  name: 'Sports Car',
  category: 'Machines',
  subtitle:
    'Body, chassis and drivetrain as three nested shells. Spread your hands to pull the panels off and look at what is underneath.',
  build() {
    const hood = merge(
      box({ w: 1.7, h: 0.16, d: 1.66, n: 700, seed: 501 }),
      (() => { const f = box({ w: 0.6, h: 0.14, d: 1.5, n: 260, seed: 502 }); return move(f, 0.9, -0.14, 0); })(),
    );
    move(hood, 1.15, 0.44, 0);

    const cabin = merge(
      box({ w: 1.5, h: 0.1, d: 1.42, n: 420, seed: 511 }),
      (() => { const w1 = box({ w: 1.0, h: 0.3, d: 0.06, n: 200, seed: 512 }); move(w1, 0, -0.05, 0.66); return w1; })(),
      (() => { const w2 = box({ w: 1.0, h: 0.3, d: 0.06, n: 200, seed: 513 }); move(w2, 0, -0.05, -0.66); return w2; })(),
      (() => { const ws = box({ w: 0.06, h: 0.34, d: 1.3, n: 200, seed: 514 }); move(ws, 0.72, -0.06, 0); rotY(ws, 0); return ws; })(),
    );
    move(cabin, -0.42, 0.92, 0);

    const tail = box({ w: 1.5, h: 0.34, d: 1.62, n: 620, seed: 521 });
    move(tail, -1.55, 0.5, 0);

    const doors = merge(
      (() => { const s1 = box({ w: 2.0, h: 0.34, d: 0.05, n: 380, seed: 531 }); move(s1, 0.1, 0.42, 0.84); return s1; })(),
      (() => { const s2 = box({ w: 2.0, h: 0.34, d: 0.05, n: 380, seed: 532 }); move(s2, 0.1, 0.42, -0.84); return s2; })(),
      (() => { const n1 = box({ w: 1.0, h: 0.16, d: 0.5, n: 160, seed: 533 }); move(n1, 1.95, 0.28, 0); return n1; })(),
    );

    const chassis = merge(
      box({ w: 3.9, h: 0.1, d: 1.28, n: 800, seed: 541 }),
      (() => { const rail = box({ w: 3.8, h: 0.16, d: 0.08, n: 260, seed: 542 }); move(rail, 0, 0, 0.6); return rail; })(),
      (() => { const rail = box({ w: 3.8, h: 0.16, d: 0.08, n: 260, seed: 543 }); move(rail, 0, 0, -0.6); return rail; })(),
    );
    move(chassis, 0, 0.16, 0);

    const engine = merge(
      box({ w: 0.86, h: 0.5, d: 0.72, n: 640, seed: 551 }),
      (() => { const c = cylinder({ r: 0.13, h: 0.7, n: 220, seed: 552 }); move(c, 0, 0.3, 0.2); return c; })(),
      (() => { const c = cylinder({ r: 0.13, h: 0.7, n: 220, seed: 553 }); move(c, 0, 0.3, -0.2); return c; })(),
    );
    move(engine, 1.42, 0.44, 0);

    const drivetrain = merge(
      (() => { const shaft = cylinder({ r: 0.07, h: 2.9, n: 520, seed: 561 }); alongX(shaft); move(shaft, 0.4, -0.02, 0); return shaft; })(),
      (() => { const box_g = box({ w: 0.52, h: 0.36, d: 0.44, n: 300, seed: 562 }); move(box_g, 1.0, 0.06, 0); return box_g; })(),
      (() => { const diff = cylinder({ r: 0.22, h: 0.5, n: 260, seed: 563 }); alongZ(diff); move(diff, -1.4, -0.06, 0); return diff; })(),
    );
    move(drivetrain, 0, 0.32, 0);

    const seats = merge(
      (() => { const b = box({ w: 0.44, h: 0.12, d: 0.44, n: 200, seed: 571 }); move(b, -0.22, 0.32, 0.36); return b; })(),
      (() => { const b = box({ w: 0.44, h: 0.12, d: 0.44, n: 200, seed: 572 }); move(b, -0.22, 0.32, -0.36); return b; })(),
      (() => { const b = box({ w: 0.12, h: 0.56, d: 0.42, n: 240, seed: 573 }); move(b, -0.44, 0.6, 0.36); return b; })(),
      (() => { const b = box({ w: 0.12, h: 0.56, d: 0.42, n: 240, seed: 574 }); move(b, -0.44, 0.6, -0.36); return b; })(),
    );

    const wheels = merge(
      wheelAt(1.35, 0.82, 581), wheelAt(1.35, -0.82, 585),
      wheelAt(-1.35, 0.82, 589), wheelAt(-1.35, -0.82, 593),
    );
    const brakes = merge(
      brakeAt(1.35, 0.74, 601), brakeAt(1.35, -0.74, 603),
      brakeAt(-1.35, 0.74, 605), brakeAt(-1.35, -0.74, 607),
    );

    const susp = merge(
      ...[[1.3, 0.7], [1.3, -0.7], [-1.3, 0.7], [-1.3, -0.7]].map(([x, z], i) => {
        const s = cylinder({ r: 0.05, h: 0.34, n: 90, seed: 620 + i });
        alongZ(s); move(s, x, 0.18, z);
        return s;
      }),
    );

    return [
      P('Body panels', 'Hood, roof and tail in one shell — carbon-fibre skins over the safety cell.', C.body, [I(hood, [0, 1.9, 0]), I(tail, [-1.6, 1.2, 0])]),
      P('Doors and glass', 'Side skins plus the windscreen; the glazing is the stiffest part of the shell.', C.glass, [I(doors, [0, 0.9, 1.6])]),
      P('Cabin', 'Seats and belt mounts bolted straight to the floor pan.', C.seat, [I(seats, [0, 0.6, -1.5])]),
      P('Chassis', 'The bonded floor pan and sills: torsional rigidity comes from this box, not the body.', C.chassis, [I(chassis, [0, -1.3, 0])]),
      P('Engine', 'Mid-mounted and dry-sumped so it can sit low behind the driver.', C.engine, [I(engine, [1.2, 1.1, 0])]),
      P('Drivetrain', 'Gearbox, propshafts and differential sending drive to the rear wheels.', C.drive, [I(drivetrain, [0, -0.9, 0])]),
      P('Wheels', 'Forged rims and wide sticky rubber — the only four contact patches you get.', C.tyre, [I(wheels, [0, -1.5, 1.4])]),
      P('Brakes', 'Vented discs with multi-piston calipers, inside the wheel for unsprung mass.', C.brake, [I(brakes, [0, -1.2, -1.5])]),
      P('Suspension', 'Double wishbones and coilovers at each corner, keeping the tread flat.', C.susp, [I(susp, [0, 0.4, 2.0])]),
    ];
  },
};
