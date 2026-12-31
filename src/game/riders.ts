import { chance, seeded } from '../core/math';
import type { CharView } from '../render/characters';
import { carAt, doorsOf, fromCar, sideAt, type CarSpot, type Line, type Trip } from '../world/metro';
import { HALTS, RUN, WALL, EDGE, lift, localAt, spotAt, stairY, type Halt, type Side } from '../world/stations';
import { DOORS, FLOOR, SEATS } from '../world/stationMesh';
import { Npc } from './npc';

/** How far away people in a coach are still drawn, how many at once, how full a coach gets and how fast people walk. */
const FAR = 90, MOST = 34, FULL = 14, PACE = 1.6;
/** How near a station has to be for people to come and go there. */
const NEAR = 90;
/** Places to stand: in the aisle, clear of the middle of the doors. */
const STAND = [-5.6, -3.9, -2.4, -0.8, 0.8, 2.4, 3.9, 5.6];
/** A spot in a coach, and how high someone sits there, or 0 if they stand. */
interface Spot { x: number; z: number; h: number; seat: number }
/** Someone in a coach. `x` and `z` are where they are now, measured in the coach; `path` is what they still have to walk. */
export interface Rider extends Spot { who: Npc; place: Spot; path: [number, number][]; face: number }
/** A point at a station: `u` metres out from the track on their side, `w` metres along the stairs' direction. */
type Point = [number, number];
/** Someone on foot at a station, coming up to wait for a train or on their way out. */
export interface Walker { who: Npc; halt: Halt; side: Side; u: number; w: number; face: number; path: Point[]; out: boolean }

/** Stand them up, walking or still, or sit them down. */
function pose(who: Npc, seat: number, speed = 0) { const r = who.rig; r.stance = seat ? 'lounge' : 'move'; r.speed = speed; if (seat) r.seat = seat; }
function person() { return new Npc('ped', 0, 0); }
/** Walk along a path. Returns the way they are heading, or null once they have arrived. */
function walk(at: [number, number], path: [number, number][], step: number) {
  let way: [number, number] | null = null;
  while (path.length && step > 1e-6) { const du = path[0][0] - at[0], dw = path[0][1] - at[1], d = Math.hypot(du, dw); if (d > 1e-6) way = [du / d, dw / d]; if (d <= step) { at[0] = path[0][0]; at[1] = path[0][1]; path.shift(); step -= d; } else { at[0] += (du / d) * step; at[1] += (dw / d) * step; step = 0; } }
  return way;
}

