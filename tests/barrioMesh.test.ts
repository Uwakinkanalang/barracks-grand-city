import { describe, expect, it } from 'vitest';
import { GRAIN, Tight } from '../src/render/tight';
import { houses } from '../src/world/barrio';
import { detail, shells, tiles } from '../src/world/barrioMesh';

const H = houses(), T = tiles(H);
/** Every face must look the way its normal says, or it cannot be seen. */
const faces = (m: Tight) => { let bad = 0; for (let q = 0; q < m.quads; q++) { const p = [0, 1, 2, 3].map((k) => m.point(q * 4 + k)), n = m.normal(q * 4), cross = (a: number[], b: number[], c: number[]) => { const u = [0, 1, 2].map((i) => b[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - a[i]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }, a = cross(p[0], p[1], p[2]), b = cross(p[0], p[2], p[3]), s = [0, 1, 2].map((i) => a[i] + b[i]), l = Math.hypot(...s); if (l > 1e-4 && (s[0] * n[0] + s[1] * n[1] + s[2] * n[2]) / l < 0.6) bad++; } return bad; };

describe('compact geometry', () => {
  it('keeps every corner to within half a centimetre, in less than half the room', () => {
    const m = new Tight('wall'); m.origin(700, -500); m.frame(712.345, -498.765, 0.7); m.box(1, 2, 3, 4, 5, 6, '#c08040', { layer: 3 }); const c = Math.cos(0.7), s = Math.sin(0.7), u = 1 - 2, v = 3 + 3, p = m.point(0); expect(p[0]).toBeCloseTo(712.345 + u * c + v * s, 1); expect(Math.abs(p[0] - (712.345 + u * c + v * s))).toBeLessThanOrEqual(GRAIN); expect(Math.abs(p[1] - 2)).toBeLessThanOrEqual(GRAIN);
    const g = m.geometry(), bytes = Object.values(g.attributes).reduce((t, a) => t + a.array.byteLength, 0) / m.quads / 4; expect(bytes).toBeLessThanOrEqual(26);
  });
  it('can be used again for the next piece', () => { const m = new Tight('trim'); m.origin(0, 0); m.frame(0, 0, 0); for (let k = 0; k < 3000; k++) m.box(0, 0, 0, 1, 1, 1, '#fff'); const a = m.geometry(); m.clear(); m.box(0, 0, 0, 1, 1, 1, '#fff'); const b = m.geometry(); expect(a.drawRange.count).toBeGreaterThan(b.drawRange.count * 100); expect(b.index).toBe(a.index); });
});
describe('the houses as drawn', () => {
  it('hold every house once, in tiles that can be left out one by one', () => { expect(T.reduce((s, t) => s + t.houses.length, 0)).toBe(H.length); expect(T.length).toBeLessThan(520); for (const t of T) for (const h of t.houses) expect(Math.hypot(h.x - t.x, h.z - t.z)).toBeLessThanOrEqual(t.r); });
  it('show their outsides', () => { const m = new Tight('wall'); for (const t of T.filter((_, i) => i % 9 === 0)) { m.clear(); m.origin(t.x, t.z); shells(m, t.houses); expect(m.quads).toBeGreaterThan(0); expect(faces(m), `${t.x},${t.z}`).toBe(0); } });
  it('stay light from afar', () => { const m = new Tight('wall'); let q = 0; for (const t of T) { m.clear(); m.origin(t.x, t.z); shells(m, t.houses); q += m.quads; } expect(q * 2).toBeLessThan(H.length * 30); });
  it('get their doors, signs and grilles close by', () => { const m = new Tight('trim'), l = T.filter((_, i) => i % 11 === 0); for (const t of l) { m.clear(); m.origin(t.x, t.z); detail(m, t.houses); if (!t.tall) expect(m.quads).toBeGreaterThan(t.houses.length); expect(faces(m), `${t.x},${t.z}`).toBe(0); } });
  it('are built in a moment', () => { const m = new Tight('trim'), t = [...T].sort((a, b) => b.houses.length - a.houses.length)[0], t0 = performance.now(); for (let k = 0; k < 20; k++) { m.clear(); m.origin(t.x, t.z); detail(m, t.houses); m.geometry(); } expect((performance.now() - t0) / 20).toBeLessThan(6); });
});
