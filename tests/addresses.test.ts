import { describe, expect, it } from 'vitest';
import { spot } from '../src/world/barrio';
import { generateCity, type PoiType } from '../src/world/citymap';
import { outside, quarterAt, riverDepth, roadGap } from '../src/world/land';
import { Nav } from '../src/world/nav';
import { HOMES, doorOf, homeOf } from '../src/game/economy';

const city = generateCity(), nav = new Nav(city), far = city.pois.filter((p) => outside(p.x, p.z)), of = (t: PoiType) => far.filter((p) => p.type === t);
describe('addresses all over Metro Manila', () => {
  it('leave the homes that people already own as they were', () => { expect(HOMES.slice(0, 5).map((h) => [h.id, h.price, h.room])).toEqual([['lodge', 1200, 'studio'], ['loft', 14000, 'loft'], ['bungalow', 38000, 'house'], ['ridge', 92000, 'house'], ['spire', 260000, 'pent']]); });
  it('give every home for sale a front door', () => { expect(new Set(HOMES.map((h) => h.id)).size).toBe(HOMES.length); for (const h of HOMES) expect(city.pois.filter((p) => p.id === doorOf(h.id) && p.type === (h.flat ? 'flats' : 'home')).length, h.id).toBe(1); for (const p of city.pois) if (p.type === 'home') expect(homeOf(p.id), p.id).toBeTruthy(); });
  it('offer rooms, apartments, houses and condos in many quarters', () => {
    expect(HOMES.length).toBeGreaterThanOrEqual(24); const kinds = new Map<string, number>(); for (const h of HOMES) kinds.set(h.kind, (kinds.get(h.kind) || 0) + 1); for (const k of ['Room', 'Apartment', 'House', 'Condo', 'Penthouse']) expect(kinds.get(k) || 0, k).toBeGreaterThanOrEqual(2);
    expect(new Set(of('home').map((p) => quarterAt(p.x, p.z))).size).toBeGreaterThanOrEqual(12);
  });
  it('have hotels and shops of every kind', () => { expect(of('hotel').length).toBeGreaterThanOrEqual(5); expect(of('food').length).toBeGreaterThanOrEqual(8); expect(of('store').length).toBeGreaterThanOrEqual(8); expect(of('clothes').length).toBeGreaterThanOrEqual(4); expect(of('gun').length).toBeGreaterThanOrEqual(3); expect(of('gym').length).toBeGreaterThanOrEqual(2); expect(of('atm').length).toBeGreaterThanOrEqual(8); });
  it('stand at the front of a house, where a person can walk up to them', () => {
    const bad: string[] = []; for (const p of far) { if (nav.inside(p.x, p.z, 0.3)) bad.push(p.id + ' is in a wall'); if (p.type === 'event') continue; /* a whole park, see plaza.test.ts */ if (riverDepth(p.x, p.z) > -1) bad.push(p.id + ' is in the river'); const gap = roadGap(p.x, p.z, false); if (gap < 0.8) bad.push(p.id + ' is on the road'); if (gap > 6) bad.push(p.id + ' is far from the street'); if (p.type !== 'station' && !city.houses.some((h) => { const [x, z] = spot(h, 0, h.d / 2); return Math.hypot(x - p.x, z - p.z) < 2 && Math.cos(h.rot - p.rot) > 0.99; })) bad.push(p.id + ' has no house'); }
    expect(bad).toEqual([]);
  });
  it('have a machine you can see at every cash point, with room to stand before it', () => { const bad: string[] = []; for (const q of city.pois) if (q.type === 'atm') { const m = city.props.find((p) => p.type === 'atm' && Math.hypot(p.x - q.x, p.z - q.z) < 1); if (!m || Math.cos(m.rot - q.rot) < 0.99 || (q.x - m.x) * Math.sin(q.rot) + (q.z - m.z) * Math.cos(q.rot) < 0.5) bad.push(q.id + ' has no machine'); if (nav.inside(q.x, q.z, 0.3)) bad.push(q.id + ' is blocked'); } expect(bad).toEqual([]); });
  it('do not share a doorstep', () => { const bad: string[] = [], all = city.pois; all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if ((outside(a.x, a.z) || outside(b.x, b.z)) && Math.hypot(a.x - b.x, a.z - b.z) < 4) bad.push(a.id + ' and ' + b.id); })); expect(bad).toEqual([]); expect(new Set(all.map((p) => p.id)).size).toBe(all.length); });
});
