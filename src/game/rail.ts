import { clamp, damp, dampAngle, money, wrapAngle } from '../core/math';
import { cityTime } from '../core/forecast';
import { profile, saveGame } from '../core/store';
import { CAR, LINES, carAt, doorsOf, dueIn, fromCar, sideAt, toCar, tripOf, type CarSpot, type Line, type Trip } from '../world/metro';
import { HALTS, RUN, WALL, lift, localAt, spotAt, type Halt, type Side } from '../world/stations';
import { DOOR, DOORS, FLOOR, LONG, SEATS } from '../world/stationMesh';
import { spend } from './economy';
import type { Game } from './game';
import type { Panel, Prompt } from './interact';
import type { Pin } from './player';
import { CUSHION } from './seats';
import { Riders } from './riders';
import type { CharView } from '../render/characters';

/** What a ticket costs, and what five cost. */
export const TICKET = 20, FIVE = 90;
/** Height of someone who sits on a bench, above the floor of the coach. */
export const SIT = 0.44 + CUSHION - 0.02;
/** How far from the middle people can stand: between the benches, and in a doorway. */
const AISLE = 0.58, STEP_IN = 1.02, REACH = 4.6, END = 6.85;
const TRAINS = LINES.flatMap((line) => Array.from({ length: line.trains }, (_, k) => ({ line, k })));
/** A name from the signs as people would write it. */
export const nice = (s: string) => s.split(' ').map((q) => (q.length < 3 ? q : q[0] + q.slice(1).toLowerCase())).join(' ');
const minutes = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const doorNear = (z: number) => DOORS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
/** One step inside a coach: along the aisle and into the doorways, not through benches or walls. */
export function roam(x: number, z: number, dx: number, dz: number) { let nz = clamp(z + dz, -END, END); const d = doorNear(z), w = DOOR - 0.2; if (Math.abs(x) > AISLE + 0.02) nz = clamp(nz, d - w, d + w); const free = Math.abs(nz - doorNear(nz)) <= w + 1e-6 ? STEP_IN : AISLE; return { x: clamp(x + dx, -free, free), z: nz }; }

/** Where the player is in a train. `x`, `z` and `h` are measured in the coach, whose nose points towards +z. */
export interface Ride { line: Line; k: number; c: number; x: number; z: number; h: number; vx: number; vz: number; px: number; pz: number; /** The place they sit on, or -1. */ seat: number; /** Seconds in that seat. */ sat: number; /** Walking to a door to get off there. */ out: { z: number; side: 1 | -1; t: number } | null; /** Just got in: the spot in the aisle they walk to. */ into: { x: number; z: number; t: number } | null; yaw: number }
interface Door { line: Line; k: number; c: number; z: number; side: 1 | -1; d: number; car: CarSpot; trip: Trip }
/** What other players are told: line, train, coach and the place in it. */
export type Wire = [number, number, number, number, number];

