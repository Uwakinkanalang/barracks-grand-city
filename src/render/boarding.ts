import { clamp, clamp01, smooth } from '../core/math';
import { back, blend, euler, headHeight, shoulder, solve, sub, type Aim, type Vec } from './limbs';
import type { CarRig } from './vehicles';

/**
 * Getting in and out of vehicles, and sitting in them.
 *
 * Everything is told in the vehicle's own frame (x to its left, y up from the road, z ahead): where the hips are, where each
 * foot stands, what each hand holds and how far the door is open. The joints follow from that, so hands stay on the handle
 * while the door swings and feet stay where they were put down. It is all written for the left-hand door and mirrored for the right.
 */
export type Act = 'in' | 'jack' | 'out' | 'over' | 'back' | 'mount' | 'off';
/** How long each one takes in seconds, and from when on the player is in charge again. */
export const ACTS: Record<Act, { dur: number; free: number }> = { in: { dur: 2.26, free: 1.68 }, jack: { dur: 3.16, free: 2.58 }, out: { dur: 1.6, free: 1.3 }, over: { dur: 0.62, free: 0.55 }, back: { dur: 0.62, free: 0.62 }, mount: { dur: 0.95, free: 0.86 }, off: { dur: 0.86, free: 0.78 } };
const ORDER = Object.keys(ACTS) as Act[];
/** Getting in or out as one number, so it fits in what players send each other: the sign is the side, whole tens the act, the rest the time. */
export const packAct = (b: { act: Act; t: number; side: 1 | -1 } | null) => (b ? Math.round(b.side * ((ORDER.indexOf(b.act) + 1) * 10 + Math.min(9.99, b.t)) * 100) / 100 : 0);
export function unpackAct(n: number | undefined): { act: Act; t: number; side: 1 | -1 } | null { const a = Math.abs(n || 0), act = ORDER[Math.floor(a / 10) - 1]; return act ? { act, t: a % 10, side: n! < 0 ? -1 : 1 } : null; }
/** The part of a car-jacking in which the driver is pulled out: when it starts, and how long it takes. */
export const PULL = { from: 0.8, dur: 0.9 };
export interface Perch {
  /** Nothing for a bike. */ car: CarRig | null; /** Hips of someone sitting at the wheel. */ seat: Vec; act: Act | null; t: number; /** Which door: 1 on the left, -1 on the right. */ side: 1 | -1;
  /** Angle of the front wheels, and how far the pedals are down. */ steer: number; gas: number; brake: number; /** From 0 to 1: a bike standing still, held up by a foot. */ rest: number;
  /** Height of the ground beside the vehicle. */ floor: (x: number, z: number) => number; /** How tall someone is compared with the sculpt, and how much smaller they have to be to fit under the roof. */ size: number; fit: number;
  /** How far off the usual spot they were when it began. */ off: { x: number; z: number; yaw: number };
  /** How far left of the vehicle's middle all this happens, for a bike with a sidecar. */ shift?: number; /** Riding along instead of driving, and in which kind of seat. */ guest?: 'front' | 'back' | 'pillion' | 'bench';
}
/** Where the body goes: hips and direction in the vehicle's frame. `level` runs from standing upright to tilting along with the vehicle. */
export interface Place { x: number; y: number; z: number; yaw: number; door: number; level: number; fit: number }
/** Places on the bike to hold on to and stand on. */
export const BIKE = { grip: [0.285, 0.965, 0.415] as Vec, peg: [0.165, 0.42, -0.27] as Vec, seat: [0, 0.83, -0.18] as Vec };
const TALL = 0.915, SOLE = 0.09, WHEEL = 1.28;

