import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { TrafficBrain, type DriveWorld, type Obstacle } from '../src/game/drivers';
import { Pedals, carefulSpeed, steerLimit, turnWheel } from '../src/game/handling';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { VEHICLES, specOf } from '../src/render/vehicles';

vi.setConfig({ testTimeout: 30000 }); const city = generateCity(), nav = new Nav(city); let phys: Physics;
beforeAll(async () => { await RAPIER.init(); }); beforeEach(() => { phys = new Physics(city, []); });
/** An endless flat field, far away from the city. */ const X = 9000, Z = 9000, deg = 180 / Math.PI;
const step = (l: Vehicle[]) => { for (const v of l) { v.brain?.drive(v, STEP); v.preStep(false); } phys.world.step(); for (const v of l) v.postStep(); };
/** Everyone who is out there settles on their wheels, and then starts from their own spot. */
const spawn = (id: string, z = Z, speed = 0, x = X, also: Vehicle[] = []) => { const v = new Vehicle(phys, specOf(id), '#fff', x, z, 0); v.driver = 'player'; for (let i = 0; i < 40; i++) step([...also, v]); v.teleport(x, z, 0); if (speed) v.setSpeed(speed); for (let i = 0; i < 4; i++) step([...also, v]); return v; };
/** Someone at the keyboard: keys are either down or not. */
const keys = (v: Vehicle, k: { gas?: number; brake?: number; left?: number }, p?: Pedals, others: Obstacle[] = []) => { v.steer = turnWheel(v.steer, k.left || 0, v.speed, STEP); if (p) p.press(v, k.gas || 0, k.brake || 0, others); else { v.throttle = k.gas || 0; v.brakeIn = 0; } };
const drive = (v: Vehicle, secs: number, f: (t: number) => void, also: Vehicle[] = []) => { for (let t = 0; t < secs; t += STEP) { f(t); step([v, ...also]); } };
const seen = (l: Vehicle[]): Obstacle[] => l.map((c) => ({ x: c.x, z: c.z, vx: c.vx, vz: c.vz, hw: c.spec.wid / 2, hl: c.spec.len / 2, ref: c }));
const CARS = ['pip', 'marlowe', 'vanta', 'ridgeback', 'jeepney', 'tricycle', 'wasp'];

describe('the brake', () => {
  it.each(CARS)('%s stops and stays put for as long as the brake is held', (id) => { const v = spawn(id, Z, 14), p = new Pedals(); drive(v, 2, () => keys(v, { brake: 1 }, p)); const z = v.z; let back = 0; drive(v, 5, () => { keys(v, { brake: 1 }, p); back = Math.min(back, v.speed); }); expect(back).toBeGreaterThan(-0.3); expect(Math.abs(v.z - z)).toBeLessThan(0.3); });
  it('reverses once it is let go and pressed again', () => { const v = spawn('marlowe', Z, 14), p = new Pedals(); drive(v, 2, () => keys(v, { brake: 1 }, p)); drive(v, 0.2, () => keys(v, {}, p)); drive(v, 1.5, () => keys(v, { brake: 1 }, p)); expect(v.speed).toBeLessThan(-2); });
  it('reverses straight away from standing still', () => { const v = spawn('marlowe'), p = new Pedals(); drive(v, 1.2, () => keys(v, { brake: 1 }, p)); expect(v.speed).toBeLessThan(-2); });
  it('lets go of the handbrake hold as soon as there is gas', () => { const v = spawn('marlowe', Z, 14), p = new Pedals(); drive(v, 2, () => keys(v, { brake: 1 }, p)); drive(v, 1, () => keys(v, { gas: 1 }, p)); expect(v.speed).toBeGreaterThan(3); });
  it('stops a car that rolls backwards when there is gas', () => { const v = spawn('marlowe'), p = new Pedals(); drive(v, 2, () => keys(v, { brake: 1 }, p)); expect(v.speed).toBeLessThan(-3); drive(v, 0.7, () => keys(v, { gas: 1 }, p)); expect(v.speed).toBeGreaterThan(0); });
});

