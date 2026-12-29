import * as THREE from 'three';

/** One unit of the sculpt in metres. */
export const TALL = 7;
/** Joints of the giant: parent, x, y, z in units of the sculpt. The left side is +x. The same list is in tools/giant.mjs. */
export const BONES: readonly (readonly [number, number, number, number])[] = [[-1, 0, 0.86, 0], [0, 0, 1.0, 0], [1, 0, 1.2, -0.02], [2, 0, 1.45, 0.05], [2, 0.3, 1.38, -0.01], [4, 0.43, 1.02, -0.02], [5, 0.475, 0.64, 0.03], [2, -0.3, 1.38, -0.01], [7, -0.43, 1.02, -0.02], [8, -0.475, 0.64, 0.03], [0, 0.13, 0.84, 0], [10, 0.155, 0.47, 0.03], [11, 0.16, 0.11, -0.01], [0, -0.13, 0.84, 0], [13, -0.155, 0.47, 0.03], [14, -0.16, 0.11, -0.01], [3, 0, 1.515, 0.1]];
export type Act = 'walk' | 'roar' | 'stomp' | 'smash' | 'sweep' | 'throw' | 'fall' | 'rise' | 'punch' | 'jab' | 'steam';
/** Where a blow lands, in metres in front of and beside it, how far it reaches, and how much it takes from whoever stands there. */
export interface Blow { t: number; x: number; z: number; r: number; dmg: number }
export const ACTS: Record<Act, { dur: number; hit?: Blow }> = {
  walk: { dur: 0 }, roar: { dur: 2.6 }, stomp: { dur: 1.9, hit: { t: 0.95, x: -1.25, z: 2.7, r: 7, dmg: 34 } }, smash: { dur: 2.4, hit: { t: 1.25, x: 0, z: 5.6, r: 6, dmg: 46 } },
  sweep: { dur: 1.9, hit: { t: 0.92, x: 0, z: 4.6, r: 5.2, dmg: 30 } }, throw: { dur: 2.1, hit: { t: 1.15, x: 0, z: 0, r: 5, dmg: 38 } }, fall: { dur: 3.2 },
  /* only Bulkan does these, and the city says what they do to people */ rise: { dur: 6 }, punch: { dur: 2 }, jab: { dur: 2 }, steam: { dur: 4.2 },
};

