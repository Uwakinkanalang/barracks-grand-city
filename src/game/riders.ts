import { chance, seeded } from '../core/math';
import type { CharView } from '../render/characters';
import { carAt, fromCar, type Line, type Trip } from '../world/metro';
import { FLOOR, SEATS } from '../world/stationMesh';
import { Npc } from './npc';

/** How far away people in a coach are still drawn, and how many at once. */
const FAR = 45, MOST = 30;
/** Places to stand: in the aisle, clear of the middle of the doors. */
const STAND = [-5.6, -3.9, -2.4, -0.8, 0.8, 2.4, 3.9, 5.6];
/** Someone in a coach. `x`, `z` and `h` are measured in the coach; `seat` is how high they sit, or 0 if they stand. */
export interface Rider { who: Npc; x: number; z: number; h: number; seat: number }

/** The people who ride the trains, some on the benches and some on their feet. */
export class Riders {
  private lists = new Map<string, Rider[]>(); private drawn = 0;
  constructor(private sit: number) {}
  /** Who is in a coach. Seeded, so that everyone's game puts them in the same places. */
  on(line: Line, k: number, c: number) {
    const key = `${line.id}:${k}:${c}`; let l = this.lists.get(key); if (l) return l;
    const list: Rider[] = []; this.lists.set(key, list);
    const seed = [...key].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 100000, 7);
    seeded(seed, () => {
      const add = (x: number, z: number, h: number, seat: number) => { const who = new Npc('ped', 0, 0); who.rig.stance = seat ? 'lounge' : 'move'; if (seat) who.rig.seat = seat; for (let i = 0; i < 40; i++) who.rig.update(0.05); list.push({ who, x, z, h, seat }); };
      const seats = [...SEATS], places = [...STAND], take = <T,>(a: T[]) => a.splice(Math.floor(chance() * a.length), 1)[0];
      for (let n = 6 + Math.floor(chance() * 5); n > 0; n--) { const s = take(seats); add(s.x, s.z, (-s.side * Math.PI) / 2, this.sit); }
      for (let n = 2 + Math.floor(chance() * 3); n > 0; n--) { const z = take(places), side = chance() < 0.5 ? -1 : 1; add(side * 0.35, z, (side * Math.PI) / 2, 0); }
    });
    return list;
  }
  begin() { this.drawn = 0; }
  draw(line: Line, k: number, c: number, trip: Trip, eye: { x: number; z: number }, dt: number, add: (v: CharView) => void) {
    const car = carAt(line, trip, c); if (Math.hypot(car.x - eye.x, car.z - eye.z) > FAR) return;
    for (const r of this.on(line, k, c)) { if (this.drawn >= MOST) return; this.drawn++; r.who.rig.update(dt); const p = fromCar(car, r.x, r.z); add({ x: p.x, y: car.y + FLOOR, z: p.z, heading: car.yaw + r.h, rig: r.who.rig, look: r.who.look }); }
  }
}