describe('the steering', () => {
  it.each(CARS)('%s: a short tap at town speed is a small correction', (id) => { const v = spawn(id, Z, 16); drive(v, 1.2, (t) => { keys(v, { gas: 0.4, left: t < 0.15 ? 1 : 0 }); }); expect(v.heading * deg).toBeGreaterThan(1); expect(v.heading * deg).toBeLessThan(7); });
  it.each(CARS)('%s still goes round a corner', (id) => { for (const [sp, least] of [[8, 60], [14, 45], [20, 32]]) { const v = spawn(id, Z, sp); let a = 0, last = v.heading; drive(v, 1.5, () => { keys(v, { gas: 0.6, left: 1 }); a += Math.atan2(Math.sin(v.heading - last), Math.cos(v.heading - last)); last = v.heading; }); expect(a * deg, `${sp} m/s`).toBeGreaterThan(least); expect(v.up).toBeGreaterThan(0.85); v.dispose(); } });
  it.each(CARS)('%s changes lanes with one press each way, and ends up straight', (id) => { for (const sp of [14, 22]) { const v = spawn(id, Z, sp); drive(v, 2.4, (t) => keys(v, { gas: 0.4, left: t < 0.4 ? 1 : t < 0.8 ? -1 : 0 })); expect(v.x - X, `${sp} m/s`).toBeGreaterThan(0.7); expect(Math.abs(v.heading * deg), `${sp} m/s`).toBeLessThan(5); v.dispose(); } });
  it.each(CARS)('%s gets round a street corner with the gas down', (id) => { for (const help of [false, true]) { const v = spawn(id, Z, 14), p = new Pedals(); drive(v, 3, () => { if (v.heading * deg < 88) keys(v, { gas: 1, left: 1 }, p, help ? [] : undefined); else keys(v, { gas: 1 }, p, help ? [] : undefined); }); let far = 0; expect(v.heading * deg).toBeGreaterThan(80); far = v.z - Z; expect(far, `help ${help}`).toBeLessThan(help ? 19 : 25); v.dispose(); } });
  it('never turns the wheels further than the tyres can hold', () => { for (const s of VEHICLES) for (const v of [16, 24, 34]) expect(v * v * Math.tan(steerLimit(s, v)) / s.base, `${s.id} at ${v}`).toBeLessThan(s.grip * 14.5 * 1.1); for (const s of VEHICLES) { expect(steerLimit(s, 0)).toBeGreaterThan(0.55); for (let v = 1; v < 50; v++) expect(steerLimit(s, v)).toBeLessThanOrEqual(steerLimit(s, v - 1)); } });
  it('comes back to the middle quickly', () => { let s = 1; for (let t = 0; t < 0.2; t += STEP) s = turnWheel(s, 0, 20, STEP); expect(Math.abs(s)).toBeLessThan(0.08); });
});

