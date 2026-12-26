import { beforeAll, describe, expect, it } from 'vitest';
import type { Room, RoomKind } from '../src/world/interiors';
import { corners, face, leader } from '../src/game/tv';
import { HOMES, furnish } from './rooms';

let rooms: Record<RoomKind, Room>; beforeAll(async () => { rooms = (await furnish(HOMES)).rooms; }, 60000);
/** Whether anything standing in the room gets in the way between two points. */
const clear = (R: Room, a: number[], b: number[]) => { for (let i = 1; i < 60; i++) { const k = i / 60, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k; for (const s of R.solids) { const c = Math.cos(s.rot), n = Math.sin(s.rot), u = (x - s.x) * c - (z - s.z) * n, v = (x - s.x) * n + (z - s.z) * c; if (y < s.h && Math.abs(u) < s.w / 2 && Math.abs(v) < s.d / 2) return false; } } return true; };
const LEAST = { studio: 1.5, loft: 2.4, house: 2.3, pent: 3.1 } as Record<RoomKind, number>;

describe('the television', () => {
  it.each(HOMES)('is large in the %s, with a wide picture', (k) => { const t = rooms[k].tv!; expect(t.w).toBeGreaterThanOrEqual(LEAST[k]); expect(t.w / t.h).toBeCloseTo(16 / 9, 1); expect(t.y).toBeGreaterThan(0.5); });
  it.each(HOMES)('can be watched from a sofa in the %s', (k) => { const R = rooms[k], f = face(R.tv!), good = R.seats!.filter((s) => { const dx = R.tv!.x - s.x, dz = R.tv!.z - s.z, d = Math.hypot(dx, dz), front = (-dx * f.x - dz * f.z) / d, faces = (dx * Math.sin(s.h) + dz * Math.cos(s.h)) / d, eye = [s.x, s.top + 0.72, s.z]; return front > 0.6 && faces > 0.6 && corners(R.tv!).every((c) => clear(R, eye, c.map((v, i) => v + [f.x, 0, f.z][i] * 0.05))); }); expect(good.length).toBeGreaterThan(0); });
  it.each(HOMES)('stands clear of the walls and other furniture in the %s', (k) => { const R = rooms[k], f = face(R.tv!); for (const c of corners(R.tv!)) { expect(R.fits(c[0], c[2])).toBe(true); expect(clear(R, c.map((v, i) => v + [f.x, 0, f.z][i] * 0.04), c.map((v, i) => v + [f.x, 0, f.z][i] * 0.5))).toBe(true); } });
  it.each(HOMES)('has somewhere to stand in front of it in the %s', (k) => { const R = rooms[k], s = R.spots!.tv, f = face(R.tv!); expect((s.x - R.tv!.x) * f.x + (s.z - R.tv!.z) * f.z).toBeGreaterThan(0.4); expect(Math.sin(s.h) * f.x + Math.cos(s.h) * f.z).toBeLessThan(-0.9); });
});
describe('who leads when several people watch', () => {
  it('is whoever touched the remote last, while they are in the room', () => { expect(leader('kai', 'nova', ['ada', 'kai', 'nova'])).toBe('kai'); });
  it('is the owner once that person has left', () => { expect(leader('kai', 'nova', ['ada', 'nova'])).toBe('nova'); });
  it('is the same one guest for everybody when the owner is out too', () => { expect(leader('kai', 'nova', ['zoe', 'ada'])).toBe('ada'); expect(leader('kai', 'nova', ['ada', 'zoe'])).toBe('ada'); });
  it('is nobody in an empty room', () => { expect(leader('', 'nova', [])).toBe(''); });
});
