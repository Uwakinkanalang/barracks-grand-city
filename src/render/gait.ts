import { clamp01 } from '../core/math';

/**
 * How a person walks and runs, worked out from where the feet go.
 *
 * Each leg repeats one cycle: the heel lands, the foot lies flat while the body passes over it, the heel lifts and the foot
 * rolls off over the toes, and then it swings through to the next step. While a foot is down it moves back under the body
 * exactly as fast as the body moves forward, so it stays where it was put on the ground. The knee follows from hip and ankle.
 */
const THIGH = 0.43, SHIN = 0.41, REACH = (THIGH + SHIN) * 0.992, STAND = 0.925, TURN = Math.PI * 2;
export const HIP = 0.93;
const mix = (a: number, b: number, k: number) => a + (b - a) * k, ease = (k: number) => { const q = clamp01(k); return q * q * (3 - 2 * q); };

/** Where the ankle is while the shoe rolls from heel to toe without slipping, for every angle of the foot. */
export class Sole {
  private y: number[] = []; private z: number[] = []; private static readonly FROM = -0.7; private static readonly STEP = 0.02;
  /** `points` are the spots a shoe can stand on, as height and distance forward from the ankle. */
  constructor(points: [number, number][]) {
    const { FROM, STEP } = Sole, n = 146, zero = Math.round(-FROM / STEP), low = (a: number) => { let h = 9, p = points[0]; for (const q of points) { const v = q[0] * Math.cos(a) - q[1] * Math.sin(a); if (v < h) { h = v; p = q; } } return { h, p }; }, fwd = (p: [number, number], a: number) => p[0] * Math.sin(a) + p[1] * Math.cos(a);
    for (let i = 0; i < n; i++) this.y[i] = -low(FROM + i * STEP).h; this.z[zero] = 0; for (const d of [1, -1]) for (let i = zero + d; i >= 0 && i < n; i += d) { const a = FROM + (i - d) * STEP, b = FROM + i * STEP, { p } = low((a + b) / 2); this.z[i] = this.z[i - d] - (fwd(p, b) - fwd(p, a)); }
  }
  private at(l: number[], a: number) { const q = Math.min(l.length - 1.001, Math.max(0, (a - Sole.FROM) / Sole.STEP)), i = Math.floor(q); return mix(l[i], l[i + 1], q - i); }
  height(a: number) { return this.at(this.y, a); }
  shift(a: number) { return this.at(this.z, a); }
}

/** The measures of someone's stride at one speed. */
export interface Stride { run: number; length: number; duty: number; front: number; strike: number; off: number; lift: number; hips: number; bob: number; dip: number }
/** Where one ankle is, seen from below the hips: forward, height above the ground, and how far the toes point down. */
export interface Foot { z: number; y: number; a: number; up: number }

export class Gait {
  private table: Stride[] = []; private f: Foot = { z: 0, y: 0, a: 0, up: 0 }; private g: Foot = { z: 0, y: 0, a: 0, up: 0 };
  constructor(readonly sole: Sole) { for (let i = 0; i <= 84; i++) this.table.push(this.measure(i / 10)); }
  private measure(v: number): Stride {
    const run = ease((v - 2.65) / 0.85), slow = v < 2 ? 0.72 + 0.47 * v : 1.66 + 0.33 * (v - 2), fast = 1.35 + 0.42 * v, length = mix(slow, fast, run), way = mix(slow * 0.605, 0.86, run), duty = way / length;
    const s: Stride = { run, length, duty, front: 0, strike: mix(Math.min(0.32, 0.1 + v * 0.14), Math.max(0.02, 0.2 - v * 0.028), run), off: mix(Math.min(0.95, 0.5 + v * 0.27), 1.05, run), lift: mix(0.022 + v * 0.008, Math.max(0.05, v * 0.054 - 0.12), run), hips: 0, bob: mix(Math.min(0.017, v * 0.012), 0.027, run), dip: mix(duty - 0.5 > 0 ? (duty - 0.5) / 2 : 0, duty / 2, run) };
    // Put the foot down where the legs can carry the hips highest: far enough ahead, but no further than they reach.
    for (let k = 0.24; k <= 0.5; k += 0.01) { let h = STAND + s.bob; const f = s.front; s.front = way * k; for (let i = 0; i <= 40; i++) { const u = (i / 40) * duty, q = this.foot(s, u); h = Math.min(h, q.y + Math.sqrt(Math.max(0, REACH * REACH - q.z * q.z)) + s.bob * Math.cos(2 * TURN * (u - s.dip))); } if (h > s.hips) s.hips = h; else s.front = f; } return s;
  }
  at(v: number): Stride { const q = Math.min(83.99, Math.max(0, v * 10)), i = Math.floor(q), k = q - i, a = this.table[i], b = this.table[i + 1], o = { ...a }; for (const n of Object.keys(o) as (keyof Stride)[]) o[n] = mix(a[n], b[n], k); return o; }
  /** Height of the hips above the ground at this point of the left leg's cycle. */
  hips(s: Stride, u: number) { return s.hips - s.bob * Math.cos(2 * TURN * (u - s.dip)); }
  private planted(s: Stride, u: number, o: Foot) { const q = u / s.duty, b = mix(0.52, 0.36, s.run), a = q < 0.18 ? -s.strike * (1 - ease(q / 0.18)) : q < b ? 0 : s.off * ((q - b) / (1 - b)) ** mix(1.7, 1.5, s.run); o.a = a; o.up = 0; o.y = this.sole.height(a); o.z = s.front - s.length * u + this.sole.shift(a); return o; }
  /** One foot at `u` of its cycle, from 0 where the heel lands to 1 where it lands again. */
  foot(s: Stride, u: number): Foot {
    const o = this.f; if (u <= s.duty) return this.planted(s, u, o);
    const g = this.g, e = 0.004, w = 1 - s.duty, k = (u - s.duty) / w, z0 = this.planted(s, s.duty, g).z, m0 = ((z0 - this.planted(s, s.duty - e, g).z) / e) * w, z1 = this.planted(s, 0, g).z, m1 = ((this.planted(s, e, g).z - z1) / e) * w * mix(0.3, 0.55, s.run), k2 = k * k, k3 = k2 * k;
    o.z = (2 * k3 - 3 * k2 + 1) * z0 + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * z1 + (k3 - k2) * m1;
    o.a = s.off * (1 - ease(k / mix(0.6, 0.85, s.run))) - s.strike * ease((k - 0.45) / 0.5) + s.run * 0.35 * Math.sin(Math.PI * Math.min(1, k / 0.75)); o.up = s.lift * Math.sin(Math.PI * k ** mix(0.9, 0.7, s.run)) ** mix(0.8, 1.15, s.run); o.y = this.sole.height(o.a) + o.up; return o;
  }
}
/** Bend hip and knee so that the ankle ends up `z` ahead of and `d` below the hip. Returns thigh and knee; both are 0 for a straight leg. */
export function bend(z: number, d: number, out: [number, number]) {
  const l = Math.min(REACH * REACH, Math.max(0.09, z * z + d * d)), k = Math.acos(Math.min(1, Math.max(-1, (l - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN)))); out[0] = Math.atan2(-z, d) - Math.atan2(SHIN * Math.sin(k), THIGH + SHIN * Math.cos(k)); out[1] = k; return out;
}
export { STAND, TURN };
