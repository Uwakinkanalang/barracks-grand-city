import { beforeAll, describe, expect, it } from 'vitest';
import type { Physics } from '../src/game/physics';
import { HOTELS } from '../src/game/economy';
import { beside } from '../src/game/bed';
import type { Room, RoomKind } from '../src/world/interiors';
import { INNS, clear, furnish, walkable } from './rooms';

let phys: Physics, rooms: Record<RoomKind, Room>; const open = new Map<RoomKind, { x: number; z: number }[]>();
beforeAll(async () => { const f = await furnish(INNS); phys = f.phys; rooms = f.rooms; for (const k of INNS) open.set(k, walkable(phys, rooms[k])); }, 60000);
const near = (k: RoomKind, x: number, z: number) => open.get(k)!.reduce((b, q) => Math.min(b, Math.hypot(q.x - x, q.z - z)), 99);
describe('the inside of a hotel', () => {
  it('has a lobby with a receptionist behind the desk, a guard, a lift, stairs and seats', () => {
    const R = rooms.lobby; expect(Math.abs(R.counter.x - R.door.x), 'straight ahead from the door').toBeLessThan(3); expect(near('lobby', R.counter.x, R.counter.z)).toBeLessThan(0.3); const desk = R.staff!.filter((s) => s.role === 'desk'), guard = R.staff!.filter((s) => s.role === 'guard'); expect(desk.length).toBeGreaterThan(0); expect(guard.length).toBeGreaterThan(0); for (const s of desk) { expect(s.z).toBeLessThan(R.counter.z); expect(near('lobby', s.x, s.z), 'behind the desk').toBeGreaterThan(0.5); } for (const s of guard) expect(clear(phys, s.x, s.z)).toBe(true);
    for (const id of ['lift', 'stairs', 'staff', 'vend', 'tv']) expect(R.spots![id], id).toBeTruthy(); expect(near('lobby', R.spots!.lift.x, R.spots!.lift.z)).toBeLessThan(0.15); expect(R.seats!.length).toBeGreaterThanOrEqual(4); expect(R.tv).toBeTruthy();
  });
  it('has a hallway with eight numbered doors, a lift, stairs and a linen room', () => { const R = rooms.hall; for (let i = 1; i <= 8; i++) { const s = R.spots!['d' + i]; expect(s, 'd' + i).toBeTruthy(); expect(near('hall', s.x, s.z)).toBeLessThan(0.15); } expect(R.spots!.stairs).toBeTruthy(); expect(near('hall', R.door.x, R.door.z)).toBeLessThan(0.15); expect(R.staff!.some((s) => s.role === 'maid')).toBe(true); for (const s of R.staff!) expect(clear(phys, s.x, s.z)).toBe(true); });
  it.each(['inn', 'suite'] as RoomKind[])('has a bed, a bathroom, a wardrobe, a telephone and a television in the %s', (k) => { const R = rooms[k], b = beside(R.bed!); for (const id of ['bed', 'basin', 'closet', 'phone', 'tv']) { const s = R.spots![id]; expect(s, id).toBeTruthy(); expect(near(k, s.x, s.z), id).toBeLessThan(0.3); } expect(Math.hypot(R.spots!.bed.x - b.x, R.spots!.bed.z - b.z)).toBeLessThan(0.05); if (R.bed!.both) { const q = beside({ ...R.bed!, side: -R.bed!.side as 1 | -1 }); expect(near(k, q.x, q.z)).toBeLessThan(0.2); } const l = Object.entries(R.spots!); for (const [a, p] of l) for (const [c, q] of l) if (a < c) expect(Math.hypot(p.x - q.x, p.z - q.z), `${a} and ${c}`).toBeGreaterThan(0.6); });
  it('has lift doors that slide', () => { for (const k of ['lobby', 'hall'] as RoomKind[]) { const L = rooms[k].slides!.find((s) => s.id === 'lift')!; expect(L.leaves.length).toBe(2); expect(L.w).toBeGreaterThan(0.9); } expect(rooms.lobby.slides!.some((s) => s.id === 'street')).toBe(true); });
  it('uses rooms that exist', () => { for (const h of HOTELS) { expect(rooms[h.room], h.id).toBeTruthy(); expect(rooms[h.plus], h.id).toBeTruthy(); expect(rooms[h.plus].bed || h.plus === 'loft' || h.plus === 'pent').toBeTruthy(); } });
});