/** A pose in metres and radians: hips (moved, turned), back, head, jaw, left and right wrist, left and right ankle with the tilt of the foot. */
interface Pose { hip?: number[]; back?: number[]; head?: number[]; jaw?: number; l?: number[]; r?: number[]; fl?: number[]; fr?: number[] }
const HIP = 0, BACK = 6, HEAD = 9, JAW = 12, HAND = [13, 16], FOOT = [19, 23], N = 27, ANKLE = BONES[12][2] * TALL;
const REST: Required<Pose> = { hip: [0, -0.3, 0, 0, 0, 0], back: [0.13, 0, 0], head: [-0.06, 0, 0], jaw: 0, l: [3.45, 4.4, 0.9], r: [-3.45, 4.4, 0.9], fl: [1.25, ANKLE, 0, 0], fr: [-1.25, ANKLE, 0, 0] };
const flat = (p: Pose) => { const q = { ...REST, ...p }; return Float32Array.from([...q.hip, ...q.back, ...q.head, q.jaw, ...q.l, ...q.r, ...q.fl, ...q.fr]); };
/** Moments of each act. `fast` ones speed up until they land, like a blow. */
const KEYS: Record<Exclude<Act, 'walk'>, { t: number; p: Float32Array; fast?: boolean }[]> = Object.fromEntries(Object.entries({
  roar: [[0, {}], [0.45, { hip: [0, -0.7, -0.2, 0.05, 0, 0], back: [0.3, 0, 0], head: [0.25, 0, 0], l: [3.6, 4.6, 1.2], r: [-3.6, 4.6, 1.2] }], [0.95, { hip: [0, -0.35, 0.1, -0.05, 0, 0], back: [-0.24, 0, 0], head: [-0.42, 0, 0], jaw: 0.62, l: [5.3, 7.4, 1.4], r: [-5.3, 7.4, 1.4] }], [1.45, { hip: [0, -0.4, 0.1, -0.04, 0, 0], back: [-0.2, 0.12, 0], head: [-0.36, 0.2, 0], jaw: 0.52, l: [5.4, 7.2, 1.2], r: [-5.2, 7.6, 1.6] }], [1.95, { hip: [0, -0.4, 0.1, -0.04, 0, 0], back: [-0.2, -0.12, 0], head: [-0.36, -0.2, 0], jaw: 0.6, l: [5.2, 7.6, 1.6], r: [-5.4, 7.2, 1.2] }], [2.6, {}]],
  stomp: [[0, {}], [0.62, { hip: [0.55, -0.35, -0.15, -0.1, 0, 0.06], back: [0.02, 0, -0.06], head: [0.28, 0, 0], jaw: 0.2, l: [5, 6.6, 0.6], r: [-4.8, 6.9, 0.2], fr: [-1.3, ANKLE + 2.7, 1.7, 0.15] }], [0.95, { hip: [-0.25, -0.95, 0.75, 0.1, 0, -0.03], back: [0.32, 0, 0], head: [0.2, 0, 0], jaw: 0.25, l: [4.5, 4.9, -0.8], r: [-4.4, 4.8, 0.2], fr: [-1.25, ANKLE, 2.15, 0] }, 1], [1.25, { hip: [-0.25, -0.85, 0.7, 0.08, 0, -0.03], back: [0.3, 0, 0], head: [0.24, 0, 0], jaw: 0.1, l: [4.2, 4.7, -0.3], r: [-4.2, 4.6, 0.4], fr: [-1.25, ANKLE, 2.15, 0] }], [1.6, { fr: [-1.25, ANKLE + 0.4, 0.8, 0.12] }], [1.9, {}]],
  smash: [[0, {}], [0.72, { hip: [0, -0.35, -0.35, -0.1, 0, 0], back: [-0.28, 0, 0], head: [0.2, 0, 0], jaw: 0.3, l: [1.5, 13.6, -0.6], r: [-1.5, 13.6, -0.6] }], [0.82, { hip: [0, -0.3, -0.3, -0.1, 0, 0], back: [-0.3, 0, 0], head: [0.2, 0, 0], jaw: 0.4, l: [1.5, 13.7, -0.7], r: [-1.5, 13.7, -0.7] }], [1.25, { hip: [0, -1.75, -0.5, 0.5, 0, 0], back: [0.75, 0, 0], head: [-0.5, 0, 0], jaw: 0.5, l: [1.15, 1.75, 5.6], r: [-1.15, 1.75, 5.6] }, 1], [1.62, { hip: [0, -1.7, -0.5, 0.48, 0, 0], back: [0.72, 0, 0], head: [-0.55, 0, 0], jaw: 0.2, l: [1.2, 1.85, 5.5], r: [-1.2, 1.85, 5.5] }], [2.4, {}]],
  sweep: [[0, {}], [0.6, { hip: [0, -0.7, -0.1, 0.05, -0.3, 0], back: [0.2, -0.55, 0], head: [0.1, 0.45, 0], jaw: 0.15, l: [3.6, 5.4, 1.6], r: [-6.2, 6.3, -1.8] }], [0.92, { hip: [0, -1.25, 0, 0.2, 0.05, 0], back: [0.6, 0.12, 0], head: [-0.2, -0.05, 0], jaw: 0.35, l: [4.4, 5.6, -0.6], r: [-0.9, 3.4, 5.4] }, 1], [1.18, { hip: [0, -0.95, 0, 0.1, 0.3, 0], back: [0.4, 0.6, 0], head: [0, -0.5, 0], jaw: 0.2, l: [4.6, 5.6, -1.6], r: [3.2, 5, 4.2] }], [1.9, {}]],
  throw: [[0, {}], [0.5, { hip: [0, -1.5, -0.3, 0.4, 0, 0], back: [0.7, -0.25, 0], head: [-0.3, 0, 0], l: [3.2, 4.6, 2.4], r: [-2.4, 2.1, 3.6] }], [0.9, { hip: [0, -0.4, -0.3, -0.12, -0.35, 0], back: [-0.2, -0.45, 0], head: [0.1, 0.5, 0], jaw: 0.3, l: [3.4, 8.4, 3.2], r: [-3.7, 11.6, -2.8] }], [1.15, { hip: [0, -0.5, 0.35, 0.12, 0.1, 0], back: [0.18, 0.2, 0], head: [0, -0.1, 0], jaw: 0.4, l: [4.4, 6, 0.2], r: [-2.4, 12.2, 3.2] }, 1], [1.45, { hip: [0, -0.8, 0.4, 0.2, 0.25, 0], back: [0.45, 0.4, 0], head: [-0.2, -0.3, 0], l: [4.4, 5.2, -0.8], r: [-0.6, 5.4, 4.6] }], [2.1, {}]],
  rise: [[0, { hip: [0, -0.6, 0, 0.1, 0, 0], back: [-0.1, 0, 0], head: [-0.5, 0, 0], l: [2.2, 14, 0.8], r: [-2.2, 14, 0.8] }], [1.5, { hip: [0, -0.6, 0, 0.1, 0.1, 0], back: [0, 0.15, 0], head: [-0.4, 0, 0], jaw: 0.4, l: [2.6, 13.6, 1.4], r: [-3.4, 12.4, 1.8] }], [2.6, { hip: [0, -0.8, 0, 0.2, 0, 0], back: [0.3, 0, 0], head: [-0.2, 0, 0], jaw: 0.2, l: [4.9, 7.4, 2], r: [-4.9, 7.4, 2] }], [4.2, { hip: [0, -1.1, 0, 0.25, 0, 0], back: [0.45, 0, 0], head: [0.1, 0, 0], jaw: 0.1, l: [4.6, 4, 1.9], r: [-4.6, 4, 1.9] }], [5.2, { hip: [0, -0.5, 0, 0.05, 0, 0], back: [0.1, 0, 0], head: [-0.1, 0, 0], jaw: 0.3, l: [4.6, 5.4, 1], r: [-4.6, 5.4, 1] }], [6, {}]],
  punch: [[0, {}], [0.48, { hip: [0, -0.6, -0.4, -0.05, -0.35, 0], back: [-0.05, -0.55, 0], head: [0.2, 0.6, 0], jaw: 0.25, l: [3.2, 6.4, 3], r: [-3.9, 8.5, -1.5] }], [0.55, { hip: [0, -0.6, -0.45, -0.06, -0.38, 0], back: [-0.06, -0.6, 0], head: [0.2, 0.62, 0], jaw: 0.3, l: [3.2, 6.4, 3], r: [-3.9, 8.6, -1.6] }], [0.95, { hip: [-0.2, -2.1, 0.5, 0.42, 0.2, 0], back: [0.82, 0.25, 0], head: [-0.6, -0.3, 0], jaw: 0.5, l: [4.6, 5.2, -1], r: [-0.8, 1.7, 6.2], fr: [-1.45, ANKLE, -1.2, 0.1] }, 1], [1.3, { hip: [-0.2, -2.05, 0.45, 0.4, 0.2, 0], back: [0.8, 0.25, 0], head: [-0.6, -0.3, 0], jaw: 0.25, l: [4.6, 5.2, -1], r: [-0.8, 1.8, 6.1], fr: [-1.45, ANKLE, -1.2, 0.1] }], [2, {}]],
  jab: [[0, {}], [0.48, { hip: [0, -0.7, -0.4, -0.1, -0.4, 0], back: [-0.12, -0.6, 0], head: [-0.15, 0.6, 0], jaw: 0.2, l: [3, 8, 3], r: [-4.1, 7.6, -1.7] }], [0.55, { hip: [0, -0.7, -0.45, -0.1, -0.42, 0], back: [-0.12, -0.64, 0], head: [-0.15, 0.62, 0], jaw: 0.25, l: [3, 8, 3], r: [-4.1, 7.6, -1.8] }], [0.95, { hip: [0, -0.5, 0.6, 0.14, 0.3, 0], back: [0.16, 0.5, 0], head: [-0.3, -0.6, 0], jaw: 0.55, l: [4.6, 6.6, -1.6], r: [-0.9, 9.8, 6.2], fr: [-1.45, ANKLE, -1.3, 0.1] }, 1], [1.25, { hip: [0, -0.5, 0.55, 0.14, 0.3, 0], back: [0.16, 0.5, 0], head: [-0.3, -0.6, 0], jaw: 0.3, l: [4.6, 6.4, -1.4], r: [-0.9, 9.6, 6], fr: [-1.45, ANKLE, -1.3, 0.1] }], [2, {}]],
  steam: [[0, {}], [0.8, { hip: [0, -1.5, -0.1, 0.3, 0, 0], back: [0.6, 0, 0], head: [0.5, 0, 0], l: [2.2, 5.2, 2.6], r: [-2.2, 5.2, 2.6] }], [1.1, { hip: [0, -0.7, 0, -0.02, 0, 0], back: [-0.24, 0, 0], head: [-0.5, 0, 0], jaw: 0.6, l: [6.2, 8.2, -0.4], r: [-6.2, 8.2, -0.4] }, 1], [2, { hip: [0, -0.75, 0, 0, 0, 0], back: [-0.2, 0.08, 0], head: [-0.45, 0.15, 0], jaw: 0.55, l: [6.3, 7.8, -0.2], r: [-6.2, 8.3, -0.5] }], [2.8, { hip: [0, -0.75, 0, 0, 0, 0], back: [-0.22, -0.08, 0], head: [-0.45, -0.15, 0], jaw: 0.6, l: [6.2, 8.3, -0.5], r: [-6.3, 7.8, -0.2] }], [3.5, { hip: [0, -0.7, 0, 0, 0, 0], back: [-0.15, 0, 0], head: [-0.35, 0, 0], jaw: 0.45, l: [6, 7.6, 0], r: [-6, 7.6, 0] }], [4.2, {}]],
  fall: [[0, {}], [0.45, { hip: [0, -0.5, -0.5, -0.12, 0, 0.05], back: [-0.3, 0.15, 0], head: [-0.5, 0, 0], jaw: 0.6, l: [4.6, 9.6, 2.6], r: [-4.4, 8.8, 2.8] }], [1.1, { hip: [0.2, -1.6, -1.1, -0.1, 0, 0.08], back: [0.35, -0.1, 0], head: [0.4, 0, 0.1], jaw: 0.35, l: [4.4, 5, 1.6], r: [-4.2, 5, 1.8] }], [1.65, { hip: [0.1, -2.6, -2.2, -0.75, 0, 0.04], back: [0.1, 0, 0], head: [0.3, 0, 0], jaw: 0.5, l: [5.4, 6.6, 0.4], r: [-5.4, 6.8, 0.4], fl: [1.5, ANKLE + 0.2, 0.9, -0.25], fr: [-1.4, ANKLE + 0.1, 0.6, -0.2] }], [2.1, { hip: [0, -4.75, -3.5, -1.5, 0, 0], back: [0, 0, 0], head: [0.05, 0, 0.12], jaw: 0.45, l: [5.6, 0.9, -5.6], r: [-5.6, 0.9, -5.2], fl: [1.9, 0.75, 1.5, -1.2], fr: [-1.7, 0.75, 1.55, -1.3] }, 1], [2.3, { hip: [0, -4.55, -3.5, -1.48, 0, 0], back: [0.04, 0, 0], head: [0.1, 0, 0.14], jaw: 0.3, l: [5.6, 1.2, -5.5], r: [-5.6, 1.1, -5.1], fl: [1.9, 0.85, 1.5, -1.2], fr: [-1.7, 0.85, 1.55, -1.3] }], [2.6, { hip: [0, -4.75, -3.5, -1.5, 0, 0], back: [0, 0, 0], head: [0.05, 0, 0.2], jaw: 0.22, l: [5.6, 0.75, -5.5], r: [-5.6, 0.75, -5.1], fl: [1.95, 0.72, 1.5, -1.2], fr: [-1.75, 0.72, 1.55, -1.3] }]],
} as Record<string, [number, Pose, number?][]>).map(([k, l]) => [k, l.map(([t, p, fast]) => ({ t, p: flat(p), fast: !!fast }))])) as never;

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v), soft = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
/** What a shot can hit: a post between two points of the sculpt, carried by a bone. */
const SOLID: [bone: number, a: [number, number, number], b: [number, number, number], r: number, head?: boolean][] = [
  [0, [0, 0.86, -0.01], [0, 1.0, 0.02], 0.19], [1, [0, 1.02, 0.03], [0, 1.16, 0.01], 0.19], [2, [-0.11, 1.28, -0.01], [0.11, 1.28, -0.01], 0.185], [2, [-0.3, 1.36, -0.01], [0.3, 1.36, -0.01], 0.115], [3, [0, 1.52, 0.08], [0, 1.63, 0.09], 0.155, true],
  ...[1, -1].flatMap((s) => { const b = s > 0 ? 0 : 3; return [[4 + b, [s * 0.31, 1.34, -0.01], [s * 0.43, 1.02, -0.02], 0.09], [5 + b, [s * 0.43, 1.02, -0.02], [s * 0.472, 0.68, 0.02], 0.085], [6 + b, [s * 0.477, 0.62, 0.04], [s * 0.48, 0.46, 0.05], 0.065], [10 + b, [s * 0.135, 0.8, 0], [s * 0.155, 0.48, 0.03], 0.105], [11 + b, [s * 0.155, 0.46, 0.03], [s * 0.16, 0.14, -0.01], 0.078], [12 + b, [s * 0.162, 0.06, -0.03], [s * 0.165, 0.05, 0.16], 0.06]] as typeof SOLID; }),
];