describe('help with driving', () => {
  it.each(CARS)('%s does not run into a car that stands in the road, even with the gas down', (id) => { for (const sp of [8, 14, 22]) { const o = spawn('marlowe', Z + 60), v = spawn(id, Z, sp, X, [o]), p = new Pedals(); let hit = 0; v.onCrash = (dv) => { hit = Math.max(hit, dv); }; drive(v, 9, () => keys(v, { gas: 1 }, p, seen([v, o])), [o]); expect(hit, `${sp} m/s`).toBe(0); expect(o.z - v.z, `${sp} m/s`).toBeLessThan(9); v.dispose(); o.dispose(); } });
  it('follows a slower car instead of ramming it', () => { const o = spawn('pip', Z + 25, 8), v = spawn('marlowe', Z, 16, X, [o]), p = new Pedals(); let hit = 0; v.onCrash = (dv) => { hit = Math.max(hit, dv); }; drive(v, 8, () => { o.throttle = o.speed < 8 ? 0.4 : 0; keys(v, { gas: 1 }, p, seen([v, o])); }, [o]); expect(hit).toBe(0); expect(v.speed).toBeGreaterThan(6); expect(o.z - v.z).toBeLessThan(16); });
  it('takes no notice of cars in the next lane, behind, or driving off faster', () => { const v = spawn('marlowe', Z, 16), at = (x: number, z: number, vz = 0): Obstacle => ({ x: X + x, z: v.z + z, vx: 0, vz, hw: 0.95, hl: 2.3, ref: {} }); for (const o of [at(3.4, 12), at(-3.4, 8), at(0, -7), at(0, 14, 24)]) expect(carefulSpeed(v, [o]), JSON.stringify([o.x - X, o.z - v.z])).toBeGreaterThan(v.speed + 0.5); expect(carefulSpeed(v, [at(0, 14)])).toBeLessThan(v.speed); });
  it('looks where the car is going, not only straight ahead', () => { const v = spawn('marlowe', Z, 10); drive(v, 0.5, () => keys(v, { gas: 0.3, left: 1 })); const r = v.spec.base / Math.tan(v.wheel), h = v.heading, side = (a: number): Obstacle => ({ x: v.x + Math.sin(h + a / 2) * 2 * r * Math.sin(a / 2), z: v.z + Math.cos(h + a / 2) * 2 * r * Math.sin(a / 2), vx: 0, vz: 0, hw: 0.95, hl: 1, ref: {} }); expect(carefulSpeed(v, [side(9 / r)]), 'on the bend').toBeLessThan(v.speed); const straight: Obstacle = { x: v.x + Math.sin(h) * 14, z: v.z + Math.cos(h) * 14, vx: 0, vz: 0, hw: 0.95, hl: 1, ref: {} }; expect(carefulSpeed(v, [straight]), 'past it').toBeGreaterThan(v.speed); });
  it('still lets a car creep out from behind another', () => { const o = spawn('marlowe', Z + 5.4), v = spawn('marlowe', Z, 0, X, [o]), p = new Pedals(); let hit = 0; v.onCrash = (dv) => { hit = Math.max(hit, dv); }; drive(v, 5, () => keys(v, { gas: 1, left: 1 }, p, seen([v, o])), [o]); expect(hit).toBe(0); expect(Math.hypot(v.x - X, v.z - Z)).toBeGreaterThan(2.5); });
  it('does nothing unless it is asked for', () => { const v = spawn('marlowe', Z, 14), p = new Pedals(); p.press(v, 1, 0); expect([v.throttle, v.brakeIn]).toEqual([1, 0]); });
});

describe('traffic behind the player', () => {
  it.each(['marlowe', 'pip', 'jeepney', 'parcel'])('%s keeps enough distance for a hard stop', (id) => {
    const w: DriveWorld = { nav, time: 0, obstacles: [], honk: () => {} }, e = city.edges.filter((q) => q.traffic && q.kind === 'avenue' && q.len > 150)[0] || city.edges.filter((q) => q.traffic && q.len > 150)[0]; let worst = 0;
    for (const back of [9, 14, 20]) { const P = (t: number) => TrafficBrain.lanePoint(e, 1, 0, t), a = P(back + 12), b = P(12), me = new Vehicle(phys, specOf('marlowe'), '#fff', a.x, a.z, a.heading), o = new Vehicle(phys, specOf(id), '#fff', b.x, b.z, b.heading); me.driver = 'player'; o.driver = 'ai'; o.brain = new TrafficBrain(w, e, 1, 0, 14); let dv = 0; o.onCrash = me.onCrash = (d) => { dv = Math.max(dv, d); };
      const l = [me, o]; me.setSpeed(12); o.setSpeed(12); for (let t = 0; t < 7; t += STEP) { w.time = t; w.obstacles = seen(l); if (t < 3.2) { me.throttle = me.speed < 12 ? 0.6 : 0; me.brakeIn = 0; } else { me.throttle = 0; me.brakeIn = 1; me.steer = 0; } for (const v of l) { v.brain?.drive(v, STEP); v.preStep(true); } phys.world.step(); for (const v of l) v.postStep(); } worst = Math.max(worst, dv); for (const v of l) v.dispose(); }
    expect(worst).toBe(0);
  });
});
