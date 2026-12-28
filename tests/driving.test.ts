import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { VEHICLES, specOf } from '../src/render/vehicles';
import { ChaseBrain, TrafficBrain, type DriveWorld } from '../src/game/drivers';

const city = generateCity(), nav = new Nav(city);
let phys: Physics;
vi.setConfig({ testTimeout: 20000 }); // simulated driving and walking takes longer on a busy computer
beforeAll(async () => { await RAPIER.init(); });
const fresh = () => { phys = new Physics(city, []); return phys; };
const run = (v: Vehicle[], secs: number, each?: (t: number) => void) => { for (let t = 0; t < secs; t += STEP) { each?.(t); for (const c of v) { c.brain?.drive(c, STEP); c.preStep(true); } phys.world.step(); for (const c of v) c.postStep(); } };
const spawn = (id: string, x = -180, z = 250, h = Math.PI) => { const v = new Vehicle(phys, specOf(id), '#fff', x, z, h); v.driver = 'player'; return v; };

describe('vehicle handling', () => {
  it.each(VEHICLES.map((v) => v.id))('%s settles level, accelerates, brakes and turns without rolling', (id) => {
    fresh(); const v = spawn(id, -180, 300); run([v], 1); expect(v.up).toBeGreaterThan(0.995); expect(Math.abs(v.y)).toBeLessThan(0.08);
    v.throttle = 1; run([v], 4); const top = v.speed; expect(top).toBeGreaterThan(15); expect(Math.abs(v.x + 180)).toBeLessThan(1.5);
    v.throttle = 0; v.brakeIn = 1; const z = v.z; let t = 0; while (v.speed > 0.5 && t < 8) { run([v], 0.1); t += 0.1; } expect(Math.abs(v.z - z)).toBeLessThan((top * top) / 2 / 5.5);
    v.brakeIn = 0; v.throttle = 0.6; v.steer = 1; const h = v.heading; run([v], 1.4); expect(Math.abs(v.heading - h)).toBeGreaterThan(0.35); expect(v.up).toBeGreaterThan(0.88);
  });
  it('reverses and slides under the handbrake', () => {
    fresh(); const v = spawn('brawler'); run([v], 0.6); v.throttle = -1; run([v], 2); expect(v.speed).toBeLessThan(-3);
    v.throttle = 1; run([v], 4.4); v.steer = 1; v.hand = true; let s = 0; run([v], 0.8, () => { s = Math.max(s, Math.abs(v.side)); }); expect(s).toBeGreaterThan(3); expect(v.up).toBeGreaterThan(0.85);
  });
  it('keeps a bike on its wheels, and lets it lie down only after a real knock', () => {
    fresh(); const tipped = (a: number) => { const v = spawn('wasp', -180, 250, 0); run([v], 0.3); v.body.setRotation({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }, true); return v; };
    for (const a of [0.4, -0.8]) for (const who of ['player', 'none'] as const) { const v = tipped(a); v.driver = who; run([v], 1.2); expect(v.up).toBeGreaterThan(0.98); expect(v.fallen).toBe(false); v.dispose(); }
    const v = spawn('wasp', 2, 80, Math.PI / 2); v.setSpeed(24); run([v], 2.5); expect(v.fallen).toBe(true); expect(v.up).toBeGreaterThan(0.2); expect(v.up).toBeLessThan(0.55); expect(Math.hypot(v.vx, v.vz)).toBeLessThan(0.3); expect(Math.abs(v.y)).toBeLessThan(0.35);
    v.stand(); run([v], 1); expect(v.up).toBeGreaterThan(0.98); expect(v.fallen).toBe(false);
  });
  it('takes damage from a wall', () => { fresh(); const v = spawn('marlowe', -225, 215, 0); v.teleport(2, 80, Math.PI / 2); v.setSpeed(20); run([v], 2); expect(v.health).toBeLessThan(0.95); });
});

describe('driver AI', () => {
  const world = (): DriveWorld => ({ nav, time: 0, obstacles: [], honk: () => {} });
  it.each([['traffic', ['marlowe', 'pip', 'parcel', 'ridgeback']], ['jeepneys and tricycles', ['jeepney', 'tricycle', 'marlowe', 'jeepney']]])('keeps %s in lane, moving and undamaged for a minute', (_, kinds) => {
    fresh(); const w = world(), cars: Vehicle[] = [], E = city.edges.filter((e) => e.traffic && e.len > 60);
    for (let k = 0; k < 14; k++) { const e = E[(k * 17) % E.length], d = k % 2 ? 1 : -1, t = e.len * 0.45, p = TrafficBrain.lanePoint(e, d as 1, 0, t), v = new Vehicle(phys, specOf(kinds[k % 4]), '#fff', p.x, p.z, p.heading); v.driver = 'ai'; v.brain = new TrafficBrain(w, e, d as 1, 0, t); cars.push(v); }
    const dist = cars.map(() => 0); let off = 0, n = 0;
    run(cars, 60, (t) => { w.time = t; w.obstacles = cars.map((c) => ({ x: c.x, z: c.z, vx: c.vx, vz: c.vz, hw: c.spec.wid / 2, hl: c.spec.len / 2, ref: c })); cars.forEach((c, i) => { dist[i] += Math.abs(c.speed) * STEP; if (Math.round(t * 60) % 30 === 0) { n++; if (nav.nearestEdge(c.x, c.z).dist > 13) off++; } }); });
    expect(off / n).toBeLessThan(0.02); expect(Math.min(...dist)).toBeGreaterThan(60); expect(cars.filter((c) => c.health < 0.8).length).toBeLessThanOrEqual(1);
  });
  it('chases a target across the city', () => {
    fresh(); const w = world(), v = spawn('cruiser', -180, 250); v.driver = 'ai'; const T = { x: 180, z: -100, vx: 0, vz: 0, stop: 10 }; v.brain = new ChaseBrain(w, () => T); let best = 1e9; run([v], 45, () => { best = Math.min(best, Math.hypot(v.x - T.x, v.z - T.z)); }); expect(best).toBeLessThan(14);
  });
});