/** Buying tickets, going through the gates and riding the trains. */
export class Rail {
  /** Seconds on the clock all trains run by, the same for everyone in the city. */ clock = cityTime() / 1000; ride: Ride | null = null; private said = '';
  constructor(private g: Game) {}
  /** The other people on board. */
  readonly riders = new Riders(SIT);
  /** Draw them, the player's own coach first so that it is never the one left empty. */
  crowd(eye: { x: number; z: number }, dt: number, add: (c: CharView) => void) {
    const R = this.ride; this.riders.update(dt, this.g.player, TRAINS.map(({ line, k }) => ({ line, k, trip: this.trip(line, k) }))); this.riders.drawWalkers(eye, dt, add); this.riders.begin(); if (R) this.riders.draw(R.line, R.k, R.c, this.trip(R.line, R.k), eye, dt, add);
    for (const { line, k } of TRAINS) { const trip = this.trip(line, k); for (const c of [-1, 0, 1]) if (!R || R.line !== line || R.k !== k || R.c !== c) this.riders.draw(line, k, c, trip, eye, dt, add); }
  }
  /** Let the trains move on. Small differences from the city's clock are made up for little by little, so nothing jumps. */
  tick(dt: number) {
    const now = cityTime() / 1000; this.clock += dt; const off = now - this.clock; this.clock = Math.abs(off) > 1.5 ? now : this.clock + off * Math.min(1, dt * 1.2); const R = this.ride; if (R) { const y = this.car(R).yaw; this.g.cam.yaw = wrapAngle(this.g.cam.yaw + wrapAngle(y - R.yaw)); R.yaw = y; } this.listen();
  }
  trip(line: Line, k: number) { return tripOf(line, k, this.clock); }
  private car(R: { line: Line; k: number; c: number }) { return carAt(R.line, this.trip(R.line, R.k), R.c); }
  /** The station the player is up in, if any. */
  get halt(): Halt | null { const p = this.g.player; if (p.interior) return null; for (const h of HALTS) if (Math.abs(p.x - h.x) < 45 && Math.abs(p.z - h.z) < 45 && Math.abs(p.y - lift(h)) < 0.7) return h; return null; }
  /** Which side of the platforms trains in this direction stop at. */
  private platform(h: Halt, dir: 1 | -1) { return Math.sign(sideAt(h.line, h.stop.s, dir)) as 1 | -1; }
  /** The closest open door within reach. */
  door(reach = REACH): Door | null {
    const p = this.g.player; let best: Door | null = null; for (const { line, k } of TRAINS) { if (Math.abs(p.y - line.y - 0.1 - FLOOR) > 0.6) continue; const trip = this.trip(line, k); if (!trip.at || doorsOf(trip) < 0.6) continue; const side = -this.side(line, trip) as 1 | -1; for (const c of [-1, 0, 1]) { const car = carAt(line, trip, c), q = toCar(car, p.x, p.z); if (Math.abs(q.x) > 8 || Math.abs(q.z) > CAR) continue; if (q.x * side < 0.9) continue; for (const z of DOORS) { const d = Math.hypot(q.x - side * 1.4, q.z - z); if (d < reach && (!best || d < best.d)) best = { line, k, c, z, side, d, car, trip }; } } } return best;
  }
  /** Which way across the line the platform is for a train that stands in a station. In a coach that is the other way round. */
  private side(line: Line, a: Trip) { return Math.sign(sideAt(line, a.s, a.dir)) as 1 | -1; }
  private enter(q: Door, x: number, z: number) { const p = this.g.player; this.g.company.loose(); this.ride = { line: q.line, k: q.k, c: q.c, x, z, h: wrapAngle(p.heading - q.car.yaw), vx: 0, vz: 0, px: x, pz: z, seat: -1, sat: 0, out: null, into: null, yaw: q.car.yaw }; this.said = ''; const w = fromCar(q.car, x, z); p.slide(w.x, q.car.y + FLOOR, w.z); }
  private board(q: Door) { const p = this.g.player, w = fromCar(q.car, q.side * 1.5, q.z); p.go(w.x, q.line.y + 0.1 + FLOOR, w.z, 2.6, () => { const d = this.door(1); if (d) { this.enter(d, d.side * STEP_IN, d.z); const R = this.ride!, taken = this.others(R); R.vx = -d.side * 1.6; R.into = { x: 0, z: [0, 0.9, -0.9, 1.8, -1.8].map((o) => d.z + o).find((z) => !taken.some((q) => Math.hypot(q.x, q.z - z) < 0.7)) ?? d.z, t: 0 }; } }); }
  /** Off the train and onto the platform. */
  private leave(R: Ride, side: 1 | -1, z: number) { const car = this.car(R), w = fromCar(car, side * 1.78, z); this.ride = null; this.g.player.slide(w.x, R.line.y + 0.1 + FLOOR, w.z); }
  /** Gone from the train without using a door, for example when the player is moved somewhere else. */
  drop() { this.ride = null; }

