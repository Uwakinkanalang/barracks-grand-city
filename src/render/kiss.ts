import { clamp, clamp01 } from '../core/math';
import { BUILD, add, angles, apply, euler, flip, grasp, mul, sub, type Vec } from './limbs';

/**
 * A kiss between any two people: tall or short, face to face, next to each other on a couch, or one bending down to someone in a chair.
 *
 * Nothing here is a fixed pose. From where both pairs of hips are, it works out how far each back leans and how each head turns so
 * that the lips meet, and everyone who watches works out the same.
 */

/** The lips, measured from the joint that turns the head. */
export const LIPS: Vec = [0, 0.075, 0.0975];
/** Someone's hips: where they are in the world, which way they face, how big they are, the floor below them, and whether they sit. */
export interface Hips { x: number; y: number; z: number; h: number; s: number; floor: number; seated: boolean }
/** What one of them does: how the back bends, twists and leans, which way the head looks compared with the hips, where the hands go (if anywhere), how far the knees give, and how far the whole body turns to the other one in the seat. */
export interface Lean { back: Vec; head: Vec; hands: [Vec | null, Vec | null]; knees: number; turn: number }
/** Hips of someone standing straight, for a body of normal size, and how much higher they are on tiptoe. */
export const HIPS = 0.93, TOES = 0.055;
const TILT = 0.27, B = BUILD, UP = B.spine + B.chest + B.neck;

