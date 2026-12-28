import fs from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { RAPIER, STEP, Physics } from '../src/game/physics';
import { generateCity } from '../src/world/citymap';
import { MIX, POOL } from '../src/game/traffic';
import { perchIn } from '../src/game/seating';
import { Vehicle } from '../src/game/vehicle';
import { settle, spot } from '../src/render/boarding';
import { astride, benchesOf, rigOf, seatOf, specOf } from '../src/render/vehicles';
import { Passengers } from '../src/game/passengers';
import type { CharView } from '../src/render/characters';
import { trace } from '../src/render/limbs';
import { setupCars } from './cars';

/** The flat ground east of the city, with nothing on it. */
let world: Physics; beforeAll(async () => { await RAPIER.init(); await setupCars(); world = new Physics({ ...generateCity(), ground: [], buildings: [], props: [] }, []); });
const put = (id: string, x = 440, z = -60) => new Vehicle(world, specOf(id), '#c8372c', x, z, 0), go = (v: Vehicle, s: number, f: (t: number) => void = () => {}) => { for (let t = 0; t < s; t += STEP) { f(t); v.preStep(false); world.world.step(); v.postStep(); } v.interpolate(1); };
/** Size of a sculpt, from the file itself. */
const bounds = (id: string) => { const b = fs.readFileSync(new URL('../src/assets/jeeps.bin', import.meta.url)), h = JSON.parse(b.toString('utf8', 8, 8 + b.readUInt32LE(4))); return h.head.size[id] as { lo: number[]; hi: number[]; tris: number[] }; };

