import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../src/render/shared';
import { drawLand, paintLand } from '../src/world/landMesh';

describe('the drawn ground of the wider city', () => {
  it('can be seen: every face looks the way it should', () => {
    const G = { asphalt: new MeshBuilder(), walk: new MeshBuilder(), grass: new MeshBuilder(), yard: new MeshBuilder() }, solid = new MeshBuilder(), paint = new MeshBuilder(); drawLand(G, solid); paintLand(paint);
    for (const [name, m] of Object.entries({ ...G, solid, paint })) { let back = 0; const p = (i: number) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]; for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = [p(m.idx[i]), p(m.idx[i + 1]), p(m.idx[i + 2])], u = b.map((v, d) => v - a[d]), w = c.map((v, d) => v - a[d]), j = m.idx[i] * 3; if ((u[1] * w[2] - u[2] * w[1]) * m.nor[j] + (u[2] * w[0] - u[0] * w[2]) * m.nor[j + 1] + (u[0] * w[1] - u[1] * w[0]) * m.nor[j + 2] < -1e-6) back++; } expect(m.idx.length, name).toBeGreaterThan(300); expect(back, name).toBe(0); }
  });
});
