import type * as THREE from 'three';
import { clamp01 } from '../core/math';
import type { GameAudio } from '../core/audio';
import { LEVELS } from '../game/flash';
import type { Bolts } from './bolts';
import type { Fx } from './fx';

/** Someone who runs with Flash, as they are drawn right now. */
export interface Runner { x: number; y: number; z: number; level: number; speed: number; /** How high the ground under them is. */ ground: number; /** On the water. */ wet?: boolean; /** How many dashes they have done so far. */ dash?: number; /** This player's own body. */ mine?: boolean; /** Seen through their own eyes, where sparks around the head would only be in the way. */ own?: boolean }
interface Trace { x: number; y: number; z: number; gone: number; path: number; spark: number; crack: number; dash: number; tail: [number, number, number][]; seen: boolean; calm: number }

/** What speed does to the picture: how much wider the view gets, in degrees, and how much the edges blur. */
export function rush(v: number, on: boolean) { if (!on || v < 9) return { wide: 0, blur: 0 }; const k = 1 - Math.exp(-(v - 9) / 34); return { wide: 28 * k, blur: 1.35 * k }; }

/** Red and yellow lightning around everyone who runs with Flash: over their body, behind them, under their feet, and lines rushing past the camera. */
export class Storm {
  private all = new Map<string, Trace>(); private lines = 0; constructor(private b: Bolts, private fx: Fx, private audio: GameAudio) {}
  get size() { return this.all.size; }
  /** `fine` is how many details this computer draws, from 0 to 1. */
  around(id: string, q: Runner, eye: THREE.Vector3, fine: number, dt: number) {
    const far = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z); if (far > 170 || dt <= 0) { if (far > 170) this.all.delete(id); return; } let T = this.all.get(id); const b = this.b, k = (0.35 + 0.65 * fine) * (far > 45 ? 0.45 : 1), L = LEVELS[q.level - 1] || LEVELS[0], hue = () => (Math.random() < 0.55 ? 0 : 1);
    if (!T) { this.all.set(id, (T = { x: q.x, y: q.y, z: q.z, gone: 0, path: 0, spark: 0, crack: 0, dash: q.dash || 0, tail: [], seen: true, calm: 0 })); this.flare(q, k, 9); this.fx.ring(q.x, q.ground, q.z, 2.6, [1, 0.45, 0.12]); }
    T.seen = true; T.calm = Math.max(0, T.calm - dt); let vx = (q.x - T.x) / dt, vy = (q.y - T.y) / dt, vz = (q.z - T.z) / dt; const step = Math.hypot(q.x - T.x, q.y - T.y, q.z - T.z), v = step / dt; if (step > 40) { T.tail = []; vx = vy = vz = 0; } T.x = q.x; T.y = q.y; T.z = q.z;
    if (T.dash !== (q.dash || 0) || (!q.mine && T.calm <= 0 && v > L.run * 1.4 && step < 40)) { T.dash = q.dash || 0; T.calm = 0.6; this.flare(q, k, 7, vx, vz); this.fx.sparks(q.x, q.ground + 0.1, q.z, 6, 5); if (!q.mine) this.audio.zap(0.8, q.x, q.z); }
    // Over the body, moving along with it.
    T.gone += dt * (52 + q.level * 5 + 18 * clamp01(q.speed / L.run)) * k * (q.own ? 0.35 : 1); while (T.gone >= 1) { T.gone--; const a = Math.random() * 6.283, h = Math.random() * (q.own ? 0.8 : 1.5), r = 0.2 + Math.random() * 0.2, e = a + 0.8 + Math.random() * 1.8, l = Math.max(0.05, Math.min(q.own ? 1 : 1.95, h + (Math.random() - 0.4) * 1.1)), s = 0.24 + Math.random() * 0.34; b.arc(q.x + Math.sin(a) * r, q.y + h + 0.1, q.z + Math.cos(a) * r, q.x + Math.sin(e) * s, q.y + l, q.z + Math.cos(e) * s, { parts: 4, wild: 0.1, width: 0.012 + 0.002 * q.level, life: 0.08 + Math.random() * 0.09, hue: hue(), vx, vy, vz }); }
    if ((T.crack -= dt) < 0) { T.crack = 0.25 + Math.random() * 0.9; this.audio.crackle(q.x, q.z); }
    if (q.speed < 5) { T.tail = []; T.path = 0; } else {
      // Behind them, along the way they came.
      const n = Math.max(1, Math.round((4 + q.level * 0.7) * k)); T.path += step; if (T.path >= Math.max(0.5, v * 0.045)) { T.path = 0; const s = v ? vz / v : 0, c = v ? vx / v : 0; for (let i = 0; i < n; i++) { const w = (Math.random() - 0.5) * 0.9, p: [number, number, number] = [q.x + s * w, q.y + 0.25 + ((i + 0.5) / n) * 1.25 + (Math.random() - 0.5) * 0.36, q.z - c * w], o = T.tail[i]; if (o) b.arc(o[0], o[1], o[2], p[0], p[1], p[2], { parts: far > 25 ? 1 : 2, wild: 0.16, width: 0.014 + 0.003 * q.level, life: 0.26 + 0.025 * q.level, hue: i % 2 }); T.tail[i] = p; } T.tail.length = n; }
      // Under their feet.
      T.spark += dt; if (T.spark > 0.12 / Math.max(0.3, k) && q.speed > 9 && q.y - q.ground < 0.35 && far < 60) { T.spark = 0; if (q.wet) this.fx.splash(q.x, q.ground, q.z, 4); else { this.fx.sparks(q.x, q.ground + 0.06, q.z, 2 + Math.round(q.level / 2), 3.4); if (q.speed > 20) this.fx.dust(q.x, q.ground + 0.05, q.z, 1, [0.6, 0.56, 0.5], 1.2, 0.7); } }
      // Past the camera.
      if (q.mine && v > 18) { this.lines += dt * Math.min(26, v * 0.42) * fine; while (this.lines >= 1) { this.lines--; const a = Math.random() * 6.283, r = 1.3 + Math.random() * 2.6, ux = vx / v, uy = vy / v, uz = vz / v, f = 5 + v * 0.12 + Math.random() * 6, sx = -uz, sz = ux, l = 1.2 + v * 0.045, y = eye.y + Math.sin(a) * r; if (y < q.ground + 0.1) continue; const x = eye.x + ux * f + sx * Math.cos(a) * r, z = eye.z + uz * f + sz * Math.cos(a) * r; b.add(x, y + uy * f, z, x + ux * l, y + uy * (f + l), z + uz * l, 0.004, 0.22, Math.random() < 0.3 ? 1 : 2); } }
    }
  }
  /** Lightning in every direction: when it goes on, and with a dash. */
  private flare(q: Runner, k: number, n: number, vx = 0, vz = 0) { for (let i = 0; i < Math.max(4, n * k); i++) { const a = Math.random() * 6.283, r = 0.9 + Math.random() * 0.9, h = 0.3 + Math.random() * 1.2; this.b.arc(q.x, q.y + h, q.z, q.x + Math.sin(a) * r, q.y + Math.max(0.05, h + (Math.random() - 0.5) * 1.5), q.z + Math.cos(a) * r, { parts: 5, wild: 0.16, width: 0.02, life: 0.16 + Math.random() * 0.14, hue: i % 2, vx: vx * 0.4, vz: vz * 0.4 }); } }
  /** Everyone has been drawn. Whoever was not among them no longer runs with Flash, or has left. */
  end() { for (const [id, t] of this.all) { if (!t.seen) this.all.delete(id); t.seen = false; } }
}
