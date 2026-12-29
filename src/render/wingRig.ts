import { clamp, clamp01 } from '../core/math';

/** What somebody with wings is doing: how fast they go, how fast they rise, how far they lie forward, and whether they turn (from -1 to 1). */
export interface Flight { stance: string; speed: number; climb: number; lean: number; turn: number }
/** The shapes of tools/feathers.py. */
export const KINDS = ['flight', 'wide', 'covert'] as const;
interface Feather { /** Which part of the arm it grows from: upper arm, forearm or hand, and how far along. */ on: 0 | 1 | 2; at: number; /** How far behind the bone and how high above it. */ off: number; high: number; long: number; wide: number; /** Which way it points with the wing open and folded, measured from straight out. */ open: number; shut: number; kind: 0 | 1 | 2; /** Turned about its own length, so that neighbours lie like tiles. */ roll: number; /** On the upper side of the wing or on the lower one. */ face: 1 | -1; /** Drawn always, from nearby, or only up close. */ level: 0 | 1 | 2; /** How dark it is compared with the others. */ tone: number; /** How much the air bends it. */ soft: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t, soft = (t: number) => t * t * (3 - 2 * t), TURN = Math.PI * 2;
/** Upper arm, forearm and hand: how long they are, and their direction in the plane of the wing when folded and when open. */
const BONES = [0.34, 0.54, 0.4], SHUT = [-0.95, 1.72, -1.62], OPEN = [-0.32, 0.4, -0.05];
/** Where a wing grows out of the back, measured from the joint of the chest. */
export const ROOT = [0.07, 0.115, -0.108] as const;
/** The direction of the long feathers at a spot of the open wing: fanned out at the hand, side by side along the forearm. */
const fan = (on: number, at: number) => (on === 2 ? mix(-1.3, -0.1, at ** 0.85) : on === 1 ? mix(-1.62, -1.32, at) : mix(-1.86, -1.64, at)), hang = (on: number, at: number) => (on === 2 ? mix(-1.6, -1.55, at) : on === 1 ? mix(-1.5, -1.58, at) : mix(-1.72, -1.6, at));
/** All feathers of one wing. The long ones come first, in order from the tip to the body. */
export const FEATHERS: readonly Feather[] = (() => {
  const l: Feather[] = [], odd = (i: number) => ((i * 7919) % 97) / 97, put = (on: 0 | 1 | 2, at: number, off: number, high: number, long: number, wide: number, kind: 0 | 1 | 2, o: Partial<Feather> = {}) => { const i = l.length; l.push({ on, at, off, high, long: long * (0.97 + odd(i) * 0.06), wide, open: fan(on, at) + (odd(i + 3) - 0.5) * 0.03, shut: hang(on, at) + (odd(i + 5) - 0.5) * 0.04, kind, roll: 0.1, face: 1, level: 0, tone: 0.8 + odd(i + 11) * 0.4, soft: 0, ...o }); };
  const HAND = [0.76, 0.93, 1.04, 1.1, 1.11, 1.08, 1.02, 0.95, 0.88, 0.82]; HAND.forEach((long, i) => put(2, 1 - i / 9.6, 0, -0.0016 * i, long, 0.15, 0, { soft: 1 - i * 0.07 })); for (let i = 0; i < 11; i++) put(1, 1 - (i + 0.4) / 11, 0, -0.017 - 0.0014 * i, 0.78 - i * 0.012, 0.165, 1, { soft: 0.25 }); for (let i = 0; i < 4; i++) put(0, 0.86 - i * 0.22, 0, -0.033 - 0.0014 * i, 0.62 - i * 0.05, 0.17, 1, { soft: 0.15 });
  /* the three feathers of the thumb */ for (let i = 0; i < 3; i++) put(2, 0.05 + i * 0.05, -0.02, 0.03 + i * 0.004, 0.34 - i * 0.05, 0.075, 0, { open: -0.42 - i * 0.12, shut: -1.55, level: 1, tone: 0.9 });
  /** A row of small feathers all along the arm, on one side of it. */
  const row = (n: readonly [number, number, number], off: number, high: number, long: number, wide: number, level: 0 | 1 | 2, face: 1 | -1, skew = 0) => { for (const on of [2, 1, 0] as const) for (let i = 0; i < n[on]; i++) { const at = 1 - (i + 0.5) / n[on]; put(on, at, off, high, long * (on === 2 ? mix(1, 0.72, at) : on === 0 ? mix(0.8, 1, at) : 1), wide, 2, { face, level, roll: 0.16, open: fan(on, at) * 0.86 - 0.16 + skew, shut: hang(on, at) + skew * 0.4 }); } };
  row([4, 9, 9], 0.0, 0.017, 0.42, 0.155, 0, 1); row([5, 10, 9], -0.004, 0.026, 0.27, 0.13, 1, 1, 0.03); row([6, 12, 10], -0.016, 0.034, 0.175, 0.105, 1, 1, 0.05); row([7, 14, 12], -0.03, 0.038, 0.12, 0.085, 2, 1, 0.09);
  row([4, 9, 8], 0.0, 0.012, 0.36, 0.15, 1, -1); row([5, 11, 9], -0.012, 0.022, 0.2, 0.12, 2, -1, 0.04); row([6, 13, 11], -0.03, 0.032, 0.12, 0.09, 2, -1, 0.08);
  /* a tuft where the wing meets the back */ for (let i = 0; i < 9; i++) put(0, 0.02 + (i % 3) * 0.1, -0.03 + Math.floor(i / 3) * 0.035, 0.03 - (i % 3) * 0.006, 0.2, 0.12, 2, { level: 1, open: -1.9 + (i % 3) * 0.12, shut: -1.75, roll: 0.1 });
  /* and one that covers the wrist, which is the highest point of a folded wing */ for (const face of [1, -1] as const) for (let i = 0; i < 4; i++) put(2, 0.01 + i * 0.035, 0.03 - i * 0.02, 0.022 + i * 0.004, 0.2, 0.12, 2, { face, level: 1, open: -0.5 - i * 0.16, shut: -1.52 - i * 0.03, roll: 0.12 }); return l;
})();
/** How many feathers one wing has. */
export const FEATHERS_EACH = FEATHERS.length;
/** Which feathers are drawn up close, from nearby and from afar. */
export const SHOWN: readonly (readonly number[])[] = [2, 1, 0].map((most) => FEATHERS.map((_, i) => i).filter((i) => FEATHERS[i].level <= most));

const seg = [0, 1, 2].map(() => ({ px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 0, qx: 0, qy: 0, qz: 0, nx: 0, ny: 0, nz: 0, a: 0, long: 0 }));
/** The time of one mighty blow: drawing back, sweeping forward, and coming home. */
const BLOW = [0.24, 0.56, 0.97], SHOW = 1.25;

/**
 * A pair of wings that knows how to move. Nothing here is played back: the joints of the arm follow what the wearer does,
 * and every feather follows the arm, so wings can go from folded to a full beat at any moment.
 */
export class WingRig {
  /** 0 is folded behind the back, 1 is wide open. */ open = 0; /** Beats so far, and how strong the last one was. */ beats = 0; force = 0; /** How much the air bends each feather right now. */ readonly bend = new Float32Array(FEATHERS_EACH);
  private raise = 0; private yaw = 0.8; private tilt = 0; private lean = 0; private turn = 0; private amp = 0; private phase = 0; private rate = 1.4; private rest = 0; private burst = 0; private itch = 4; private rustle = 0; private blow = 9; private show = 9; private load = 0; private time = 0; private step = 0; private aloft = false; private haste = 5;
  constructor(private luck: () => number = Math.random) {}
  /** One mighty blow forward. */ strike() { this.blow = 0; }
  /** Spread as wide as they go for a moment. */ unfold() { this.show = 0; }
  update(dt: number, f: Flight) {
    dt = Math.min(dt, 0.1); this.time += dt; const S = f.stance, soar = S === 'soar', v = f.speed, to = (now: number, goal: number, r: number) => now + (goal - now) * (1 - Math.exp(-r * dt)); let open = 0, raise = 0, yaw = 0.8, tilt = 0, power = 0, rate = 1.45, quick = 5.5;
    if (soar) {
      const k = soft(clamp01((v - 6) / 12)), rise = clamp01(f.climb / 7), dive = clamp01((-f.climb - 5) / 7) * k; open = 1 - 0.55 * dive; raise = 0.1; yaw = 0.1 + 0.5 * dive; tilt = mix(0.85, 0.08, k); quick = 9; rate = 1.45 + 0.35 * k + 0.75 * rise; power = mix(1, 0.62, k) * (1 + 0.15 * rise) * (1 - dive);
      if (!this.aloft) { this.burst = 2; this.rest = 0; } // off the ground with two strong beats
      if (k > 0.6 && rise < 0.4) { if (this.burst <= 0) { power = 0; if ((this.rest -= dt) <= 0) { this.burst = 2; } } } else this.burst = Math.max(this.burst, 1);
    } else if (S === 'air') { const drop = clamp01(-f.climb / 9); open = 0.55 + 0.35 * drop; raise = 0.3 + 0.5 * drop; yaw = 0.25; tilt = 0.3; quick = 8; }
    else if (S === 'dead' || S === 'down') { open = 0.7; raise = -0.12; yaw = 0; quick = 4; }
    else if (S === 'move') { const k = clamp01((v - 1.5) / 6); this.step += v * dt * 2.3; open = 0.2 * k + 0.025 * Math.sin(this.step) * k; yaw = 0.8 + 0.12 * k; raise = 0.08 * k + 0.02 * Math.sin(this.step + 1) * k; if (v < 0.4) { if ((this.itch -= dt) <= 0) { this.itch = 5 + this.luck() * 8; this.rustle = 1; } } }
    this.aloft = soar; if (this.rustle > 0) { this.rustle = Math.max(0, this.rustle - dt * 1.15); const u = 1 - this.rustle; open += 0.13 * Math.sin(u * Math.PI); raise += 0.09 * Math.sin(u * Math.PI * 3) * (1 - u); }
    if (this.show < SHOW) { this.show += dt; open = 1; raise = 0.42 * soft(clamp01(this.show / 0.7)); yaw = 0.05; tilt = 0; quick = 8; power = 0; }
    if (this.blow < BLOW[2]) { const t = (this.blow += dt), a = soft(clamp01(t / BLOW[0])), b = soft(clamp01((t - BLOW[0]) / (BLOW[1] - BLOW[0]))), c = soft(clamp01((t - BLOW[1]) / (BLOW[2] - BLOW[1]))); if (t < BLOW[1]) { open = 1; raise = mix(0.3, 0.08, b); yaw = mix(mix(this.yaw, 1, a), -1, b); tilt = 0; quick = 22; power = 0; if (t >= BLOW[0] && t - dt < BLOW[0]) { this.beats++; this.force = 1.6; } } else { open = mix(1, open, c); yaw = mix(-1, yaw, c); quick = 9; } }
    if (power > 0 && this.amp < 0.05) this.phase = 0; this.rate = to(this.rate, rate, 6); const was = this.phase; this.amp = to(this.amp, power, power > this.amp ? 9 : 4); if (this.amp > 0.03) this.phase += TURN * this.rate * dt; else this.amp = 0;
    if (Math.floor(was / TURN + 0.88) !== Math.floor(this.phase / TURN + 0.88) || (was === 0 && this.phase > 0)) { if (power > 0.05) { this.beats++; this.force = power; } if (this.burst > 0 && power > 0 && --this.burst <= 0) this.rest = 2.2 + this.luck() * 2; }
    /* nothing starts moving at full speed */ quick = this.haste = to(this.haste, quick, 12); this.open = to(this.open, open, quick); this.raise = to(this.raise, raise, quick); this.yaw = to(this.yaw, yaw, quick); this.tilt = to(this.tilt, tilt, Math.min(9, quick)); this.lean = to(this.lean, f.lean, 8); this.turn = to(this.turn, clamp(f.turn, -1, 1), 5); this.load = to(this.load, soar || this.blow < BLOW[2] ? 1 : 0, 7);
  }
  /** Works out the joints of one wing. `s` is 1 for the wing on the +x side. */
  private joints(s: number) {
    const A = this.amp, p = this.phase, beat = 0.78 * A * Math.cos(p) + 0.1 * A + 0.2 * this.turn * s * this.open, c = Math.cos(this.lean), l = Math.abs(Math.sin(this.lean)), up = Math.max(0, -Math.sin(p - 0.35)) * A, open = clamp01(this.open - 0.26 * up), sweep = this.blow > BLOW[0] && this.blow < BLOW[1] ? Math.sin(((this.blow - BLOW[0]) / (BLOW[1] - BLOW[0])) * Math.PI) : 0;
    const R = this.raise + beat * c, Y = this.yaw + beat * l + 0.26 * A * c * Math.cos(p - 0.4), T = this.tilt, lag = [0, 0.26 * A * Math.sin(p - 0.5) + 0.25 * sweep, 0.4 * A * Math.sin(p - 0.9) + 0.34 * sweep + 0.05 * this.load];
    const cr = Math.cos(R), sr = Math.sin(R), cy = Math.cos(Y), sy = Math.sin(Y), ct = Math.cos(T), st = Math.sin(T), spin = (x: number, y: number, z: number) => { const a = x * cr - y * sr, b = x * sr + y * cr; return [a * cy + z * sy, b, z * cy - a * sy]; }, o = spin(1, 0, 0), v = spin(0, ct, st), n = spin(0, st, -ct); let x = 0, y = 0, z = 0;
    for (const i of [0, 1, 2]) {
      const g = seg[i], a = mix(SHUT[i], OPEN[i], open), ca = Math.cos(a), sa = Math.sin(a), cl = Math.cos(lag[i]), sl = Math.sin(lag[i]), ax = ca * o[0] + sa * v[0], ay = ca * o[1] + sa * v[1], az = ca * o[2] + sa * v[2]; g.a = a; g.long = BONES[i]; g.px = x; g.py = y; g.pz = z;
      g.dx = cl * ax + sl * n[0]; g.dy = cl * ay + sl * n[1]; g.dz = cl * az + sl * n[2]; g.nx = cl * n[0] - sl * ax; g.ny = cl * n[1] - sl * ay; g.nz = cl * n[2] - sl * az; g.qx = ca * v[0] - sa * o[0]; g.qy = ca * v[1] - sa * o[1]; g.qz = ca * v[2] - sa * o[2]; x += g.dx * g.long; y += g.dy * g.long; z += g.dz * g.long;
    }
    return { open, sweep, up };
  }
  /** Writes one matrix for every feather of both wings, measured from the joint of the chest, first all of one side and then all of the other. Gives back how many. */
  write(out: Float32Array, from = 0, size = 1, list: readonly number[] = SHOWN[0]) {
    let w = from * 16; for (const s of [1, -1]) {
      const { open, sweep, up } = this.joints(s), press = this.load * (0.07 * open + 0.2 * this.amp * Math.sin(this.phase - 0.7) + 0.3 * sweep);
      for (const i of list) {
        const F = FEATHERS[i], g = seg[F.on], t = mix(F.shut, F.open, open) - g.a - (F.soft > 0.3 ? up * 0.12 * (1 - F.at) : 0), c = Math.cos(t), k = Math.sin(t), h = F.face * F.high, along = F.at * g.long; let lx = c * g.dx + k * g.qx, ly = c * g.dy + k * g.qy, lz = c * g.dz + k * g.qz; if (s > 0) this.bend[i] = F.soft * press - (F.kind === 2 ? 0.1 : 0.045);
        let nx = g.nx * F.face, ny = g.ny * F.face, nz = g.nz * F.face; if (F.kind === 2) { /* a small feather lies down on those below it */ const d = -Math.min(0.2, (F.high - 0.006) / F.long); const ax = lx + nx * d, ay = ly + ny * d, az = lz + nz * d, q = 1 / Math.hypot(ax, ay, az); nx -= lx * d; ny -= ly * d; nz -= lz * d; const e = 1 / Math.hypot(nx, ny, nz); lx = ax * q; ly = ay * q; lz = az * q; nx *= e; ny *= e; nz *= e; }
        let ux = ly * nz - lz * ny, uy = lz * nx - lx * nz, uz = lx * ny - ly * nx; const cr = Math.cos(F.roll), sr = Math.sin(F.roll) * F.face, mx = cr * nx + sr * ux, my = cr * ny + sr * uy, mz = cr * nz + sr * uz; ux = cr * ux - sr * nx; uy = cr * uy - sr * ny; uz = cr * uz - sr * nz;
        const L = F.long * size, B = F.wide * size, px = ROOT[0] + size * (g.px + g.dx * along - g.qx * F.off + g.nx * h), py = ROOT[1] + size * (g.py + g.dy * along - g.qy * F.off + g.ny * h), pz = ROOT[2] + size * (g.pz + g.dz * along - g.qz * F.off + g.nz * h);
        out[w] = ux * B * s; out[w + 1] = uy * B; out[w + 2] = uz * B; out[w + 3] = 0; out[w + 4] = lx * L * s; out[w + 5] = ly * L; out[w + 6] = lz * L; out[w + 7] = 0; out[w + 8] = mx * L * s; out[w + 9] = my * L; out[w + 10] = mz * L; out[w + 11] = 0; out[w + 12] = px * s; out[w + 13] = py; out[w + 14] = pz; out[w + 15] = 1; w += 16;
      }
    }
    return list.length * 2;
  }
  /** The three parts of each arm, as matrices for a rod that is one long along y. */
  arms(out: Float32Array, from = 0, size = 1) { let w = from * 16; for (const s of [1, -1]) { this.joints(s); for (const [i, g] of seg.entries()) { const L = g.long * size * 1.02, r = [0.04, 0.034, 0.024][i] * size, ux = g.qx, uy = g.qy, uz = g.qz; out[w] = ux * r * s; out[w + 1] = uy * r; out[w + 2] = uz * r; out[w + 3] = 0; out[w + 4] = g.dx * L * s; out[w + 5] = g.dy * L; out[w + 6] = g.dz * L; out[w + 7] = 0; out[w + 8] = g.nx * r * s; out[w + 9] = g.ny * r; out[w + 10] = g.nz * r; out[w + 11] = 0; out[w + 12] = (ROOT[0] + size * g.px) * s; out[w + 13] = ROOT[1] + size * g.py; out[w + 14] = ROOT[2] + size * g.pz; out[w + 15] = 1; w += 16; } } return 6; }
}
