import { describe, expect, it, vi } from 'vitest';
import { generateCity, groundHeight } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
vi.mock('../src/ui/phone', () => ({ PhoneUi: class {} }));
const { curb, rideFare } = await import('../src/game/phone');

describe('getting around by phone', () => {
  const city = generateCity(), nav = new Nav(city);
  it('charges more the farther you go, and never a silly amount', () => { expect(rideFare(0)).toBeGreaterThan(0); expect(rideFare(900)).toBeGreaterThan(rideFare(100)); expect(rideFare(1500)).toBeLessThan(200); });
  it('parks a car on the road near every door in the city, clear of buildings, the water and the person waiting', () => {
    for (const q of city.pois) { const s = curb(nav, q.x, q.z), e = nav.nearestEdge(s.x, s.z, (r) => r.traffic); expect(e.dist, q.id).toBeLessThan(e.edge.half); expect(e.dist, q.id).toBeGreaterThan(0.5); expect(nav.inside(s.x, s.z, 0.9), q.id).toBe(false); expect(groundHeight(s.x, s.z), q.id).toBeGreaterThan(-0.5); expect(Math.hypot(s.x - q.x, s.z - q.z), q.id).toBeGreaterThan(3); expect(s.far, q.id).toBeLessThan(90); }
  });
  it('faces the car the way traffic runs on that side', () => { for (const q of city.pois.slice(0, 20)) { const s = curb(nav, q.x, q.z), e = nav.nearestEdge(s.x, s.z, (r) => r.traffic), side = (s.x - e.x) * -Math.cos(s.h) + (s.z - e.z) * Math.sin(s.h); expect(side, q.id).toBeGreaterThan(0); expect(Math.abs(Math.sin(s.h) * e.edge.dx + Math.cos(s.h) * e.edge.dz), q.id).toBeCloseTo(1, 3); } });
});
