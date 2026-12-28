import { beforeAll, describe, expect, it } from 'vitest';
import { G_STATIC, Physics, RAPIER } from '../src/game/physics';
import { Walker } from '../src/game/walker';
import { MARKS, LEGEND, poiMark } from '../src/ui/marks';
import { houses } from '../src/world/barrio';
import { generateCity, groundHeight } from '../src/world/citymap';
import { inPark, quarterAt, riverDepth, roadGap } from '../src/world/land';
import { landTriangles } from '../src/world/landMesh';
import { Nav } from '../src/world/nav';
import { GATEWAY, GRID, PLAZA, STAGE, inPlaza, tile, tileAt } from '../src/world/plaza';

const city = generateCity(), nav = new Nav(city), DT = 1 / 60; let phys: Physics;
beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, landTriangles()); phys.world.step(); }, 60000);
const rim = (n = 12) => Array.from({ length: n + 1 }, (_, i) => i / n - 0.5).flatMap((t) => [[PLAZA.x + t * PLAZA.w, PLAZA.z - PLAZA.d / 2], [PLAZA.x + t * PLAZA.w, PLAZA.z + PLAZA.d / 2], [PLAZA.x - PLAZA.w / 2, PLAZA.z + t * PLAZA.d], [PLAZA.x + PLAZA.w / 2, PLAZA.z + t * PLAZA.d]]);

