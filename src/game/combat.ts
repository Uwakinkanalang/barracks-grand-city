import { clamp, clamp01, rand } from '../core/math';
import type { WeaponId } from '../core/store';
import { punchPower } from './economy';
import { BULLET } from './company';
import type { Game } from './game';
import type { Remote } from '../net/net';
import type { Npc } from './npc';
import type { Vehicle } from './vehicle';

export interface WeaponDef { id: WeaponId; name: string; dmg: number; rate: number; mag: number; reload: number; spread: number; range: number; pellets: number; auto: boolean; price: number; ammoPrice: number; pack: number; kick: number; blurb: string }
/** Fictional weapons, tuned as arcade game items. */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: { id: 'fists', name: 'Fists', dmg: 11, rate: 0.4, mag: 0, reload: 0, spread: 0, range: 1.7, pellets: 0, auto: false, price: 0, ammoPrice: 0, pack: 0, kick: 0, blurb: '' },
  bat: { id: 'bat', name: 'Slugger', dmg: 15, rate: 0.62, mag: 0, reload: 0, spread: 0, range: 2.1, pellets: 0, auto: false, price: 120, ammoPrice: 0, pack: 0, kick: 0, blurb: 'Regulation length. Irregular use.' },
  blade: { id: 'blade', name: 'Parade Saber', dmg: 12, rate: 0.3, mag: 0, reload: 0, spread: 0, range: 2.3, pellets: 0, auto: false, price: 0, ammoPrice: 0, pack: 0, kick: 0, blurb: 'Issued for ceremonies. Used for everything else.' },
  pistol: { id: 'pistol', name: 'Brick 9', dmg: 26, rate: 0.2, mag: 14, reload: 1.1, spread: 0.012, range: 90, pellets: 1, auto: false, price: 600, ammoPrice: 45, pack: 42, kick: 0.012, blurb: 'Square, simple, dependable.' },
  smg: { id: 'smg', name: 'Hornet', dmg: 17, rate: 0.078, mag: 32, reload: 1.5, spread: 0.03, range: 75, pellets: 1, auto: true, price: 1900, ammoPrice: 80, pack: 96, kick: 0.008, blurb: 'Small, loud and in a hurry.' },
  shotgun: { id: 'shotgun', name: 'Doorman 12', dmg: 15, rate: 0.85, mag: 7, reload: 2.1, spread: 0.06, range: 34, pellets: 8, auto: false, price: 2600, ammoPrice: 70, pack: 21, kick: 0.045, blurb: 'Decides who comes in.' },
  rifle: { id: 'rifle', name: 'Longhaul', dmg: 33, rate: 0.12, mag: 28, reload: 1.9, spread: 0.013, range: 160, pellets: 1, auto: true, price: 5400, ammoPrice: 120, pack: 84, kick: 0.016, blurb: 'For conversations across the street.' },
};
export const WEAPON_ORDER: WeaponId[] = ['fists', 'bat', 'pistol', 'smg', 'shotgun', 'rifle', 'blade'];
export interface Hit { t: number; x: number; y: number; z: number; npc?: Npc; player?: boolean; /** Another player. */ other?: Remote; vehicle?: Vehicle; /** The giant. */ giant?: 'body' | 'head'; world?: boolean }

