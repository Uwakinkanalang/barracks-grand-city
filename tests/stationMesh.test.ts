import { describe, expect, it } from 'vitest';
import { LINES, PLATFORM } from '../src/world/metro';
import { EDGE, HALTS, RUN, WALL, lift, spotAt, stairY } from '../src/world/stations';
import { DOORS, FLOOR, SEATS, coachFar, coachNear, drawStation } from '../src/world/stationMesh';
import { Tiles } from '../src/world/shapes';
import type { MeshBuilder } from '../src/render/shared';

type P3 = [number, number, number];
/** The first thing a ray meets, as metres along it, or -1. */
function cast(ms: MeshBuilder[], o: P3, d: P3, far: number) {
  let best = far + 1; for (const m of ms) for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const n = m.idx[i + k] * 3; return [m.pos[n], m.pos[n + 1], m.pos[n + 2]]; }), e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], p = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * p[0] + e[1] * p[1] + e[2] * p[2]; if (Math.abs(det) < 1e-9) continue; const t = [o[0] - a[0], o[1] - a[1], o[2] - a[2]], u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) / det; if (u < -1e-6 || u > 1 + 1e-6) continue; const q = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < -1e-6 || u + v > 1 + 1e-6) continue; const s = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det; if (s > 1e-4 && s < best) best = s; }
  return best <= far ? best : -1;
}
const drawn = (h: (typeof HALTS)[number]) => { const T = new Tiles(1e6); drawStation(T, h); return T.list().flatMap((t) => [t.solid, t.lit]); };
const some = HALTS.filter((h) => ['MONUMENTO', 'CUBAO', 'CARRIEDO', 'PEDRO GIL', 'BACLARAN'].includes(h.stop.name));

describe('what a station looks like', () => {
  it('has its steps and floors right under the feet, and nothing in the way of a head', () => {
    const bad: string[] = [];
    for (const h of some) { const ms = drawn(h), T = lift(h), probe = (what: string, u: number, v: number, y: number, off: number) => { const p = spotAt(h, u, v), d = cast(ms, [p.x, y + 0.6, p.z], [0, -1, 0], 1.2), up = cast(ms, [p.x, y + 0.6, p.z], [0, 1, 0], 1.55); if (d < 0 || Math.abs(d - 0.6) > off) bad.push(`${h.stop.name} ${what}: floor ${d < 0 ? 'missing' : (0.6 - d).toFixed(2)}`); if (up >= 0) bad.push(`${h.stop.name} ${what}: ${(up + 0.6).toFixed(2)} m of room`); };
      for (const s of h.sides) { const m = ((s.u1 + s.u2) / 2) * s.k + 0.013; for (let w = s.b + 0.33; w < s.b + RUN - 0.1; w += 0.71) probe(`stair ${s.k} at ${(w - s.b).toFixed(1)}`, m, w * s.g, stairY(h, s, w), 0.13); for (const w of [s.b - 0.6, s.b - 5]) probe(`hall ${s.k}`, m, w * s.g, T, 0.02); probe(`gate ${s.k}`, WALL * s.k, (s.gate + 0.45) * s.g, T, 0.02); for (const v of [-PLATFORM / 2 + 1, -11, 3, 12.3, PLATFORM / 2 - 1]) probe(`platform ${s.k} at ${v}`, 5.1 * s.k, v, T, 0.02); }
      if (h.end) for (const u of [-5, 0.3, 5]) probe('way across', u, h.end * (PLATFORM / 2 + 2), T, 0.02); }
    expect(bad).toEqual([]);
  });
  it('leaves the trains their room', () => { const bad: string[] = []; for (const h of some) { const ms = drawn(h); for (const u of [-1.95, 1.95]) for (const [du, y] of [[-1.42, 1.4], [0, 2], [1.42, 1.4], [0, 3.6]]) { const a = spotAt(h, u + du, -PLATFORM / 2 + 0.4), b = spotAt(h, u + du, PLATFORM / 2 - 0.4), n = Math.hypot(b.x - a.x, b.z - a.z), d = cast(ms, [a.x, h.line.y + 0.1 + y, a.z], [(b.x - a.x) / n, 0, (b.z - a.z) / n], n); if (d >= 0) bad.push(`${h.stop.name}: ${d.toFixed(1)} m along at ${u + du}, ${y}`); } } expect(bad).toEqual([]); });
});
describe('a coach', () => {
  const c = coachNear(LINES[0]), all = [c.body, c.lit], inside = (x: number, z: number): P3 => [x, FLOOR + 0.9, z];
  it('has a floor level with the platform and room to stand', () => { expect(FLOOR + 0.1).toBeCloseTo(lift(HALTS[0]) - LINES[0].y, 5); for (const z of [-6.8, -4.7, -2.4, 0, 3, 6.8]) { expect(cast(all, inside(0.2, z), [0, -1, 0], 2)).toBeCloseTo(0.9, 1); const up = cast(all, inside(0.2, z), [0, 1, 0], 4); expect(up + 0.9, `at ${z}`).toBeGreaterThan(1.95); } });
  it('has doorways that are open once the doors slide away, and walls everywhere else', () => { for (const s of [-1, 1]) { for (const z of DOORS) for (const dz of [-0.45, 0, 0.45]) expect(cast(all, inside(0, z + dz), [s, 0, 0], EDGE), `door ${z + dz}`).toBe(-1); for (const z of [-6.5, -2.4, 2.4, 6.5]) expect(cast(all, [0, FLOOR + 0.55, z], [s, 0, 0], 3)).toBeGreaterThan(0.5); } for (const s of [-1, 1]) expect(cast(all, inside(0, 0), [0, 0, s], 9)).toBeGreaterThan(6.5); });
  it('has closed doors that fill the doorways', () => { for (const s of [-1, 1] as const) { const leaves = c.doors.filter((d) => d.side === s).map((d) => d.mesh); for (const z of DOORS) for (const dz of [-0.6, -0.3, 0.3, 0.6]) expect(cast(leaves, inside(0, z + dz), [s, 0, 0], 3)).toBeGreaterThan(1.2); } });
  it('has seats against the walls, clear of the doors', () => { expect(SEATS.length).toBeGreaterThan(15); for (const q of SEATS) { expect(DOORS.every((d) => Math.abs(q.z - d) > 0.95)).toBe(true); const d = cast(all, [q.x, FLOOR + 1.2, q.z], [0, -1, 0], 2); expect(FLOOR + 1.2 - d).toBeCloseTo(FLOOR + 0.44, 1); } });
  it('keeps its shape far away with a fraction of the work', () => { const f = coachFar(LINES[0]); expect(f.body.idx.length + f.lit.idx.length).toBeLessThan((c.body.idx.length + c.lit.idx.length) * 0.75); });
});