/** The bones of the giant, and everything that moves them: heavy steps that stay where they land, and blows that can be seen coming. */
export class GiantRig {
  readonly root = new THREE.Object3D(); readonly bones: THREE.Bone[];
  /** Metres a second along the street. */ speed = 0;
  act: Act = 'walk'; /** Seconds into the act. */ at = 0; /** Footfalls so far, and which foot came down last: 0 left, 1 right. */ steps = 0; foot = 0;
  /** Where it looks: how far its head turns to the side. */ look = 0;
  private v = 0; private phase = 0; private time = 0; private fade = 1; private turn = 0;
  private readonly now = flat({}); private readonly from = flat({}); private readonly want = flat({});
  private readonly P = BONES.map(() => new THREE.Vector3()); private readonly Q = BONES.map(() => new THREE.Quaternion());
  private k = 1; /** How high its fist goes when it reaches for somebody in the air, in metres. */ high = 0;
  /** How many times as big as the Kapre it is, and how fast it moves next to it: something larger looks heavier when it takes its time. */
  constructor(k = 1, readonly pace = 1) {
    this.size = k; this.bones = BONES.map(() => new THREE.Bone()); BONES.forEach(([p, x, y, z], i) => { const b = this.bones[i]; if (p < 0) { b.position.set(x, y, z); this.root.add(b); } else { const q = BONES[p]; b.position.set(x - q[1], y - q[2], z - q[3]); this.bones[p].add(b); } }); this.update(0);
  }
  get size() { return this.k; } set size(k: number) { this.k = k; this.root.scale.setScalar(TALL * k); this.stale = true; }
  /** While it climbs out of the ground: how far below the street its feet still are, in metres. */
  get sunk() { if (this.act !== 'rise') return 0; const t = clamp(this.at / (ACTS.rise.dur * 0.86)); return 14 * this.k * (1 - (t < 0.45 ? soft(t / 0.45) * 0.42 : 0.42 + soft((t - 0.45) / 0.55) * 0.58)); }
  /** Start an act. `late` seconds of it are already over, as with news from another player's game. */
  play(act: Act, late = 0) { this.act = act; this.at = late * this.pace; this.from.set(this.now); this.fade = 0; }
  /** Is it in the middle of something? A fallen giant stays down. */
  get busy() { return this.act === 'fall' || (this.act !== 'walk' && this.at < ACTS[this.act].dur); }
  update(dt: number) {
    dt *= this.pace; this.time += dt; this.at += dt; this.v += (this.speed / (this.k * this.pace) - this.v) * (1 - Math.exp(-4 * dt)); this.turn += (clamp(this.look, -1, 1) - this.turn) * (1 - Math.exp(-3 * dt)); if (this.act !== 'walk' && !this.busy) this.play('walk');
    const w = this.want; if (this.act === 'walk') this.walk(w, dt); else { this.key(w, KEYS[this.act]); if (this.act === 'jab' && this.high) w[HAND[1] + 1] += (clamp(this.high / this.k, 4, 13) - w[HAND[1] + 1]) * soft(1 - Math.abs(this.at - 1.05) / 0.45); } this.fade = Math.min(1, this.fade + dt / 0.32); const f = soft(this.fade); for (let i = 0; i < N; i++) this.now[i] = this.from[i] + (w[i] - this.from[i]) * f; this.pose(this.now);
  }
  private key(o: Float32Array, l: { t: number; p: Float32Array; fast?: boolean }[]) { let i = 0; while (i < l.length - 2 && l[i + 1].t <= this.at) i++; const a = l[i], b = l[i + 1], t = clamp((this.at - a.t) / (b.t - a.t)), e = b.fast ? t * t * (0.55 + 0.45 * t) : soft(t); for (let k = 0; k < N; k++) o[k] = a.p[k] + (b.p[k] - a.p[k]) * e; }
  private walk(o: Float32Array, dt: number) {
    const v = Math.max(0, this.v), w = soft(v / 1.6), D = Math.min(8.2, 3.2 + v), was = Math.floor(this.phase * 2); this.phase += (v / D) * dt; const n = Math.floor(this.phase * 2); if (n !== was && w > 0.2) { this.steps++; this.foot = n & 1; }
    const p = this.phase * TAU, breath = Math.sin(this.time * 1.5); o.set(REST.hip, HIP); o.set(REST.back, BACK); o.set(REST.head, HEAD); o[JAW] = 0.05 + 0.04 * breath;
    o[HIP] = Math.cos(p - 0.3 * TAU) * 0.4 * w; o[HIP + 1] += -0.42 * w + Math.cos(p * 2 - 0.6 * TAU) * 0.1 * w + breath * 0.05; o[HIP + 4] = -Math.cos(p) * 0.1 * w; o[HIP + 5] = -Math.cos(p - 0.3 * TAU) * 0.035 * w; o[BACK] += 0.12 * w + breath * 0.015; o[BACK + 1] = Math.cos(p) * 0.2 * w; o[BACK + 2] = Math.cos(p - 0.3 * TAU) * 0.05 * w; o[HEAD] -= 0.1 * w; o[HEAD + 1] = this.turn - Math.cos(p) * 0.1 * w;
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1, q = (((this.phase + i * 0.5) % 1) + 1) % 1, S = 0.6, a = (D * S) / 2, k = FOOT[i]; let z, y = 0, tilt = 0;
      if (q < S) { z = a - D * q; const e = soft((q - 0.5) / (S - 0.5)); y = 0.34 * e; tilt = 0.45 * e; } // it stands: the street moves back under it, and the heel comes up at the end
      else { const s = (q - S) / (1 - S), m = -D * (1 - S), s2 = s * s, s3 = s2 * s; z = (2 * s3 - 3 * s2 + 1) * -a + (s3 - 2 * s2 + s) * m + (3 * s2 - 2 * s3) * a + (s3 - s2) * m; const e = 1 - soft(s / 0.5); y = 0.34 * e + 1.1 * Math.sin(Math.PI * s) ** 2; tilt = 0.45 * e - 0.28 * Math.sin(Math.PI * clamp(s * 1.6 - 0.6)); }
      o[k] = side * 1.25; o[k + 1] = ANKLE + y * w; o[k + 2] = z * w; o[k + 3] = tilt * w;
      const h = HAND[i], c = -Math.cos(p + i * Math.PI) * w; o[h] = side * (3.45 + 0.1 * breath); o[h + 1] = 4.4 + 0.06 * breath + Math.abs(c) * 0.35; o[h + 2] = 0.9 + c * 1.9;
    }
  }
  private readonly e = new THREE.Euler(); private readonly q = new THREE.Quaternion(); private readonly S = new THREE.Vector3(); private readonly T = new THREE.Vector3(); private readonly pole = new THREE.Vector3();
  /** Have the bones moved since a line was last held against them? */ private stale = true;
  private pose(o: Float32Array) {
    const b = this.bones, { e, q } = this; this.stale = true; b[0].position.set(o[HIP] / TALL, BONES[0][2] + o[HIP + 1] / TALL, o[HIP + 2] / TALL); b[0].rotation.set(o[HIP + 3], o[HIP + 4], o[HIP + 5]); for (const i of [1, 2]) b[i].rotation.set(o[BACK] / 2, o[BACK + 1] / 2, o[BACK + 2] / 2); b[3].rotation.set(o[HEAD], o[HEAD + 1], o[HEAD + 2]); b[16].rotation.set(o[JAW], 0, 0);
    this.P[0].copy(b[0].position); this.Q[0].copy(b[0].quaternion); for (const i of [1, 2]) { this.Q[i].copy(this.Q[i - 1]).multiply(b[i].quaternion); this.P[i].copy(b[i].position).applyQuaternion(this.Q[i - 1]).add(this.P[i - 1]); }
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, h = HAND[i], f = FOOT[i]; this.limb(4 + i * 3, 2, o[h] / TALL, o[h + 1] / TALL, o[h + 2] / TALL, this.pole.set(s * 0.8, -0.5, -0.35)); b[6 + i * 3].quaternion.identity(); this.limb(10 + i * 3, 0, o[f] / TALL, o[f + 1] / TALL, o[f + 2] / TALL, this.pole.set(s * 0.12, 0.1, 1)); b[12 + i * 3].quaternion.copy(q.copy(this.Q[11 + i * 3]).invert()).multiply(q.setFromEuler(e.set(o[f + 3], s * 0.1, 0))); }
  }
  /** Bend an arm or a leg so that its end reaches a point: the elbow or knee goes towards `pole`. */
  private limb(i: number, parent: number, x: number, y: number, z: number, pole: THREE.Vector3) {
    const A = BONES[i], B = BONES[i + 1], C = BONES[i + 2], up = REACH[i], low = REACH[i + 1], { S, T } = this; S.copy(this.bones[i].position).applyQuaternion(this.Q[parent]).add(this.P[parent]); T.set(x, y, z).sub(S); const d = clamp(T.length(), Math.abs(up - low) * 1.05, (up + low) * 0.999); T.normalize(); const c = clamp((up * up + d * d - low * low) / (2 * up * d), -1, 1), s = Math.sqrt(1 - c * c); side.copy(pole).addScaledVector(T, -pole.dot(T)).normalize();
    dir.copy(T).multiplyScalar(c).addScaledVector(side, s); knee.copy(dir).multiplyScalar(up); frame(M1, was.set(B[1] - A[1], B[2] - A[2], B[3] - A[3]).normalize(), pole); frame(M2, dir, pole); this.Q[i].setFromRotationMatrix(M2.multiply(M1.transpose())); this.bones[i].quaternion.copy(this.q.copy(this.Q[parent]).invert()).multiply(this.Q[i]);
    dir.copy(T).multiplyScalar(d).sub(knee).normalize(); frame(M1, was.set(C[1] - B[1], C[2] - B[2], C[3] - B[3]).normalize(), pole); frame(M2, dir, pole); this.Q[i + 1].setFromRotationMatrix(M2.multiply(M1.transpose())); this.bones[i + 1].quaternion.copy(this.q.copy(this.Q[i]).invert()).multiply(this.Q[i + 1]);
  }
  /** Where a bone is in the city. */
  where(bone: number, to: THREE.Vector3) { this.root.updateMatrixWorld(true); return to.setFromMatrixPosition(this.bones[bone].matrixWorld); }
  /** The first thing of it on a line: how far away, and whether it is the head. */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): { t: number; head: boolean } | null {
    const R = this.root.position; if (Math.hypot(R.x - x, R.y + 6 * this.k - y, R.z - z) > max + 14 * this.k) return null; if (this.stale) { this.stale = false; this.root.updateMatrixWorld(true); } let best: { t: number; head: boolean } | null = null;
    for (const [bone, a, b, r, head] of SOLID) { const o = BONES[bone], m = this.bones[bone].matrixWorld; pa.set(a[0] - o[1], a[1] - o[2], a[2] - o[3]).applyMatrix4(m); pb.set(b[0] - o[1], b[1] - o[2], b[2] - o[3]).applyMatrix4(m); const t = post(x, y, z, dx, dy, dz, pa, pb, r * TALL * this.k); if (t !== null && t <= max && (!best || t < best.t)) best = { t, head: !!head }; } return best;
  }
}
const REACH = BONES.map((_, i) => { const a = BONES[i], b = BONES[i + 1]; return b ? Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]) : 0; });
const side = new THREE.Vector3(), dir = new THREE.Vector3(), knee = new THREE.Vector3(), was = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
/** Axes along a bone, and across it towards the pole. */
function frame(m: THREE.Matrix4, along: THREE.Vector3, pole: THREE.Vector3) { X.copy(along); Z.copy(pole).addScaledVector(X, -pole.dot(X)).normalize(); Y.crossVectors(Z, X); return m.makeBasis(X, Y, Z); }
/** Where a line meets a post with round ends. */
function post(x: number, y: number, z: number, dx: number, dy: number, dz: number, a: THREE.Vector3, b: THREE.Vector3, r: number): number | null {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, ox = x - a.x, oy = y - a.y, oz = z - a.z, bb = bx * bx + by * by + bz * bz, bd = bx * dx + by * dy + bz * dz, bo = bx * ox + by * oy + bz * oz, od = dx * ox + dy * oy + dz * oz, oo = ox * ox + oy * oy + oz * oz, A = bb - bd * bd; let B = bb * od - bo * bd, C = bb * oo - bo * bo - r * r * bb, h = B * B - A * C; if (h < 0) return null;
  if (A > 1e-9) { const t = (-B - Math.sqrt(h)) / A, e = bo + t * bd; if (e > 0 && e < bb) return t >= 0 ? t : null; const far = e > 0; const px = far ? ox - bx : ox, py = far ? oy - by : oy, pz = far ? oz - bz : oz; B = dx * px + dy * py + dz * pz; C = px * px + py * py + pz * pz - r * r; } else { B = od; C = oo - r * r; }
  h = B * B - C; if (h < 0) return null; const t = -B - Math.sqrt(h); return t >= 0 ? t : null;
}
