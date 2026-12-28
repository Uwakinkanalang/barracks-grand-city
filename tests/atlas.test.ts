import { describe, expect, it } from 'vitest';
import { MapView, NAMES, rank, shownAt } from '../src/ui/atlas';
import { districtAt, isWater } from '../src/world/citymap';
import { LAND, quarterAt } from '../src/world/land';

const corners = [[-LAND.x, LAND.north], [LAND.x, LAND.north], [LAND.x, 360], [-LAND.x, 360], [90, 720]];
describe('the big map', () => {
  it('names every district, and writes the name inside it', () => {
    const all = new Set<string>(); for (let x = -1150; x < 1160; x += 25) for (let z = -1110; z < 330; z += 25) all.add(districtAt(x, z)); all.delete('EDSA'); all.add('Corregidor').add('Manila Bay'); expect(all.size).toBeGreaterThan(28);
    for (const d of all) { const l = NAMES.filter((n) => n.name === d); expect(l, d).toHaveLength(1); expect(districtAt(l[0].x, l[0].z), d).toBe(d); } expect(isWater(NAMES.find((n) => n.name === 'Manila Bay')!.x, NAMES.find((n) => n.name === 'Manila Bay')!.z)).toBe(true); expect(quarterAt(-1000, -1000)).toBe('Fairview');
  });
  it('keeps the names of the districts apart', () => { for (const a of NAMES) for (const b of NAMES) if (a !== b && a.far === b.far) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.name} ${b.name}`).toBeGreaterThan(70); });
  it('can show the whole city on a computer and on a phone', () => { for (const [w, h] of [[1920, 1080], [960, 640], [812, 375], [375, 812]]) { const v = new MapView(w, h, 0); v.whole(); for (const [x, z] of corners) { const [a, b] = v.to(x, z); expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThanOrEqual(w); expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(h); } } });
  it('zooms in on the spot under the pointer, and no further than makes sense', () => { const v = new MapView(960, 640, 300); v.look(-200, -300, 0.8); const at = v.from(700, 200); v.zoom(1.5, 700, 200); expect(v.k).toBeCloseTo(1.2); const now = v.from(700, 200); expect(now.x).toBeCloseTo(at.x, 5); expect(now.z).toBeCloseTo(at.z, 5); for (let i = 0; i < 30; i++) v.zoom(1.4, 500, 300); expect(v.k).toBeLessThanOrEqual(3); for (let i = 0; i < 40; i++) v.zoom(0.7, 500, 300); const far = v.k; v.whole(); expect(far).toBeCloseTo(v.k); });
  it('moves with the finger, but never away from the city', () => { const v = new MapView(960, 640, 0); v.look(0, 0, 1); v.pan(100, -40); expect(v.x).toBeCloseTo(-100); expect(v.z).toBeCloseTo(40); v.pan(99999, 99999); expect(v.x).toBeGreaterThanOrEqual(-LAND.x); expect(v.z).toBeGreaterThanOrEqual(LAND.north); v.pan(-99999, -99999); expect(v.x).toBeLessThanOrEqual(LAND.x); expect(v.z).toBeLessThanOrEqual(760); const q = v.from(...v.to(12, 34)); expect(q.x).toBeCloseTo(12); expect(q.z).toBeCloseTo(34); });
  it('leaves the middle free beside the legend', () => { const v = new MapView(960, 640, 300); v.look(50, 60, 1); expect(v.to(50, 60)).toEqual([630, 320]); });
  it('shows more signs the closer you look, and never hides what matters now', () => { for (const m of ['flag', 'pin', 'alert', 'person', 'smile', 'car', 'stripes'] as const) expect(rank(m), m).toBe(0); expect(rank('train')).toBe(0); for (const m of ['home', 'bed', 'cross', 'gun', 'peso'] as const) expect(rank(m), m).toBeGreaterThan(0); expect(shownAt(0.3)).toBe(0); expect(shownAt(1.2)).toBe(2); expect(rank('peso')).toBe(2); expect(shownAt(0.6)).toBe(1); });
});
