import { PETS, type Pet } from '../../server/pets.mjs';
import type { Mood, PetRig } from '../render/petRig';

/** Where the owner of a pet is. `place` changes with every door they go through, and `away` while no animal could keep up: in a car, in the air, in the water. */
export interface Lead { x: number; y: number; z: number; heading: number; place: string; away: boolean }
export interface World { /** The height of the floor under a point, seen from `y`. */ ground(x: number, z: number, y: number): number; /** Whether nothing stands between two points. */ open(ax: number, az: number, bx: number, bz: number, y: number): boolean }
interface P2 { x: number; z: number }
/** How long each kind is, from nose to tail, in metres. */
export const SIZE: Record<string, number> = { aspin: 0.85, puspin: 0.5, rabbit: 0.35, manok: 0.42, shihtzu: 0.48, persian: 0.5, husky: 1, carabao: 1.55 };
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** One animal somewhere in the city. */
export class Critter {
  x = 0; y = 0; z = 0; h = 0; v = 0; /** How fast it turns. */ turn = 0; mood: Mood = 'stand'; /** From 0, not there, to 1. */ size = 0; /** What it looks at. */ eye: { x: number; y: number; z: number } | null = null; glad = 0; talk = 0; graze = 0; rig: PetRig | null = null; readonly long: number; readonly run: number;
  constructor(public pet: Pick<Pet, 'id' | 'kind' | 'coat' | 'name'>) { this.long = SIZE[pet.kind] || 0.6; this.run = PETS[pet.kind].run; }
  /** Walk along these points at a speed, and turn that way. Points it has reached are taken off. */
  protected along(dt: number, way: P2[], want: number) {
    this.v = toward(this.v, want, (want > this.v ? 9 : 14) * dt); let step = this.v * dt; const fx = this.x, fz = this.z; while (step > 0 && way.length) { const q = way[0], d = Math.hypot(q.x - this.x, q.z - this.z); if (d <= step) { this.x = q.x; this.z = q.z; step -= d; way.shift(); } else { this.x += ((q.x - this.x) / d) * step; this.z += ((q.z - this.z) / d) * step; step = 0; } }
    const mx = this.x - fx, mz = this.z - fz; this.face(dt, mx * mx + mz * mz > 1e-8 ? Math.atan2(mx, mz) : this.h, 7 + this.v);
  }
  protected face(dt: number, to: number, fast: number) { const by = wrap(to - this.h), s = Math.sign(by) * Math.min(Math.abs(by) * (1 - Math.exp(-10 * dt)), fast * dt); this.h = wrap(this.h + s); this.turn = dt > 0 ? s / dt : 0; }
  /** Hand everything to the bones. */
  pose(dt: number) {
    const r = this.rig; this.glad = Math.max(0, this.glad - dt * 0.4); if (!r) return; r.speed = this.v; r.turn = this.turn; r.mood = this.mood; r.glad = Math.min(1, this.glad); r.graze = this.graze; if (this.talk > 0) { r.talk = this.talk; this.talk = 0; }
    const e = this.eye; if (e) { const dx = e.x - this.x, dz = e.z - this.z, a = wrap(Math.atan2(dx, dz) - this.h), d = Math.hypot(dx, dz); r.look = Math.abs(a) < 2.2 && d < 7 ? a : 0; r.up = d < 7 ? Math.atan2(e.y - this.y - this.long * 0.6, Math.max(0.5, d)) : 0; } else { r.look = 0; r.up = 0; } r.update(dt);
  }
}
/** Seconds of standing around until it sits down, and until it lies down. */
const SITS = 3, LIES = 24, CRUMB = 0.4;
/** A pet that goes along with someone. It walks where they walked, so it never cuts through a wall. */
export class Follower extends Critter {
  place = ''; private trail: P2[] = []; private idle = 0; private moving = false; private was: Lead | null = null; /** How far behind it stays. */ readonly keep: number;
  constructor(pet: Critter['pet']) { super(pet); this.keep = 0.95 + this.long * 0.62; }
  /** Turn up next to its owner, where there is room. */
  appear(l: Lead, w: World) {
    const d = this.keep * 0.85; let at: P2 = l; for (const a of [2.5, -2.5, Math.PI, 1.6, -1.6, 0.8, -0.8, 0]) { const x = l.x + Math.sin(l.heading + a) * d, z = l.z + Math.cos(l.heading + a) * d; if (w.open(l.x, l.z, x, z, l.y) && Math.abs(w.ground(x, z, l.y) - l.y) < 0.6) { at = { x, z }; break; } }
    this.x = at.x; this.z = at.z; this.y = w.ground(at.x, at.z, l.y); this.h = l.heading; this.v = 0; this.size = 0; this.trail = []; this.moving = false; this.idle = 0; this.mood = 'stand'; this.place = l.place;
  }
  update(dt: number, l: Lead, w: World) {
    const was = this.was; this.was = { ...l }; if (l.away) { this.size = Math.max(0, this.size - dt * 4); this.v = 0; if (!this.size) this.trail = []; return; } if (!this.size || l.place !== this.place || (was && Math.hypot(was.x - l.x, was.z - l.z) > 6)) this.appear(l, w); this.size = Math.min(1, this.size + dt * 3.5);
    const T = this.trail, end = T.at(-1) || this, step = was && dt > 0 ? Math.min(12, Math.hypot(l.x - was.x, l.z - was.z) / dt) : 0; if (Math.hypot(l.x - end.x, l.z - end.z) > CRUMB) T.push({ x: l.x, z: l.z }); let left = 0, a: P2 = this; for (const q of T) { left += Math.hypot(q.x - a.x, q.z - a.z); a = q; } left += Math.hypot(l.x - a.x, l.z - a.z); const straight = Math.hypot(l.x - this.x, l.z - this.z);
    if (this.glad > 0.3 && straight < 4) { /* somebody pets it, and it holds still for that */ this.v = 0; this.idle = Math.min(this.idle, SITS); this.moving = false; this.trail = [{ x: l.x, z: l.z }]; return; }
    if (straight < this.keep * 1.25 && T.length > 2 && w.open(this.x, this.z, l.x, l.z, this.y)) { T.splice(0, T.length - 1); left = straight; } /* they came back this way: no need to walk the whole round */ if (left > 26 || Math.abs(l.y - this.y) > 3.2) { this.appear(l, w); return; }
    const over = left - this.keep; if (this.moving ? over < 0.06 : over > 0.55) this.moving = !this.moving; const most = Math.max(this.run, Math.min(9.5, step * 1.08)), want = this.moving ? Math.min(most, Math.max(0.5, over * 2.4 + step * 0.55)) : 0;
    if (this.moving) { const stop = over; this.along(dt, T, Math.min(want, stop / Math.max(dt, 1e-3))); this.idle = 0; this.mood = 'stand'; } else {
      this.v = 0; this.idle += dt; const near = this.long * 0.3 + 0.42; if (straight < near && step > 0.2) { /* somebody walks into it: a step aside */ const k = Math.max(straight, 0.05), x = this.x + ((this.x - l.x) / k) * dt * 1.6, z = this.z + ((this.z - l.z) / k) * dt * 1.6; if (w.open(this.x, this.z, x + ((this.x - l.x) / k) * 0.25, z + ((this.z - l.z) / k) * 0.25, this.y)) { this.x = x; this.z = z; } this.idle = 0; }
      const to = Math.atan2(l.x - this.x, l.z - this.z); this.face(dt, this.idle < SITS && Math.abs(wrap(to - this.h)) > 0.9 ? to : this.h, 3.2); this.mood = this.idle > LIES ? 'lie' : this.idle > SITS ? 'sit' : 'stand';
    }
    const y = w.ground(this.x, this.z, this.y); this.y = Math.abs(y - this.y) > 0.9 ? y : this.y + (y - this.y) * (1 - Math.exp(-16 * dt)); this.eye = { x: l.x, y: l.y + 1.5, z: l.z };
  }
}

