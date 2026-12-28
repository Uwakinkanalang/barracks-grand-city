import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Footholds } from '../src/game/footholds';
import { G_CAR, G_LEDGE, G_STATIC, Physics, RAPIER } from '../src/game/physics';
import { Walker } from '../src/game/walker';
import { Tight } from '../src/render/tight';
import { spot, type House } from '../src/world/barrio';
import { detail, shells } from '../src/world/barrioMesh';
import { generateCity, groundHeight } from '../src/world/citymap';
import { buildingChunks } from '../src/world/cityMesh';
import { assemble } from '../src/world/modules';
import { Mould } from '../src/world/mould';

const city = generateCity(), DT = 1 / 60, ALL = G_STATIC | G_LEDGE; let phys: Physics, holds: Footholds, walls: THREE.Mesh[];
beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); const mould = new Mould(); walls = buildingChunks(city, new THREE.MeshBasicMaterial(), mould); holds = new Footholds(phys, { lumps: mould.list, houses: city.houses, placed: assemble(city) }); phys.world.step(); }, 60000);
/** Everything around a place becomes solid. */
const at = (x: number, z: number) => { holds.settle(x, z); phys.world.step(); };
const solid = (x: number, z: number, from: number, mask = ALL) => { const t = phys.cast(x, from, z, 0, -1, 0, from + 5, mask); return t < 0 ? -5 : from - t; };
const walker = (x: number, y: number, z: number) => { const w = new Walker(phys); w.place(x, y, z); phys.world.step(); return w; };
const move = (w: Walker, vx: number, vz: number, s: number, vy = -1.5) => { for (let i = 0; i < s * 60; i++) { w.move(vx, w.grounded ? Math.max(vy, -1.5) : vy, vz, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } };
const fly = (w: Walker, vx: number, vy: number, vz: number, s: number) => { for (let i = 0; i < s * 60; i++) { w.fly(vx, vy, vz, DT, (x, z) => groundHeight(x, z)); phys.world.step(); } };
/** How high the drawn triangles reach over a point. */
type Tri = Float64Array; const over = (T: Tri, x: number, z: number) => { let top = -9; for (let i = 0; i < T.length; i += 9) { const ax = T[i], az = T[i + 2], bx = T[i + 3], bz = T[i + 5], cx = T[i + 6], cz = T[i + 8], d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(d) < 1e-6) continue; const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d; if (u < 0 || v < 0 || u + v > 1) continue; top = Math.max(top, T[i + 1] + u * (T[i + 4] - T[i + 1]) + v * (T[i + 7] - T[i + 1])); } return top; };
const drawnHouse = (h: House): Tri => { const out: number[] = []; for (const f of [shells, detail]) { const m = new Tight(f === shells ? 'wall' : 'trim'); m.origin(h.x, h.z); f(m, [h]); for (let q = 0; q < m.quads; q++) for (const k of [0, 1, 2, 0, 2, 3]) out.push(...m.point(q * 4 + k)); } return Float64Array.from(out); };
const pick = <T>(l: T[], n: number) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / n)) === 0);

