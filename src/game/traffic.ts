import { clamp, clamp01, pick, rand } from '../core/math';
import { specOf } from '../render/vehicles';
import { NX, NZ, blockX, blockZ, type Slot } from '../world/citymap';
import { inPark, outside } from '../world/land';
import { TrafficBrain } from './drivers';
import type { Game } from './game';
import { Npc } from './npc';
import { laneSpot, passing } from './spots';
import type { Vehicle } from './vehicle';

export const MIX = ['jeepney', 'jeepney', 'jeepney', 'jeepney', 'jeepney', 'tricycle', 'tricycle', 'tricycle', 'marlowe', 'marlowe', 'marlowe', 'pip', 'pip', 'ridgeback', 'ridgeback', 'haulmark', 'parcel', 'taxi', 'taxi', 'brawler', 'vanta', 'wasp', 'wasp'];
/** Tricycles keep off the big roads, and rule the small ones. */
const WIDE = MIX.filter((m) => m !== 'tricycle'), SIDE = [...MIX, ...Array<string>(5).fill('tricycle')];
export const POOL: Record<Slot['pool'], string[]> = { street: ['marlowe', 'pip', 'tricycle', 'marlowe', 'jeepney', 'wasp', 'ridgeback', 'tricycle', 'haulmark', 'brawler'], lot: ['marlowe', 'pip', 'ridgeback', 'haulmark', 'brawler', 'marlowe', 'vanta'], work: ['parcel', 'haulmark', 'parcel'], lux: ['vanta', 'brawler', 'vanta', 'ridgeback'], side: ['marlowe', 'pip', 'marlowe', 'ridgeback', 'pip', 'haulmark', 'marlowe', 'brawler'], toda: ['tricycle'], motor: ['wasp'] };

