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
/** Asleep on the back with an arm around someone, whose head rests on that shoulder. They lie to the left (`side` 1) or right (-1). */
export function cradling(t: Float32Array, set: Set, time: number, side: 1 | -1) {
  const b = Math.sin(time * 1.15), i = side > 0 ? 0 : 1; set(10, -0.03, 0, 0.05); set(13, -0.06, 0, -0.05); set(11, 0.06); set(14, 0.12); set(12, 0.42); set(15, 0.36); set(1, 0.03); set(2, 0.05 + b * 0.014); set(3, 0.16 + b * 0.006, side * 0.42, -side * 0.12);
  grasp(t, i, [side * 0.53, 0.24, 0.15 + b * 0.003], [side, 0.35, -0.5]); lay(t, i, [side * 0.1, -1, 0.15], [-side, 0, -0.35]); grasp(t, (1 - i) as 0 | 1, [side * 0.03, 0.1, 0.165 + b * 0.005], [-side, -0.35, 0.05]); lay(t, (1 - i) as 0 | 1, [side, 0.25, -0.05], [0, 0, -1]);
}
/** Asleep on one side, turned to someone, with the head on their shoulder and a hand on their ribs. */
export function nestling(t: Float32Array, set: Set, time: number, side: 1 | -1) {
  const b = Math.sin(time * 1.15 + 0.7), i = side > 0 ? 1 : 0; set(0, 0, side * 1.05); set(10, -0.3); set(13, -0.3); set(i ? 13 : 10, -0.42); set(i ? 14 : 11, 0.62); set(i ? 11 : 14, 0.5); set(12, 0.4); set(15, 0.4); set(1, 0.05); set(2, 0.06 + b * 0.014); set(3, 0.1, 0, side * 0.06);
  grasp(t, i, [side * 0.36, 0.33, 0.07 + b * 0.004], [0, -0.6, 1]); lay(t, i, [side, 0.25, -0.05], [0, 0, -1]); grasp(t, (1 - i) as 0 | 1, [side * 0.2, 0.4, -0.02], [side * 0.7, -0.5, 1]);
}
/** Lying on one side, face to face with someone, for a kiss that lasts. One of them has a hand on the other's shoulder; the other's arm goes below it, to their upper arm. The lower arms are under the pillow. */
export function smooching(t: Float32Array, set: Set, time: number, side: 1 | -1) {
  const b = Math.sin(time * 1.2), n = Math.sin(time * 1.7), i = side > 0 ? 1 : 0, u = (1 - i) as 0 | 1; set(0, 0, side * 1.36); set(10, -0.14); set(13, -0.14); set(i ? 13 : 10, -0.26); set(i ? 14 : 11, 0.5); set(i ? 11 : 14, 0.34); set(12, 0.4); set(15, 0.4); set(1, 0.06); set(2, 0.1 + b * 0.01); set(3, -0.04 + n * 0.012, 0.03, 0.2 + n * 0.02);
  if (side > 0) { grasp(t, i, [0.31, 0.43 + b * 0.004, 0.325], [-0.1, -0.8, 0.6]); lay(t, i, [1, 0.3, -0.2], [-0.2, 0, -1]); } else { grasp(t, i, [-0.3, 0.27 + b * 0.004, 0.24], [0.5, -0.9, -0.05]); lay(t, i, [-1, 0.15, -0.2], [0.2, 0, -1]); } grasp(t, u, [side * 0.1, 0.77, -0.135], [side, 0, 0.05]); lay(t, u, [side * 0.2, 1, 0], [0, 0, -1]);
}
/** One arm reaches out sideways to meet the other one's hand. `side` 1 is the left hand, -1 the right one. Both swing along with the same step. */
export function clasping(t: Float32Array, side: 1 | -1, phase: number, moving: number) { grasp(t, side > 0 ? 0 : 1, [side * 0.262, 0.0, 0.03 + Math.sin(phase) * 0.07 * moving], [side * 0.5, -0.3, -1], [-0.05, 0, side * 0.32]); }
/** Where the hips of someone carried are, measured from the feet of a carrier of normal height. */
export const RIDE = { princess: { ahead: 0.36, turn: Math.PI / 2, up: 1.15, tilt: -0.9 }, piggy: { ahead: -0.27, turn: 0, up: 1.12, tilt: 0.2 } };
/** The carrier's arms: in front under someone's back and knees, or behind under their thighs. */
export function bearing(t: Float32Array, set: Set, style: 'princess' | 'piggy') {
  if (style === 'princess') { set(1, -0.08); set(2, -0.04); grasp(t, 0, [0.3, 0.13, 0.36], [1, -0.7, -0.3]); lay(t, 0, [-0.5, 0, 1], [0, 1, 0]); grasp(t, 1, [-0.28, 0.3, 0.34], [-1, -0.7, -0.3]); lay(t, 1, [0.5, 0, 1], [0, 0.5, -1]); } else { set(1, 0.2); set(3, -0.14); grasp(t, 0, [0.27, 0.03, -0.08], [1, 0, -0.6]); grasp(t, 1, [-0.27, 0.03, -0.08], [-1, 0, -0.6]); }
}
/** The one who is carried. `lift` is the height of their hips. Gives back how far the body tips about the hips, and how far it is lifted. */
export function riding(t: Float32Array, set: Set, style: 'princess' | 'piggy', time: number, lift: number) {
  const b = Math.sin(time * 1.5) * 0.012, q = { tilt: RIDE[style].tilt, y: lift - 0.95 };
  if (style === 'princess') { set(10, -0.62, 0, 0.03); set(13, -0.7, 0, -0.03); set(11, 1.25); set(14, 1.35); set(12, 0.3); set(15, 0.3); set(1, 0.18 + b); set(2, 0.1); set(3, 0.35, 0.35); /* this arm goes over the carrier's shoulder, with the hand behind their back */ grasp(t, 0, [0.5, 0.17, 0.21], [0, 0.9, -0.15]); lay(t, 0, [0, -0.78, 0.62], [-1, 0, 0]); grasp(t, 1, [-0.02, 0.08, 0.17], [-1, -0.2, -0.3]); return q; }
  set(10, -1.35, 0, 0.5); set(13, -1.35, 0, -0.5); set(11, 1.45); set(14, 1.45); set(12, 0.3); set(15, 0.3); set(1, 0.08 + b); set(3, -0.12, 0.25); grasp(t, 0, [0.12, 0.34, 0.4], [1, -0.4, -0.2]); grasp(t, 1, [-0.12, 0.34, 0.4], [-1, -0.4, -0.2]); return q;
}
