import { LINES, carAt, doorsOf, fromCar, sideAt, tripOf, type Line, type Stop, type Trip } from '../world/metro';
import { DOORS, FLOOR, SEATS } from '../world/stationMesh';
import { SIT } from './rail';
import type { Game } from './game';
import type { Npc } from './npc';

/** People who take the train: they wait on a platform, board, ride a few stops, get off and walk away. */
type Step = 'wait' | 'board' | 'ride' | 'alight' | 'away';
interface Rider { n: Npc; line: Line; stop: Stop; dir: 1 | -1; k: number; c: number; z: number; x: number; lz: number; seat: number; step: Step; left: number; t: number }
const NEAR = 120, FAR = 180, EACH = 3, MOST = 30, WALK = 1.3;

export class Commuters {
  riders: Rider[] = [];
  private wait = new Map<string, number>();
  constructor(private g: Game, private make: (x: number, z: number, y: number) => Npc) {}

  /** Which side of a car the platform is on. */
  private side(line: Line, s: number, dir: number) { return -Math.sign(sideAt(line, s, dir)) || 1; }
  private trip(r: Rider): Trip { return tripOf(r.line, r.k, this.g.rail.clock); }
  /** A place given in a car's own coordinates. */
  private put(r: Rider, a: { s: number; dir: number }, face: number) { const car = carAt(r.line, a, r.c), w = fromCar(car, r.x, r.lz); r.n.x = w.x; r.n.z = w.z; r.n.y = car.y + FLOOR; r.n.heading = car.yaw + face; }
  /** Walk towards a place in the car's coordinates; true on arrival. */
  private walk(r: Rider, x: number, z: number, dt: number) {
    const dx = x - r.x, dz = z - r.lz, d = Math.hypot(dx, dz), m = Math.min(d, WALK * dt);
    if (d > 0.01) { r.x += (dx / d) * m; r.lz += (dz / d) * m; }
    r.n.rig.speed = d > 0.06 ? WALK : 0; r.n.rig.stance = 'move';
    return d - m < 0.06 ? 0 : Math.atan2(dx, dz) || 1e-6;
  }

  private spawn(line: Line, stop: Stop, dir: 1 | -1) {
    const c = Math.floor(Math.random() * 3) - 1, door = DOORS[Math.floor(Math.random() * DOORS.length)], side = this.side(line, stop.s, dir);
    const x = side * (2.1 + Math.random() * 0.5), lz = door + Math.random() * 1.6 - 0.8, car = carAt(line, { s: stop.s, dir }, c), w = fromCar(car, x, lz);
    const n = this.make(w.x, w.z, car.y + FLOOR); n.state = 'commute'; n.persistent = true; n.name = 'commuter'; n.heading = car.yaw - side * Math.PI / 2;
    this.g.npcs.push(n);
    this.riders.push({ n, line, stop, dir, k: -1, c, z: door, x, lz, seat: -1, step: 'wait', left: 0, t: 0 });
  }

  /** Keep a few people waiting at the stations around the player. */
  private fill(dt: number) {
    const p = this.g.player;
    for (const line of LINES) for (const stop of line.stations) for (const dir of [1, -1] as const) {
      if (stop.end && stop === line.stations[dir > 0 ? line.stations.length - 1 : 0]) continue; /* nobody boards a train that has arrived at its end */
      const a = carAt(line, { s: stop.s, dir }, 0);
      if (Math.hypot(a.x - p.x, a.z - p.z) > NEAR) continue;
      const key = `${line.id}:${stop.name}:${dir}`, here = this.riders.filter((r) => r.step === 'wait' && r.line === line && r.stop === stop && r.dir === dir).length;
      const first = !this.wait.has(key), t = (this.wait.get(key) ?? 0) - dt;
      if (first) { for (let i = 0; i < EACH - here && this.riders.length < MOST; i++) this.spawn(line, stop, dir); this.wait.set(key, 20); }
      else if (t <= 0) { if (here < EACH && this.riders.length < MOST) this.spawn(line, stop, dir); this.wait.set(key, 8 + Math.random() * 12); }
      else this.wait.set(key, t);
    }
  }