/** Seconds that go on whatever the game does. */
const now = () => performance.now() / 1000;
/** Whether a parking spot has a car in it. The same for everyone, so that nobody sees a car where a friend sees an empty spot. */
export const filled = (i: number) => ((Math.imul(i + 1, 0x9e3779b1) >>> 0) / 4294967296) < 0.55;
/** Keeps a bubble of traffic, parked cars and pedestrians around the player. */
export class Traffic {
  maxCars = 16; maxPeds = 30; private slotCar = new Map<number, Vehicle>(); private slotCool = new Map<number, number>(); private tick = 0; private pt = 0; private swap = 0; /** Parked cars that were moved or damaged, by the spot they came from. */ private loose = new Map<number, Vehicle>();
  constructor(private g: Game) {}
  density() { const h = this.g.daytime ?? this.g.hour; return h < 5 ? 0.42 : h < 7 ? 0.7 : h < 20 ? 1 : h < 23 ? 0.85 : 0.55; }
  update(dt: number) {
    const g = this.g, p = g.player; if (p.interior) return; if ((this.tick -= dt) < 0) { this.tick = 0.22; this.cars(); this.parked(); } if ((this.pt -= dt) < 0) { this.pt = 0.16; this.peds(); }
  }
  /** Out of everyone's sight, so that something can appear there. */
  hidden(x: number, z: number, near: number, far: number) { return this.unseen(x, z, near, far) && !this.g.streets?.watched(x, z, Math.max(near, 45)); }
  /** Out of the player's own sight. */
  private unseen(x: number, z: number, near: number, far: number) { const g = this.g, d = Math.hypot(x - g.player.x, z - g.player.z); if (d < near || d > far) return false; if (d > near * 2.4) return true; const a = Math.sin(g.cam.yaw) * (x - g.cam.pos.x) + Math.cos(g.cam.yaw) * (z - g.cam.pos.z), l = Math.hypot(x - g.cam.pos.x, z - g.cam.pos.z); return a / l < 0.45 || !g.nav.clear(g.cam.pos.x, g.cam.pos.z, x, z); }
  private cars() {
    const g = this.g, p = g.player; let n = 0, spare: Vehicle | null = null; const L = this.maxCars * this.density(); for (const v of [...g.vehicles]) { const d = Math.hypot(v.x - p.x, v.z - p.z); if (v.ghost && v.driver === 'ai' && d < 230) n++; if (!(v.brain instanceof TrafficBrain)) continue; n++; if (v.persistent) continue; if (d > 250) { if (!g.streets.pass(v)) g.removeVehicle(v); } else { v.parting = 0; if ((v.brain.stuck > 16 && this.hidden(v.x, v.z, 45, 400)) || (v.flipped > 6 && d > 60) || v.sunk) g.removeVehicle(v); else if (d > 80 && this.hidden(v.x, v.z, 70, 400)) spare = v; } } if (n > L * 1.4 + 2 && spare) g.removeVehicle(spare); // where two players meet there would be twice as many
    const kept = new Set([...this.slotCar.values(), ...g.police.units.map((u) => u.v)]); for (const v of [...g.vehicles]) if (v.driver === 'none' && !v.persistent && !kept.has(v) && v !== g.lastOwned && !v.remote && Math.hypot(v.x - p.x, v.z - p.z) > 200 && !g.streets.pass(v)) g.removeVehicle(v); // abandoned long ago
    if (n >= L) { // cars that have gone past make room for others that are still to come
      if ((this.swap -= 0.22) > 0) return; this.swap = 1.1; const gone = g.vehicles.find((v) => { const dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz); return v.brain instanceof TrafficBrain && !v.persistent && d > 105 && (Math.sin(v.heading) * dx + Math.cos(v.heading) * dz) / d < -0.2 && this.hidden(v.x, v.z, 105, 400); }); if (gone) g.removeVehicle(gone); return;
    }
    for (let k = 0; k < 6; k++) { const max = outside(p.x, p.z) ? 175 : 225, q = Math.random() < 0.7 ? passing(g.nav, p.x, p.z, 75, max) : laneSpot(g.nav, p.x, p.z, 75, max); if (!q) return; const { edge: e, dir, lane, t } = q; if (!this.hidden(q.x, q.z, 75, 225) || g.vehicles.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 11)) continue; const cop = Math.random() < 0.06, s = specOf(cop ? 'cruiser' : pick(e.speed > 12 ? WIDE : SIDE)), v = g.spawnVehicle(s.id, pick(s.colors), q.x, q.z, q.heading); v.driver = 'ai'; v.brain = new TrafficBrain(g.drive, e, dir, lane, t); v.setSpeed(e.speed * 0.6); return; }
  }
  private parked() {
    const g = this.g, p = g.player, S = g.city.slots, far = 150, most = Math.min(54, this.maxCars * 1.6); for (const [i, v] of this.loose) if (!g.vehicles.includes(v)) this.loose.delete(i); for (const [i, v] of this.slotCar) { if (!g.vehicles.includes(v) || !this.still(v)) { this.slotCar.delete(i); this.slotCool.set(i, now() + 90); this.loose.set(i, v); g.net.send({ t: 'slot', i }); continue; } if (Math.hypot(S[i].x - p.x, S[i].z - p.z) > far + 45) { g.removeVehicle(v); this.slotCar.delete(i); } }
    const dist = (i: number) => Math.hypot(S[i].x - p.x, S[i].z - p.z), free = S.map((_, i) => i).filter((i) => filled(i) && !this.slotCar.has(i) && !((this.slotCool.get(i) || 0) > now()) && dist(i) < far).sort((a, b) => dist(a) - dist(b)); if (!free.length) return; if (this.slotCar.size >= most) { const i = [...this.slotCar.keys()].reduce((a, b) => (dist(b) > dist(a) ? b : a)); if (dist(i) < dist(free[0]) + 20 || !this.unseen(S[i].x, S[i].z, 38, 400)) return; g.removeVehicle(this.slotCar.get(i)!); this.slotCar.delete(i); }
    let made = 0; for (const i of free) { if (made > 1 || this.slotCar.size >= most) break; const s = S[i]; if ((g.time > 3 && !this.unseen(s.x, s.z, 38, far + 1)) || g.vehicles.some((v) => Math.hypot(v.x - s.x, v.z - s.z) < 5)) continue; const pool = POOL[s.pool], spec = specOf(pool[(i * 7) % pool.length]), v = g.spawnVehicle(spec.id, spec.colors[(i * 3) % spec.colors.length], s.x, s.z, s.rot); this.slotCar.set(i, v); made++; }
  }
  /** A parked car nobody has touched. Every game puts it there by itself, so nobody has to be told about it. */
  still(v: Vehicle) { for (const [i, q] of this.slotCar) if (q === v) { const s = this.g.city.slots[i]; return v.driver === 'none' && !v.stolen && !v.dead && v !== this.g.player.ride && v.hp > v.maxHp - 3 && Math.hypot(v.x - s.x, v.z - s.z) < 0.7; } return false; }
  /** Somebody drove or pushed the car out of this spot. If two games say so, the city keeps the first one's car. */
  emptied(i: number, mine: boolean, left: number) { const g = this.g; this.slotCool.set(i, now() + left); if (mine) return; for (const m of [this.slotCar, this.loose]) { const v = m.get(i); m.delete(i); if (v && !v.remote && v !== g.player.ride && g.vehicles.includes(v)) g.removeVehicle(v); } }
  /** Another player's game has this car now. */
  lose(v: Vehicle) { for (const m of [this.slotCar, this.loose]) for (const [i, q] of m) if (q === v) m.delete(i); }
  private peds() {
    const g = this.g, p = g.player; let n = 0; for (const q of g.npcs) { if (q.kind !== 'ped' || (q.persistent && !q.ghost)) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 115) n++; if (q.ghost) continue; if (d > 115 && g.streets.pass(q)) continue; if (d <= 115) q.parting = 0; if (d > 115 || (q.state === 'dead' && q.t < -22 && d > 25) || (q.state === 'dead' && q.t < -60)) q.gone = true; }
    const rain = g.sky.rain, L = this.maxPeds * this.density() * (1 - rain * 0.45); if (n > L * 1.4 + 3) { const q = g.npcs.find((q) => q.kind === 'ped' && !q.persistent && !q.ghost && q.state !== 'dead' && this.hidden(q.x, q.z, 45, 200)); if (q) q.gone = true; } if (n >= L || !p.alive) return; const fresh = g.time < 4 && !g.streets.watched(p.x, p.z, 160), near = fresh ? 8 : 26;
    if (p.z > 300 && Math.random() < 0.6) { const x = clamp(p.x + rand(-85, 85), -340, 340), z = rand(328, 365); if (fresh || this.hidden(x, z, near, 100)) { const q = new Npc('ped', x, z); q.state = pick(['wander', 'idle', 'talk', 'phone'] as const); q.t = rand(1, 9); g.npcs.push(q); } return; }
    // In the wider city, and more and more on the last blocks before EDSA.
    if (Math.random() < (outside(p.x, p.z) ? 0.94 : clamp01((Math.max(Math.abs(p.x) - 330, -p.z - 290) / 95) * 0.5))) { this.stroller(fresh, near); return; }
    for (let k = 0; k < 4; k++) { const c = clamp(Math.round((p.x + rand(-95, 95)) / 90 + 3.5), 0, NX - 1), r = clamp(Math.round((p.z + rand(-95, 95)) / 90 + 3), 0, NZ - 1), type = g.city.types[r * NX + c], q = new Npc('ped', 0, 0); if ((type === 'I' || type === 'H') && Math.random() < 0.55) continue; if ((type === 'P' || type === 'PL') && Math.random() < 0.6) { q.x = q.homeX = blockX(c) + rand(-26, 26); q.z = q.homeZ = blockZ(r) + rand(-26, 26); g.nav.pushOut(q, 1); q.homeX = q.x; q.homeZ = q.z; q.state = pick(['wander', 'idle', 'talk', 'phone'] as const); q.t = rand(1, 9); } else q.onBlock(c, r, Math.floor(Math.random() * 4), Math.random()); if (!fresh && !this.hidden(q.x, q.z, near, 105)) continue; if (Math.hypot(q.x - p.x, q.z - p.z) < 5) continue; g.npcs.push(q); return; }
  }
  /** Somebody on a pavement or a green of the wider city. */
  private stroller(fresh: boolean, near: number) {
    const g = this.g, p = g.player, l = g.nav.paths.near(p.x, p.z, 45), far = 82; for (let k = 0; k < 6; k++) {
      const q = new Npc('ped', 0, 0), x = p.x + rand(-70, 70), z = p.z + rand(-70, 70); if (k < 2 && outside(x, z) && inPark(x, z) && !g.nav.inside(x, z, 1)) { q.x = q.homeX = x; q.z = q.homeZ = z; q.y = 0; q.state = pick(['wander', 'idle', 'talk', 'phone'] as const); q.t = rand(1, 9); }
      else { if (!l.length) return; let n = l.reduce((a, w) => a + w.len, 0) * Math.random(); q.onPath(g.nav.paths, l.find((w) => (n -= w.len) <= 0) || l[0], Math.random()); if (Math.random() < 0.24) { q.state = pick(['idle', 'phone', 'talk'] as const); q.t = rand(3, 16); } }
      if ((!fresh && !this.hidden(q.x, q.z, near, 105)) || Math.hypot(q.x - p.x, q.z - p.z) < 5 || Math.hypot(q.x - p.x, q.z - p.z) > far || g.nav.inside(q.x, q.z, 0.3)) continue; g.npcs.push(q); return;
    }
  }
  reset() { this.slotCar.clear(); this.loose.clear(); }
}
