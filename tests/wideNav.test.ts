import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city);

describe('finding the way in the wider city', () => {
  it('finds the same closest road as looking at all of them', () => {
    const rng = new Rng(5); for (let i = 0; i < 400; i++) { const x = rng.range(-1300, 1300), z = rng.range(-1250, 740), only = i % 3 ? undefined : (e: { traffic: boolean; kind: string }) => e.traffic && e.kind !== 'freeway'; let best = 1e9; for (const e of city.edges) { if (only && !only(e)) continue; const t = Math.max(0, Math.min(e.len, (x - e.x1) * e.dx + (z - e.z1) * e.dz)); best = Math.min(best, Math.hypot(x - e.x1 - e.dx * t, z - e.z1 - e.dz * t)); } expect(nav.nearestEdge(x, z, only).dist).toBeCloseTo(best, 6); }
  });
  it('gives the roads around a spot', () => {
    const l = nav.around(-700, -500, 100); expect(l.length).toBeGreaterThan(8); expect(new Set(l).size).toBe(l.length); for (const e of l) expect(Math.min(Math.hypot(e.x1 + 700, e.z1 + 500), Math.hypot(e.x2 + 700, e.z2 + 500))).toBeLessThan(230);
  });
  it('routes over the river by a bridge, and quickly', () => {
    const r = nav.route(-900, -900, 200, -300); expect(r.length).toBeGreaterThan(10); expect(r.at(-1)).toEqual({ x: 200, z: -300 });
    const t = performance.now(); for (let i = 0; i < 20; i++) nav.route(-1100, 300, 1100 - i, -1050); expect((performance.now() - t) / 20).toBeLessThan(12);
  });
  it('takes a short way', () => { const r = nav.route(-1133, 315, 1133, 315); let d = 0; for (let i = 1; i < r.length; i++) d += Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z); expect(d).toBeLessThan(2900); });
});
