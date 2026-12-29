import { beforeEach, describe, expect, it } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { HOMES, buyHome, homeOf } from '../src/game/economy';
import { quietNow } from '../src/ui/marks';
import { F, NX, blockX, blockZ, generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { SHEET, pack } from '../src/world/signs';

/** The six blocks of family houses in the north-west of Quezon City, by column and row. */
const BLOCKS = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [1, 2]], city = generateCity(), nav = new Nav(city);
const houses = BLOCKS.flatMap(([c, r]) => city.buildings.filter((b) => b.block === r * NX + c && b.ground !== F.garage).map((b) => ({ ...b, out: b.z > blockZ(r) ? 1 : -1 })));
/** The homes whose front door belongs to this house. */
const doors = (b: (typeof houses)[number]) => city.pois.filter((p) => p.type === 'home' && Math.abs(p.x - b.x) < 3 && Math.sign(p.z - b.z) === b.out && Math.abs(p.z - b.z) < b.d / 2 + 4);
beforeEach(() => profile.setState(newProfile(), true));
describe('the family houses of Quezon City', () => {
  it('are all for sale, each one once', () => { expect(houses).toHaveLength(36); const seen = new Set<string>(); for (const b of houses) { const d = doors(b); expect(d, `${b.x} ${b.z}`).toHaveLength(1); seen.add(d[0].id); expect(homeOf(d[0].id)!.room).toBe('house'); } expect(seen.size).toBe(36); expect(seen.has('bungalow') && seen.has('ridge')).toBe(true); });
  it('are entered from the step before the front door, which faces the street', () => { for (const b of houses) { const [p] = doors(b); if (['bungalow', 'ridge'].includes(p.id)) continue; expect(Math.abs(p.x - b.x), p.id).toBeLessThan(0.6); const gap = Math.abs(p.z - b.z) - b.d / 2; expect(gap, p.id).toBeGreaterThan(0.9); expect(gap, p.id).toBeLessThan(2.4); expect(Math.cos(p.rot) * b.out, p.id).toBeCloseTo(1); expect(nav.inside(p.x, p.z, 0.3), p.id).toBe(false); } });
  it('cost more the larger they are, and stay below the grand homes', () => { const l = houses.map((b) => ({ size: b.w * b.d * (b.h > 5 ? 2 : 1), h: homeOf(doors(b)[0].id)! })).filter((q) => q.h.id !== 'bungalow' && q.h.id !== 'ridge').sort((a, b) => a.size - b.size); for (let i = 1; i < l.length; i++) expect(l[i].h.price, l[i].h.id).toBeGreaterThanOrEqual(l[i - 1].h.price); expect(l[0].h.price).toBeGreaterThanOrEqual(15000); expect(l.at(-1)!.h.price).toBeLessThanOrEqual(60000); });
  it('each have a name and a story of their own', () => { expect(new Set(HOMES.map((h) => h.name)).size).toBe(HOMES.length); expect(new Set(HOMES.map((h) => h.blurb)).size).toBe(HOMES.length); for (const h of HOMES) { expect(h.blurb.length, h.id).toBeLessThan(80); expect(h.id).toMatch(/^[a-z0-9]{3,12}$/); } });
  it('can be bought like any other home', () => { profile.setState({ cash: 70000 }); const id = doors(houses[0])[0].id; expect(buyHome(id)).toBe(true); expect(profile.getState().homes[id]).toBeTruthy(); });
  it('show their name over the front door, on a sheet that still has room', () => { for (const b of houses) { const [p] = doors(b); if (['bungalow', 'ridge'].includes(p.id)) continue; const s = city.signs.filter((q) => Math.abs(q.x - b.x) < 1 && Math.abs(q.z - p.z) < 3); expect(s, p.id).toHaveLength(1); expect(homeOf(p.id)!.name.toUpperCase()).toContain(s[0].text); expect(s[0].y - s[0].h / 2).toBeGreaterThan(2.1); } expect(pack(city.signs).height).toBeLessThanOrEqual(SHEET.h); });
});
describe('so many homes on the map', () => {
  const at = { x: blockX(0), z: blockZ(0) }, q = city.pois.find((p) => p.quiet)!;
  it('leave the map readable: they show only close by, or once they are yours', () => { expect(city.pois.filter((p) => p.quiet)).toHaveLength(34); expect(quietNow(q, false, { x: q.x + 200, z: q.z })).toBe(true); expect(quietNow(q, false, { x: q.x + 30, z: q.z })).toBe(false); expect(quietNow(q, true, { x: q.x + 900, z: q.z })).toBe(false); expect(quietNow(city.pois.find((p) => p.id === 'spire')!, false, at)).toBe(false); });
});