describe('roofs hold whoever is on them', () => {
  it('sloped ones as high as they look, on both sides of the ridge', () => {
    for (const h of pick(city.houses.filter((q) => q.roof === 'gable' && q.kind !== 'court'), 12)) { const T = drawnHouse(h); for (const [u, v] of [[0, 0], [0.3, 0.3], [-0.3, 0.32], [0.1, -0.4]]) { const [x, z] = spot(h, u * h.w, v * h.d); at(x, z); const look = over(T, x, z), w = walker(x, look + 1.2, z); move(w, 0, 0, 1.2, -5); expect(Math.abs(w.y - look), `${h.kind} at ${h.x.toFixed()},${h.z.toFixed()}`).toBeLessThan(0.12); expect(w.grounded).toBe(true); } }
  });
  it('and can be walked up and down without sinking in', () => {
    const h = city.houses.find((q) => q.roof === 'gable' && q.kind === 'house' && Math.min(q.w, q.d) > 7)!, T = drawnHouse(h), wide = h.w >= h.d, [x0, z0] = spot(h, wide ? 0 : -h.w * 0.45, wide ? -h.d * 0.45 : 0), [x1, z1] = spot(h, wide ? 0 : h.w * 0.45, wide ? h.d * 0.45 : 0), l = Math.hypot(x1 - x0, z1 - z0); at(h.x, h.z); const w = walker(x0, over(T, x0, z0) + 0.1, z0); move(w, 0, 0, 0.3); let worst = 0, top = 0; for (let i = 0; i < (l / 3.4) * 60; i++) { move(w, ((x1 - x0) / l) * 3.4, ((z1 - z0) / l) * 3.4, DT); const d = over(T, w.x, w.z) - w.y; worst = Math.max(worst, d); top = Math.max(top, w.y); } expect(worst).toBeLessThan(0.16); expect(top).toBeGreaterThan(h.y + h.h + Math.min(h.w, h.d) * 0.2); expect(Math.hypot(w.x - x1, w.z - z1)).toBeLessThan(0.6);
  });
  it('and the wall around a flat one keeps them from walking through it, but can be jumped onto', () => {
    const big = pick(city.buildings.filter((b) => b.solid && b.roof === 'parapet' && b.w > 14), 5).map((b) => ({ x: b.x + b.w / 2 - 2, z: b.z + b.d * 0.37, y: b.y + b.h, dx: 1, dz: 0, edge: 2 })), small = pick(city.houses.filter((h) => h.kind === 'house' && h.roof === 'flat'), 6).map((h) => { const [x, z] = spot(h, h.w / 2 - 1.2, h.d * 0.36), [ex, ez] = spot(h, h.w / 2, h.d * 0.36), l = Math.hypot(ex - x, ez - z); return { x, z, y: h.y + h.h, dx: (ex - x) / l, dz: (ez - z) / l, edge: l }; });
    let tried = 0; for (const s of [...big, ...small]) { at(s.x, s.z); if (Math.abs(solid(s.x, s.z, s.y + 3) - s.y) > 0.05) continue; tried++; const w = walker(s.x, s.y + 0.05, s.z); move(w, s.dx * 3, s.dz * 3, 2); const gone = (w.x - s.x) * s.dx + (w.z - s.z) * s.dz; expect(w.y).toBeCloseTo(s.y, 1); expect(gone).toBeLessThan(s.edge - 0.2); for (let i = 0, v = 7.4; i < 24; i++, v -= 21 * DT) { w.move(s.dx * 3, v, s.dz * 3, DT, 0); phys.world.step(); } expect(w.y).toBeGreaterThan(s.y + 0.4); } expect(tried).toBeGreaterThan(6);
  });
  /** Washing, bare iron and other thin things can be walked through. */
  const misses = (T: Tri, points: [number, number][]) => { let n = 0; for (const [x, z] of points) { const look = over(T, x, z); if (look < 1) continue; const hold = solid(x, z, look + 0.6); if (look - hold > 0.2) n++; } return n / points.length; };
  it('everywhere on the houses outside EDSA: what is drawn is what holds', () => {
    const bad: string[] = []; for (const kind of ['house', 'shop', 'flats', 'mall', 'podium', 'tower', 'church', 'belfry', 'school', 'court']) for (const h of pick(city.houses.filter((q) => q.kind === kind), kind === 'house' || kind === 'shop' ? 60 : 8)) { at(h.x, h.z); const T = drawnHouse(h), P: [number, number][] = []; for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) P.push(spot(h, (i / 20.03) * (h.w + 2), (j / 20.03) * (h.d + 2)) as [number, number]); const m = misses(T, P); if (m > 0.05) bad.push(`${h.kind} ${h.x.toFixed()},${h.z.toFixed()}: ${(m * 100).toFixed()}%`); } expect(bad).toEqual([]);
  }, 60000);
  it('and on every building in the middle of the city', () => {
    const bad: string[] = []; for (const mesh of walls) { const parts = mesh.userData.parts as typeof city.buildings, p = mesh.geometry.attributes.position.array, idx = mesh.geometry.index!.array; for (const b of parts) { if (!b.solid) continue; at(b.x, b.z); const X = b.w / 2 + 1.6, Z = b.d / 2 + 1.6, tri: number[] = []; for (let i = 0; i < idx.length; i += 3) { const q = [0, 1, 2].flatMap((k) => [p[idx[i + k] * 3], p[idx[i + k] * 3 + 1], p[idx[i + k] * 3 + 2]]); if (Math.min(q[0], q[3], q[6]) < b.x + X && Math.max(q[0], q[3], q[6]) > b.x - X && Math.min(q[2], q[5], q[8]) < b.z + Z && Math.max(q[2], q[5], q[8]) > b.z - Z) tri.push(...q); } const P: [number, number][] = []; for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) P.push([b.x + (i / 9) * X * 0.98, b.z + (j / 9) * Z * 0.98]); const m = misses(Float64Array.from(tri), P); if (m > 0.04) bad.push(`${b.roof} layer ${b.layer} at ${b.x.toFixed()},${b.z.toFixed()}: ${(m * 100).toFixed()}%`); } } expect(bad).toEqual([]);
  }, 90000);
});
describe('things over the pavement', () => {
  it('hold people, but let cameras, shots and cars pass', () => { const h = city.houses.find((q) => q.kind === 'podium')!, [x, z] = spot(h, h.w * 0.2, h.d / 2 + 0.6); at(x, z); expect(solid(x, z, 5.5)).toBeCloseTo(4.5, 1); expect(solid(x, z, 5.5, G_STATIC | G_CAR)).toBeLessThan(1); });
});
describe('flying', () => {
  it('stops at walls, from slow to as fast as it goes', () => { for (const v of [13, 38, 75]) for (const b of pick(city.buildings.filter((q) => q.solid && q.y < 1 && q.h > 20), 6)) { at(b.x, b.z); const y = b.y + b.h * 0.6, w = walker(b.x + b.w / 2 + 12, y, b.z); fly(w, -v, 0, 0, 1.5); expect(w.x, `${v} m/s`).toBeGreaterThan(b.x + b.w / 2 + 0.2); expect(w.y).toBeGreaterThan(y - 0.5); } });
  it('stops at roofs, flat and sloped, and above at what is overhead', () => {
    for (const v of [13, 75]) { const b = city.buildings.find((q) => q.solid && q.roof === 'parapet' && q.h > 15 && q.w > 14)!; at(b.x, b.z); const w = walker(b.x, b.y + b.h + 20, b.z + 0.3); fly(w, 0, -v, 0, 3); expect(w.y).toBeGreaterThan(b.y + b.h - 0.02); const h = city.houses.find((q) => q.roof === 'gable' && q.kind === 'house')!, T = drawnHouse(h), [x, z] = spot(h, h.w * 0.2, h.d * 0.2); at(x, z); const q = walker(x, over(T, x, z) + 15, z); fly(q, 0, -v, 0, 2); expect(q.y).toBeGreaterThan(over(T, q.x, q.z) - 0.12); }
    const h = city.houses.find((q) => q.kind === 'podium')!, [x, z] = spot(h, h.w * 0.2, h.d / 2 + 0.5); at(x, z); const w = walker(x, 0.2, z); fly(w, 0, 13, 0, 1); expect(w.y).toBeLessThan(4.15 - 1.7);
  });
  it('slides along a wall and over the edge of a roof', () => { const b = city.buildings.find((q) => q.solid && q.y < 1 && q.roof === 'parapet' && q.h > 20 && q.w > 14)!; at(b.x, b.z); const w = walker(b.x + b.w / 2 + 1.5, b.y + b.h - 6, b.z); fly(w, -9, 9, 0, 2.5); expect(w.y).toBeGreaterThan(b.y + b.h); expect(w.x).toBeLessThan(b.x + b.w / 2); });
});
describe('what is solid follows the player around', () => {
  it('and is taken away again behind them, so that it never becomes much', () => { holds.settle(5000, 5000); const none = phys.world.colliders.len(); let most = 0; for (let x = -900; x <= 900; x += 7) { holds.update(x, 60); most = Math.max(most, phys.world.colliders.len()); } expect(most - none).toBeLessThan(80); expect(most - none).toBeGreaterThan(4); holds.settle(5000, 5000); expect(phys.world.colliders.len()).toBe(none); });
  it('and is there in time even for someone flying as fast as they can', () => { holds.settle(-700, -40); for (let x = -700; x < 700; x += 75 / 60) { holds.update(x, -40); expect(holds.missing(x, -40, 14), String(x)).toBe(0); } });
});