/** What the floor of a room looks like to an animal. */
export interface Floor { x: number; z: number; door: P2; fits(x: number, z: number): boolean; solids: { x: number; z: number; w: number; d: number; h: number; rot: number }[] }
const CELL = 0.2, chance = (s: string, n: number) => { let h = 2166136261 ^ Math.imul(n, 0x9e3779b1); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
/** How long a pet stays with one thing, in seconds. */
const SLOT = 34;
class Guest extends Critter { way: P2[] = []; slot = NaN; stay: Mood = 'stand'; turnTo = 0; grid!: Grid; walk(dt: number, pace: number) { if (this.glad > 0.3) this.v = 0; else if (this.way.length) { let left = 0, a: P2 = this; for (const q of this.way) { left += Math.hypot(q.x - a.x, q.z - a.z); a = q; } this.mood = 'stand'; this.along(dt, this.way, Math.min(pace, Math.max(0.25, left * 2.2))); } else { this.v = 0; this.face(dt, this.turnTo, 2.4); this.mood = Math.abs(wrap(this.turnTo - this.h)) > 0.25 ? 'stand' : this.stay; } } }
/** Where something `wide` can stand and walk in a room, on squares counted from the door. */
class Grid {
  list: number[] = []; private cells = new Set<number>();
  constructor(private R: Floor, private wide: number) {
    const start = 500500, todo = [start]; if (!this.free(R.door.x, R.door.z)) { let best = 1e9; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const q = this.at(start + i * 1000 + j), d = i * i + j * j; if (d < best && this.free(q.x, q.z)) { best = d; todo[0] = start + i * 1000 + j; } } if (best > 1e8) return; } this.cells.add(todo[0]);
    for (let n = 0; n < todo.length; n++) { this.list.push(todo[n]); for (const s of [1000, -1000, 1, -1]) { const k = todo[n] + s; if (this.cells.has(k)) continue; const q = this.at(k); if (!this.free(q.x, q.z)) continue; this.cells.add(k); todo.push(k); } } this.list.sort((a, b) => a - b);
  }
  at(k: number): P2 { return { x: this.R.door.x + (Math.floor(k / 1000) - 500) * CELL, z: this.R.door.z + ((k % 1000) - 500) * CELL }; }
  key(x: number, z: number) { return (Math.round((x - this.R.door.x) / CELL) + 500) * 1000 + Math.round((z - this.R.door.z) / CELL) + 500; }
  free(x: number, z: number, r = this.wide) { if (![[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => this.R.fits(x + a, z + b))) return false; for (const s of this.R.solids) { if (s.h < 0.12) continue; const c = Math.cos(s.rot), n = Math.sin(s.rot), dx = x - s.x, dz = z - s.z; if (Math.abs(dx * c - dz * n) < s.w / 2 + r && Math.abs(dx * n + dz * c) < s.d / 2 + r) return false; } return true; }
  /** The square closest to a point that can be stood on. */
  near(x: number, z: number) { const k = this.key(x, z); if (this.cells.has(k)) return k; let best = this.list[0], bd = 1e9; for (const q of this.list) { const a = this.at(q), d = (a.x - x) ** 2 + (a.z - z) ** 2; if (d < bd) { bd = d; best = q; } } return best; }
  /** The shortest way over the floor, without the corners that are not needed. */
  path(from: number, to: number): P2[] {
    const back = new Map<number, number>([[from, from]]), todo = [from]; for (let n = 0; n < todo.length && !back.has(to); n++) for (const s of [1000, -1000, 1, -1]) { const k = todo[n] + s; if (this.cells.has(k) && !back.has(k)) { back.set(k, todo[n]); todo.push(k); } } if (!back.has(to)) return [];
    const l: number[] = [to]; while (l[0] !== from) l.unshift(back.get(l[0])!); const out: P2[] = []; let a = 0; while (a < l.length - 1) { let b = l.length - 1; while (b > a + 1 && !this.clear(this.at(l[a]), this.at(l[b]))) b--; out.push(this.at(l[b])); a = b; } return out;
  }
  private clear(a: P2, b: P2) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.08); for (let i = 1; i < n; i++) if (!this.free(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false; return true; }
}
/** The pets in a room. What they do follows from the time, so everybody in the room sees the same. */
export class Den {
  readonly pets: Guest[]; private now = 0;
  constructor(private R: Floor, pets: Critter['pet'][]) { this.pets = pets.map((p) => new Guest(p)); this.survey(); }
  private survey() { const made = new Map<number, Grid>(), grid = (r: number) => made.get(r) || (made.set(r, new Grid(this.R, r)), made.get(r)!); for (const p of this.pets) { const r = Math.max(0.12, Math.round(p.long * 20) / 100), big = grid(r); p.grid = big.list.length > 24 ? big : grid(0.12); } }
  /** The furniture was moved. */
  arrange() { this.survey(); for (const p of this.pets) { p.slot = NaN; p.way = []; } this.update(0, this.now); }
  /** One comes in from here, and walks to where it would be by now. */
  enter(id: string, at: P2) { const p = this.pets.find((q) => q.pet.id === id); if (!p || !p.grid.list.length) return; const to = p.way.at(-1) || { x: p.x, z: p.z }; p.x = at.x; p.z = at.z; p.way = p.grid.path(p.grid.near(at.x, at.z), p.grid.near(to.x, to.z)); }
  private turnOf(p: Guest, time: number) { return time / SLOT + chance(p.pet.id, -1); }
  private spot(p: Guest, slot: number, n = 0) { return p.grid.list[Math.floor(chance(p.pet.id, slot + n * 1e6) * p.grid.list.length)]; }
  /** Out of a few places the one furthest from where the others are. */
  private choose(p: Guest, slot: number) { const start = (slot - chance(p.pet.id, -1)) * SLOT, others = this.pets.filter((q) => q !== p && q.grid.list.length).map((q) => ({ ...q.grid.at(this.spot(q, Math.floor(this.turnOf(q, start)))), r: (q.long + p.long) / 2 })); let best = this.spot(p, slot), most = -9; for (let n = 0; n < 5; n++) { const k = this.spot(p, slot, n), a = p.grid.at(k), room = Math.min(1, ...others.map((o) => Math.hypot(o.x - a.x, o.z - a.z) - o.r)); if (room > most + 1e-9) { most = room; best = k; } } return best; }
  /** The way it lies or sits: with room for its nose and its tail. */
  private aim(p: Guest, slot: number, at: P2) { const h0 = chance(p.pet.id, slot + 7000) * 6.28 - 3.14; let best = h0, most = -1; for (let i = 0; i < 8; i++) { const h = h0 + (i * Math.PI) / 4, n = [0.55, 0.35, -0.3, -0.5].filter((d) => p.grid.free(at.x + Math.sin(h) * d * p.long, at.z + Math.cos(h) * d * p.long, 0.04)).length; if (n > most) { most = n; best = h; } } return wrap(best); }
  /** `time` is the clock of the city, in seconds. */
  update(dt: number, time: number) {
    this.now = time; for (const p of this.pets) {
      if (!p.grid.list.length) continue; const id = p.pet.id, t = this.turnOf(p, time), slot = Math.floor(t); if (slot !== p.slot) {
        const next = slot === p.slot + 1, to = this.choose(p, slot), goal = p.grid.at(to); if (!next) { const q = (t - slot) * SLOT < 6 ? p.grid.at(this.choose(p, slot - 1)) : goal; p.x = q.x; p.z = q.z; p.v = 0; p.size = 1; } p.slot = slot; p.way = p.grid.path(p.grid.near(p.x, p.z), to); p.turnTo = this.aim(p, slot, goal); if (!next) p.h = p.turnTo; const m = chance(id, slot + 9000); p.stay = m < 0.3 ? 'sleep' : m < 0.55 ? 'lie' : m < 0.8 ? 'sit' : 'stand'; }
      p.walk(dt, 0.55 + p.long * 0.5);
    }
  }
}
