import { clamp01, damp, rand } from '../core/math';
import { settings } from '../core/store';
import type { Game } from './game';
import type { Npc } from './npc';

interface Body { x: number; y: number; z: number; heading: number; rig: { blood: number; speed?: number } }
/**
 * What fights leave behind: drops, stains, and how bloody people are. The last follows from their health, which every game knows of everyone,
 * so all players see the same without a word being sent.
 */
export class Gore {
  private full = new WeakMap<Npc, number>(); private pooled = new WeakMap<object, number>(); private drip = 0;
  constructor(private g: Game) {}
  get on() { return settings.getState().blood; }
  private get few() { return this.g.preset.fine < 0.7 ? 0.45 : 1; }
  /** Someone is hit at a point, by something that came along `dx`, `dz`. `n` is how badly. */
  wound(x: number, y: number, z: number, dx: number, dz: number, n: number, floor: number) {
    const { fx, phys } = this.g; if (!this.on) return fx.dust(x, y, z, 3, [0.62, 0.6, 0.56], 1.2, 0.26); fx.blood(x, y, z, dx, dz, Math.max(2, Math.round(n * this.few)), floor);
    if (n < 8) return; const w = phys.face(x, y, z, dx, -0.12, dz, 2.6); if (w && Math.abs(w.ny) < 0.5) fx.spots.put(x + dx * w.t + w.nx * 0.015, y - 0.12 * w.t, z + dz * w.t + w.nz * 0.015, rand(0.22, 0.3) + n * 0.012, 0, w.nx, w.ny, w.nz);
  }
  /** A shot along `dx`, `dy`, `dz` ends in something solid at a point. */
  chip(x: number, y: number, z: number, dx: number, dy: number, dz: number, back = 0.3) { const { fx, phys } = this.g, b = Math.max(0.05, back), f = phys.face(x - dx * b, y - dy * b, z - dz * b, dx, dy, dz, b + 0.3); if (f) fx.chip(x, y, z, f.nx, f.ny, f.nz); else fx.dust(x, y, z, 4, [0.6, 0.57, 0.52], 1.3, 0.4); }
  private stain(q: Body, hurt: number, dt: number) { const to = this.on ? clamp01(hurt) * 0.86 : 0, was = q.rig.blood; if (to === was) return; q.rig.blood = Math.abs(to - was) < 0.004 ? to : damp(was, to, to > was ? 7 : 0.6, dt); }
  /** Under whoever does not get up. */
  private pool(q: Body, key: object, out: boolean, dt: number) { if (!out) { this.pooled.delete(key); return; } const t = this.pooled.get(key) || 0; if (t > 1e3) return; if (t < 0.8 || !this.on) { this.pooled.set(key, t + dt); return; } this.pooled.set(key, 1e4); const x = q.x - Math.sin(q.heading) * 1.05, z = q.z - Math.cos(q.heading) * 1.05; /* they lie on their back, with their feet where they stood */ this.g.fx.spots.put(x + rand(-0.12, 0.12), this.g.surface(x, z, q.y + 0.4), z + rand(-0.12, 0.12), rand(0.75, 1), 0, 0, 1, 0, [0, 0, 0], 0.17); }
  update(dt: number) {
    const g = this.g, p = g.player, near = (q: Body) => Math.abs(q.x - p.x) < 70 && Math.abs(q.z - p.z) < 70, scratch = (k: number) => (1 - k - 0.14) * 1.05, bad: Body[] = [];
    for (const n of g.npcs) { let f = this.full.get(n) || 0; if (n.hp > f) this.full.set(n, (f = n.hp)); if (!near(n)) continue; const dead = g.undead.has(n), k = scratch(n.hp / (f || 1)); this.stain(n, dead ? Math.max(n.state === 'feast' ? 0.85 : 0.3 + (n.id % 5) * 0.07, k) : k, dt); this.pool(n, n, n.state === 'dead', dt); if (k > 0.45 && n.state !== 'dead') bad.push(n); }
    this.stain(p, scratch(p.hp / 100), dt); this.pool(p, p, !p.alive && !p.interior, dt); if (p.alive && p.hp < 40 && !p.vehicle && !p.interior) bad.push(p);
    for (const r of g.net.remotes.values()) if (near(r)) { this.stain(r, r.hp < 0 ? 0 : scratch(r.hp / 100), dt); this.pool(r, r, r.hp === 0 && !r.inst, dt); if (r.hp > 0 && r.hp < 40 && !r.inst && !r.car) bad.push(r); }
    if ((this.drip -= dt) > 0 || !this.on) return; this.drip = rand(0.35, 0.7) / this.few; const q = bad[Math.floor(Math.random() * bad.length)]; if (q && (q.rig.speed || 0) > 0.4) g.fx.spots.put(q.x + rand(-0.12, 0.12), g.surface(q.x, q.z, q.y + 0.4), q.z + rand(-0.12, 0.12), rand(0.05, 0.11), 0);
  }
}
