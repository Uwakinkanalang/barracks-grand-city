import { type Vec, grasp, lay, nearest } from './limbs';

/** Where the pan stands for someone at the stove: to their left, up, and ahead, measured from their feet. */
export const PAN = { x: 0.06, y: 0.951, z: 0.605 };
/** How far from the middle of the pan the spatula goes round, and how many turns a second. */
export const STIR = 0.045, TURNS = 0.85;
const HIP = 0.95, TAU = Math.PI * 2, soft = (k: number) => k * k * (3 - 2 * k), step = (a: number, b: number, v: number) => soft(Math.min(1, Math.max(0, (v - a) / (b - a))));
type Set = (b: number, x: number, y?: number, z?: number) => void;
/** Where the tip of the spatula is, measured from the middle of the pan. */
export const stirAt = (time: number): [number, number] => [Math.cos(time * TAU * TURNS) * STIR, Math.sin(time * TAU * TURNS) * STIR];
/** Standing at the stove: one hand on the handle, the other stirring. `y` is how far the hips are from their usual height. */
export function cooking(t: Float32Array, set: Set, time: number, y: number) {
  const [u, v] = stirAt(time); set(1, 0.13, 0.05); set(2, 0.09, 0.03 + Math.sin(time * TAU * TURNS) * 0.02); set(3, 0.34, 0.02); set(10, -0.06, 0, 0.05); set(13, 0.03, 0, -0.05); set(11, 0.08); set(14, 0.05);
  grasp(t, 0, [PAN.x + 0.035, PAN.y + 0.085 - HIP - y, PAN.z - 0.36], [0.7, -0.8, -0.6], [-0.1, 0.9, 0]); grasp(t, 1, [PAN.x - 0.13 + u * 0.7, PAN.y + 0.235 - HIP - y, PAN.z - 0.16 + v * 0.7], [-0.9, -0.45, -0.3], [0.15, -0.5, 0]);
}
/** At the open fridge: one hand holds the door, the other reaches inside. */
export function rummaging(t: Float32Array, set: Set, time: number) {
  const k = 0.5 + 0.5 * Math.sin(time * 1.3), s = Math.sin(time * 0.7); set(1, 0.12, -0.06); set(2, 0.08, -0.06); set(3, 0.16 + s * 0.1, 0.05 + s * 0.12); set(10, -0.1, 0, 0.06); set(13, 0.06, 0, -0.06); set(11, 0.12); set(14, 0.06);
  grasp(t, 1, [-0.42, 0.24, 0.2], [-0.5, -1, -0.4], [-0.1, 0, 0]); grasp(t, 0, [0.13, 0.2 + s * 0.12, 0.3 + k * 0.14], [0.6, -1, -0.3], [-0.05, 0.6, 0]);
}
/** Where an animal is for a hand: how high its back, how far ahead and how far to the left. */
export interface Pat { up: number; off: number; side: number }
/** Down on one knee, one hand on the other knee and one going over its back. A tall one is petted standing. `y` is how far the hips are from their usual height. */
export function stroking(t: Float32Array, set: Set, time: number, at: Pat, y: number, now: ArrayLike<number>) {
  const k = Math.min(1, Math.max(0, (1 - at.up) / 0.3)), low = k * Math.min(1.5, Math.max(0, (0.75 - at.up) / 0.38)), s = Math.sin(time * 3.4), far = Math.min(0.76, Math.max(0.45, at.off)) - 0.12; set(0, 0.12 + 0.13 * k); set(1, 0.22 + 0.1 * k + 0.32 * low, -0.1); set(2, 0.1 + 0.05 * k + 0.25 * low, -0.12); set(3, 0.1 - 0.1 * k - 0.3 * low, Math.sin(time * 0.9) * 0.06 - at.side * 0.3); // down on the right knee
  set(10, -0.14 - 1.64 * k, 0, 0.06 + 0.1 * k); set(11, 0.14 + 1.52 * k); set(13, 0.02 - 0.27 * k, 0, -0.06 - 0.02 * k); set(14, 0.1 + 1.78 * k); set(4, -0.35 - 0.25 * k, 0.1, 0.18); set(5, -0.5 - 0.75 * k);
  grasp(t, 1, [at.side - 0.02, at.up + 0.075 + Math.max(0, -Math.cos(time * 3.4)) * 0.025 - HIP - y, far + s * 0.085], [-0.7, -0.2, -0.7]); lay(t, 1, [0.1, -0.12, 1], [0, -1, 0.1]); nearest(t, now, 7); nearest(t, now, 9);
}
/** One mouthful takes this long. */
export const BITE = 1.7;
/** How far the free hand is from the plate, 0, to the mouth, 1. */
export const lifted = (time: number) => { const u = (time / BITE) % 1; return step(0.28, 0.5, u) * (1 - step(0.66, 0.9, u)); };
/** A plate held level in the left hand, and perhaps being eaten from. Everything else about the pose stays as it was. */
export function plate(t: Float32Array, set: Set, time: number, eating: boolean, sitting: boolean) {
  const low = sitting ? -0.05 : 0; if (eating) { t[3] += 0.05; t[6] += 0.05; } grasp(t, 0, [0.15, 0.17 + low, 0.27], [0.75, -1, -0.35], [-0.12, 1.25, 0]); if (!eating) return;
  const k = lifted(time), from: Vec = [-0.045, 0.27 + low, 0.33], to: Vec = [-0.09, 0.5, 0.2], arc = Math.sin(k * Math.PI) * 0.03; set(3, 0.3 - k * 0.14, 0.1 - k * 0.06); grasp(t, 1, [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k + arc], [-0.8, -0.8, -0.2], [-0.2, -0.7, 0]);
}
