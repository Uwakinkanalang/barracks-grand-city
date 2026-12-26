import * as THREE from 'three';
import { dampAngle, damp, smooth, wrapAngle } from '../core/math';
import { BIKE, spot, timing, type Act, type Perch, type Place } from '../render/boarding';
import type { CharView, Look, Rig } from '../render/characters';
import { astride, benchesOf, rigOf, seatOf, specOf, type VehicleSpec } from '../render/vehicles';
import { groundHeight } from '../world/citymap';
import { SEATS } from '../../server/rides.mjs';
import type { Game } from './game';
import { seatedIn } from './seating';
import { CUSHION } from './seats';
import type { Vehicle } from './vehicle';

/**
 * Riding along with another player: which seats there are, how someone gets into and out of one, and how they sit in it.
 * Everything is told in the vehicle's own frame: x to its left, z ahead.
 */
export interface Seat { n: number; /** Beside the driver, behind them, on a bench along the side or on the back of a bike. */ kind: 'front' | 'back' | 'bench' | 'pillion'; /** Hips of whoever sits there. */ x: number; y: number; z: number; /** Which way they face. */ h: number; floor: number; /** Has a door that opens. */ door: boolean }
/** How far back the hips are on the rear bench, and the room above it. */
const BACK: Record<string, [number, number]> = { marlowe: [-0.9, 0.82], taxi: [-0.9, 0.82], cruiser: [-0.9, 0.82], pip: [-1.05, 0.83], brawler: [-1.28, 0.7], ridgeback: [-1.01, 0.96] };
/** A passenger may get in or out up to this speed, in metres per second. */
export const SLOW = 4;
/** How fast people shuffle to a seat without a door. */
const PACE = 2.3;
export function seatFor(id: string, n: number): Seat | null {
  if (!(n >= 1 && n <= (SEATS[id] || 0))) return null; const w = seatOf(id), B = benchesOf(id), off = specOf(id).off || 0, floor = rigOf(id)?.floor || 0, bench = (i: number): Seat => ({ n, kind: 'bench', x: B[i].x, y: B[i].y + CUSHION, z: B[i].z, h: B[i].h, floor: B[i].floor, door: false });
  if (!w) return B.length && n === 1 ? bench(0) : { n, kind: 'pillion', x: off, y: 0.88, z: -0.52, h: 0, floor: 0, door: false }; if (n === 1) return { n, kind: 'front', x: -w[0], y: w[1], z: w[2], h: 0, floor, door: true }; if (B.length) return B[n - 2] ? bench(n - 2) : null; const b = BACK[id]; return b ? { n, kind: 'back', x: n === 2 ? -w[0] : w[0], y: w[1], z: b[0], h: 0, floor, door: false } : null;
}
/** Where to stand before getting into that seat, and which way to face. */
export function doorOf(s: VehicleSpec, q: Seat): { x: number; z: number; yaw: number } {
  const m = Math.sign(q.x) || 1; if (q.kind === 'front') return spot(rigOf(s.id), -1); if (q.kind === 'pillion') return { x: q.x + 0.52, z: q.z + 0.02, yaw: -0.5 }; if (q.kind === 'back') return { x: m * (s.wid / 2 + 0.42), z: q.z + 0.15, yaw: -1.35 * m }; return benchesOf(s.id).length > 2 ? { x: q.x * 0.3, z: -s.len / 2 - 0.6, yaw: 0 } : { x: -s.wid / 2 - 0.5, z: q.z + 0.1, yaw: 1.4 };
}
type Leg = [number, number, number];
/** Someone in a passenger seat, or on their way into or out of it. */
export class Guest {
  readonly seat: Seat; /** What they are doing besides sitting. `step` and `down` are for seats without a door. */ act: Act | 'step' | 'down' | null = null; /** Back on the street. */ gone = false; /** Where the body is: hips and direction in the vehicle's frame. */ place: Place; /** Called as the door opens and falls shut. */ onDoor: ((shut: boolean) => void) | null = null; /** More than 1 when they are in a hurry. */ haste = 1;
  private t = 0; private off = { x: 0, z: 0, yaw: 0 }; private perch: Perch | null = null; private way: Leg[] = []; private feet: Leg; private yaw: number; private raise: number; private sat = true;
  constructor(readonly v: Vehicle, readonly n: number) {
    const s = (this.seat = seatFor(v.spec.id, n)!); this.feet = [s.x, s.floor, s.z]; this.yaw = s.h; this.raise = s.y - s.floor; this.place = { x: s.x, y: s.y, z: s.z, yaw: s.h, door: 0, level: 1, fit: 1 };
    if (s.kind !== 'bench') { const car = s.kind === 'pillion' ? null : rigOf(v.spec.id), w = seatOf(v.spec.id); this.perch = { car, seat: car ? [s.kind === 'front' ? -s.x : s.x, s.y, s.z] : [0, s.y, s.z], act: null, t: 0, side: s.kind === 'pillion' ? 1 : -1, steer: 0, gas: 0, brake: 0, rest: 0, floor: this.ground, size: 1, fit: 1, off: this.off, shift: car ? 0 : s.x, guest: s.kind }; this.room = s.kind === 'back' ? BACK[v.spec.id][1] : w ? w[3] - w[1] : 9; }
  }
  private room = 9;
  /** Height of the ground beside the vehicle, compared with the vehicle. */
  private ground = (x: number, z: number) => { const w = this.v.point(x + (this.seat.kind === 'pillion' ? this.seat.x : 0), 0, z); return Math.max(-0.4, Math.min(0.4, groundHeight(w.x, w.z, w.y + 0.6) - w.y)); };
  /** Get in, starting this far off the usual spot at the door. */
  enter(off: { x: number; z: number; yaw: number }) {
    const s = this.seat, d = doorOf(this.v.spec, s), m = s.kind === 'front' ? -1 : 1; this.t = 0; this.gone = false; this.off = { x: off.x * m, z: off.z, yaw: off.yaw * m }; this.yaw = d.yaw + off.yaw; this.feet = [d.x + off.x, this.ground(d.x, d.z), d.z + off.z]; Object.assign(this.place, { x: this.feet[0], z: this.feet[2], y: this.feet[1] + 0.92, yaw: this.yaw, level: 0, door: 0 });
    if (s.kind === 'front') this.act = 'in'; else if (s.kind === 'pillion') this.act = 'mount'; else { this.act = 'step'; this.raise = 0; this.sat = false; this.way = this.route([...this.feet]); }
  }
  /** Get out. False when that takes no time at all. */
  leave() {
    if (this.act === 'out' || this.act === 'off' || this.act === 'down') return true; const s = this.seat, early = this.act === 'in' ? this.t < 0.9 : this.act === 'mount' && this.t < 0.4; if (early) { this.act = null; this.gone = true; return false; } this.off = { x: 0, z: 0, yaw: 0 };
    if (s.kind === 'front') { this.act = 'out'; this.t = 0; } else if (s.kind === 'pillion') { this.act = 'off'; this.t = 0; } else { const d = doorOf(this.v.spec, s), was = this.act === 'step' ? this.t : 1e9; this.way = this.route([d.x, this.ground(d.x, d.z), d.z]); this.act = 'down'; this.t = Math.min(was, this.length); } return true;
  }
  /** The way from the street to a seat without a door. */
  private route(from: Leg): Leg[] { const s = this.seat, to: Leg = [s.x, s.floor, s.z], L = this.v.spec.len / 2; if (s.kind === 'back') { const m = Math.sign(s.x); return [from, [m * (this.v.spec.wid / 2 + 0.16), from[1], s.z + 0.08], to]; } return benchesOf(this.v.spec.id).length > 2 ? [from, [s.x * 0.2, s.floor, -L + 0.3], [s.x * 0.25, s.floor, s.z], to] : [from, to]; }
  private get length() { let l = 0; for (let i = 1; i < this.way.length; i++) l += this.span(i); return l; }
  private span(i: number) { const [a, b] = [this.way[i - 1], this.way[i]]; return Math.hypot(b[0] - a[0], b[2] - a[2]); }
  /** Decide how they are posed. Comes before the rig works out its joints. */
  update(dt: number, rig: Rig, size: number) {
    if (this.gone) return; const s = this.seat, v = this.v, p = this.perch; rig.crouch = false; rig.speed = 0; rig.strafe = false; rig.aim = 0; rig.held = 0;
    if (this.act === 'step' || this.act === 'down') this.walk(dt, rig); else if (this.act) { const was = this.t, A = timing(this.act, p!.car, p!.seat), at = (q: number) => was < q && this.t >= q; this.t += dt * 1.18 * this.haste; if (p!.car) { if (at(this.act === 'out' ? 0.22 : 0.28)) this.onDoor?.(false); if (at(A.shut)) this.onDoor?.(true); } if (this.t >= A.dur) { this.gone = this.act === 'out' || this.act === 'off'; this.act = null; if (this.gone) return; } }
    if (s.kind === 'bench') { if (!this.act) { this.feet = [s.x, s.floor, s.z]; this.yaw = this.sat ? s.h : dampAngle(this.yaw, s.h, 12, dt); this.sit(rig, dt); } rig.perch = null; return; }
    if (this.act === 'step' || this.act === 'down') { if (rig.stance === 'move') { rig.perch = null; return; } } p!.act = this.act === 'step' || this.act === 'down' ? null : this.act; p!.t = this.t; p!.off = this.off; p!.brake = v.brake; p!.size = size; p!.fit = p!.car ? Math.min(1, this.room / (0.86 * size)) : 1; rig.perch = p; rig.stance = p!.act ? 'board' : p!.car ? 'sit' : 'ride';
  }
  private sit(rig: Rig, dt: number) { const s = this.seat; rig.stance = 'lounge'; rig.seat = s.y - s.floor; this.raise = this.sat ? rig.seat : damp(this.raise, rig.seat, 7, dt); if (Math.abs(this.raise - rig.seat) < 0.004) this.sat = true; rig.under = [-this.raise, -this.raise]; }
  /** Along the aisle, or through a door that does not open, one stretch at a time. */
  private walk(dt: number, rig: Rig) {
    const inward = this.act === 'step', L = this.length, back = this.seat.kind === 'back'; this.t = Math.max(0, Math.min(L, this.t + dt * PACE * this.haste * (inward ? 1 : -1))); let i = 1, d = this.t; while (i < this.way.length - 1 && d > this.span(i)) d -= this.span(i++); const a = this.way[i - 1], b = this.way[i], l = this.span(i) || 1, k = Math.min(1, d / l), last = i === this.way.length - 1; this.feet = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * (j === 1 ? smooth(0, 0.6, k) : k)) as Leg; const f = Math.atan2(b[0] - a[0], b[2] - a[2]) + (inward ? 0 : Math.PI);
    if (last && back) { const u = smooth(0, 1, k); rig.stance = 'sit'; this.yaw = wrapAngle(doorOf(this.v.spec, this.seat).yaw) * (1 - u); this.mix = u; } else if (last && k > (inward ? 0.35 : 0.2)) { this.yaw = dampAngle(this.yaw, this.seat.h, 11, dt); this.sat = false; this.sit(rig, dt); } else { this.yaw = dampAngle(this.yaw, back ? doorOf(this.v.spec, this.seat).yaw : f, 11, dt); this.raise = damp(this.raise, 0, 9, dt); this.sat = false; rig.stance = 'move'; rig.crouch = this.feet[1] > 0.3 || back; rig.speed = PACE; rig.under = [0, 0]; }
    if (inward && this.t >= L) { this.act = null; this.mix = 1; } else if (!inward && this.t <= 0) { this.act = null; this.gone = true; }
  }
  /** How far into a back seat they have come. */ private mix = 1;
  /** Take over what the rig worked out: where the body is, and how far the door is open. */
  after(rig: Rig) {
    if (this.gone) return; const s = this.seat, stepping = this.act === 'step' || this.act === 'down'; if (s.kind === 'bench' || (stepping && rig.stance === 'move')) { const up = this.feet[1] / Math.max(0.1, s.floor); Object.assign(this.place, { x: this.feet[0], y: this.feet[1] + (rig.stance === 'lounge' ? this.raise : 0.92), z: this.feet[2], yaw: this.yaw, door: 0, level: s.kind === 'bench' ? smooth(0.2, 1, up) : 0, fit: 1 }); rig.place = this.place; return; }
    this.place = rig.place; if (stepping) { const u = this.mix, d = this.way[this.way.length - 2], o = this.place; o.x = d[0] + (s.x - d[0]) * u; o.y = d[1] + 0.9 + (s.y - d[1] - 0.9) * u; o.z = d[2] + (s.z - d[2]) * u; o.yaw = this.yaw; o.level = u; } if (this.act === 'in' || this.act === 'out') { this.v.doors[1] = this.place.door; this.v.held[1] = true; } else if (s.door && this.v.doors[1] < 0.02 && !this.v.held[1]) this.v.doors[1] = 0;
  }
  /** As they are drawn. */
  view(rig: Rig, look: Look): CharView { const c = seatedIn(this.v, rig, look, this.place); if (rig.stance === 'lounge' || rig.stance === 'move') { const q = this.v.point(this.feet[0], this.feet[1] + this.raise, this.feet[2]); c.x = q.x; c.y = q.y; c.z = q.z; } return c; }
}

