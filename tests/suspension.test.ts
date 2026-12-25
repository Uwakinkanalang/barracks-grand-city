import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CURB, generateCity, groundHeight } from '../src/world/citymap';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { VEHICLES, specOf } from '../src/render/vehicles';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); }); beforeEach(() => { phys = new Physics(city, []); });
const run = (v: Vehicle, secs: number, each?: (t: number) => void) => { for (let t = 0; t < secs; t += STEP) { v.preStep(true); phys.world.step(); v.postStep(); v.interpolate(1); each?.(t); } };
const spawn = (id: string, x = -180, z = 300, h = Math.PI) => { const v = new Vehicle(phys, specOf(id), '#fff', x, z, h); v.driver = 'player'; return v; };
const E = new THREE.Euler(), deg = 180 / Math.PI, P = new THREE.Vector3();
/** How the body sits as drawn: nose down is positive pitch, leaning to its right is positive roll. */
const pose = (v: Vehicle) => { E.setFromQuaternion(v.quat, 'YXZ'); return { pitch: E.x * deg, roll: E.z * deg }; };
/** How far the bottom of each tyre is above the ground. */
const gaps = (v: Vehicle) => v.wheels.map((m) => { P.setFromMatrixPosition(m); return P.y - v.spec.wr - groundHeight(P.x, P.z, P.y + 0.5); });
const brake = (id: string) => { const v = spawn(id); run(v, 0.5); v.setSpeed(22); v.throttle = 0; v.brakeIn = 1; let p = 0; run(v, 0.9, () => { p = Math.max(p, pose(v).pitch); }); v.dispose(); return p; };
const corner = (id: string) => { const v = spawn(id); run(v, 0.5); v.setSpeed(16); v.throttle = 0.4; v.steer = 1; let r = 0; run(v, 0.9, () => { const q = pose(v).roll; if (Math.abs(q) > Math.abs(r)) r = q; }); v.dispose(); return r; };

describe('spring suspension', () => {
  it('noses down under braking: a soft muscle car a lot, a sports car only a little', () => { const soft = brake('brawler'), mid = brake('marlowe'), hard = brake('vanta'); expect(soft).toBeGreaterThan(mid); expect(mid).toBeGreaterThan(hard); expect(hard).toBeGreaterThan(0.4); expect(mid).toBeGreaterThan(1.4); expect(soft).toBeLessThan(6); });
  it('leans out of a corner, the soft ones most', () => { const soft = corner('ridgeback'), hard = corner('vanta'); expect(Math.sign(soft)).toBe(Math.sign(hard)); expect(soft).toBeGreaterThan(0); expect(Math.abs(soft)).toBeGreaterThan(Math.abs(hard) * 1.3); expect(Math.abs(soft)).toBeGreaterThan(1.8); expect(Math.abs(soft)).toBeLessThan(9); });
  it('rocks back after a hard stop and then comes to rest', () => { const v = spawn('marlowe'); run(v, 0.5); v.setSpeed(10); v.brakeIn = 1; const p: number[] = [], rest = pose(v).pitch; run(v, 4, () => p.push(pose(v).pitch - rest)); expect(Math.min(...p.slice(0, 180))).toBeLessThan(-0.15); expect(Math.max(...p.slice(200).map(Math.abs))).toBeLessThan(0.12); });
  it.each(VEHICLES.filter((s) => s.kind !== 'moto').map((s) => s.id))('%s soaks up a drop and settles', (id) => { const v = spawn(id); v.teleport(-180, 300, Math.PI, 0.7); let low = 9; run(v, 3, () => { low = Math.min(low, v.y); }); expect(low).toBeLessThan(-0.02); expect(low).toBeGreaterThan(-v.spec.clear - 0.015); expect(Math.abs(v.y)).toBeLessThan(0.03); expect(v.health).toBeGreaterThan(0.85); });
  it('each wheel follows the ground, with two of them up on the sidewalk', () => { const v = spawn('marlowe', -180 - 8.05, 270, Math.PI); run(v, 1.5); const g = gaps(v), y = v.wheels.map((m) => P.setFromMatrixPosition(m).y); expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(CURB * 0.7); for (const q of g) expect(Math.abs(q)).toBeLessThan(0.035); });
  it('wheels hang down in the air', () => { const v = spawn('ridgeback'); run(v, 0.5); v.teleport(-180, 300, Math.PI, 2.5); run(v, 0.12); const y = P.setFromMatrixPosition(v.wheels[0]).sub(v.pos).y; expect(y).toBeLessThan(v.spec.wr - 0.07); });
  it("another player's car keeps its wheels on the ground too", () => { const v = spawn('marlowe', -180 - 8.05, 270, Math.PI); run(v, 1.5); const q = v.quat.clone(), at = v.pos.clone(), o = new Vehicle(phys, specOf('marlowe'), '#fff', 0, 60, 0); o.puppet('x'); for (let i = 0; i < 5; i++) { o.follow(at.x, at.y, at.z, q, 0, 0, STEP); o.interpolate(1); } for (const g of gaps(o)) expect(Math.abs(g)).toBeLessThan(0.05); });
  it('a bike dives on its fork and sits back under power', () => { const v = spawn('wasp'), front = () => new THREE.Vector3().setFromMatrixPosition(v.wheels[0]).sub(v.pos).applyQuaternion(v.quat.clone().invert()).y; run(v, 1); const rest = front(); v.throttle = 1; let up = 9; run(v, 0.8, () => { up = Math.min(up, front()); }); v.setSpeed(20); v.throttle = 0; v.brakeIn = 1; let dive = 0; run(v, 0.6, () => { dive = Math.max(dive, front()); }); expect(dive - rest).toBeGreaterThan(0.015); expect(rest - up).toBeGreaterThan(0.006); expect(dive - rest).toBeLessThan(0.13); });
});
