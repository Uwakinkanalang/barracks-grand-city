import { describe, expect, it } from 'vitest';
import { Footpaths } from '../src/world/footpaths';
import { generateCity, isWater } from '../src/world/citymap';
import { LAND, inPark, onDeck, outside, roadGap } from '../src/world/land';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city), F = new Footpaths(city);
describe('walking routes in the wider city', () => {
  it('cover every street outside EDSA', () => { expect(F.ways.length).toBeGreaterThan(550); let len = 0; for (const w of F.ways) len += w.len; expect(len).toBeGreaterThan(65000); });
  it('lead on from nearly every end, around the corner or over the street', () => {
    let dead = 0, over = 0, round = 0; for (const w of F.ways) for (const e of [0, 1] as const) { const l = w.links[e]; if (!l.length) dead++; for (const q of l) { if (q.over) over++; else round++; const a = w.pts[e ? w.pts.length - 1 : 0], b = F.ways[q.way], c = b.pts[q.end ? b.pts.length - 1 : 0]; expect(Math.hypot(a[0] - c[0], a[1] - c[1]), 'far apart').toBeLessThan(q.over ? 60 : 16); } }
    expect(dead / (F.ways.length * 2)).toBeLessThan(0.03); expect(over).toBeGreaterThan(600); expect(round).toBeGreaterThan(1200);
  });
  it('stay on the pavement, and touch the road only where they cross it', () => {
    const bad: string[] = []; for (const w of F.ways) for (const e of [0, 1] as const) for (const q of w.links[e]) { const b = F.ways[q.way], pts = [w.pts[e ? w.pts.length - 1 : 0], ...q.via, b.pts[q.end ? b.pts.length - 1 : 0]]; let on = 0, off = 0; for (let i = 1; i < pts.length; i++) for (let t = 0; t <= 1; t += 0.1) { const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t; if (!outside(x, z)) continue; const g = roadGap(x, z, false); if (g < -1) on++; else off++; if (isWater(x, z) && !onDeck(x, z)) bad.push(`water at ${x | 0},${z | 0}`); } if (!q.over && on) bad.push(`road at ${pts[0].map(Math.round)}`); }
    expect(bad.length, bad.slice(0, 6).join(' | ')).toBeLessThan(12);
  });
  it('go nowhere through a house', () => { let n = 0, hit = 0; for (const w of F.ways) for (let i = 1; i < w.pts.length; i++) for (const t of [0.2, 0.5, 0.8]) { n++; if (nav.inside(w.pts[i - 1][0] + (w.pts[i][0] - w.pts[i - 1][0]) * t, w.pts[i - 1][1] + (w.pts[i][1] - w.pts[i - 1][1]) * t, 0.2)) hit++; } expect(hit / n).toBeLessThan(0.01); });
  it('are found by place', () => { const l = F.near(-700, -500, 60); expect(l.length).toBeGreaterThan(2); expect(l.length).toBeLessThan(60); const c = F.closest(-700, -500)!; const all = F.ways.flatMap((w) => w.pts.map((p) => Math.hypot(p[0] + 700, p[1] + 500))); expect(c.d).toBeLessThanOrEqual(Math.min(...all) + 1e-6); expect(F.closest(0, 0)).toBeNull(); expect(Math.abs(c.x)).toBeLessThan(LAND.x); expect(typeof inPark(c.x, c.z)).toBe('boolean'); });
});
