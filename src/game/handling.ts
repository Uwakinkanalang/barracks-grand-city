import { clamp01, damp, lerp } from '../core/math';
import type { Obstacle } from './drivers';
import type { Vehicle } from './vehicle';

/** What the tyres hold at most, sideways, in metres per second squared for each point of grip. */
const HOLD = 14.5 * 0.94;
/** How far the front wheels may turn at this speed. Any further and they would only slide, which makes a car twitchy at first and then deaf to the wheel. */
export const steerLimit = (s: { base: number; grip: number }, speed: number) => Math.min(0.62 / (1 + (Math.abs(speed) / 13) ** 1.35), Math.atan((s.base * s.grip * HOLD) / Math.max(1, speed * speed)));

/** Turn the wheel toward where the player wants it. A key is either down or not, so it turns gently, the faster the gentler, and comes back to the middle quickly. A stick is followed as it is, finer around the middle. */
export function turnWheel(now: number, want: number, speed: number, dt: number, stick = false) {
  if (stick) return damp(now, Math.sign(want) * Math.abs(want) ** 1.35, 11, dt);
  return damp(now, want, !want || now * want < 0 ? 14 : lerp(9, 5, clamp01(Math.abs(speed) / 16)), dt);
}

/** How fast a car can go without running into what is in its way, looking along the bend it is on. */
export function carefulSpeed(v: Vehicle, others: Obstacle[]) {
  const A = Math.min(9, v.spec.brake * 0.6), T = 0.25, sp = Math.max(0, v.speed), k = Math.tan(v.wheel) / v.spec.base, s = Math.sin(v.heading), c = Math.cos(v.heading), range = (sp * sp) / (2 * A) + sp * T + 9; let out = Infinity;
  for (const o of others) {
    if (o.ref === v) continue; const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > range + 6 || Math.abs(dz) > range + 6) continue; const f = dx * s + dz * c, l = dx * c - dz * s; let along = f, off = l, turn = 0;
    if (Math.abs(k) > 1e-3) { const r = 1 / k, g = Math.sign(r); turn = Math.atan2(f, g * (r - l)); along = Math.abs(r) * turn; off = Math.abs(r) - Math.hypot(f, l - r); turn *= g; if (Math.abs(turn) > 1.9) continue; }
    if (along < 0.5 || along > range + 4) continue; const h = v.heading + turn, a = (o.ref as Partial<Vehicle> | null)?.heading, person = o.hl < 0.6, cr = a === undefined || person ? 1 : Math.abs(Math.cos(a - h)), si = a === undefined || person ? 0 : Math.abs(Math.sin(a - h)), wide = cr * o.hw + si * o.hl, long = cr * o.hl + si * o.hw;
    if (Math.abs(off) > v.spec.wid / 2 + wide + (person ? 0.1 : 0.2)) continue; const gap = along - v.spec.len / 2 - long - 1.2, ov = Math.max(0, o.vx * Math.sin(h) + o.vz * Math.cos(h)); out = Math.min(out, gap <= 0 ? ov * 0.8 : Math.sqrt(A * A * T * T + 2 * A * gap + ov * ov) - A * T);
  }
  return out;
}

/** The player's feet: gas, brake, and help with keeping a distance. */
export class Pedals {
  /** The car came to a stop on the brake, and that brake is still held. */ private held = false; private still = false; /** The help is braking right now. */ helping = false;
  /** With `others`, the car also brakes by itself for whatever is in its way. */
  press(v: Vehicle, gas: number, brake: number, others?: Obstacle[]) {
    const go = gas > 0.05, stop = !go && brake > 0.05; if (!stop) this.held = false; else if (v.speed > 1.5) this.held = true; this.helping = false; this.still = Math.abs(v.speed) < 0.5;
    v.throttle = go ? gas : stop && !(this.held && v.speed <= 1.5) ? -brake : 0; v.brakeIn = (go && v.speed < -1.5) || (stop && this.held && v.speed <= 1.5) ? 1 : 0;
    /* nobody keeps the gas down in a tight bend */ const bend = Math.abs(v.steer); if (go) v.throttle *= 1 - 0.9 * bend * bend * clamp01((v.speed - 7) / 6);
    if (!others || stop || v.speed < 0) return; if (go && bend > 0.6 && v.speed > 11) { v.throttle = 0; v.brakeIn = 0.6 * ((bend - 0.6) / 0.4) * clamp01((v.speed - 11) / 5); } /* turning hard, it may still creep past what is right in front of it */ const most = Math.max(carefulSpeed(v, others), go && bend > 0.5 ? 1.1 : 0), over = v.speed - most;
    if (over > 0.35) { v.throttle = 0; v.brakeIn = Math.max(v.brakeIn, clamp01(0.25 + over / 2.5)); this.helping = v.speed > 3; } else if (go && over > -1.5) v.throttle *= clamp01(-over / 1.5);
  }
  /** Standing still with the brake held. */
  get waiting() { return this.held && this.still; }
}
