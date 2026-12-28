import { describe, expect, it } from 'vitest';
import { SAG_FLOOR } from '../src/world/wires';
import { generateCity, groundHeight } from '../src/world/citymap';
import { onDeck, outside, riverDepth, roadGap } from '../src/world/land';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city), out = city.props.filter((p) => outside(p.x, p.z) && p.out), of = (k: string) => out.filter((p) => p.type === k);
describe('the streets of the wider city', () => {
  it('have lamps, trees and electric poles', () => { expect(of('lamp').length).toBeGreaterThan(400); expect(of('tree').length + of('palm').length).toBeGreaterThan(900); expect(of('pole').length).toBeGreaterThan(300); });
  it('keep them off the road, out of the houses and the water, and on the ground', () => { for (const p of out) { expect(roadGap(p.x, p.z, false), `${p.type} ${p.x.toFixed()},${p.z.toFixed()}`).toBeGreaterThan(0.25); expect(nav.inside(p.x, p.z, 0.1), `${p.type} ${p.x.toFixed()},${p.z.toFixed()}`).toBe(false); expect(riverDepth(p.x, p.z) < -1 || onDeck(p.x, p.z)).toBe(true); if (p.type !== 'trafo') expect(Math.abs(p.y - groundHeight(p.x, p.z))).toBeLessThan(0.02); } });
  it('hang their wires from pole to pole, high enough for a jeepney', () => { expect(city.lines.length).toBeGreaterThan(1500); for (const c of city.lines) { const d = Math.hypot(c.a[0] - c.b[0], c.a[2] - c.b[2]); expect(d).toBeLessThan(52); expect((c.a[1] + c.b[1]) / 2 - c.sag).toBeGreaterThan(SAG_FLOOR - 0.35); } });
  it('are lit after dark', () => { expect(city.lights.filter((l) => outside(l.x, l.z)).length).toBeGreaterThan(400); });
});