describe('the numbered ground', () => {
  it('has a hundred tiles in rows of ten, side by side', () => { const all = Array.from({ length: 100 }, (_, i) => tile(i + 1)); expect(new Set(all.map((t) => t.x + ',' + t.z)).size).toBe(100); expect(tile(2).z).toBe(tile(1).z); expect(Math.abs(tile(2).x - tile(1).x)).toBeCloseTo(GRID.size); expect(Math.abs(tile(11).z - tile(1).z)).toBeCloseTo(GRID.size); expect(tile(11).x).toBeCloseTo(tile(1).x); });
  it('counts from the stage to the back, from left to right for whoever looks at the stage', () => { const to = Math.sign(STAGE.z - GRID.z); expect((tile(1).z - tile(91).z) * to).toBeGreaterThan(40); /* looking along +z, the right hand is at -x */ expect((tile(10).x - tile(1).x) * to).toBeLessThan(-40); });
  it('tells which number someone stands on, and nothing beside the tiles', () => { for (const n of [1, 10, 11, 57, 91, 100]) { const t = tile(n); expect(tileAt(t.x, t.z)).toBe(n); expect(tileAt(t.x + GRID.size * 0.45, t.z - GRID.size * 0.45)).toBe(n); } expect(tileAt(GRID.x, GRID.z + GRID.size * 5.2)).toBe(0); expect(tileAt(0, 0)).toBe(0); });
  it('is large enough for a crowd', () => { expect(GRID.size).toBeGreaterThanOrEqual(4); expect(PLAZA.w * PLAZA.d).toBeGreaterThan(7000); });
});
describe('the plaza', () => {
  it('takes one of the parks: no house, street or river is touched', () => { for (const [x, z] of rim()) { expect(roadGap(x, z), `${x},${z}`).toBeGreaterThan(0); expect(riverDepth(x, z)).toBeLessThan(-3); } expect(inPark(PLAZA.x, PLAZA.z)).toBe(true); expect(quarterAt(PLAZA.x, PLAZA.z)).toBe('Bay City'); for (const h of houses()) expect(inPlaza(h.x, h.z, Math.min(h.w, h.d) / 2), h.kind).toBe(false); });
  it('keeps the tiles and the steps to the stage free', () => { const on = (x: number, z: number, r: number) => Math.abs(x - GRID.x) < GRID.size * 5 + r && Math.abs(z - GRID.z) < GRID.size * 5 + r; for (const p of city.props) expect(on(p.x, p.z, 1), p.type).toBe(false); for (const s of city.slots) expect(on(s.x, s.z, 2), s.pool).toBe(false); for (const p of city.props) expect(Math.abs(p.x - STAGE.x) < 5 && p.z > GRID.z + 20 && p.z < STAGE.z, p.type).toBe(false); });
  it('has nothing standing in the way in', () => { for (const p of city.props) if (Math.abs(p.x - GATEWAY.x) < GATEWAY.half - 0.5 && p.z > PLAZA.z - PLAZA.d / 2 - 9 && p.z < GATEWAY.z + 4) expect(p.type).toBe('lamp'); });
  it('has carts, tables, benches, lamps and trees around them', () => { const n: Record<string, number> = {}; for (const p of city.props) if (inPlaza(p.x, p.z)) n[p.type] = (n[p.type] || 0) + 1; for (const k of ['cart', 'umbrella', 'table', 'bench', 'lamp']) expect(n[k], k).toBeGreaterThan(2); expect((n.tree || 0) + (n.palm || 0)).toBeGreaterThan(6); expect(city.lights.filter((l) => inPlaza(l.x, l.z)).length).toBeGreaterThan(5); });
  it('has an address with a symbol of its own, and can be driven to', () => { const q = city.pois.find((p) => p.type === 'event')!; expect(q).toBeTruthy(); expect(inPlaza(q.x, q.z, 3)).toBe(true); const m = poiMark(q, false)!; expect(MARKS[m.mark]).toBeTruthy(); expect(LEGEND.some((l) => l.marks.some((k) => k.mark === m.mark))).toBe(true); expect(nav.nearestEdge(q.x, q.z)).toBeTruthy(); expect(nav.inside(q.x, q.z, 1)).toBe(false); expect(city.signs.some((s) => /EVENT/.test(s.text) && inPlaza(s.x, s.z, 1))).toBe(true); });
});
describe('the stage', () => {
  const top = (x: number, z: number, from = 6) => from - phys.cast(x, from, z, 0, -1, 0, 20, G_STATIC);
  it('is a solid floor above the crowd', () => { expect(STAGE.w).toBeGreaterThanOrEqual(24); for (const u of [-0.4, 0, 0.4]) for (const v of [-0.3, 0, 0.3]) expect(top(STAGE.x + u * STAGE.w, STAGE.z + v * STAGE.d)).toBeCloseTo(STAGE.h, 1); });
  const walk = (x: number, z: number, dx: number, dz: number, s: number) => { const w = new Walker(phys); w.place(x, 0.1, z); phys.world.step(); for (let t = 0; t < s; t += DT) { w.move(dx * 3.4, w.grounded ? -1.5 : -6, dz * 3.4, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } return w; };
  it('can be walked onto from the front and from both sides', () => {
    const f = walk(STAGE.x, STAGE.z - STAGE.d / 2 - 5, 0, 1, 2.6); expect(f.y).toBeCloseTo(STAGE.h, 1); expect(f.z).toBeGreaterThan(STAGE.z - STAGE.d / 2 + 1);
    for (const s of [-1, 1]) { const w = walk(STAGE.x + s * (STAGE.w / 2 + 4.6), STAGE.z + STAGE.side, -s, 0, 2.4); expect(w.y, `${s}`).toBeCloseTo(STAGE.h, 1); }
  });
  it('has a wall behind it and towers beside it', () => { const y = STAGE.h + 2; expect(phys.cast(STAGE.x, y, STAGE.z, 0, 0, 1, 20, G_STATIC)).toBeLessThan(STAGE.d / 2 + 0.5); expect(phys.cast(STAGE.x, y, STAGE.z, 0, 0, 1, 20, G_STATIC)).toBeGreaterThan(3); expect(phys.cast(STAGE.x, y, STAGE.z, 0, 0, -1, 20, G_STATIC)).toBe(-1); });
  it('is in the way of people on foot in the streets, who walk around it', () => { expect(nav.inside(STAGE.x, STAGE.z)).toBe(true); expect(nav.clear(STAGE.x - 30, STAGE.z, STAGE.x + 30, STAGE.z)).toBe(false); expect(nav.clear(GRID.x - 24, GRID.z, GRID.x + 24, GRID.z)).toBe(true); });
  it('has a roof people can stand on', () => { expect(top(STAGE.x + 3, STAGE.z, 30)).toBeGreaterThan(7); });
});