/** Everyone who rides along with somebody, as this player sees it. */
export class Lifts {
  private all = new Map<string, Guest>(); /** Who was on foot a moment ago, so getting in can be told from having been there all along. */ private afoot = new Set<string>();
  constructor(private g: Game) {}
  /** The vehicle a player drives. */
  carOf(id: string): Vehicle | null { const g = this.g, p = g.player; return id === g.net.me ? (p.guest ? null : p.vehicle || p.aboard) : g.net.remotes.get(id)?.car || null; }
  of(id: string) { return this.all.get(id); }
  has(id: string) { return this.all.has(id); }
  /** Who rides with this driver, and in which seat. */
  with(driver: string) { const g = this.g, l: { id: string; n: number }[] = [], see = (id: string, tie: string) => { if (tie.startsWith(`seat:${driver}:`)) l.push({ id, n: Number(tie.split(':')[2]) }); }; for (const r of g.net.remotes.values()) see(r.id, r.tie); see(g.net.me, g.company.tie); return l; }
  /** The first free seat beside this driver, or 0. The city has the last word. */
  free(driver: string) { const v = this.carOf(driver), n = v ? SEATS[v.spec.id] || 0 : 0, taken = new Set(this.with(driver).map((q) => q.n)); for (let i = 1; i <= n; i++) if (!taken.has(i)) return i; return 0; }
  /** A seat the player could take in this vehicle right now. */
  offer(v: Vehicle) { return v.remote && v.driver !== 'none' && !v.dead && Math.abs(v.speed) <= SLOW && this.carOf(v.remote) === v ? this.free(v.remote) : 0; }
  /** Doors are heard by whoever is near. */
  hear(G: Guest) { G.onDoor = (shut) => this.g.audio.carDoor(shut, G.v.x, G.v.z); }
  /** After everyone has moved: put the others where their seat is. */
  update(dt: number) {
    const g = this.g, N = g.net; for (const id of [...this.all.keys()]) if (!N.remotes.has(id)) this.all.delete(id);
    for (const r of N.remotes.values()) {
      const [, of, k] = r.tie.startsWith('seat:') ? r.tie.split(':') : ['', '', ''], n = Number(k); let G = this.all.get(r.id); if (G && (r.car || !g.vehicles.includes(G.v))) { this.drop(r.id, r.rig); G = undefined; }
      if (of && !r.car) { const v = this.carOf(of); if (v && (!G || G.v !== v || G.n !== n) && seatFor(v.spec.id, n)) { const was = !G && this.afoot.has(r.id); G = new Guest(v, n); this.hear(G); this.all.set(r.id, G); const o = astray(v, G.seat, r.x, r.z, r.heading); if (was && Math.hypot(o.x, o.z) < 1.8) G.enter(o); else r.rig.snap = true; } }
      else if (G && G.act !== 'out' && G.act !== 'off' && G.act !== 'down' && (Math.abs(G.v.speed) > SLOW || !G.leave())) { this.drop(r.id, r.rig); G = undefined; }
      if (r.tie || r.car) this.afoot.delete(r.id); else this.afoot.add(r.id); if (!G) continue;
      G.update(dt, r.rig, r.look.scale); if (!G.gone) { r.rig.update(dt); G.after(r.rig); } if (G.gone) { this.drop(r.id, r.rig); continue; } const c = G.view(r.rig, r.look); r.x = c.x; r.z = c.z; r.y = G.v.pos.y; r.heading = c.heading;
    }
  }
  private drop(id: string, r: Rig) { this.all.delete(id); r.perch = null; r.snap = false; r.y = -0.03; }
  /** Add everyone who can be seen: through the windows from close by, on a bike or a bench from further off. */
  draw(seen: (x: number, z: number, r: number, m: number) => boolean, close: (v: Vehicle) => boolean, add: (c: CharView) => void) {
    const g = this.g, open = (G: Guest) => !!G.act || G.seat.kind === 'pillion' || G.seat.kind === 'bench', show = (G: Guest) => seen(G.v.pos.x, G.v.pos.z, 4, open(G) ? 90 : 60) && (open(G) || close(G.v)); for (const [id, G] of this.all) { const r = g.net.remotes.get(id); if (r && show(G)) add(G.view(r.rig, r.look)); } const p = g.player; if (p.guest && p.vehicle && show(p.guest)) add(g.me());
  }
}
/** How far someone is from the spot where getting into a seat begins, in the vehicle's frame. */
export function astray(v: Vehicle, q: Seat, x: number, z: number, heading: number) { const d = doorOf(v.spec, q), s = Math.sin(v.heading), c = Math.cos(v.heading), dx = x - v.x, dz = z - v.z; return { x: dx * c - dz * s - d.x, z: dx * s + dz * c - d.z, yaw: wrapAngle(heading - v.heading - d.yaw) }; }
/** Room above a car for the names of the people in it, so they do not cover each other. */
export const tagOver = (v: Vehicle, n: number) => v.pos.y + (astride(v.spec) ? 1.95 : v.spec.ht + 0.3) + n * 0.3;
