import { describe, expect, it } from 'vitest';
import { F, generateCity } from '../src/world/citymap';
import { MODULES, assemble, type Placed } from '../src/world/modules';

const city = generateCity(), all = assemble(city), of = (i: number) => all.filter((p) => p.building === i), solid = city.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.solid && b.layer !== F.plain && b.w >= 6 && b.h > 3);
/** The corners of the space a part takes up, in the city. */
const bounds = (p: Placed) => { const m = MODULES[p.kind], c = Math.cos(p.rot), s = Math.sin(p.rot), x: number[] = [], z: number[] = []; for (const u of [m.lo[0] * p.sx, m.hi[0] * p.sx]) for (const v of [m.lo[2], m.hi[2]]) { x.push(p.x + u * c + v * s); z.push(p.z - u * s + v * c); } return { x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z), y0: p.y + m.lo[1] * p.sy, y1: p.y + m.hi[1] * p.sy }; };

describe('modular buildings', () => {
  it('are put together from a kit of at least twenty parts, and every part is used', () => { const kinds = Object.keys(MODULES); expect(kinds.length).toBeGreaterThanOrEqual(20); const used = new Set(all.map((p) => p.kind)); for (const k of kinds) expect(used.has(k), k).toBe(true); });
  it('come out the same for every player', () => { expect(assemble(generateCity())).toEqual(all); });
  it('nearly all have parts, and neighbours are rarely alike', () => { const kits = solid.map(({ i }) => [...new Set(of(i).map((p) => p.kind))].sort().join()); expect(kits.filter(Boolean).length / kits.length).toBeGreaterThan(0.9); expect(new Set(kits).size).toBeGreaterThan(40); });
  it('parts stay on their own building, between the ground and just above the roof', () => { for (const p of all) { const b = city.buildings[p.building], q = bounds(p), out = 2.3; expect(q.x0, p.kind).toBeGreaterThan(b.x - b.w / 2 - out); expect(q.x1, p.kind).toBeLessThan(b.x + b.w / 2 + out); expect(q.z0, p.kind).toBeGreaterThan(b.z - b.d / 2 - out); expect(q.z1, p.kind).toBeLessThan(b.z + b.d / 2 + out); expect(q.y0, p.kind).toBeGreaterThan(b.y - 0.05); expect(q.y1, p.kind).toBeLessThan(b.y + b.h + 5); } });
  it('nothing low sticks out far enough to walk through', () => { for (const p of all) { const m = MODULES[p.kind], b = city.buildings[p.building]; if (p.roof || p.y + m.lo[1] * p.sy > b.y + 2.3) continue; expect(m.hi[2], p.kind).toBeLessThanOrEqual(0.32); } });
  it('no part covers a sign or grows into the house next door', () => {
    const near = new Map<number, Placed[]>(); for (const p of all) { const k = Math.round(p.x / 20) * 1000 + Math.round(p.z / 20); near.set(k, [...(near.get(k) || []), p]); } let bad = 0;
    for (const s of city.signs) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of near.get((Math.round(s.x / 20) + i) * 1000 + Math.round(s.z / 20) + j) || []) { const q = bounds(p), c = Math.abs(Math.cos(s.rot)), n = Math.abs(Math.sin(s.rot)), hx = (s.w * c) / 2, hz = (s.w * n) / 2; if (q.x1 > s.x - hx + 0.05 && q.x0 < s.x + hx - 0.05 && q.z1 > s.z - hz && q.z0 < s.z + hz && q.y1 > s.y - s.h / 2 + 0.05 && q.y0 < s.y + s.h / 2 - 0.05) bad++; } expect(bad).toBe(0);
    let inside = 0; for (const p of all) if (!p.roof) { const m = MODULES[p.kind], d = m.hi[2] / 2 + 0.05, x = p.x + Math.sin(p.rot) * d, z = p.z + Math.cos(p.rot) * d, y = p.y + ((m.lo[1] + m.hi[1]) / 2) * p.sy; if (city.buildings.some((b, i) => i !== p.building && b.solid && Math.abs(x - b.x) < b.w / 2 - 0.05 && Math.abs(z - b.z) < b.d / 2 - 0.05 && y > b.y && y < b.y + b.h)) inside++; } expect(inside).toBe(0);
  });
  it('keeps the city light enough to draw', () => { let tris = 0; for (const p of all) tris += MODULES[p.kind].idx.length / 3; expect(all.length).toBeLessThan(30000); const box = all.filter((p) => Math.hypot(p.x, p.z - 40) < 110).reduce((n, p) => n + MODULES[p.kind].idx.length / 3, 0); expect(box).toBeLessThan(420000); expect(tris).toBeGreaterThan(0); });
});
