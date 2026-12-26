import { beforeAll, describe, expect, it } from 'vitest';
import { G_CAR, G_STATIC, type Physics } from '../src/game/physics';
import { Seats } from '../src/game/seats';
import { Walker } from '../src/game/walker';
import { surfaceOf } from '../src/world/citymap';
import type { Room, RoomKind } from '../src/world/interiors';
import { ALL, HOMES, clear, furnish, walkable } from './rooms';

let phys: Physics, rooms: Record<RoomKind, Room>, seats: Seats; const open = new Map<RoomKind, { x: number; z: number }[]>();
beforeAll(async () => { const f = await furnish(); phys = f.phys; rooms = f.rooms; seats = new Seats(f.city.props, phys, { people: () => [], broken: () => false, ground: surfaceOf(f.city.ground), blocked: () => false }); for (const k of ALL) open.set(k, walkable(phys, rooms[k])); }, 60000);
const nearest = (k: RoomKind, x: number, z: number) => open.get(k)!.reduce((b, q) => Math.min(b, Math.hypot(q.x - x, q.z - z)), 99);
/** How far a point is inside a piece of furniture, seen from above. Negative means outside. */
const inside = (s: { x: number; z: number; w: number; d: number; rot: number }, x: number, z: number) => { const c = Math.cos(s.rot), n = Math.sin(s.rot), u = (x - s.x) * c - (z - s.z) * n, v = (x - s.x) * n + (z - s.z) * c; return Math.min(s.w / 2 - Math.abs(u), s.d / 2 - Math.abs(v)); };

describe('furniture is solid', () => {
  it.each(ALL)('nobody can walk into anything in the %s, not even by jumping at it', (k) => {
    const R = rooms[k], W = new Walker(phys), bad: string[] = []; expect(R.solids.length).toBeGreaterThan(2);
    for (const s of R.solids) for (let a = 0; a < 8; a++) for (const leap of [0, 6.5]) {
      const h = (a * Math.PI) / 4, far = Math.hypot(s.w, s.d) / 2 + 0.75, x = s.x - Math.sin(h) * far, z = s.z - Math.cos(h) * far; if (!clear(phys, x, z)) continue; W.place(x, 0, z); let vy = leap, deep = -9;
      for (let i = 0; i < 70; i++) { vy = W.grounded && i ? -1.5 : vy - 14.5 / 60; W.move(Math.sin(h) * 4.4, vy, Math.cos(h) * 4.4, 1 / 60, 0); phys.world.step(); deep = Math.max(deep, inside(s, W.x, W.z)); } if (deep > -0.2) bad.push(`${s.w.toFixed(2)}x${s.d.toFixed(2)}x${s.h.toFixed(2)} at ${(s.x - R.x).toFixed(1)}, ${s.z.toFixed(1)}: ${deep.toFixed(2)}`);
    }
    W.park(0, 0, 0); expect([...new Set(bad)]).toEqual([]);
  }, 60000);
  it.each(ALL)('every seat in the %s belongs to something solid', (k) => { for (const s of rooms[k].seats || []) expect(rooms[k].solids.some((q) => inside(q, s.x, s.z) > -0.05), `${(s.x - rooms[k].x).toFixed(1)} ${s.z.toFixed(1)}`).toBe(true); });
  it('the camera and shots still pass over a sofa', () => { const s = rooms.house.seats![0]; expect(phys.cast(s.x, 1.4, s.z - 1.2, 0, 0, 1, 2.4, G_STATIC | G_CAR)).toBeLessThan(0); });
});
describe('there is still room to live', () => {
  it.each(ALL)('everything in the %s can be reached from the door', (k) => { const R = rooms[k]; for (const [id, s] of Object.entries(R.spots || {})) expect(nearest(k, s.x, s.z), id).toBeLessThan(HOMES.includes(k) ? 0.6 : 1); expect(nearest(k, R.counter.x, R.counter.z)).toBeLessThan(1.2); for (const s of R.seats || []) expect(nearest(k, s.x, s.z), `seat ${(s.x - R.x).toFixed(1)} ${s.z.toFixed(1)}`).toBeLessThan(1.1); });
  it.each(ALL)('getting up from any seat in the %s leads somewhere you can walk away from', (k) => { for (const s of rooms[k].seats || []) { const q = seats.exit(s); expect(q, `${(s.x - rooms[k].x).toFixed(1)} ${s.z.toFixed(1)}`).not.toBeNull(); expect(nearest(k, q!.x, q!.z), `${(s.x - rooms[k].x).toFixed(1)} ${s.z.toFixed(1)}`).toBeLessThan(0.15); } });
  it.each(HOMES)('the %s has no corner that someone could be shut in', (k) => { const R = rooms[k], got = new Set(open.get(k)!.map((q) => `${Math.round((q.x - R.door.x) * 10)},${Math.round((q.z - R.door.z) * 10)}`)); let shut = 0; for (let i = -90; i <= 90; i++) for (let j = -110; j <= 10; j++) { const x = R.door.x + i / 10, z = R.door.z + j / 10; if (!got.has(`${i},${j}`) && R.fits(x, z) && clear(phys, x, z)) shut++; } expect(shut).toBeLessThan(6); });
});
