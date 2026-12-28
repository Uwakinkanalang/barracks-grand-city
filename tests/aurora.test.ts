import { describe, expect, it } from 'vitest';
import { LINES, railPosts, trackAt } from '../src/world/metro';
import { HALTS, stationBoards, stationSpots } from '../src/world/stations';
import { STREETS, onPavement, quarterAt, roadGap } from '../src/world/land';

const line = LINES.find((l) => l.tag === 'LRT-2')!, mid = STREETS.filter((s) => s.kind === 'boulevard').flatMap((s) => s.pts.slice(1).map((p, i) => [s.pts[i], p] as const));
const off = (x: number, z: number) => Math.min(...mid.map(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }));

describe('the line above Aurora Boulevard', () => {
  it('crosses the north of the city, from Diliman to Pasig', () => { expect(line).toBeTruthy(); expect(line.len).toBeGreaterThan(1500); expect(line.stations.length).toBeGreaterThanOrEqual(7); const q = new Set(HALTS.filter((h) => h.line === line).map((h) => quarterAt(h.x, h.z))); for (const n of ['Diliman', 'Cubao', 'Pasig']) expect(q.has(n as never), n).toBe(true); });
  it('stays above the middle of the road', () => { let far = 0; for (let s = 0; s <= line.len; s += 2) { const p = trackAt(line, s); far = Math.max(far, off(p.x, p.z)); } expect(far).toBeLessThan(0.9); });
  it('stands on the strip between the lanes, never in a crossing, close enough together to hold it', () => {
    const at = line.columns.map((c) => c.s).sort((a, b) => a - b), posts = railPosts(); for (const c of line.columns) { expect(onPavement(c.x, c.z), `${c.x},${c.z}`).toBe(true); expect(off(c.x, c.z)).toBeLessThan(0.3); expect(posts.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 0.6), `${c.x},${c.z}`).toBe(true); }
    let gap = 0; for (let i = 1; i < at.length; i++) { gap = Math.max(gap, at[i] - at[i - 1]); expect(at[i] - at[i - 1]).toBeGreaterThan(14); } expect(gap).toBeLessThan(48); expect(at[0]).toBeLessThan(25); expect(line.len - at[at.length - 1]).toBeLessThan(25);
  });
  it('is straight along every platform and stair', () => { for (const q of line.stations) { const a = trackAt(line, q.s); for (let v = -27; v <= 27; v += 3) { const p = trackAt(line, q.s + v); expect(Math.abs((p.x - a.x) * -a.dz + (p.z - a.z) * a.dx), `${q.name} at ${v}`).toBeLessThan(0.02); } } });
  it('has its proper name on signs and on the map', () => { const S = stationSpots().filter((s) => s.id.startsWith(line.id + ':')); expect(S.length).toBe(line.stations.length); for (const s of S) expect(s.name).toMatch(/^LRT-2 [A-Z]/); expect(stationBoards().some((b) => b.text.startsWith('LRT-2 '))).toBe(true); expect(stationBoards().some((b) => /LRT2/.test(b.text))).toBe(false); });
  it('puts the stairs beside the road, not on it', () => { for (const h of HALTS.filter((q) => q.line === line)) for (const s of h.sides) for (const v of [12, 20, 26]) { const u = s.k * s.u1, w = (s.b + v) * s.g, x = h.x - h.dz * u + h.dx * w, z = h.z + h.dx * u + h.dz * w; expect(roadGap(x, z, false), `${h.stop.name} ${s.k}`).toBeGreaterThan(-0.05); } });
});
