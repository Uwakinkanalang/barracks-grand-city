import { rand } from '../core/math';
import type { Game } from './game';
import type { Npc, NpcState } from './npc';
import type { Vehicle } from './vehicle';

interface Prey { x: number; y: number; z: number; h: number; /** Lies on the ground, so there is nothing left to catch. */ down: boolean; car: Vehicle | null }
const KINDS = new Set(['ped', 'cop', 'swat', 'gang', 'boss', 'thief']), /** On their back, or not up again yet: they fall like anyone else. */ OUT = new Set<NpcState>(['down', 'dead', 'reel', 'hauled', 'barber', 'sit', 'dance']), SEES = 75, REACH = 1.15, BITE = 7;

/**
 * An admin turned everyone in the streets into a zombie. The city tells every game so; each game moves the people it looks after anyway,
 * and works out for itself whether its own player is bitten.
 */
export class Undead {
  on = false; private bites = new WeakMap<Npc, number>(); private bangs = 0; private moan = 0; private grace = 0; private was = true;
  constructor(private g: Game) {}
  /** No police, and no price for fighting back. */
  get lawless() { return this.on; }
  /** Is this one of them? Story people, staff indoors and sparring partners are left alone. */
  has(n: Npc) { return this.on && KINDS.has(n.kind) && !n.name && n.x < 1500; }
  set(on: boolean, quiet = false) {
    if (on === this.on) return; this.on = on; const g = this.g; if (quiet) return; if (on) { g.wanted.clear(); g.hud.shout('Zombies! Everyone in the streets wants to eat you'); return; }
    g.hud.shout('The streets are back to normal'); for (const n of g.npcs) if (!n.ghost) n.calm(g);
  }
  /** Somebody to eat, as this zombie sees it: the closest player outdoors. */
  private prey(n: Npc): Prey | null {
    const g = this.g, p = g.player; let best: Prey | null = null, least = SEES; const see = (q: Prey) => { const d = Math.hypot(q.x - n.x, q.z - n.z) + (Math.abs(q.y - n.y) > 3 ? 30 : 0); if (d < least) { least = d; best = q; } };
    if (!p.interior && !g.admin.unseen && this.grace <= 0) see({ x: p.x, y: p.y, z: p.z, h: p.heading, down: !p.alive, car: p.vehicle }); for (const r of g.net.remotes.values()) if (!r.inst && r.x < 1500) see({ x: r.x, y: r.y, z: r.z, h: r.heading, down: r.hp === 0, car: r.car || null }); return best;
  }
  /** What a zombie does with a moment. False if it has nobody to go for, and just walks on. */
  think(n: Npc, dt: number): boolean {
    if (OUT.has(n.state)) return false; const g = this.g, r = n.rig, q = this.prey(n); r.weapon = 'fists'; r.aim = 0; r.guard = 0; r.stance = 'move'; if (n.state === 'bite' && n.t > 0) { if (q) n.toward(q.x, q.z, dt); return true; }
    if (!q) { if (n.state !== 'walk' && n.state !== 'wander') n.calm(g, true); return false; } const d = Math.hypot(q.x - n.x, q.z - n.z), c = q.car && !q.down ? q.car : null, at = c ? !!c.touch(n.x, n.z, 0.75) : d < REACH, level = Math.abs(q.y - n.y) < 1.7;
    if (q.down && d < 6 && level) { const x = q.x - Math.sin(q.h) * 0.9, z = q.z - Math.cos(q.h) * 0.9, a = n.id * 2.4, sx = x + Math.sin(a) * 0.95, sz = z + Math.cos(a) * 0.95; /* each at a place of its own around the body */ if (Math.hypot(sx - n.x, sz - n.z) > (n.state === 'feast' ? 0.6 : 0.35) && !(Math.hypot(x - n.x, z - n.z) < 1.25 && Math.random() < dt * 0.5)) { n.state = 'zombie'; n.hunt(g, sx, sz, 2, dt, 0.3); return true; } n.state = 'feast'; n.toward(x, z, dt); r.stance = 'feast'; if (Math.random() < dt * 1.2) g.gore?.wound(q.x + rand(-0.3, 0.3), q.y + 0.25, q.z + rand(-0.3, 0.3), 0, 0, 3, q.y); return true; }
    if (at && level && !q.down) { n.state = 'bite'; n.t = 0.95; n.toward(q.x, q.z, dt); return true; }
    n.state = 'zombie'; if (d < 1 && !level) n.toward(q.x, q.z, dt); else n.hunt(g, q.x, q.z, 2.3 + ((n.id * 0.618) % 1) * 1.4, dt); return true;
  }
  update(dt: number) {
    const g = this.g, p = g.player; for (const n of g.npcs) { const to = this.has(n) ? 1 : 0, u = n.rig.undead; if (u !== to) n.rig.undead = to > u ? Math.min(1, u + dt * 0.9) : Math.max(0, u - dt * 0.9); n.rig.maul = n.state === 'bite' ? Math.min(1, n.rig.maul + dt * 5) : Math.max(0, n.rig.maul - dt * 4); }
    if (p.alive && !this.was) this.grace = 7; this.was = p.alive; this.grace -= dt; if (!this.on) return; this.bangs -= dt; if ((this.moan -= dt) <= 0) { this.moan = rand(0.5, 1.6); const l = g.npcs.filter((n) => this.has(n) && n.state !== 'dead' && Math.hypot(n.x - p.x, n.z - p.z) < 38); if (l.length && !p.interior) { const n = l[Math.floor(Math.random() * l.length)]; g.audio.groan(n.x, n.z, n.female); } }
    if (!p.alive || p.interior || g.god || this.grace > 0 || g.admin.unseen) return; const v = p.vehicle;
    for (const n of g.npcs) {
      if (n.state !== 'bite' || !this.has(n)) continue; if (v) { if (v.dead || v.remote || this.bangs > 0 || !v.touch(n.x, n.z, 1)) continue; this.bangs = 0.55; v.hurt(1.5); g.audio.thud(n.x, n.z); g.cam.shake(0.06); continue; }
      if (Math.hypot(n.x - p.x, n.z - p.z) > REACH + 0.35 || Math.abs(n.y - p.y) > 1.7) { this.bites.set(n, g.time + 0.35); continue; } const due = this.bites.get(n); if (due === undefined) { this.bites.set(n, g.time + 0.35); continue; } if (g.time < due) continue; this.bites.set(n, g.time + 1.25); g.doom = { by: 'zombies', t: g.time }; p.hurt(BITE, n.x, n.z); g.audio.crunch(p.x, p.z); { const l = Math.hypot(p.x - n.x, p.z - n.z) || 1; g.gore?.wound(p.x - ((p.x - n.x) / l) * 0.15, p.y + 1.42, p.z - ((p.z - n.z) / l) * 0.15, (p.x - n.x) / l, (p.z - n.z) / l, 6, p.y); } if (!p.alive) return;
    }
  }
}
