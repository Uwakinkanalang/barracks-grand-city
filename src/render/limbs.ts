/**
 * Poses worked out from where the hands and feet should be, rather than from joint angles.
 *
 * Everything is measured from someone's hips: x to their left, y up, z ahead. Bones turn about y, then x, then z, as in the
 * renderer, so the angles that come out can be handed straight to it.
 */
export type Vec = [number, number, number];
/** A turn, as its three columns. */
export type Mat = [number, number, number, number, number, number, number, number, number];
/** Joints measured from the hips, matching the skeleton in characters.ts. */
export const BUILD = { thigh: 0.43, shin: 0.41, arm: 0.28, fore: 0.26, hip: [0.095, -0.02, 0] as Vec, spine: 0.13, chest: 0.18, shoulder: [0.185, 0.17, 0] as Vec, neck: 0.27, ankle: 0.09 };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: Vec): Vec => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], blend = (a: Vec, b: Vec, k: number): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const turnY = (v: Vec, a: number): Vec => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s]; };
/** Row by row, the turn a bone makes for these angles. */
export function euler(x: number, y: number, z: number): Mat { const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z); return [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]; }
export const mul = (a: Mat, b: Mat): Mat => [a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8], a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8], a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]];
export const apply = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
/** Undo a turn. */
export const back = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
/** The same turn of bone `b`, described the way that is closest to how it is now, so that it does not swing round the long way to get there. */
export function nearest(t: Float32Array, now: ArrayLike<number>, b: number) {
  const o = b * 3, fit = (q: number[]) => q.map((v, i) => now[o + i] + round(v - now[o + i])), way = (q: number[]) => q.reduce((s, v, i) => s + Math.abs(v - now[o + i]), 0), one = fit([t[o], t[o + 1], t[o + 2]]), two = fit([Math.PI - t[o], t[o + 1] + Math.PI, t[o + 2] + Math.PI]), best = way(two) < way(one) ? two : one; for (const i of [0, 1, 2]) t[o + i] = best[i];
}
export const flip = (m: Mat): Mat => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const round = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** The angles of a turn. Two sets of angles always describe the same turn; this gives the one that faces ahead, so a knee lifted past level still counts as lifted. */
export function angles(m: Mat, o: number, out: { [i: number]: number }) { const x = Math.asin(Math.max(-1, Math.min(1, -m[5]))), y = Math.atan2(m[2], m[8]), z = Math.atan2(m[3], m[4]), over = Math.abs(y) > Math.PI / 2; out[o] = over ? round(Math.PI - x) : x; out[o + 1] = over ? round(y + Math.PI) : y; out[o + 2] = over ? round(z + Math.PI) : z; }
/**
 * Bend a leg (`way` 1) or an arm (`way` -1) so that its end reaches `to`, with the knee or elbow pointing along `pole`.
 * Returns the turn of the upper bone inside its parent and how far the joint bends.
 */
export function reach(parent: Mat, from: Vec, to: Vec, l1: number, l2: number, pole: Vec, way: 1 | -1): [Mat, number] {
  const d = back(parent, sub(to, from)), L = Math.max(0.12, Math.min((l1 + l2) * 0.998, Math.hypot(d[0], d[1], d[2]))), u = unit(d), k = Math.acos(Math.max(-1, Math.min(1, (L * L - l1 * l1 - l2 * l2) / (2 * l1 * l2)))), f = Math.atan2(l2 * Math.sin(k), l1 + l2 * Math.cos(k)), p = back(parent, pole), q = dot(u, p), w = unit(sub(p, [u[0] * q, u[1] * q, u[2] * q])), c = Math.cos(f), s = Math.sin(f), n = cross(u, w), X: Vec = way > 0 ? [-n[0], -n[1], -n[2]] : n, Y: Vec = [-c * u[0] - s * w[0], -c * u[1] - s * w[1], -c * u[2] - s * w[2]], g = way > 0 ? -1 : 1, Z: Vec = [g * s * u[0] - g * c * w[0], g * s * u[1] - g * c * w[1], g * s * u[2] - g * c * w[2]];
  return [[X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]], k * way];
}

