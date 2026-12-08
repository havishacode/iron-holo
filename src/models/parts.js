import { centroid } from './shapes.js';

/** a part of a model: name, one-line description, colour, and its point clouds */
export const P = (name, description, color, instances) => ({
  name, description, color, instances,
});

/**
 * one point cloud inside a part. `explode` is the direction it travels when the
 * model opens; without it the part flies outwards from the model centre.
 */
export function I(cloud, explode) {
  let dx = 0, dy = 0, dz = 0;
  if (Array.isArray(explode)) { [dx, dy, dz] = explode; }
  else {
    const c = centroid(cloud);
    dx = c.x; dy = c.y; dz = c.z;
  }
  const len = Math.hypot(dx, dy, dz) || 1;
  return { cloud, dir: [dx / len, dy / len, dz / len] };
}

/** several clouds as one part, each keeping its own explode direction */
export const Pi = (name, description, color, clouds) =>
  P(name, description, color, clouds.map((c) => I(c)));