  /** Movement at a fixed rate. Does nothing for someone who is not near a train. */
  step(dt: number) {
    const g = this.g, p = g.player, R = this.ride; if (!R) return this.beware(); const a = this.trip(R.line, R.k), car = carAt(R.line, a, R.c), open = a.at && doorsOf(a) > 0.6 ? (-this.side(R.line, a) as 1 | -1) : 0, i = g.input, on = g.mode === 'play' && p.alive; R.px = R.x; R.pz = R.z;
    let lx = 0, lz = 0; if (on) { const f = g.cam.yaw - car.yaw, s = Math.sin(f), c = Math.cos(f); lx = s * i.moveY - c * i.moveX; lz = c * i.moveY + s * i.moveX; const n = Math.hypot(lx, lz); if (n > 1) { lx /= n; lz /= n; } } const mag = Math.hypot(lx, lz);
    if (R.seat >= 0) { const s = SEATS[R.seat]; R.sat += dt; R.x = damp(R.x, s.x, 6, dt); R.z = damp(R.z, s.z, 6, dt); R.h = dampAngle(R.h, (-s.side * Math.PI) / 2, 8, dt); R.vx = R.vz = 0; if (mag > 0.5 && R.sat > 0.7) this.stand(R); }
    else {
      let top = i.down('sprint') ? 3.2 : 2.2; if (R.out) { const o = R.out; o.t += dt; if (open !== o.side || (mag > 0.4 && o.t > 0.4) || o.t > 5) R.out = null; else { const far = Math.abs(R.z - o.z) > 0.28, dx = far ? -R.x * 2 : o.side, dz = o.z - R.z, n = Math.hypot(dx, dz) || 1; lx = dx / n; lz = dz / n; top = 2.6; } }
      if (R.into) { const o = R.into, dx = o.x - R.x, dz = Math.abs(R.x) > AISLE ? 0 : o.z - R.z, n = Math.hypot(dx, dz); o.t += dt; if (mag > 0.4 || n < 0.08 || o.t > 3) R.into = null; else { const k = Math.min(1, n * 2.5) / n; lx = dx * k; lz = dz * k; } } R.vx = damp(R.vx, lx * top, 9, dt); R.vz = damp(R.vz, lz * top, 9, dt); const wx = R.x + R.vx * dt, q = roam(R.x, R.z, R.vx * dt, R.vz * dt); if (Math.abs(q.x - wx) > 1e-4) R.vx *= 0.5; if (q.z !== R.z + R.vz * dt) R.vz *= 0.7; R.x = q.x; R.z = q.z; const sp = Math.hypot(R.vx, R.vz); if (sp > 0.25 && !g.cam.first) R.h = dampAngle(R.h, Math.atan2(R.vx, R.vz), 10, dt); else if (g.cam.first) R.h = wrapAngle(g.cam.yaw - car.yaw);
      if (open && lx * open > 0.3 && R.x * open >= STEP_IN - 0.02) { p.speed = 2; return this.leave(R, open, R.z); }
    }
    const w = fromCar(car, R.x, R.z); p.carried(w.x, car.y + FLOOR, w.z); p.heading = wrapAngle(car.yaw + R.h); p.speed = Math.hypot(R.x - R.px, R.z - R.pz) / dt;
  }
  private stand(R: Ride) { R.seat = -1; R.x = clamp(R.x, -AISLE, AISLE); }
  /** On foot near the tracks: a train that comes hits hard, one that stands is a wall, and an open door lets people in. */
  private beware() {
    const g = this.g, p = g.player; if (!p.alive || p.interior || p.busy || p.y < 6) return; for (const { line, k } of TRAINS) {
      if (Math.abs(p.y - line.y - 0.5) > 2.4) continue; const a = this.trip(line, k); for (const c of [-1, 0, 1]) { const car = carAt(line, a, c), q = toCar(car, p.x, p.z), far = Math.abs(q.z) - LONG / 2; if (Math.abs(q.x) > 1.64 || far > 0.3) continue; const s = (Math.sign(q.x) || 1) as 1 | -1;
        if (a.v > 1.5) { if (Math.abs(q.x) > 1.45) continue; const w = fromCar({ ...car, x: 0, z: 0 }, s * 3, a.dir * (3 + a.v * 0.5)); p.knock(w.x, w.z, 25 + a.v * 4); return; }
        if (a.at && doorsOf(a) > 0.6 && s === -this.side(line, a) && Math.abs(p.y - car.y - FLOOR) < 0.5 && DOORS.some((z) => Math.abs(q.z - z) < DOOR - 0.12)) { this.enter({ line, k, c, z: doorNear(q.z), side: s, d: 0, car, trip: a }, s * STEP_IN, clamp(q.z, doorNear(q.z) - DOOR + 0.2, doorNear(q.z) + DOOR - 0.2)); return; }
        if (Math.abs(q.x) < 1.45) { const w = far > -0.3 ? fromCar(car, q.x, Math.sign(q.z) * (LONG / 2 + 0.31)) : fromCar(car, s * 1.46, q.z); p.carried(w.x, p.y, w.z); return; }
      }
    }
  }