type Key = [number, number];
/** Smooth curve through points in time that never swings past them. */
export function curve(t: number, k: Key[]) {
  const n = k.length; if (t <= k[0][0]) return k[0][1]; if (t >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (t > k[i + 1][0]) i++;
  const d = (j: number) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]), m = (j: number) => { if (j === 0 || j === n - 1) return 0; const a = d(j - 1), b = d(j); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }, h = k[i + 1][0] - k[i][0], u = (t - k[i][0]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * k[i][1] + (u3 - 2 * u2 + u) * h * m(i) + (3 * u2 - 2 * u3) * k[i + 1][1] + (u3 - u2) * h * m(i + 1);
}
const track = (t: number, k: [number, Vec][]): Vec => [0, 1, 2].map((a) => curve(t, k.map(([q, v]) => [q, v[a]]))) as Vec;
/** One step of a foot: off the ground at `a`, down again at `b`. */
const step = (t: number, a: number, b: number, from: Vec, to: Vec, lift: number): Vec => { const k = smooth(a, b, t), p = blend(from, to, k); p[1] += lift * Math.sin(Math.PI * k) ** 0.7; return p; };
/** A spot on the front door, carried along as it swings open. */
export const onDoor = (r: CarRig, v: Vec, k: number): Vec => { const a = -k * r.open, c = Math.cos(a), s = Math.sin(a), x = v[0] - r.hinge[0], z = v[2] - r.hinge[1]; return [r.hinge[0] + c * x + s * z, v[1], r.hinge[1] - s * x + c * z]; };
/** Where a wrist goes to hold the rim. Hands turn with the wheel until they would cross, then let it slide. */
export function onWheel(r: CarRig, hand: 0 | 1, steer: number): Vec { const [x, y, z, lean, R] = r.helm, a = (hand ? -WHEEL : WHEEL) + clamp(steer * 3.1, -1.05, 1.05), up = Math.cos(a) * R, c = Math.cos(lean), s = Math.sin(lean); return [x + Math.sin(a) * R, y + up * c - s * 0.07, z - up * s - c * 0.07]; }

