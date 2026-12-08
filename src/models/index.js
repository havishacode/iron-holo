import suit from './suit.js';
import jet from './jet.js';
import radial from './radial.js';
import car from './car.js';
import brain from './brain.js';

export const MODELS = [suit, jet, radial, car, brain];

/** words that name a model in a voice command ("show me the jet engine") */
const ALIASES = {
  suit: ['iron man', 'suit', 'armor', 'armour', 'prototype', 'stark', 'mark'],
  jet: ['jet engine', 'jet', 'turbofan'],
  radial: ['radial engine', 'radial', 'piston engine', 'aircraft engine', 'propeller engine'],
  car: ['sports car', 'car', 'automobile'],
  brain: ['brain'],
};

export const getAliases = (id) => ALIASES[id] || [];

/** build a model once and cache it — the point sampling is the expensive part */
const cache = new Map();

export function getModel(index) {
  const def = MODELS[((index % MODELS.length) + MODELS.length) % MODELS.length];
  if (!cache.has(def.id)) cache.set(def.id, { ...def, aliases: getAliases(def.id), parts: def.build() });
  return cache.get(def.id);
}

/**
 * assembly steps as [{ parts: [partIndex], title, text }].
 * Models without a curated `assembly` get one step per part, in listed order.
 * Any part a curated list forgets is added to the last step, so nothing is left out.
 */
export function getAssembly(model) {
  const idx = new Map(model.parts.map((p, i) => [p.name, i]));
  let steps;
  if (Array.isArray(model.assembly)) {
    steps = model.assembly
      .map((s) => ({ title: s.title, text: s.text, parts: s.parts.map((n) => idx.get(n)).filter((i) => i !== undefined) }))
      .filter((s) => s.parts.length);
  } else {
    steps = model.parts.map((p, i) => ({ title: p.name, text: `${p.name}. ${p.description}`, parts: [i] }));
  }
  const used = new Set(steps.flatMap((s) => s.parts));
  const rest = model.parts.map((_, i) => i).filter((i) => !used.has(i));
  if (rest.length && steps.length) steps[steps.length - 1].parts.push(...rest);
  return steps;
}
