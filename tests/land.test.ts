import { describe, expect, it } from 'vitest';
import { BOUNDS, CURB, districtAt, generateCity, groundHeight, isWater } from '../src/world/citymap';
import { LAND, RIVERS, STREETS, WALLS, coastShift, riverDepth, shores, walks, type Pt } from '../src/world/land';

const city = generateCity(), at = (e: { x1: number; z1: number; dx: number; dz: number }, t: number, off = 0) => [e.x1 + e.dx * t - e.dz * off, e.z1 + e.dz * t + e.dx * off] as const;

describe('the wider city', () => {
  it('is several times larger than the old one', () => {
    expect((BOUNDS.maxX - BOUNDS.minX) * (345 - BOUNDS.minZ)).toBeGreaterThan(4 * 896 * 749); expect(BOUNDS.maxX).toBeLessThan(1500);
  });
  it('has streets that wind', () => {
    const bent = STREETS.filter((s) => { const [a, b] = [s.pts[0], s.pts.at(-1)!], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return s.pts.some((p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l > 2.5); });
    expect(STREETS.length).toBeGreaterThan(180); expect(bent.length / STREETS.length).toBeGreaterThan(0.4);
  });
  it('joins one road network, EDSA included', () => {
    const seen = new Set([0]), stack = [0]; while (stack.length) for (const k of city.nodes[stack.pop()!].edges) for (const n of [city.edges[k].a, city.edges[k].b]) if (!seen.has(n)) { seen.add(n); stack.push(n); }
    expect(seen.size).toBe(city.nodes.length); expect(city.nodes.filter((n) => Math.abs(Math.abs(n.x) - 425) < 0.1 && n.edges.length > 2).length).toBeGreaterThan(8);
  });
  it('keeps every road dry and level', () => {
    for (const e of city.edges) if (e.kind !== 'bridge' && e.kind !== 'lane') for (let t = 0; t <= e.len; t += 3) for (const o of [-e.half + 0.6, 0, e.half - 0.6]) { const [x, z] = at(e, t, o); expect(groundHeight(x, z), `${e.name} ${x.toFixed()},${z.toFixed()}`).toBeGreaterThanOrEqual(0); }
  });
  it('leaves room beside the outermost streets before the edge of the world', () => { for (const w of walks()) { expect(Math.abs(w.x) + w.w / 2 + 3).toBeLessThan(BOUNDS.maxX); expect(w.z - w.w / 2 - 3).toBeGreaterThan(BOUNDS.minZ); } });
  it('has pavements beside the streets, one kerb high', () => {
    let n = 0; for (const s of walks()) for (const k of [-0.4, 0, 0.4]) { expect(groundHeight(s.x + s.dx * s.len * k, s.z + s.dz * s.len * k)).toBe(CURB); n++; } expect(n).toBeGreaterThan(1500);
    for (const s of walks()) for (const e of city.edges) { if (Math.abs(e.x1 - s.x) > 160 || Math.abs(e.z1 - s.z) > 160 || e.kind === 'lane') continue; const t = (s.x - e.x1) * e.dx + (s.z - e.z1) * e.dz; if (t < 0 || t > e.len) continue; expect(Math.abs((s.z - e.z1) * e.dx - (s.x - e.x1) * e.dz), `${e.name} at ${s.x.toFixed()},${s.z.toFixed()}`).toBeGreaterThan(e.half - 0.2); }
  });
});

describe('the river', () => {
  it('is water with banks one can walk out of', () => {
    let wet = 0; for (const r of RIVERS) for (const [x, z] of r.pts) { if (Math.abs(x) > LAND.x || z < LAND.north || z > 300) continue; if (isWater(x, z)) wet++; }
    expect(wet).toBeGreaterThan(80); const [x, z] = RIVERS[0].pts.find((p) => isWater(p[0], p[1]) && p[0] < 300)!; let last = groundHeight(x, z), steep = 0; for (let k = 1; k < 45; k++) { const h = groundHeight(x, z + k); steep = Math.max(steep, h - last); last = h; } expect(last).toBeGreaterThanOrEqual(0); expect(steep).toBeLessThan(0.75);
  });
  it('can be crossed on several bridges, with water under them', () => {
    const over = city.edges.filter((e) => e.kind !== 'bridge' && riverDepth(...at(e, e.len / 2)) > 8); expect(new Set(over.map((e) => e.name)).size).toBeGreaterThanOrEqual(6);
    for (const e of over) { const [x, z] = at(e, e.len / 2); expect([0, CURB]).toContain(groundHeight(x, z)); expect(groundHeight(x, z, -2)).toBeLessThan(-1.5); }
  });
});

describe('districts', () => {
  it('have the names of the real ones', () => {
    const names = new Set<string>(); for (let x = -1150; x <= 1150; x += 50) for (let z = -1100; z < 340; z += 50) names.add(districtAt(x, z));
    for (const n of ['Tondo', 'Caloocan', 'Marikina', 'Pasig', 'Parañaque', 'Makati', 'Quezon City', 'Ermita']) expect(names).toContain(n); expect(names.size).toBeGreaterThan(18);
  });
});

describe('the ground outside', () => {
  const area = (l: Pt[]) => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, inside = (l: Pt[], x: number, z: number) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > z !== l[j][1] > z && x < ((l[j][0] - l[i][0]) * (z - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
  it('covers every dry spot and leaves the water open', () => {
    const L = shores(); expect(L.length).toBe(3); expect(L.reduce((s, l) => s + area(l), 0)).toBeGreaterThan(3e6);
    for (let x = -1160; x < 1160; x += 11) for (let z = -1115; z < 330; z += 11) { const d = riverDepth(x, z), n = L.filter((l) => inside(l, x, z)).length; if (d > 1.5) expect(n, `${x},${z} wet`).toBe(0); else if (d < -1.5 && z < 330 + coastShift(x)) expect(n, `${x},${z} dry`).toBe(1); }
  });
  it('has walls along the river, but not across a street', () => { expect(WALLS.length).toBeGreaterThan(150); for (const w of WALLS) for (const e of city.edges) { if (Math.abs(e.x1 - w.x) > 60 || Math.abs(e.z1 - w.z) > 60) continue; const t = (w.x - e.x1) * e.dx + (w.z - e.z1) * e.dz; if (t > 0 && t < e.len) expect(Math.abs((w.z - e.z1) * e.dx - (w.x - e.x1) * e.dz)).toBeGreaterThan(e.half); } });
});