  /** What the player can do in a station or on a train. */
  prompts(add: (key: Prompt['key'], text: string, act: () => void) => void) {
    const g = this.g, p = g.player, R = this.ride; if (R) {
      const a = this.trip(R.line, R.k); if (a.at && doorsOf(a) > 0.6 && a.left > 2.6 && !R.out) { const side = -this.side(R.line, a) as 1 | -1; add('enter', `Get off at ${nice(a.at.name)}`, () => { this.stand(R); R.into = null; R.out = { z: doorNear(R.z), side, t: 0 }; }); }
      if (R.seat >= 0) add('interact', 'Stand up', () => this.stand(R)); else { const n = this.free(R); if (n >= 0) add('interact', 'Sit down', () => { R.seat = n; R.sat = 0; R.out = R.into = null; }); } return;
    }
    const h = this.halt; if (!h) return; const q = localAt(h, p.x, p.z), s = h.sides[q.u > 0 ? 1 : 0], u = q.u * s.k, w = q.v * s.g;
    if (Math.abs(w - s.gate) < 1.3 && Math.abs(u - WALL) < 1.9) { const pass = (to: number) => { const t = spotAt(h, to * s.k, (s.gate + 0.45) * s.g); p.go(t.x, lift(h), t.z, 2.4); }; if (u < WALL) add('interact', 'Leave through the gate', () => pass(WALL + 1.25)); else { const n = profile.getState().tickets; add('interact', n ? `Use a ticket (you have ${n})` : 'Ticket needed', () => { if (!profile.getState().tickets) { g.audio.ui('bad'); g.hud.toast('Buy a ticket at the yellow machine first'); return; } profile.setState((v) => ({ tickets: v.tickets - 1 })); g.audio.ui('check'); saveGame(); pass(WALL - 1.25); }); return; } }
    if (Math.abs(w - s.machine) < 1.3 && u > WALL && u < WALL + 2.6) { add('interact', 'Buy train tickets', () => g.menus.panel(this.machine(h))); return; }
    const d = u < WALL ? this.door() : null; if (d && d.trip.left > 1.8) { const end = d.trip.dir > 0 ? d.line.stations.length - 1 : 0; add('enter', `Board the train to ${nice(d.line.stations[end].name)}`, () => this.board(d)); }
  }
  /** The closest free place to sit, or -1. */
  private free(R: Ride) { const taken = this.others(R); let best = -1, bd = 1.5; SEATS.forEach((s, n) => { const d = Math.hypot(s.x - R.x, s.z - R.z); if (d < bd && !taken.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.5)) { bd = d; best = n; } }); return best; }
  private others(R: Ride) { const out: { x: number; z: number }[] = this.riders.on(R.line, R.k, R.c).flatMap((q) => [{ x: q.x, z: q.z }, { x: q.place.x, z: q.place.z }]); for (const r of this.g.net?.remotes.values() ?? []) { const w = r.rail; if (w && LINES[w[0]] === R.line && w[1] === R.k && w[2] === R.c) out.push({ x: w[3], z: w[4] }); } return out; }
  private machine(h: Halt): Panel {
    const g = this.g, l = h.line, buy = (n: number, price: number) => () => { if (profile.getState().tickets + n > 99) return 'You have plenty of tickets'; if (!spend(price, `${l.tag} ticket`)) { g.audio.ui('bad'); return 'Not enough money'; } profile.setState((s) => ({ tickets: s.tickets + n })); g.audio.ui('buy'); saveGame(); return n > 1 ? `${n} tickets are yours` : 'The ticket is yours'; };
    return { title: `${l.tag} ${nice(h.stop.name)}`, sub: () => { const n = profile.getState().tickets; return `One ticket takes you to any station. You have ${n || 'no'} ticket${n === 1 ? '' : 's'}.`; }, rows: () => [{ label: 'One ticket', price: money(TICKET), act: buy(1, TICKET) }, { label: 'Five tickets', price: money(FIVE), act: buy(5, FIVE) }, ...([1, -1] as const).filter((dir) => h.end !== dir).map((dir) => ({ label: `Next train to ${nice(this.last(l, dir))}`, price: this.when(h, dir), off: true }))] };
  }
  private last(l: Line, dir: 1 | -1) { return l.stations[dir > 0 ? l.stations.length - 1 : 0].name; }
  private when(h: Halt, dir: 1 | -1) { const t = dueIn(h.line, h.stop, dir, this.clock); return t < 1 ? 'Here now' : minutes(t); }
  /** One line for the top of the screen while the player travels or waits. */
  get note(): { text: string; small: string } | null {
    const R = this.ride; if (R) { const a = this.trip(R.line, R.k), to = `${R.line.tag} to ${nice(this.last(R.line, a.dir))}`; return a.at ? { text: nice(a.at.name), small: a.left > 3 ? `Leaves in ${minutes(a.left)}  ·  ${to}` : `Doors are closing  ·  ${to}` } : { text: `Next stop: ${nice(a.next.name)}`, small: `${minutes(a.eta)}  ·  ${to}` }; }
    const h = this.halt; if (!h) return null; const p = this.g.player, q = localAt(h, p.x, p.z); if (Math.abs(q.u) > WALL) return { text: `${h.line.tag} ${nice(h.stop.name)}`, small: profile.getState().tickets ? 'Use your ticket at the gate' : 'Tickets at the yellow machine' };
    const k = q.u > 0 ? 1 : -1, dir = ([1, -1] as const).find((d) => h.end !== d && this.platform(h, d) === k); return dir ? { text: `Train to ${nice(this.last(h.line, dir))}`, small: this.when(h, dir) } : { text: 'Trains leave from the other side', small: 'Walk around the end of the tracks' };
  }
  /** Doors that open and close nearby. */
  private listen() {
    const g = this.g, p = g.player, near = this.ride ?? TRAINS.find(({ line, k }) => { if (Math.abs(p.y - line.y) > 3) return false; const c = carAt(line, this.trip(line, k), 0); return Math.hypot(c.x - p.x, c.z - p.z) < 32; }); if (!near) { this.said = ''; return; }
    const a = this.trip(near.line, near.k), say = `${near.line.id}${near.k}${!a.at ? 'run' : a.left < 2.4 ? 'shut' : a.since > 0.6 ? 'open' : 'stop'}`; if (say === this.said) return; const first = !this.said; this.said = say; if (first || g.mode === 'title') return; const c = carAt(near.line, a, this.ride?.c ?? 0); if (say.endsWith('open')) g.audio.doors('open', c.x, c.z); else if (say.endsWith('shut')) g.audio.doors('shut', c.x, c.z);
  }
  /** Sitting on a bench, for the drawing of the player. */
  get pose(): Pin | null { const R = this.ride; if (!R || R.seat < 0) return null; const s = SEATS[R.seat]; return { x: 0, z: 0, h: this.car(R).yaw - (s.side * Math.PI) / 2, y: SIT, stance: 'lounge' }; }
  /** Exactly where the player is drawn, between two steps. */
  at(alpha: number) { const R = this.ride!, car = this.car(R), w = fromCar(car, R.px + (R.x - R.px) * alpha, R.pz + (R.z - R.pz) * alpha); return { x: w.x, y: car.y + FLOOR, z: w.z, h: wrapAngle(car.yaw + R.h) }; }
  /** How far the view can move from a point in the coach along a direction. It stays between the poles, so that none ends up right in front of it. */
  room(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
    const R = this.ride; if (!R) return far; const car = this.car(R), o = toCar(car, x, z), e = toCar(car, x + dx, z + dz), oy = y - car.y; let t = far; for (const [p, d, lo, hi] of [[o.x, e.x - o.x, -0.68, 0.68], [o.z, e.z - o.z, -LONG / 2 + 0.25, LONG / 2 - 0.25], [oy, dy, FLOOR + 0.2, 2.98]]) if (Math.abs(d) > 1e-5) t = Math.min(t, Math.max(0.05, ((d > 0 ? hi : lo) - p) / d)); return t;
  }
  /** The spot the view turns around: in the aisle, also for someone who sits by the wall. */
  get pivot() { const R = this.ride!, w = fromCar(this.car(R), R.x * (R.seat >= 0 ? 0.3 : 1), R.z); return w; }
  /** Where someone who leaves the game up here comes back: at the foot of the stairs. */
  get home() { const p = this.g.player; if (!this.ride && (p.interior || p.y < 6)) return null; let best: Halt | null = null, bd = this.ride ? 1e9 : 120; for (const h of HALTS) { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < bd && (!this.ride || h.line === this.ride.line)) { bd = d; best = h; } } if (!best) return null; const s: Side = best.sides[0], q = spotAt(best, ((s.u1 + s.u2) / 2) * s.k, (s.b + RUN + 1.4) * s.g); return { ...q, h: Math.atan2(best.dx * s.g, best.dz * s.g) }; }
  /** The player's place in the train, for the other players. */
  get wire(): Wire | null { const R = this.ride, n = (v: number) => Math.round(v * 100) / 100; return R ? [LINES.indexOf(R.line), R.k, R.c, n(R.x), n(R.z)] : null; }
  /** Where a rider is right now on this player's screen. */
  seen(w: Wire) { const line = LINES[w[0]] ?? LINES[0], car = this.car({ line, k: w[1], c: w[2] }), q = fromCar(car, w[3], w[4]); return { x: q.x, y: car.y + FLOOR, z: q.z }; }
}

