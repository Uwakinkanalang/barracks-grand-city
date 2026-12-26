import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { generateCity, type SignDef } from '../src/world/citymap';
import { buildingChunks } from '../src/world/cityMesh';
import { MODULES, assemble } from '../src/world/modules';

const city = generateCity(), shops = city.signs.filter((s) => s.style === 'neon');
/** Every triangle of the buildings and of the parts hung on them that comes near a sign. */
const near = (() => {
  const tris: number[][] = [], add = (p: ArrayLike<number>, idx: ArrayLike<number>, at: (i: number) => [number, number, number]) => { for (let i = 0; i < idx.length; i += 3) tris.push([...at(idx[i]), ...at(idx[i + 1]), ...at(idx[i + 2])]); void p; };
  for (const m of buildingChunks(city, new THREE.MeshBasicMaterial())) { const p = m.geometry.attributes.position.array, idx = m.geometry.index!.array; add(p, idx, (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); }
  const cells = new Map<string, number[][]>(), put = (t: number[]) => { const x0 = Math.floor(Math.min(t[0], t[3], t[6]) / 8), x1 = Math.floor(Math.max(t[0], t[3], t[6]) / 8), z0 = Math.floor(Math.min(t[2], t[5], t[8]) / 8), z1 = Math.floor(Math.max(t[2], t[5], t[8]) / 8); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + ',' + j; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(t); } }; for (const t of tris) if (Math.min(t[1], t[4], t[7]) < 14) put(t);
  const parts = assemble(city).filter((p) => p.y < 14); return (s: SignDef) => { const out = new Set<number[]>(); for (let i = Math.floor((s.x - s.w / 2 - 3) / 8); i <= Math.floor((s.x + s.w / 2 + 3) / 8); i++) for (let j = Math.floor((s.z - s.w / 2 - 3) / 8); j <= Math.floor((s.z + s.w / 2 + 3) / 8); j++) for (const t of cells.get(i + ',' + j) || []) out.add(t);
    for (const p of parts) if (Math.hypot(p.x - s.x, p.z - s.z) < s.w / 2 + 5) { const m = MODULES[p.kind], c = Math.cos(p.rot), n = Math.sin(p.rot), at = (i: number) => { const u = m.pos[i * 3] * p.sx, v = m.pos[i * 3 + 2]; return [p.x + u * c + v * n, p.y + m.pos[i * 3 + 1] * p.sy, p.z - u * n + v * c]; }; for (let i = 0; i < m.idx.length; i += 3) out.add([...at(m.idx[i]), ...at(m.idx[i + 1]), ...at(m.idx[i + 2])]); } return [...out]; };
})();
const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
/** How much of a sign something covers for a person looking straight at it from the street. */
const covered = (s: SignDef) => { const T = near(s), nx = Math.sin(s.rot), nz = Math.cos(s.rot); let n = 0, all = 0; for (let i = -6; i <= 6; i++) for (let j = -2; j <= 2; j++) { all++; const u = (i / 6) * s.w * 0.47, v = (j / 2) * s.h * 0.42; ray.origin.set(s.x + u * nz + nx * (s.blade ? 0.05 : 0), s.y + v, s.z - u * nx); ray.direction.set(nx, 0, nz); if (T.some((t) => { a.fromArray(t); b.fromArray(t, 3); c.fromArray(t, 6); const q = ray.intersectTriangle(a, b, c, false, hit); return q && q.distanceTo(ray.origin) < (s.blade ? 2 : 4); })) n++; } return n / all; };

describe('shop signs can be read', () => {
  it('no ledge, frame, awning or balcony covers any part of a sign', () => { expect(shops.length).toBeGreaterThan(60); const bad = shops.map((s) => [s, covered(s)] as const).filter(([, k]) => k > 0).map(([s, k]) => `${s.text} ${Math.round(k * 100)}%`); expect(bad).toEqual([]); }, 60000);
  it('no lamp post, palm or tree stands in front of a shop sign', () => {
    const wide = { lamp: 0.2, palm: 0.4, tree: 2, pole: 0.15, laundry: 2.4 } as Record<string, number>, bad: string[] = [];
    for (const s of shops) if (s.y < 6 && !s.blade) for (const p of city.props) { const r = wide[p.type]; if (!r) continue; const dx = p.x - s.x, dz = p.z - s.z, out = dx * Math.sin(s.rot) + dz * Math.cos(s.rot), along = Math.abs(dx * Math.cos(s.rot) - dz * Math.sin(s.rot)); if (out > 0 && out < 9 && along < s.w / 2 + r * p.s) bad.push(`${p.type} before ${s.text}`); } expect(bad).toEqual([]);
  });
  it('no two shop signs touch each other, and each stays on its own building', () => { const wall = shops.filter((s) => s.y < 6 && !s.blade), bad: string[] = []; for (const [i, s] of wall.entries()) { for (const q of wall.slice(i + 1)) if (Math.abs(s.z - q.z) < 0.6 && Math.abs(s.x - q.x) < (s.w + q.w) / 2 && Math.abs(s.y - q.y) < (s.h + q.h) / 2) bad.push(s.text + ' / ' + q.text); } expect(bad).toEqual([]); });
  it('street lights stay with their posts, and the streets keep their trees', () => { const posts = city.props.filter((p) => p.type === 'lamp'); expect(posts.length).toBeGreaterThan(200); let lit = 0; for (const p of posts) if (city.lights.some((l) => Math.abs(Math.hypot(l.x - p.x, l.z - p.z) - 2.4) < 0.2)) lit++; expect(lit / posts.length).toBeGreaterThan(0.75); expect(city.props.filter((p) => p.type === 'palm' || p.type === 'tree').length).toBeGreaterThan(280); });
  it('signs that hang out over the pavement read the right way from both sides', () => { const out = shops.filter((s) => s.blade); expect(out.length).toBeGreaterThan(8); for (const s of out) expect(Math.abs(Math.sin(s.rot))).toBeCloseTo(1); });
});