describe('jeepneys and tricycles', () => {
  it('are for sale, and drive around and park all over the city', () => { for (const id of ['jeepney', 'tricycle']) { const s = specOf(id); expect(s.id).toBe(id); expect(s.price).toBeGreaterThan(0); expect(MIX.filter((m) => m === id).length, id).toBeGreaterThan(1); expect(Object.values(POOL).flat()).toContain(id); } });
  it('are as large as their descriptions say, with a light version for far away', () => { for (const id of ['jeepney', 'tricycle']) { const s = specOf(id), { lo, hi, tris } = bounds(id); expect(hi[2] - lo[2], id).toBeGreaterThan(s.len - 0.35); expect(hi[2] - lo[2], id).toBeLessThan(s.len + 0.35); expect(hi[0] - lo[0], id).toBeLessThan(s.wid + 0.3); expect(hi[1], id).toBeGreaterThan(s.ht - 0.25); expect(lo[1], id).toBeGreaterThan(0.1); expect(tris[0]).toBeLessThan(60000); expect(tris[1]).toBeLessThan(11000); expect(tris[2]).toBeLessThan(3000); } });
  it('have benches for passengers, inside the bodywork', () => { const j = benchesOf('jeepney'), t = benchesOf('tricycle'); expect(j.length).toBeGreaterThan(7); expect(t.length).toBeGreaterThan(0); expect(benchesOf('marlowe')).toEqual([]); for (const [id, l] of [['jeepney', j], ['tricycle', t]] as const) for (const b of l) { const s = specOf(id); expect(Math.abs(b.x)).toBeLessThan(s.wid / 2); expect(Math.abs(b.z)).toBeLessThan(s.len / 2); expect(b.y + 0.86).toBeLessThan(s.ht); } for (const b of j) expect(Math.sign(Math.sin(b.h))).toBe(-Math.sign(b.x)); });
});
describe('people riding along', () => {
  const ride = (id: string) => { const v = put(id), P = new Passengers(), out: CharView[] = []; v.driver = 'ai'; go(v, 0.6); for (let i = 0; i < 40 && P.on(v).length < 1; i++) (P as unknown as { lists: WeakMap<Vehicle, unknown> }).lists.delete(v); const eye = v.pos.clone(); P.begin(); P.draw(v, eye, 1 / 60, (c) => out.push(c)); return { v, P, out, eye }; };
  it.each([['jeepney', 2.05], ['tricycle', 1.8]])('sit under the roof of the %s from the first moment, each in their own place', (id, roof) => { for (let n = 0; n < 6; n++) { const { v, out } = ride(id); expect(out.length).toBeGreaterThan(0); for (const c of out) { const top = c.y - v.y + (c.rig.y + 0.95 + trace(c.rig.a as unknown as Float32Array).crown[1]) * c.look.scale; expect(top).toBeLessThan(roof); expect(top).toBeGreaterThan(roof - 0.45); } expect(new Set(out.map((c) => c.x.toFixed(2) + c.z.toFixed(2))).size).toBe(out.length); v.dispose(); } });
  it('are the same people the next time you look, and are not drawn from far away', () => { const { v, P, out, eye } = ride('jeepney'), again: CharView[] = []; P.begin(); P.draw(v, eye, 1 / 60, (c) => again.push(c)); expect(again.map((c) => c.look)).toEqual(out.map((c) => c.look)); const none: CharView[] = []; P.begin(); P.draw(v, eye.clone().setX(eye.x + 80), 1 / 60, (c) => none.push(c)); expect(none.length).toBe(0); v.dispose(); });
  it('get out and run when the driver is dragged out, and nobody is left on the benches', () => { const { v, P, out } = ride('jeepney'), l = P.bail(v); expect(l.length).toBe(out.length); for (const n of l) { expect(Math.abs((n.x - v.x) * Math.cos(v.heading)) > v.spec.wid / 2 || Math.abs(n.z - v.z) > v.spec.len / 2).toBe(true); expect(['flee', 'cower']).toContain(n.state); } expect(P.bail(v)).toEqual([]); expect(P.on(v)).toEqual([]); v.dispose(); });
});
describe('a jeepney', () => {
  it('takes a corner without tipping over', () => { const v = put('jeepney', 9000, 9000); v.driver = 'player'; go(v, 1); v.setSpeed(13); let low = 1; go(v, 4, () => { v.steer = 1; v.throttle = 0.6; low = Math.min(low, v.up); }); expect(low).toBeGreaterThan(0.9); expect(v.speed).toBeGreaterThan(4); v.dispose(); });
  it('has a driver at a wheel, under the roof', () => { const r = rigOf('jeepney')!, s = seatOf('jeepney')!; expect(r).toBeTruthy(); expect(s[0]).toBeGreaterThan(0.25); expect(s[3] - s[1]).toBeGreaterThan(0.86); expect(r.helm[2]).toBeGreaterThan(s[2] + 0.4); });
});
describe('a tricycle', () => {
  it('stands on three wheels: two under the bike and one under the sidecar', () => { const v = put('tricycle', 440, -20); go(v, 1.5); const at = v.wheels.map((m) => new THREE.Vector3().setFromMatrixPosition(m).sub(v.pos)); expect(at[0].x).toBeCloseTo(at[1].x, 2); expect(at[0].x).toBeGreaterThan(0.35); expect(at[0].z - at[1].z).toBeCloseTo(v.spec.base, 1); expect(at[2].x).toBeLessThan(-0.6); for (const p of at) expect(Math.abs(p.y - v.spec.wr)).toBeLessThan(0.06); v.dispose(); });
  it('does not lean into bends or fall over like a motorbike', () => { const v = put('tricycle'); v.driver = 'player'; go(v, 1); v.setSpeed(10); let low = 1; go(v, 4, () => { v.steer = 1; v.throttle = 0.6; low = Math.min(low, v.up); }); expect(Math.abs(v.tilt)).toBeLessThan(0.01); expect(v.fallen).toBe(false); expect(low).toBeGreaterThan(0.88); v.dispose(); });
  it('is ridden astride, on the bike and not in the middle', () => { expect(astride(specOf('tricycle'))).toBe(true); expect(astride(specOf('wasp'))).toBe(true); expect(astride(specOf('jeepney'))).toBe(false); const v = put('tricycle', 440, 20), p = perchIn(v, 1, null), o = settle(p, new Float32Array(48)); expect(o.x).toBeGreaterThan(0.35); expect(o.x).toBeLessThan(0.65); expect(spot(null, 1, v.spec.off).x).toBeGreaterThan(o.x + 0.3); v.dispose(); });
});