export class Combat {
  constructor(private g: Game) {}
  /** First thing struck by a ray among buildings, vehicles and people. */
  hitscan(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, range: number, from: 'player' | Npc | null, skip?: Vehicle | null): Hit | null {
    const g = this.g; let best: Hit | null = null; const put = (t: number, o: Partial<Hit>) => { if (t > 0 && t < range && (!best || t < best.t)) best = { t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, ...o }; };
    put(g.phys.cast(ox, oy, oz, dx, dy, dz, range), { world: true }); const c = g.phys.castCar(ox, oy, oz, dx, dy, dz, range, skip?.body); if (c) put(c.t, { vehicle: g.vehicles.find((v) => v.body.handle === c.body) });
    const person = (x: number, y: number, z: number, low: boolean, o: Partial<Hit>) => { const px = x - ox, pz = z - oz, h2 = dx * dx + dz * dz; if (h2 < 1e-6) return; const t = (px * dx + pz * dz) / h2; if (t < 0) return; const cx = ox + dx * t - x, cz = oz + dz * t - z, d2 = cx * cx + cz * cz, r = 0.34; if (d2 > r * r) return; const tt = t - Math.sqrt((r * r - d2) / h2) * 0.6, hy = oy + dy * tt; if (hy > y - 0.05 && hy < y + (low ? 1.25 : 1.85)) put(tt, o); };
    for (const n of g.npcs) if (n !== from && n.state !== 'dead') person(n.x, n.y, n.z, n.state === 'cower' || n.state === 'down', { npc: n }); if (from !== 'player' && !g.player.vehicle && g.player.alive) person(g.player.x, g.player.y, g.player.z, g.player.crouch, { player: true }); if (from === 'player') for (const r of g.company.near(range)) person(r.x, r.y, r.z, r.rig.crouch || r.rig.stance === 'down', { other: r }); if (from === 'player') { const h = g.giant?.ray(ox, oy, oz, dx, dy, dz, range); if (h) put(h.t, { giant: h.head ? 'head' : 'body' }); }
    return best;
  }
  fire(from: 'player' | Npc, w: WeaponDef, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, spread: number, dmgScale = 1, skip?: Vehicle | null) {
    const g = this.g, shot = new Map<Remote, number>(); let big = 0, spot: Hit | null = null; g.fx.muzzle(ox, oy, oz); { const q = Math.hypot(dx, dz) || 1; g.fx.shell(ox - dx * 0.5, oy, oz - dz * 0.5, -dz / q, dx / q); } g.audio.shot(w.id, ox, oz); g.flash(ox, oy, oz);
    for (let i = 0; i < w.pellets; i++) {
      const a = Math.random() * 6.283, s = Math.sqrt(Math.random()) * spread, ux = -dz, uz = dx, ul = Math.hypot(ux, uz) || 1, X = dx + (ux / ul) * Math.cos(a) * s, Y = dy + Math.sin(a) * s, Z = dz + (uz / ul) * Math.cos(a) * s, l = Math.hypot(X, Y, Z), h = this.hitscan(ox, oy, oz, X / l, Y / l, Z / l, w.range, from, skip), T = h ? h.t : w.range;
      if (i % 2 === 0) g.fx.tracer(ox, oy, oz, ox + (X / l) * T, oy + (Y / l) * T, oz + (Z / l) * T); if (!h) continue; const fall = clamp(1.15 - h.t / w.range, 0.35, 1), dmg = w.dmg * fall * dmgScale;
      if (h.npc) { const head = h.y > h.npc.y + 1.5 && h.npc.state !== 'cower'; g.gore.wound(h.x, h.y, h.z, X / l, Z / l, head ? 14 : 9, h.npc.y); h.npc.hurt(g, dmg * (head ? 2.2 : 1), from, X / l, Z / l); if (from === 'player') g.hud.hitmark(h.npc.state === 'dead'); }
      else if (h.other) { const r = h.other; g.gore.wound(h.x, h.y, h.z, X / l, Z / l, 9, r.y); shot.set(r, (shot.get(r) || 0) + dmg * (h.y > r.y + 1.5 ? 1.6 : 1)); }
      else if (h.giant) { g.fx.dust(h.x, h.y, h.z, 5, [0.36, 0.26, 0.15], 1.8, 0.4); big += dmg * (h.giant === 'head' ? 2 : 1); if (!spot || h.giant === 'head') spot = h; }
      else if (h.player) { g.gore.wound(h.x, h.y, h.z, X / l, Z / l, 7, g.player.y); g.player.hurt(dmg, ox, oz); }
      else if (h.vehicle) { if (from === 'player') g.streets?.strike(h.vehicle, dmg * 0.34); h.vehicle.hurt(dmg * 0.34); g.fx.sparks(h.x, h.y, h.z, 5, 4); if (from === 'player') g.onVehicleShot(h.vehicle); if (g.player.vehicle === h.vehicle && from !== 'player') g.player.hurt(dmg * 0.22, ox, oz); }
      else { g.gore.chip(h.x, h.y, h.z, X / l, Y / l, Z / l); if (Math.random() < 0.4) g.fx.sparks(h.x, h.y, h.z, 3, 3); }
    }
    for (const [r, d] of shot) if (g.company.strike(r, d, dx, dz, BULLET, w.id)) g.hud.hitmark(false); if (spot) g.giant.strike(big, spot.x, spot.y, spot.z, spot.giant === 'head'); g.alarm(ox, oz, 48, from === 'player' ? 'player' : 'other');
  }
  melee(from: 'player' | Npc, w: WeaponDef, x: number, y: number, z: number, heading: number) {
    const g = this.g, s = Math.sin(heading), c = Math.cos(heading); let hit = false; const inArc = (px: number, pz: number, r: number) => { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz); return d < r && (d < 0.7 || (dx * s + dz * c) / d > 0.35); };
    if (from === 'player') { for (const n of g.npcs) if (n.state !== 'dead' && Math.abs(n.y - y) < 1.4 && inArc(n.x, n.z, w.range + 0.25)) { n.hurt(g, w.dmg * punchPower(), 'player', s, c, true); g.gore.wound(n.x - s * 0.2, n.y + 1.4, n.z - c * 0.2, s, c, w.id === 'fists' ? 3 : 7, n.y); hit = true; break; } if (!hit && g.giant?.ray(x, y + 1, z, s, 0, c, w.range + 0.5)) { g.giant.strike(w.dmg * punchPower(), x + s * w.range, y + 1.3, z + c * w.range, false); g.fx.dust(x + s * w.range, y + 1.2, z + c * w.range, 4, [0.36, 0.26, 0.15], 1.2, 0.3); hit = true; } if (!hit) for (const v of g.vehicles) if (v !== g.player.vehicle && v.touch(x + s * 0.9, z + c * 0.9, 0.25)) { g.streets?.strike(v, w.id === 'bat' ? 7 : 1.5); v.hurt(w.id === 'bat' ? 7 : 1.5); g.fx.sparks(x + s, y + 1, z + c, w.id === 'bat' ? 7 : 2, 3); g.audio.crash(4, x, z); hit = true; break; } }
    else if (!g.player.vehicle && inArc(g.player.x, g.player.z, w.range + 0.2) && Math.abs(g.player.y - y) < 1.4) { if (g.fight.safe) { g.fight.slipped(); g.audio.whoosh(); return false; } g.gore.wound(g.player.x - s * 0.2, g.player.y + 1.35, g.player.z - c * 0.2, s, c, w.id === 'fists' ? 3 : 6, g.player.y); g.player.hurt(w.dmg * (w.id === 'bat' ? 1.3 : 0.85), x, z); hit = true; } if (hit) g.audio.punch(x, z); else g.audio.whoosh(); return hit;
  }
  explode(x: number, y: number, z: number, by: 'player' | 'other', src?: Vehicle) {
    const g = this.g, R = 8.5; g.fx.explode(x, y, z); g.fx.ring(x, g.surface(x, z, y + 0.5), z, R, [1, 0.8, 0.55]); g.audio.boom(x, z); g.flash(x, y + 1, z, 90); g.cam.shake(clamp01(1.2 - Math.hypot(x - g.player.x, z - g.player.z) / 55)); g.props.smash(x, z, 5, rand(-4, 4), rand(-4, 4));
    for (const v of g.vehicles) { if (v === src || v.remote) continue; /* each game deals with what it looks after */ const dx = v.x - x, dz = v.z - z, d = Math.hypot(dx, dz); if (d > R) continue; const k = 1 - d / R; v.hurt(75 * k); v.body.applyImpulse({ x: (dx / (d || 1)) * v.spec.mass * 6 * k, y: v.spec.mass * 5 * k, z: (dz / (d || 1)) * v.spec.mass * 6 * k }, true); }
    for (const n of g.npcs) { const dx = n.x - x, dz = n.z - z, d = Math.hypot(dx, dz); if (d < R && !n.ghost && n.state !== 'dead') n.fling(g, 130 * (1 - d / R), (dx / (d || 1)) * 8, 5, (dz / (d || 1)) * 8, by === 'player' ? 'player' : null); }
    const p = g.player, d = Math.hypot(p.x - x, p.z - z); if (d < R && p.alive) p.hurt(95 * (1 - d / R), x, z); g.alarm(x, z, 80, by); if (by === 'player') { g.giant?.blast(x, y, z, R, 260); g.crime('explosion', 2.2, x, z); }
  }
}
