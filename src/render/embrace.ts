import { grasp, lay } from './limbs';

/** How far apart the middles of two people are who walk hand in hand. */
export const HANDS_APART = 0.6;
type Set = (b: number, x: number, y?: number, z?: number) => void;
const legs = (set: Set) => { set(10, -0.04, 0, 0.05); set(13, 0.05, 0, -0.05); set(11, 0.05); set(14, 0.04); };
/** Arms around each other: the right one goes over the other's shoulder, the left one around their back, and the heads pass on the left. */
export function hugging(t: Float32Array, set: Set, time: number) {
  const b = Math.sin(time * 1.5) * 0.012; legs(set); set(1, 0.05 + b, 0, -0.12); set(2, 0.06, 0, -0.1); set(3, 0.14, -0.12, 0.04);
  grasp(t, 1, [-0.09, 0.37 + b, 0.41], [-0.8, 0.1, -0.1]); lay(t, 1, [1, -0.25, 0.05], [0, 0, -1]); grasp(t, 0, [0.13, 0.12 + b, 0.39], [0.9, -0.5, 0.1]); lay(t, 0, [-1, 0.2, 0.05], [0, 0, -1]);
}
/** A short kiss, holding both hands. */
export function kissing(t: Float32Array, set: Set, time: number) {
  const b = Math.sin(time * 1.4) * 0.008; legs(set); set(1, 0.14 + b); set(2, 0.13); set(3, -0.1, 0.04, 0.2); grasp(t, 0, [0.2, 0.02 + b, 0.17], [0.7, -0.6, -0.6], [-0.5, 0, 0]); grasp(t, 1, [-0.2, 0.02 + b, 0.17], [-0.7, -0.6, -0.6], [-0.5, 0, 0]);
}
/** One arm reaches out sideways to meet the other one's hand. `side` 1 is the left hand, -1 the right one. Both swing along with the same step. */
export function clasping(t: Float32Array, side: 1 | -1, phase: number, moving: number) { grasp(t, side > 0 ? 0 : 1, [side * 0.262, 0.0, 0.03 + Math.sin(phase) * 0.07 * moving], [side * 0.5, -0.3, -1], [-0.05, 0, side * 0.32]); }