  private gone(r: Rider) { r.n.gone = true; }

  update(dt: number) {
    const g = this.g, p = g.player;
    if (!p.interior && !g.undead?.on) this.fill(dt);
    for (const r of this.riders) {
      const n = r.n;
      if (n.gone || n.state !== 'commute') continue;
      const far = Math.hypot(n.x - p.x, n.z - p.z) > FAR;
      if (far || g.undead?.on) { this.gone(r); continue; }
      if (r.step === 'wait') {
        n.rig.speed = 0; n.rig.stance = 'move';
        for (let k = 0; k < r.line.trains; k++) {
          const a = tripOf(r.line, k, g.rail.clock);
          if (a.at !== r.stop || a.dir !== r.dir || doorsOf(a) < 0.9 || a.left < 6) continue;
          r.k = k; r.step = 'board'; r.t = 0; break;
        }
      } else {
        const a = this.trip(r), side = this.side(r.line, a.s, a.dir), open = !!a.at && doorsOf(a) > 0.6;
        let face = 0;
        if (r.step === 'board') {
          /* to the door first, then in; anyone still outside when the doors shut waits for the next train */
          const outside = Math.abs(r.x) > 1.45;
          if (outside && !open) { r.step = 'wait'; continue; }
          const taken = new Set(this.riders.filter((o) => o !== r && !o.n.gone && o.k === r.k && o.c === r.c && o.line === r.line).map((o) => o.seat));
          if (r.seat < 0) r.seat = SEATS.findIndex((s, i) => !taken.has(i) && Math.sign(s.x) !== side && Math.abs(s.z - r.z) < 4);
          const s = SEATS[r.seat] ?? { x: -side * 0.4, z: r.z + 0.8 };
          face = outside && Math.abs(r.lz - r.z) > 0.15 ? this.walk(r, side * 1.7, r.z, dt) : this.walk(r, outside ? side * 0.5 : s.x, outside ? r.z : s.z, dt);
          if (!face && !outside) { r.step = 'ride'; r.left = 1 + Math.floor(Math.random() * 3); r.stop = a.at ?? r.stop; }
        } else if (r.step === 'ride') {
          if (r.seat >= 0) { face = -Math.sign(SEATS[r.seat].x) * Math.PI / 2; n.rig.stance = 'lounge'; n.rig.seat = SIT; }
          else face = side * Math.PI / 2;
          n.rig.speed = 0;
          if (a.at && a.at !== r.stop) { r.stop = a.at; r.left--; if (r.left <= 0 || a.at.end) { r.step = 'alight'; r.t = 0; } }
        } else if (r.step === 'alight') {
          if (Math.abs(r.x) <= 1.45 && !open) { face = side * Math.PI / 2; n.rig.speed = 0; if (!a.at) { r.step = 'ride'; r.left = 1; } }
          else {
            const door = DOORS.reduce((b, z) => (Math.abs(z - r.lz) < Math.abs(b - r.lz) ? z : b));
            const inside = side * r.x < 0.5;
            face = this.walk(r, inside ? side * 0.5 : side * 2.4, door, dt);
            if (!face && !inside) { r.step = 'away'; r.t = 0; r.seat = -1; r.dir = a.dir; r.z = r.lz + (r.lz < 0 ? -5 : 5); }
          }
        } else {
          /* off the train: walk along the platform, then leave the station */
          r.t += dt; const car = carAt(r.line, { s: r.stop.s, dir: r.dir }, r.c);
          face = this.walk(r, r.x, r.z, dt);
          if (r.t > 8) this.gone(r);
          const w = fromCar(car, r.x, r.lz); n.x = w.x; n.z = w.z; n.y = car.y + FLOOR; n.heading = car.yaw + face;
          continue;
        }
        this.put(r, a, face);
      }
    }
    this.riders = this.riders.filter((r) => !r.n.gone && r.n.state === 'commute' && g.npcs.includes(r.n));
  }
}