/** The people who ride the trains: they climb the stairs, wait, get on, sit or stand, and get off again. */
export class Riders {
  private lists = new Map<string, Rider[]>(); private stopped = new Map<string, string>(); private drawn = 0; private wait = 0;
  walkers: Walker[] = [];
  constructor(private sit: number) {}
  /** Who is in a coach. Someone is on board already when it is first seen: they got on further up the line. */
  on(line: Line, k: number, c: number) {
    const key = `${line.id}:${k}:${c}`; let l = this.lists.get(key); if (l) return l;
    const list: Rider[] = []; this.lists.set(key, list);
    const seed = [...key].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 100000, 7);
    seeded(seed, () => { for (let n = 7 + Math.floor(chance() * 5); n > 0; n--) { const q = this.space(list); if (!q) break; const who = person(); pose(who, q.seat); for (let i = 0; i < 40; i++) who.rig.update(0.05); list.push({ ...q, who, place: q, path: [], face: q.h }); } });
    return list;
  }
  /** A free seat, or now and then a place to stand. */
  private space(list: Rider[]): Spot | null {
    const free = <T extends { x: number; z: number }>(a: T[]) => a.filter((q) => !list.some((r) => Math.hypot(r.place.x - q.x, r.place.z - q.z) < 0.5));
    const seats = free(SEATS.map((s) => ({ x: s.x, z: s.z, h: (-s.side * Math.PI) / 2, seat: this.sit }))), stands = free(STAND.map((z, i) => { const s = i % 2 ? 1 : -1; return { x: s * 0.35, z, h: (s * Math.PI) / 2, seat: 0 }; }));
    const from = stands.length && (chance() < 0.25 || !seats.length) ? stands : seats;
    return from.length ? from[Math.floor(chance() * from.length)] : null;
  }
  /** Which side of the station a train stops on. */
  private sideOf(h: Halt, trip: Trip) { return h.sides[sideAt(h.line, h.stop.s, trip.dir) > 0 ? 1 : 0]; }
  private local(h: Halt, s: Side, car: CarSpot, x: number, z: number): Point { const p = fromCar(car, x, z), q = localAt(h, p.x, p.z); return [q.u * s.k, q.v * s.g]; }
  /** Let time pass: people arrive from the street, and get on and off the trains that stand in a station. */
  update(dt: number, at: { x: number; z: number }, trips: { line: Line; k: number; trip: Trip }[]) {
    const near = (h: Halt, d = NEAR) => Math.hypot(h.x - at.x, h.z - at.z) < d;
    this.walkers = this.walkers.filter((w) => near(w.halt, NEAR + 30));
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 2.5;
      for (const h of HALTS) if (near(h)) for (const s of h.sides) {
        if (this.walkers.filter((w) => w.halt === h && w.side === s && !w.out).length >= 4 || chance() < 0.4) continue;
        const um = (s.u1 + s.u2) / 2, gate = s.gate, v = (chance() - 0.5) * 24;
        this.walkers.push({ who: person(), halt: h, side: s, u: um, w: s.b + RUN + 0.7, face: 0, out: false, path: [[um, s.b], [um, gate], [WALL + 1.25, gate], [WALL - 1.25, gate], [EDGE + 0.9 + chance() * 1.4, v * s.g]] });
      }
    }
    for (const { line, k, trip } of trips) {
      if (!trip.at || doorsOf(trip) < 0.6 || trip.left < 2.6) continue;
      const h = HALTS.find((q) => q.line === line && q.stop === trip.at); if (!h || !near(h)) continue;
      const s = this.sideOf(h, trip);
      for (const c of [-1, 0, 1]) {
        const car = carAt(line, trip, c), list = this.on(line, k, c), door = -Math.sign(sideAt(line, trip.s, trip.dir)), key = `${line.id}:${k}:${c}`;
        const world = fromCar(car, door * 1.7, 0), inward = Math.sign(localAt(h, world.x, world.z).u) === s.k ? door : -door;
        if (this.stopped.get(key) !== h.stop.name) { // just arrived: a few get off
          this.stopped.set(key, h.stop.name);
          for (let n = 1 + Math.floor(chance() * 3); n > 0 && list.length; n--) {
            const r = list.splice(Math.floor(chance() * list.length), 1)[0], z = DOORS.reduce((a, b) => (Math.abs(b - r.z) < Math.abs(a - r.z) ? b : a)), [u, w] = this.local(h, s, car, r.x, r.z), um = (s.u1 + s.u2) / 2;
            this.walkers.push({ who: r.who, halt: h, side: s, u, w, face: 0, out: true, path: [this.local(h, s, car, 0, r.z), this.local(h, s, car, 0, z), this.local(h, s, car, inward * 1.8, z), [WALL - 1.25, s.gate], [WALL + 1.25, s.gate], [um, s.gate], [um, s.b], [um, s.b + RUN + 0.7]] });
          }
        }
        // those who wait at this coach's doors walk up to them and step in
        for (const w of this.walkers) {
          if (w.out || w.halt !== h || w.side !== s || list.length >= FULL) continue;
          if (w.path.length > 1 || w.w > s.b || w.u > WALL) continue;
          let best = 0, bd = 6; for (const z of DOORS) { const [u, v] = this.local(h, s, car, inward * 1.7, z), d = Math.hypot(u - w.u, v - w.w); if (d < bd) { bd = d; best = z; } }
          if (bd === 6) continue;
          const goal = this.local(h, s, car, inward * 1.5, best);
          if (Math.hypot(goal[0] - w.u, goal[1] - w.w) > 0.15) { w.path = [goal]; continue; }
          const q = this.space(list); if (!q) continue;
          list.push({ who: w.who, place: q, x: inward * 1.5, z: best, h: q.h, seat: q.seat, face: 0, path: [[0, best], [0, q.z], [q.x, q.z]] }); this.walkers.splice(this.walkers.indexOf(w), 1); break;
        }
      }
    }
    for (const w of [...this.walkers]) {
      const p: [number, number] = [w.u, w.w], way = walk(p, w.path, PACE * dt); [w.u, w.w] = p;
      const h = w.halt, s = w.side;
      if (way) w.face = Math.atan2(-h.dz * way[0] * s.k + h.dx * way[1] * s.g, h.dx * way[0] * s.k + h.dz * way[1] * s.g);
      else { const q = spotAt(h, 0, w.w * s.g), o = spotAt(h, w.u * s.k, w.w * s.g); w.face = Math.atan2(q.x - o.x, q.z - o.z); }
      pose(w.who, 0, way ? PACE : 0);
      if (w.out && !w.path.length) this.walkers.splice(this.walkers.indexOf(w), 1);
    }
  }
  begin() { this.drawn = 0; }
  draw(line: Line, k: number, c: number, trip: Trip, eye: { x: number; z: number }, dt: number, add: (v: CharView) => void) {
    const car = carAt(line, trip, c); if (Math.hypot(car.x - eye.x, car.z - eye.z) > FAR) return;
    for (const r of this.on(line, k, c)) {
      const p: [number, number] = [r.x, r.z], way = walk(p, r.path, PACE * dt); [r.x, r.z] = p;
      if (r.path.length) { if (way) r.face = Math.atan2(way[0], way[1]); pose(r.who, 0, PACE); } else { r.face = r.place.h; pose(r.who, r.place.seat); }
      if (this.drawn >= MOST) continue; this.drawn++; r.who.rig.update(dt); const q = fromCar(car, r.x, r.z);
      // a sitting body is placed by its hips, a standing one by its feet
      add({ x: q.x, y: car.y + FLOOR + (r.path.length ? 0 : r.place.seat), z: q.z, heading: car.yaw + r.face, rig: r.who.rig, look: r.who.look });
    }
  }
  /** The people on the stairs, in the halls and on the platforms. */
  drawWalkers(eye: { x: number; z: number }, dt: number, add: (v: CharView) => void) {
    let n = 0;
    for (const w of this.walkers) {
      const h = w.halt, s = w.side, p = spotAt(h, w.u * s.k, w.w * s.g); if (n >= MOST || Math.hypot(p.x - eye.x, p.z - eye.z) > FAR) continue; n++;
      w.who.rig.update(dt); add({ x: p.x, y: w.w > s.b ? stairY(h, s, w.w) : lift(h), z: p.z, heading: w.face, rig: w.who.rig, look: w.who.look });
    }
  }
}
