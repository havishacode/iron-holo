import { P, I } from './parts.js';
import { cylinder, sphere, torus, helix, merge, move, rotX, rotZ, scale } from './shapes.js';

const C = {
  frontal: '#d9a7a0',
  parietal: '#d5b0a8',
  temporal: '#c99f9c',
  occipital: '#c1908f',
  cereb: '#b98d94',
  stem: '#c9a6a0',
  callosum: '#e6c39a',
  deep: '#e0b487',
  hippo: '#dcac86',
};

export default {
  id: 'brain',
  name: 'Human Brain',
  category: 'Biology',
  subtitle:
    'Four lobes over a set of deep structures the size of your thumb. Pull the hemispheres apart to see what sits in the middle.',
  build() {
    const frontal = merge(
      sphere({ r: 1, n: 1300, seed: 701, sx: 0.66, sy: 0.5, sz: 0.55 }),
      sphere({ r: 1, n: 500, seed: 702, sx: 0.42, sy: 0.36, sz: 0.34 }),
    );
    move(frontal, 0.42, 0.14, 0);

    const parietal = sphere({ r: 1, n: 1000, seed: 711, sx: 0.5, sy: 0.46, sz: 0.54 });
    move(parietal, -0.05, 0.36, 0);

    const temporal = merge(
      (() => { const s = sphere({ r: 1, n: 700, seed: 721, sx: 0.44, sy: 0.28, sz: 0.26 }); move(s, 0.0, -0.26, 0.5); return s; })(),
      (() => { const s = sphere({ r: 1, n: 700, seed: 722, sx: 0.44, sy: 0.28, sz: 0.26 }); move(s, 0.0, -0.26, -0.5); return s; })(),
    );

    const occipital = sphere({ r: 1, n: 950, seed: 731, sx: 0.42, sy: 0.42, sz: 0.46 });
    move(occipital, -0.6, 0.06, 0);

    const cerebellum = merge(
      sphere({ r: 1, n: 650, seed: 741, sx: 0.3, sy: 0.22, sz: 0.24 }),
      sphere({ r: 1, n: 650, seed: 742, sx: 0.3, sy: 0.22, sz: 0.24 }),
    );
    move(cerebellum, -0.58, -0.32, 0.26);
    // second half, placed on the other side
    const cerebR = merge(
      sphere({ r: 1, n: 650, seed: 743, sx: 0.3, sy: 0.22, sz: 0.24 }),
    );
    move(cerebR, -0.58, -0.32, -0.26);

    const stem = cylinder({ r: 0.17, r2: 0.1, h: 0.62, n: 620, seed: 751 });
    rotZ(stem, 0.14); move(stem, -0.16, -0.62, 0);

    const callosum = helix({ R: 0.34, r: 0.09, turns: 0.55, h: 0.1, n: 700, seed: 761 });
    rotX(callosum, Math.PI / 2);
    rotZ(callosum, -0.7);
    move(callosum, 0.02, 0.06, 0);
    scale(callosum, 1, 1, 1);

    const thalamus = sphere({ r: 1, n: 780, seed: 771, sx: 0.21, sy: 0.17, sz: 0.2 });
    move(thalamus, 0.02, 0.0, 0);

    const hippocampus = merge(
      (() => { const h = helix({ R: 0.26, r: 0.07, turns: 0.85, h: 0.14, n: 480, seed: 781 }); rotX(h, 1.2); move(h, -0.06, -0.08, 0.3); return h; })(),
      (() => { const h = helix({ R: 0.26, r: 0.07, turns: 0.85, h: 0.14, n: 480, seed: 782 }); rotX(h, 1.2); move(h, -0.06, -0.08, -0.3); return h; })(),
    );

    const amygdala = merge(
      (() => { const a = sphere({ r: 1, n: 420, seed: 791, sx: 0.12, sy: 0.12, sz: 0.1 }); move(a, 0.2, -0.16, 0.34); return a; })(),
      (() => { const a = sphere({ r: 1, n: 420, seed: 792, sx: 0.12, sy: 0.12, sz: 0.1 }); move(a, 0.2, -0.16, -0.34); return a; })(),
    );

    const hypothalamus = sphere({ r: 1, n: 420, seed: 801, sx: 0.11, sy: 0.1, sz: 0.1 });
    move(hypothalamus, 0.14, -0.2, 0);

    return [
      P('Frontal lobe', 'Planning, speech production, and the brake pedal for impulses. The last part to finish wiring up in your twenties.', C.frontal, [I(frontal, [1.7, 0.4, 0])]),
      P('Parietal lobe', 'Maps touch, temperature and where your body is in space.', C.parietal, [I(parietal, [0.3, 1.8, 0])]),
      P('Temporal lobes', 'Hearing, language comprehension — and the hippocampus tucked inside each one.', C.temporal, [I(temporal, [0.4, -0.9, 2.0])]),
      P('Occipital lobe', 'Almost entirely devoted to vision; damage here blinds you while your eyes stay perfect.', C.occipital, [I(occipital, [-2.0, 0.2, 0])]),
      P('Cerebellum', 'Half the neurons in your head, in one tenth of the volume. Timing and balance.', C.cereb, [I(merge(cerebellum, cerebR), [-1.5, -1.6, 0])]),
      P('Brainstem', 'Autopilot: breathing, heart rate, blood pressure. The only part you cannot live without.', C.stem, [I(stem, [0, -2.2, 0])]),
      P('Corpus callosum', 'About 200 million axons bridging the hemispheres — the cable that makes you one person.', C.callosum, [I(callosum, [0.6, 0.8, -1.5])]),
      P('Thalamus', 'Every sense except smell is relayed through here before it reaches the cortex.', C.deep, [I(thalamus, [0.4, 0.3, 1.4])]),
      P('Hippocampus', 'Writes today into long-term memory, and replays it while you sleep.', C.hippo, [I(hippocampus, [0.8, -0.6, 1.7])]),
      P('Amygdala', 'Fast, crude threat detection — it fires before you know why you are afraid.', C.hippo, [I(amygdala, [1.5, -0.8, 1.2])]),
      P('Hypothalamus', 'A thermostat, a clock and a hormone switchboard the size of a grape.', C.deep, [I(hypothalamus, [1.2, -1.0, 0])]),
    ];
  },
};
