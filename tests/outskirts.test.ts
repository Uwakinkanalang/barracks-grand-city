import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateCity, isWater } from '../src/world/citymap';
import { onDeck, onPavement, outside, roadGap } from '../src/world/land';
import { landTriangles } from '../src/world/landMesh';
import { Nav } from '../src/world/nav';
import { signalSpots } from '../src/world/props';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { specOf } from '../src/render/vehicles';
import { TrafficBrain, type DriveWorld } from '../src/game/drivers';
import { kerbSpot, laneSpot, passing } from '../src/game/spots';
import { tallest } from '../src/game/police';
import { POOL, filled } from '../src/game/traffic';

vi.setConfig({ testTimeout: 60000 });
const city = generateCity(), nav = new Nav(city); beforeAll(async () => { await RAPIER.init(); });

describe('places to be found near someone', () => {
  const where: [number, number][] = [[0, 0], [-700, -500], [700, -200], [100, -900], [-980, 200], [430, -300]];
  it('are lanes at the right distance, wherever that is', () => { for (const [x, z] of where) { let n = 0; for (let i = 0; i < 60; i++) { const q = laneSpot(nav, x, z, 75, 225); if (!q) continue; n++; const d = Math.hypot(q.x - x, q.z - z); expect(d).toBeGreaterThan(75); expect(d).toBeLessThan(225); expect(q.edge.traffic).toBe(true); expect(nav.nearestEdge(q.x, q.z).dist).toBeLessThan(q.edge.half); } expect(n, `${x},${z}`).toBeGreaterThan(25); } });
  it('are mostly lanes whose cars are about to pass by', () => { for (const [x, z] of where) { const near = nav.nearestEdge(x, z).edge.name; let n = 0, come = 0, same = 0; for (let i = 0; i < 600; i++) { const q = passing(nav, x, z, 75, 175); if (!q) continue; n++; const d = Math.hypot(q.x - x, q.z - z); expect(d).toBeGreaterThan(75); expect(d).toBeLessThan(175); if ((Math.sin(q.heading) * (x - q.x) + Math.cos(q.heading) * (z - q.z)) / d > 0.3) come++; if (q.edge.name === near) same++; } expect(n, `${x},${z}`).toBeGreaterThan(300); expect(come / n, `${x},${z} coming`).toBeGreaterThan(0.75); expect(same / n, `${x},${z} on ${near}`).toBeGreaterThan(0.2); } });
  it('are spots on a pavement, not on a road, a bridge or in a house', () => { for (const [x, z] of where) for (let i = 0; i < 25; i++) { const q = kerbSpot(nav, x, z, 30, 140); expect(q, `${x},${z}`).toBeTruthy(); const d = Math.hypot(q!.x - x, q!.z - z); expect(d).toBeGreaterThan(30); expect(d).toBeLessThan(140); expect(nav.inside(q!.x, q!.z, 0.5)).toBe(false); expect(isWater(q!.x, q!.z)).toBe(false); if (outside(q!.x, q!.z)) { expect(onDeck(q!.x, q!.z)).toBe(false); expect(roadGap(q!.x, q!.z, false)).toBeGreaterThan(0.2); expect(onPavement(q!.x, q!.z)).toBe(true); } } });
  it('can be reached without a long way round', () => { for (let i = 0; i < 12; i++) { const q = kerbSpot(nav, -560, -400, 150, 420, 1.6); if (!q) continue; const r = nav.route(-560, -400, q.x, q.z); let d = 0; for (let k = 1; k < r.length; k++) d += Math.hypot(r[k].x - r[k - 1].x, r[k].z - r[k - 1].z); expect(d).toBeLessThan(1.65 * Math.hypot(q.x + 560, q.z + 400)); } });
});
describe('a police helicopter', () => { it('knows the towers outside EDSA too', () => { const T = tallest(city), H = city.houses.filter((h) => h.y + h.h > 40); expect(H.length).toBeGreaterThan(5); for (const h of H) expect(T.some((t) => Math.abs(t.x - h.x) < t.rx && Math.abs(t.z - h.z) < t.rz && t.top >= h.y + h.h)).toBe(true); expect(T.length).toBeLessThan(2500); }); });
describe('traffic outside EDSA', () => {
  it('has its lights beside the road', () => { const S = signalSpots(city).filter((s) => outside(s.x, s.z)); expect(S.length).toBeGreaterThan(100); const bad = S.filter((s) => roadGap(s.x, s.z, false) < 0.2 || nav.inside(s.x, s.z, 0.1)); expect(bad.map((s) => `${s.x | 0},${s.z | 0}`).slice(0, 8)).toEqual([]); });
  it('keeps to its lanes around the bends, gives way at crossings and stays whole for a minute', () => {
    const phys = new Physics(city, landTriangles()), w: DriveWorld = { nav, time: 0, obstacles: [], honk: () => {} }, cars: Vehicle[] = [], kinds = ['jeepney', 'tricycle', 'marlowe', 'pip'];
    for (let k = 0; cars.length < 22 && k < 400; k++) { const q = laneSpot(nav, -680, -480, 10, 190); if (!q || cars.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 14)) continue; const v = new Vehicle(phys, specOf(kinds[k % 4]), '#fff', q.x, q.z, q.heading); v.driver = 'ai'; v.brain = new TrafficBrain(w, q.edge, q.dir, q.lane, q.t); cars.push(v); }
    expect(cars.length).toBe(22); const parked = city.slots.map((s, i) => ({ s, i })).filter(({ s, i }) => filled(i) && Math.hypot(s.x + 680, s.z + 480) < 150 && !cars.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 5)).map(({ s, i }) => { const P = POOL[s.pool], v = new Vehicle(phys, specOf(P[(i * 7) % P.length]), '#fff', s.x, s.z, s.rot); v.hand = true; return v; }); expect(parked.length).toBeGreaterThan(20); const dist = cars.map(() => 0); let off = 0, n = 0;
    for (let t = 0, f = 0; t < 60; t += STEP, f++) { w.time = t; w.obstacles = [...cars, ...parked].map((c) => ({ x: c.x, z: c.z, vx: c.vx, vz: c.vz, hw: c.spec.wid / 2, hl: c.spec.len / 2, ref: c })); for (const c of cars) { c.brain?.drive(c, STEP); c.preStep(true); } for (const c of parked) c.preStep(true); phys.world.step(); for (const c of parked) c.postStep(); cars.forEach((c, i) => { c.postStep(); dist[i] += Math.abs(c.speed) * STEP; if (f % 30 === 0) { n++; if (roadGap(c.x, c.z, false) > 0.3 && outside(c.x, c.z)) off++; } }); }
    expect(off / n).toBeLessThan(0.02); expect([...dist].sort((a, b) => a - b)[2]).toBeGreaterThan(60); expect(cars.filter((c) => c.health < 0.85).length, 'damaged').toBeLessThanOrEqual(2); expect(parked.filter((c) => c.health < 0.9).length, 'parked cars hit').toBeLessThanOrEqual(1);
  });
});