const neck = ([b, w, r]: Vec): Vec => { const s = euler(b * 0.55, w * 0.5, r * 0.5); return add(add([0, B.spine, 0], apply(s, [0, B.chest, 0])), apply(mul(s, euler(b * 0.45, w * 0.5, r * 0.5)), [0, B.neck, 0])); };
const lips = (back: Vec, head: Vec) => add(neck(back), apply(euler(...head), LIPS));
/** A point in the world as someone sees it from their hips: to their left, up and ahead, in metres of a normal body. And back again. */
const own = (q: Hips, x: number, y: number, z: number): Vec => { const c = Math.cos(q.h), s = Math.sin(q.h), dx = x - q.x, dz = z - q.z; return [(c * dx - s * dz) / q.s, (y - q.y) / q.s, (s * dx + c * dz) / q.s]; };
const world = (q: Hips, v: Vec): Vec => { const c = Math.cos(q.h), s = Math.sin(q.h); return [q.x + (c * v[0] + s * v[2]) * q.s, q.y + v[1] * q.s, q.z + (c * v[2] - s * v[0]) * q.s]; };
/** How high the lips are for someone who holds still. */
const rest = (y: number, s: number) => y + s * (UP + LIPS[1]);
/** Look up at someone taller and down at someone shorter. */
const nodTo = (above: number) => clamp(0.03 + above * 1.25, -0.5, 0.62);
/** What the legs do about a difference in height, given how much higher someone's lips are: the shorter one stands on their toes, the taller one gives at the knees. */
export const legsFor = (above: number) => ({ toes: clamp01(-above / 0.07), knees: clamp01((above - 0.05) / 0.2) * 0.36 + clamp01((above - 0.24) / 0.2) * 0.4 });
const hipsAt = (s: number, l: { toes: number; knees: number }) => s * (HIPS + TOES * l.toes - (B.thigh + B.shin) * (1 - Math.cos(l.knees)));
/** Someone about to kiss: their size, and for anyone who sits, how high their hips are. */
export interface Party { s: number; sits?: number }
/** How far the hips of two people face to face are from the point where their lips meet. */
export function standoff(a: Party, b: Party): [number, number] {
  const still = (q: Party) => rest(q.sits ?? q.s * HIPS, q.s), above = still(a) - still(b), low = above > 0 ? b : a, high = above > 0 ? a : b, d = Math.abs(above), hip = (q: Party, up: number) => q.sits ?? hipsAt(q.s, legsFor(up)), base: Vec = [low.sits ? 0.16 : 0.1, 0, 0], at = lips(base, [nodTo(-d), 0, TILT]), Y = hip(low, -d) + low.s * at[1];
  let lo = 0.02, hi = 1.3; const get = (k: number) => lips([k, 0, 0], [nodTo(d), 0, TILT]); for (let i = 0; i < 18; i++) { const k = (lo + hi) / 2; if (hip(high, d) + high.s * get(k)[1] > Y) lo = k; else hi = k; } const near = low.s * at[2], far = high.s * get(lo)[2]; return above > 0 ? [far, near] : [near, far];
}
/** Bend the back so that the lips get to a point of the world. */
function bow(q: Hips, to: Vec, nod: number, look: number): { back: Vec; head: Vec; y: number } {
  const head: Vec = [nod, look, TILT], face = euler(...head), t = sub(own(q, ...to), apply(face, [LIPS[0], LIPS[1], LIPS[2] + 0.003])), twist = clamp(look * 0.62, -0.75, 0.75), v = [0.1, 0]; const off = (b: number, r: number) => { const n = neck([b, twist, r]); return [n[0] - t[0], n[2] - t[2]]; };
  for (let i = 0; i < 7; i++) { const e = 0.01, f = off(v[0], v[1]), g = off(v[0] + e, v[1]), h = off(v[0], v[1] + e), a = (g[0] - f[0]) / e, b = (h[0] - f[0]) / e, c = (g[1] - f[1]) / e, d = (h[1] - f[1]) / e, D = a * d - b * c; if (Math.abs(D) < 1e-4) break; v[0] = clamp(v[0] - (d * f[0] - b * f[1]) / D, -0.35, 1.35); v[1] = clamp(v[1] - (a * f[1] - c * f[0]) / D, -0.85, 0.85); }
  const back: Vec = [v[0], twist, v[1]]; return { back, head, y: q.y + q.s * lips(back, head)[1] };
}
/** Someone who sits turns a little in their seat first. */
const turned = (q: Hips, o: Hips): [Hips, number] => { if (!q.seated) return [q, 0]; const v = own(q, o.x, 0, o.z), t = clamp(Math.atan2(v[0], v[2]) * 0.25, -0.35, 0.35); return [{ ...q, h: q.h + t }, t]; };
/** Work out what both of them do. */
export function together(p0: Hips, q0: Hips): [Lean, Lean] {
  const [a, ta] = turned(p0, q0), [b, tb] = turned(q0, p0);
  const still = (q: Hips) => rest(q.seated ? q.y : q.floor + q.s * HIPS, q.s), up = still(a) - still(b), look = (q: Hips, o: Hips) => { const v = own(q, o.x, 0, o.z); return Math.atan2(v[0], v[2]); }, la = look(a, b), lb = look(b, a), at = (m: number): Vec => [a.x + (b.x - a.x) * m, 0, a.z + (b.z - a.z) * m], both = (m: number) => { const M = at(m); return [bow(a, M, nodTo(up), la), bow(b, M, nodTo(-up), lb)] as const; };
  let lo = 0.05, hi = 0.95; for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2, [p, q] = both(m); if (p.y > q.y) lo = m; else hi = m; } const [p, q] = both((lo + hi) / 2), [ha, hb] = hands(a, b), knees = (n: number, o: Hips) => (o.seated ? 0 : legsFor(n).knees); return [{ back: p.back, head: p.head, hands: ha, knees: knees(up, a), turn: ta }, { back: q.back, head: q.head, hands: hb, knees: knees(-up, b), turn: tb }];
}
type Pair = [Vec | null, Vec | null];
/** Standing, they hold both hands. Side by side, the arms that are further away reach across to each other. Someone who bends down holds the other one's arms. */
function hands(a: Hips, b: Hips): [Pair, Pair] {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, mid = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  if (!a.seated && !b.seated) { const y = Math.min(a.y, b.y) + 0.03, side = (q: Hips, f: number): Pair => [1, -1].map((k) => { const p = own(q, mid[0] - ux * f * 0.03, y, mid[1] - uz * f * 0.03); return [k * 0.2, p[1], Math.max(0.12, p[2])] as Vec; }) as Pair; return [side(a, 1), side(b, -1)]; }
  if (a.seated && b.seated) { const h = Math.atan2(Math.sin(a.h) + Math.sin(b.h), Math.cos(a.h) + Math.cos(b.h)), x = mid[0] + Math.sin(h) * 0.3, z = mid[1] + Math.cos(h) * 0.3, y = (a.y + b.y) / 2 + 0.13, one = (q: Hips, o: Hips, f: number): Pair => { const left = own(q, o.x, 0, o.z)[0] > 0, p = own(q, x - ux * f * 0.05, y, z - uz * f * 0.05); return left ? [null, p] : [p, null]; }; return [one(a, b, 1), one(b, a, -1)]; }
  const s = a.seated ? a : b, t = a.seated ? b : a, p = [1, -1].map((k) => own(t, ...world(s, [k * 0.23, 0.3, 0.1]))).sort((m, n) => n[0] - m[0]) as [Vec, Vec]; return a.seated ? [[null, null], p] : [p, [null, null]];
}
/** Put a body into it, `k` of the way there. */
export function lock(t: Float32Array, q: Lean, k: number, time: number) {
  const e = k * k * (3 - 2 * k), w = t.slice(), [b, y, r] = q.back, put = (i: number, v: Vec) => w.set(v, i * 3), s = euler(b * 0.55, y * 0.5, r * 0.5); put(0, [0, 0, 0]); put(1, [b * 0.55, y * 0.5, r * 0.5]); put(2, [b * 0.45, y * 0.5, r * 0.5]); angles(mul(flip(mul(s, euler(b * 0.45, y * 0.5, r * 0.5))), euler(q.head[0] + Math.sin(time * 1.3) * 0.012, q.head[1], q.head[2] + Math.sin(time * 0.9) * 0.02)), 9, w);
  for (const i of [0, 1] as const) { const h = q.hands[i]; if (h) grasp(w, i, h, [i ? -0.7 : 0.7, -0.8, -0.4], [-0.35, 0, 0]); } if (q.knees) for (const o of [30, 39]) { w[o] -= q.knees; w[o + 3] += q.knees * 2; w[o + 6] -= q.knees; } for (let i = 0; i < t.length; i++) t[i] += (w[i] - t[i]) * e;
}