/** Everything about one moment, before the joints are worked out. */
interface Scene { hips: Vec; yaw: number; bend: number; twist: number; roll: number; nod: number; look: number; feet: [Vec, Vec]; toes: [number, number]; hands: [Vec | null, Vec | null]; /** From 0, elbows back, to 1, elbows down as at a wheel. */ hold: [number, number]; sit: number; door: number; level: number; small: number; /** How much the back bends to help the left hand reach what it is after. */ stoop?: number }
const pedals = (p: Perch, x: number): [Vec, Vec] => { const [, y, z] = p.seat, f = p.car!.floor + SOLE + 0.035, k = p.size * p.fit, dy = y - f, far = Math.sqrt(Math.max(0.09, (0.735 * k) ** 2 - dy * dy)); return [[x + 0.13, f, z + far], [x - 0.1, f + 0.01, z + far + 0.02 - p.gas * 0.012]]; };
/** Driving. On the passenger side there is no wheel, so the hands rest on the knees. */
function atWheel(p: Perch): Scene {
  const r = p.car!, k = p.size * p.fit, [a, b, c] = p.seat, rear = p.guest === 'back', lap = !!p.guest || (p.side < 0 && p.act !== 'over' && p.act !== 'back'), hands: [Vec, Vec] = lap ? [[a + 0.13, b + 0.13, c + 0.3], [a - 0.13, b + 0.13, c + 0.3]] : [onWheel(r, 0, p.steer), onWheel(r, 1, p.steer)], drop = p.seat[1] + 0.48 * k - r.helm[1], ahead = r.helm[2] - 0.062 - p.seat[2], arm = Math.sqrt(Math.max(0.01, (0.485 * k) ** 2 - drop * drop)), lean = Math.asin(clamp((ahead - arm) / (0.48 * k), -0.14, 0.42));
  return { hips: [...p.seat], yaw: 0, bend: lean, twist: 0, roll: clamp(-p.steer * 0.12, -0.08, 0.08), nod: 0.02 + p.brake * 0.03, look: clamp(p.steer * 0.55, -0.35, 0.35), feet: rear ? [[a + 0.13, r.floor + SOLE + 0.02, c + 0.46], [a - 0.13, r.floor + SOLE + 0.02, c + 0.46]] : pedals(p, p.seat[0]), toes: rear ? [-0.1, -0.1] : [-0.5, -0.55 + p.gas * 0.22 + p.brake * 0.16], hands, hold: lap ? [0.4, 0.4] : [1, 1], sit: 1, door: 0, level: 1, small: 1 };
}
function getIn(p: Perch, time: number): Scene {
  const r = p.car!, S = p.seat, J = p.act === 'jack' ? PULL.dur : 0, t = time > PULL.from ? Math.max(PULL.from, time - J) : time, u = J ? clamp01((time - PULL.from) / J) : 0, late = (q: number) => (q > PULL.from ? q + J : q), hw = r.side, [zB] = r.gap, [, hy, hz] = r.handle, W = atWheel(p), g = (x: number, z: number, a = SOLE * p.size): Vec => [x, p.floor(x, z) + a, z];
  const A = [hw + 0.42, hz - 0.29], B = [hw + 0.52, zB - 0.08], Q = [hw + 0.42, zB - 0.02], C = [hw + 0.23, S[2] + 0.03], stand = p.floor(A[0], A[1]) + TALL * p.size, dip = clamp((1.02 - hy) * 0.3, 0, 0.11), off = 1 - smooth(0, 0.32, time), pull = Math.sin(Math.PI * clamp01(u * 1.15)) ** 2;
  const T = time, X: Key[] = [[0, A[0]], [0.26, A[0] - 0.03], [0.6, J ? Q[0] : B[0]], ...(J ? ([[1.05, Q[0] - 0.04], [1.5, Q[0] + 0.1]] as Key[]) : []), [late(0.98), C[0]], [late(1.5), S[0] + 0.02], [late(1.66), S[0]]], Z: Key[] = [[0, A[1]], [0.26, A[1] + 0.02], [0.6, J ? Q[1] - 0.06 : B[1]], ...(J ? ([[1.05, Q[1]], [1.5, Q[1] - 0.08]] as Key[]) : []), [late(0.98), C[1]], [late(1.5), S[2] + 0.02], [late(1.66), S[2]]];
  const hips: Vec = [curve(T, X) + p.off.x * off, curve(T, [[0, stand], [0.26, stand - 0.03 - dip], [0.6, stand - 0.01], [late(0.92), stand - 0.04], [late(1.18), S[1] + (stand - S[1]) * clamp(0.5 - (1.5 - r.roof) * 0.7, 0.2, 0.5)], [late(1.48), S[1] + 0.015], [late(1.66), S[1]]]), curve(T, Z) + p.off.z * off];
  const yaw = curve(T, [[0, -1.22], [0.3, -1.15], [0.62, -0.95], ...(J ? ([[1.05, -0.8], [1.5, -0.35]] as Key[]) : []), [late(0.98), -0.42], [late(1.25), -0.26], [late(1.6), 0]]) + p.off.yaw * off;
  // Feet: the right one steps back out of the way of the door, the left one goes to the sill, then right and left follow into the footwell.
  const f0 = (m: number): Vec => { const a = -1.22 + p.off.yaw, x = A[0] + p.off.x + Math.cos(a) * 0.1 * m + Math.sin(a) * 0.03 * m, z = A[1] + p.off.z - Math.sin(a) * 0.1 * m + Math.cos(a) * 0.03 * m; return g(x, z); }, R1 = g(hw + 0.5, zB - 0.12), L0 = g(hw + 0.42, zB + 0.17), L1 = g(hw + 0.27, S[2] + 0.13), over = r.sill + 0.13 - r.floor;
  const left = T < late(1.1) ? (J && T > 1.35 ? step(T, 1.42, 1.72, L0, L1, 0.07) : step(T, 0.5, 0.8, f0(1), J ? L0 : L1, 0.08)) : step(T, late(1.24), late(1.68), L1, W.feet[0], over + 0.1), right = T < late(0.68) ? step(T, 0.28, 0.54, f0(-1), R1, 0.06) : step(T, late(0.7), late(1.24), R1, W.feet[1], over + 0.14);
  // The door: pulled open by the left hand, held while sitting down, then drawn shut.
  const door = curve(T, [[0.26, 0], [0.42, 0.2], [0.78, 1], [late(1.24), 1], [late(1.68), 0.46], [late(1.97), 0]]), handle = onDoor(r, [r.handle[0] + 0.075, hy - 0.015, hz - 0.01], door), edge = onDoor(r, [hw + 0.02, hy + 0.06, zB - 0.16], door), grab = onDoor(r, [r.pull[0] - 0.05, r.pull[1] + 0.03, r.pull[2] - 0.02], door), at = (v: Vec, a: number, b: number): Vec => blend(rest(p, hips, yaw, 0, 1), v, smooth(a, b, T));
  let lh: Vec | null = T < 0.26 ? at(handle, 0.0, 0.26) : T < 0.5 ? handle : T < late(1.02) ? (T < 0.76 ? blend(handle, edge, smooth(0.5, 0.76, T)) : J && T < late(0.8) ? edge : blend(edge, grab, smooth(late(0.8), late(1.02), T))) : T < late(1.98) ? grab : blend(grab, W.hands[0]!, smooth(late(1.98), late(2.24), T)), rh: Vec | null = T > late(1.02) ? blend(rest(p, hips, yaw, 1, 1), W.hands[1]!, smooth(late(1.02), late(1.38), T)) : null;
  if (J && u > 0) { const v = hauled(p, u), k = smooth(0, 0.34, u) * (1 - smooth(0.68, 1, u)), low = 0.4 * (1 - smooth(0.3, 0.8, u)); lh = blend(lh!, [v.x + 0.08, v.y + low, v.z - 0.06], k); rh = blend(rest(p, hips, yaw, 1, 1), [v.x + 0.02, v.y + low - 0.06, v.z - 0.2], k); }
  const seated = smooth(late(1.28), late(1.62), T);
  return { hips, yaw, bend: curve(T, [[0, 0.02], [0.26, 0.34], [0.5, 0.18], [0.78, 0.06], [late(1), 0.2], [late(1.24), 0.62], [late(1.44), 0.44], [late(1.74), 0.02], [late(2.02), W.bend]]) + pull * 0.42, twist: curve(T, [[0, 0], [0.26, 0.14], [0.46, -0.14], [0.8, 0], [late(1.55), 0.05], [late(1.74), 0.18], [late(2.02), 0]]) + (J ? 0.5 * smooth(0.3, 0.75, u) * (1 - smooth(0.85, 1, u)) - 0.25 * pull : 0), roll: curve(T, [[late(1), 0], [late(1.26), 0.3], [late(1.48), 0.16], [late(1.66), -0.1], [late(1.84), -0.13], [late(2.08), 0]]), nod: curve(T, [[0, 0.1], [0.2, 0.42], [0.55, 0.3], [late(1), 0.4], [late(1.28), 0.5], [late(1.6), 0.12], [late(1.92), W.nod]]), look: curve(T, [[0, 0.1], [0.3, 0.25], [0.7, 0.1], [late(1.18), -0.12], [late(1.6), 0.25], [late(1.82), 0.35], [late(2.08), 0]]),
    feet: [left, right], toes: [curve(T, [[late(1.26), 0], [late(1.44), 0.3], [late(1.68), W.toes[0]]]), curve(T, [[late(0.72), 0], [late(0.94), 0.35], [late(1.24), W.toes[1]]])], hands: [lh, rh], hold: [smooth(late(1.98), late(2.18), T), smooth(late(1.04), late(1.4), T)], sit: seated, door, level: smooth(late(0.85), late(1.55), T), small: smooth(late(1), late(1.5), T), stoop: smooth(0, 0.24, T) * (1 - smooth(0.4, 0.54, T)) };
}
/** Stepping back out of the way of the door takes more steps the further back it reaches. */
const retreat = (r: CarRig, S: ArrayLike<number>) => { const from = [r.side + 0.24, S[2] + 0.02], to = [r.side + 0.6, r.gap[0] - 0.2], n = Math.max(2, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.33)); return { from, to, n, end: 1.08 + n * 0.19 }; };
/** How long an act takes in this vehicle, when the player is in charge again, and when the door falls shut. */
export function timing(act: Act, car: CarRig | null, seat: ArrayLike<number>) { if (act !== 'out' || !car) return { ...ACTS[act], shut: act === 'jack' ? 1.95 + PULL.dur : 1.95 }; const { end } = retreat(car, seat); return { dur: end + 0.14, free: end - 0.12, shut: end }; }
function getOut(p: Perch, t: number): Scene {
  const r = p.car!, S = p.seat, hw = r.side, [zB] = r.gap, W = atWheel(p), g = (x: number, z: number): Vec => [x, p.floor(x, z) + SOLE * p.size, z], stand = p.floor(hw + 0.4, S[2]) + TALL * p.size, over = r.sill + 0.13 - r.floor, go = retreat(r, S), E = go.end, way = (k: number): [number, number] => [go.from[0] + (go.to[0] - go.from[0]) * k, go.from[1] + (go.to[1] - go.from[1]) * k];
  const hips: Vec = [curve(t, [[0, S[0]], [0.28, S[0] + 0.02], [0.62, hw * 0.72], [0.92, go.from[0]], [1.02, go.from[0] + 0.02], [E, go.to[0]]]), curve(t, [[0, S[1]], [0.3, S[1] + 0.01], [0.6, S[1] * 0.7 + stand * 0.3], [0.94, stand - 0.03], [1.15, stand]]), curve(t, [[0, S[2]], [0.45, S[2] + 0.05], [0.92, go.from[1]], [1.02, go.from[1] - 0.02], [E, go.to[1]]])], yaw = curve(t, [[0, 0], [0.3, 0.18], [0.62, 0.62], [0.95, 0.72], [E - 0.2, 0.35], [E, 0.12]]);
  const L1 = g(hw + 0.27, S[2] + 0.17), R1 = g(hw + 0.2, S[2] - 0.1), feet: [Vec, Vec] = [t < 0.7 ? step(t, 0.26, 0.66, W.feet[0], L1, over + 0.1) : L1, t < 1.03 ? step(t, 0.62, 1.0, W.feet[1], R1, over + 0.12) : R1];
  for (let k = 0; k < go.n; k++) { const i = k % 2, a = 1.03 + k * 0.19, [x, z] = way(k === go.n - 1 ? 1 : Math.min(1, (k + 1.35) / go.n)), m = i ? -1 : 1; if (t > a) feet[i] = step(t, a, a + 0.21, feet[i], g(x + 0.1 * m, z - 0.03 * m), 0.06); }
  const door = curve(t, [[0.2, 0], [0.34, 0.24], [0.62, 1], [E - 0.48, 1], [E - 0.22, 0.62], [E, 0]]), grab = onDoor(r, [r.pull[0] - 0.05, r.pull[1] + 0.03, r.pull[2] - 0.02], door), frame = onDoor(r, [hw - 0.02, r.handle[1] + 0.13, zB + 0.03], door), away = smooth(E - 0.22, E + 0.06, t);
  return { hips, yaw, bend: curve(t, [[0, W.bend], [0.24, 0.08], [0.5, 0.42], [0.7, 0.6], [0.98, 0.14], [1.2, 0.08], [E, 0.02]]), twist: curve(t, [[0, 0], [0.24, 0.12], [0.6, 0], [1.05, 0.15], [E, 0]]), roll: curve(t, [[0, 0], [0.22, -0.12], [0.45, 0.06], [0.68, 0.2], [0.95, 0]]), nod: curve(t, [[0, W.nod], [0.25, 0.2], [0.6, 0.42], [0.95, 0.12], [1.5, 0.05]]), look: curve(t, [[0, 0], [0.2, 0.42], [0.6, 0.25], [0.95, 0.1], [1.15, 0.2], [1.5, 0]]),
    feet, toes: [curve(t, [[0.26, W.toes[0]], [0.44, 0.25], [0.6, 0]]), curve(t, [[0.6, W.toes[1]], [0.78, 0.35], [0.96, 0]])], hands: [t < 0.2 ? blend(W.hands[0]!, grab, smooth(0, 0.2, t)) : t < 0.5 ? grab : t < 0.72 ? blend(grab, frame, smooth(0.5, 0.72, t)) : blend(frame, rest(p, hips, yaw, 0, 1), away), blend(W.hands[1]!, rest(p, hips, yaw, 1, 1), smooth(0.42, 0.72, t))], hold: [1 - smooth(0, 0.14, t), 1 - smooth(0.4, 0.65, t)], sit: 1 - smooth(0.45, 0.85, t), door, level: 1 - smooth(0.45, 0.95, t), small: 1 - smooth(0.5, 0.92, t) };
}
/** Shuffle over from the passenger seat. */
function slide(p: Perch, t: number): Scene {
  const W = atWheel(p), k = smooth(0, 0.56, t), x = p.seat[0] * (2 * k - 1), hop = Math.sin(Math.PI * k), P = pedals(p, -p.seat[0]), lift = 0.12;
  return { ...W, hips: [x, p.seat[1] + 0.07 * hop, p.seat[2] + 0.04 * hop], bend: W.bend * k + 0.3 * hop, roll: -0.18 * hop, look: 0.3 * (1 - k), feet: [step(t, 0.02, 0.34, P[0], W.feet[0], lift), step(t, 0.24, 0.56, P[1], W.feet[1], lift)], hands: [blend([x + 0.3, p.seat[1] + 0.12, p.seat[2] + 0.1], W.hands[0]!, smooth(0.05, 0.4, t)), blend([x - 0.28, p.seat[1] + 0.08, p.seat[2] + 0.05], W.hands[1]!, smooth(0.3, 0.6, t))] };
}
function riding(p: Perch): Scene {
  if (p.guest) { const [x, y, z] = p.seat; return { hips: [x, y, z], yaw: 0, bend: 0.3, twist: 0, roll: 0, nod: 0.02, look: 0.16, feet: [[0.19, 0.41, z + 0.12], [-0.19, 0.41, z + 0.12]], toes: [0.1, 0.1], hands: [[0.17, 1.0, z + 0.36], [-0.17, 1.0, z + 0.36]], hold: [0.35, 0.35], sit: 1, door: 0, level: 1, small: 0 }; } /* holding on to whoever is in front */
  const B = BIKE, foot: Vec = [0.31, p.floor(0.31, -0.06) + SOLE * p.size, -0.06]; return { hips: [...p.seat], yaw: 0, bend: 0.6 - p.rest * 0.16, twist: 0, roll: 0, nod: 0.06, look: clamp(p.steer * 0.5, -0.3, 0.3), feet: [blend(B.peg, foot, p.rest), [-B.peg[0], B.peg[1], B.peg[2]]], toes: [0.12 * (1 - p.rest), 0.12], hands: [B.grip, [-B.grip[0], B.grip[1], B.grip[2]]], hold: [0.35, 0.35], sit: 1, door: 0, level: 1, small: 0 };
}
/** Swing a leg over the bike. Getting off is the same thing backwards. */
function mount(p: Perch, t: number): Scene {
  const W = riding({ ...p, rest: 1 }), S = p.seat, stand = p.floor(0.5, S[2]) + TALL * p.size, off = 1 - smooth(0, 0.3, t), g = (x: number, z: number): Vec => [x, p.floor(x, z) + SOLE * p.size, z], hips: Vec = [curve(t, [[0, 0.52], [0.26, 0.46], [0.6, 0.15], [0.86, 0]]) + p.off.x * off, curve(t, [[0, stand], [0.26, stand - 0.02], [0.55, Math.max(stand, S[1] + 0.12)], [0.86, S[1]]]), curve(t, [[0, S[2] + 0.02], [0.86, S[2]]]) + p.off.z * off], yaw = curve(t, [[0, -0.5], [0.4, -0.1], [0.75, 0]]) + p.off.yaw * off, L0 = g(0.56 + p.off.x, S[2] + 0.1 + p.off.z), R0 = g(0.47 + p.off.x, S[2] - 0.08 + p.off.z);
  return { ...W, hips, yaw, bend: curve(t, [[0, 0.04], [0.24, 0.36], [0.5, 0.62], [0.9, W.bend]]), roll: curve(t, [[0.15, 0], [0.45, -0.22], [0.8, 0]]), nod: curve(t, [[0, 0.2], [0.4, 0.35], [0.9, W.nod]]), look: 0, feet: [step(t, 0, 0.2, L0, W.feet[0], 0.06), track(t, [[0.2, R0], [0.42, [0.3, 0.72, S[2] - 0.62]], [0.56, [-0.02, 1.0, S[2] - 0.66]], [0.7, [-0.3, 0.78, S[2] - 0.34]], [0.88, W.feet[1]]])], toes: [0, curve(t, [[0.22, 0], [0.5, 0.7], [0.88, 0.12]])], hands: [blend(rest(p, hips, yaw, 0, 1), W.hands[0]!, smooth(0, 0.22, t)), blend(rest(p, hips, yaw, 1, 1), W.hands[1]!, smooth(0.04, 0.32, t))], sit: smooth(0.55, 0.88, t), level: smooth(0.4, 0.86, t) };
}
/** A hand hanging at someone's side. */
function rest(p: Perch, hips: Vec, yaw: number, hand: 0 | 1, k: number): Vec { const m = hand ? -1 : 1, c = Math.cos(yaw), s = Math.sin(yaw), x = 0.25 * m * p.size * k, z = 0.05 * p.size; return [hips[0] + c * x + s * z, hips[1] - 0.05 * p.size, hips[2] - s * x + c * z]; }
/** The driver being pulled out: hips on their way from the seat to the road beside the car, turning to face it as they go over backwards. */
export function hauled(p: Perch, u: number) { const r = p.car!, S = p.seat, hw = r.side, g = p.floor(hw + 1.2, S[2]); return { x: curve(u, [[0.24, S[0]], [0.5, hw * 0.95], [0.8, hw + 0.95], [1, hw + 1.5]]), y: curve(u, [[0.24, S[1]], [0.5, Math.max(S[1] + 0.12, 0.66)], [0.75, g + 0.62], [1, g + 0.2]]), z: curve(u, [[0.24, S[2]], [0.5, S[2] + 0.1], [0.8, S[2] + 0.14], [1, S[2] + 0.06]]), yaw: curve(u, [[0.24, 0], [0.62, -0.9], [1, -1.5]]), over: smooth(0.32, 1, u) }; }

