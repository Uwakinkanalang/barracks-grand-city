import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { F, generateCity } from '../src/world/citymap';
import { GI, bakeBounce } from '../src/world/bounce';

const city = generateCity(), t0 = performance.now(), D = bakeBounce(city), took = performance.now() - t0, N = GI.n;
/** What the bake stored for a spot: the colour and share of the view taken up by walls toward +x, -x, +z and -z, and the ground. */
const at = (x: number, z: number, layer: number) => { const i = Math.floor(((x - GI.x) / GI.size + 0.5) * N), j = Math.floor(((z - GI.z) / GI.size + 0.5) * N), o = (layer * N * N + j * N + i) * 4; return [...D.slice(o, o + 4)].map((v) => v / 255); };
const around = (x: number, z: number) => [0, 1, 2, 3].map((l) => at(x, z, l)[3]);
describe('bounced light', () => {
  it('is worked out quickly', () => { expect(took).toBeLessThan(900); expect(D.length).toBe(N * N * 4 * 5); });
  it('next to a wall, the light coming back from it has the colour of that wall', () => {
    const warm: number[] = [], cool: number[] = []; for (const b of city.buildings.filter((q) => q.solid && q.y < 1 && q.h > 8 && q.w > 12 && q.layer === F.brick)) { const z = b.z + b.d / 2 + 5; if (city.buildings.some((q) => q !== b && Math.abs(q.x - b.x) < q.w / 2 + 6 && Math.abs(q.z - z) < q.d / 2 + 6)) continue; const [r, , bl, a] = at(b.x, z, 3); expect(a).toBeGreaterThan(0.3); const c = new THREE.Color(b.tint), k = c.r / c.b; if (k > 1.6) warm.push(r / bl); else if (k < 1) cool.push(r / bl); }
    const avg = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length; expect(warm.length).toBeGreaterThan(3); expect(cool.length).toBeGreaterThan(3); expect(avg(warm)).toBeGreaterThan(avg(cool) * 1.25); expect(warm.filter((v) => v > avg(cool)).length / warm.length).toBeGreaterThan(0.85); // the rest look out on a house of another colour next door as well
  });
  it('there is none out at sea, and more sky over a square than in a side street', () => { expect(Math.max(...around(300, 480))).toBe(0); const tight: number[] = [], open: number[] = []; for (const b of city.buildings.filter((q) => q.solid && q.y < 1 && q.h > 20)) tight.push(around(b.x, b.z + b.d / 2 + 4).reduce((s, v) => s + v, 0)); for (const p of city.props.filter((q) => q.type === 'bench')) open.push(around(p.x, p.z).reduce((s, v) => s + v, 0)); const avg = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length; expect(avg(tight)).toBeGreaterThan(avg(open) * 1.2); });
  it('grass sends back green and sand sends back warm light', () => { const g = city.ground.find((r) => r.type === 'grass' && r.w > 30)!, a = at(g.x, g.z, 4), s = at(-200, 356, 4); expect(a[1]).toBeGreaterThan(a[0]); expect(a[1]).toBeGreaterThan(a[2]); expect(s[0]).toBeGreaterThan(s[2] * 1.15); });
  it('walls themselves are not dark: spots just inside a building carry on what is outside', () => { const b = city.buildings.find((q) => q.solid && q.y < 1 && q.w > 14 && q.d > 14)!; void THREE; expect(at(b.x, b.z + b.d / 2 - 1, 4)[0]).toBeGreaterThan(0.05); });
});