/** What a whole body should do. Positions are measured from the hips, in metres of someone of normal height. */
export interface Aim { /** Bend forward, twist to the left and lean to the right, shared out along the back. */ bend: number; twist: number; roll: number; /** Where the head looks compared with the hips: down and to the left. */ nod: number; look: number; /** Ankles, how far the toes point down, and which way the knees go. */ feet: [Vec, Vec]; toes: [number, number]; toeOut: [number, number]; knees: [Vec, Vec]; /** Wrists, and which way the elbows go. */ hands: [Vec, Vec]; elbows: [Vec, Vec]; wrists: [Vec, Vec] }
const ID: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Fill in the angle of every bone. */
export function solve(q: Aim, t: Float32Array) {
  t.fill(0); const B = BUILD, put = (b: number, x: number, y: number, z: number) => { t[b * 3] = x; t[b * 3 + 1] = y; t[b * 3 + 2] = z; }; put(1, q.bend * 0.55, q.twist * 0.5, q.roll * 0.5); put(2, q.bend * 0.45, q.twist * 0.5, q.roll * 0.5);
  const s = euler(t[3], t[4], t[5]), chestAt = add([0, B.spine, 0], apply(s, [0, B.chest, 0])), c = mul(s, euler(t[6], t[7], t[8])); angles(mul(flip(c), euler(q.nod, q.look, 0)), 9, t);
  for (const i of [0, 1] as const) {
    const m = i ? -1 : 1, L = 10 + i * 3, A = 4 + i * 3, [thigh, knee] = reach(ID, [B.hip[0] * m, B.hip[1], 0], q.feet[i], B.thigh, B.shin, q.knees[i], 1); angles(thigh, L * 3, t); t[L * 3 + 3] = knee; angles(mul(flip(mul(thigh, euler(knee, 0, 0))), euler(q.toes[i], q.toeOut[i] * m, 0)), L * 3 + 6, t);
    const [arm, elbow] = reach(c, add(chestAt, apply(c, [B.shoulder[0] * m, B.shoulder[1], 0])), q.hands[i], B.arm, B.fore, q.elbows[i], -1); angles(arm, A * 3, t); t[A * 3 + 3] = elbow; put(A + 2, ...q.wrists[i]);
  }
}
/** Move just one arm, left (0) or right (1), so that its wrist gets to `to`, whatever the back is doing in this pose. */
export function grasp(t: Float32Array, i: 0 | 1, to: Vec, pole: Vec, wrist: Vec = [0, 0, 0]) {
  const B = BUILD, R = (b: number) => euler(t[b * 3], t[b * 3 + 1], t[b * 3 + 2]), h = R(0), s = mul(h, R(1)), c = mul(s, R(2)), chest = add(apply(h, [0, B.spine, 0]), apply(s, [0, B.chest, 0])), A = 4 + i * 3, [arm, elbow] = reach(c, add(chest, apply(c, [B.shoulder[0] * (i ? -1 : 1), B.shoulder[1], 0])), to, B.arm, B.fore, pole, -1);
  angles(arm, A * 3, t); t[A * 3 + 3] = elbow; t[A * 3 + 4] = t[A * 3 + 5] = 0; t[A * 3 + 6] = wrist[0]; t[A * 3 + 7] = wrist[1]; t[A * 3 + 8] = wrist[2];
}
/** Turn a hand, left (0) or right (1), so that its fingers point one way and its palm faces another. For after `grasp`. */
export function lay(t: Float32Array, i: 0 | 1, fingers: Vec, palm: Vec) {
  const R = (b: number) => euler(t[b * 3], t[b * 3 + 1], t[b * 3 + 2]), A = 4 + i * 3, fore = [0, 1, 2, A, A + 1].map(R).reduce(mul), y = unit([-fingers[0], -fingers[1], -fingers[2]]), n: Vec = i ? palm : [-palm[0], -palm[1], -palm[2]], q = dot(n, y), x = unit(sub(n, [y[0] * q, y[1] * q, y[2] * q])), z = cross(x, y); angles(mul(flip(fore), [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]), (A + 2) * 3, t);
}
/** Where a shoulder is, and how high the crown of the head reaches, for a back bent like this. Measured from the hips. */
export function shoulder(bend: number, twist: number, roll: number, i: 0 | 1): Vec { const B = BUILD, s = euler(bend * 0.55, twist * 0.5, roll * 0.5), c = mul(s, euler(bend * 0.45, twist * 0.5, roll * 0.5)); return add(add([0, B.spine, 0], apply(s, [0, B.chest, 0])), apply(c, [B.shoulder[0] * (i ? -1 : 1), B.shoulder[1], 0])); }
export const headHeight = (bend: number, nod: number) => BUILD.spine + BUILD.chest * Math.cos(bend * 0.55) + BUILD.neck * Math.cos(bend) + 0.275 * Math.cos(nod);
/** Where the joints end up for a set of angles: ankles, wrists and the top of the neck, measured from the hips. */
export function trace(t: ArrayLike<number>) {
  const B = BUILD, R = (b: number) => euler(t[b * 3], t[b * 3 + 1], t[b * 3 + 2]), h = R(0), s = mul(h, R(1)), p1 = apply(h, [0, B.spine, 0]), p2 = add(p1, apply(s, [0, B.chest, 0])), c = mul(s, R(2)), neck = add(p2, apply(c, [0, B.neck, 0])), H = mul(c, R(3)), feet: Vec[] = [], hands: Vec[] = [], knees: Vec[] = [];
  for (const i of [0, 1]) { const m = i ? -1 : 1, a = mul(h, R(10 + i * 3)), k = add(apply(h, [B.hip[0] * m, B.hip[1], 0]), apply(a, [0, -B.thigh, 0])); knees.push(k); feet.push(add(k, apply(mul(a, R(11 + i * 3)), [0, -B.shin, 0]))); const u = mul(c, R(4 + i * 3)), e = add(add(p2, apply(c, [B.shoulder[0] * m, B.shoulder[1], 0])), apply(u, [0, -B.arm, 0])); hands.push(add(e, apply(mul(u, R(5 + i * 3)), [0, -B.fore, 0]))); }
  return { feet, hands, knees, neck, /** The crown of the head. */ crown: add(neck, apply(H, [0, 0.27, 0.01])), eyes: add(neck, apply(H, [0, 0.155, 0.075])), head: H };
}
