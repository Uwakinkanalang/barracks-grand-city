import type { Prop } from './citymap';

/** A block of something that stands in the street, measured from its middle on the ground: where, and how wide, high and deep. */
export type Block6 = [x: number, y: number, z: number, w: number, h: number, d: number];

/**
 * What is solid of the small things people put in the streets. Only for people: a car knocks these over, and shots and cameras pass.
 * The first block of each is the one to stand on. Cones and washing on a line give way, so they are left out.
 */
export const SOLID_THINGS: Partial<Record<Prop['type'], Block6[]>> = {
  bench: [[0, 0, 0, 1.7, 0.49, 0.46], [0, 0.49, -0.27, 1.7, 0.43, 0.06]],
  table: [[0, 0, 0, 0.86, 0.76, 0.86], [-0.88, 0, 0, 0.36, 0.47, 0.4], [0.88, 0, 0, 0.36, 0.47, 0.4]],
  planter: [[0, 0, 0, 1.8, 0.6, 1.8]],
  bin: [[0, 0, 0, 0.56, 1.02, 0.56]],
  hydrant: [[0, 0, 0, 0.34, 0.78, 0.34]],
  crate: [[0, 0, 0, 1.06, 1.01, 1.06]],
  barrel: [[0, 0, 0, 0.56, 0.9, 0.56]],
  newsbox: [[0, 0, 0, 0.5, 1.15, 0.45]],
  monobloc: [[0, 0, 0, 0.46, 0.445, 0.44], [0, 0.445, -0.24, 0.46, 0.43, 0.04]],
  drum: [[0, 0, 0, 0.56, 0.89, 0.56]],
  umbrella: [[0, 0, 0, 0.08, 2.3, 0.08]],
  lounger: [[0, 0, 0, 0.62, 0.33, 1.5]],
};