/** How far to bend so the head passes under the edge of the roof on the way in or out. */
function lower(p: Perch, q: Scene, k: number) { const r = p.car!, w = smooth(r.side + 0.46, r.side + 0.04, q.hips[0]); if (w <= 0 || (!p.act)) return 0; const room = (r.roof - 0.045 - q.hips[1]) / k; let b = 0; while (b < 1.45 && headHeight(b, q.nod) > room) b += 0.03; return b * w; }
/** Bend just far enough for the left hand to get where it wants to go. */
function stooped(q: Scene, to: Vec) { let b = q.bend; const off = (a: number) => { const s = shoulder(a, q.twist, q.roll, 0); return Math.hypot(to[0] - s[0], to[1] - s[1], to[2] - s[2]); }; while (b < 1 && off(b) > 0.53) b += 0.03; return q.bend + (b - q.bend) * q.stoop!; }

const LIMB: [number, number][] = [[4, 7], [5, 8], [6, 9], [10, 13], [11, 14], [12, 15]];
/** Work out the angle of every bone for this moment, and return where the body is. */
export function settle(p: Perch, t: Float32Array): Place {
  const q = p.act === 'in' || p.act === 'jack' ? getIn(p, p.t) : p.act === 'out' ? getOut(p, p.t) : p.act === 'over' ? slide(p, p.t) : p.act === 'back' ? slide(p, 0.56 - p.t) : p.act === 'mount' ? mount(p, p.t) : p.act === 'off' ? mount({ ...p, off: { x: 0, z: 0, yaw: 0 } }, 0.88 - p.t) : p.car ? atWheel(p) : riding(p), fit = 1 + (p.fit - 1) * q.small, k = 1 / (p.size * fit), turn = euler(0, q.yaw, 0), duck = p.car ? lower(p, q, 1 / k) : 0, own = (v: Vec): Vec => { const o = back(turn, sub(v, q.hips)); return [o[0] * k, o[1] * k, o[2] * k]; };
  const elbow = (i: 0 | 1): Vec => { const m = i ? -1 : 1; return blend([0.42 * m, -0.45, -0.85], [0.62 * m, -1, -0.12], q.hold[i]); }, knee = (i: 0 | 1): Vec => { const m = i ? -1 : 1; return blend([0.06 * m, 0.22, 1], [0.16 * m, 1, 0.5], q.sit); }, hand = (i: 0 | 1): Vec => own(q.hands[i] ?? rest(p, q.hips, q.yaw, i, 1));
  if (q.stoop) q.bend = stooped(q, own(q.hands[0]!)); q.bend = Math.max(q.bend, duck); const aim: Aim = { bend: q.bend, twist: q.twist, roll: q.roll, nod: q.nod, look: q.look, feet: [own(q.feet[0]), own(q.feet[1])], toes: q.toes, toeOut: [0.1, 0.1], knees: [knee(0), knee(1)], hands: [hand(0), hand(1)], elbows: [elbow(0), elbow(1)], wrists: [[-0.12 - 0.2 * q.hold[0], 0, 0], [-0.12 - 0.2 * q.hold[1], 0, 0]] }; solve(aim, t);
  const o: Place = { x: q.hips[0], y: q.hips[1], z: q.hips[2], yaw: q.yaw, door: q.door, level: q.level, fit }, shift = p.shift || 0; if (p.guest === 'back' || p.guest === 'pillion' || (p.guest !== 'front' && p.side > 0) || (!p.guest && (p.side > 0 || p.act === 'over' || p.act === 'back' || !p.act))) { o.x += shift; return o; }
  for (const [a, b] of LIMB) for (let i = 0; i < 3; i++) { const v = t[a * 3 + i]; t[a * 3 + i] = t[b * 3 + i]; t[b * 3 + i] = v; } for (let b = 0; b < 16; b++) { t[b * 3 + 1] *= -1; t[b * 3 + 2] *= -1; } o.x = shift - o.x; o.yaw *= -1; return o;
}
/** Where to stand before opening the door, and which way to face. */
export function spot(car: CarRig | null, side: 1 | -1, off = 0): { x: number; z: number; yaw: number } { return car ? { x: (car.side + 0.42) * side, z: car.handle[2] - 0.29, yaw: -1.22 * side } : { x: off + 0.52 * side, z: BIKE.seat[2] + 0.02, yaw: -0.5 * side }; }
