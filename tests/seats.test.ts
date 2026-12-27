import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { newProfile } from '../src/core/store';
import { Rig, lookFrom } from '../src/render/characters';
import { generateCity, surfaceOf } from '../src/world/citymap';
import { buildRooms, type RoomKind } from '../src/world/interiors';
import { G_STATIC, Physics, RAPIER } from '../src/game/physics';
import { Seats, streetSeats, type Seat } from '../src/game/seats';
import { standoff } from '../src/render/kiss';
import { setup, soles } from './people';
import { walkable } from './rooms';

const city = generateCity(), street = streetSeats(city.props), KINDS: RoomKind[] = ['food', 'hq', 'studio', 'loft', 'house', 'pent', 'kitchen', 'club']; let phys: Physics, rooms: ReturnType<typeof buildRooms>['rooms'];
beforeAll(async () => {
  await setup(); await RAPIER.init(); const paint = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: () => true }); vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) });
  phys = new Physics(city, []); rooms = buildRooms(phys).rooms; for (const k of KINDS) void rooms[k].kind; phys.world.step();
});
const make = (people: { x: number; z: number }[] = [], broken = false) => new Seats(city.props, phys, { people: () => people, broken: () => broken, ground: surfaceOf(city.ground), blocked: () => false });

describe('seats', () => {
  it('there is one on every chair, stool, sofa and bench', () => {
    const n = (k: RoomKind) => rooms[k].seats!.length; expect(n('house')).toBe(8); expect(n('loft')).toBeGreaterThanOrEqual(7); expect(n('pent')).toBeGreaterThanOrEqual(9); expect(n('studio')).toBeGreaterThanOrEqual(1); expect(n('kitchen')).toBe(11); expect(n('club')).toBeGreaterThanOrEqual(16); expect(n('food')).toBe(21); expect(n('hq')).toBeGreaterThanOrEqual(2);
    const count = (t: string) => city.props.filter((p) => p.type === t).length; expect(street.length).toBe(count('bench') * 2 + count('table') * 2 + count('lounger') + count('monobloc')); expect(street.length).toBeGreaterThan(80);
  });
  it('they are at a height people can sit at', () => { for (const s of [...street, ...KINDS.flatMap((k) => rooms[k].seats!)]) { expect(s.top).toBeGreaterThan(0.38); expect(s.top).toBeLessThan(0.82); } });
  it('there is room to stand up again, clear of walls and tables', () => {
    const S = make(); for (const k of KINDS) for (const s of rooms[k].seats!) { const q = S.exit(s); expect(q, `${k} ${s.x.toFixed(1)} ${s.z.toFixed(1)}`).not.toBeNull(); for (let a = 0; a < 8; a++) expect(phys.cast(q!.x, 0.5, q!.z, Math.sin(a * 0.785), 0, Math.cos(a * 0.785), 0.28, G_STATIC)).toBeLessThan(0); expect(Math.hypot(q!.x - s.x, q!.z - s.z)).toBeLessThan(1.7); }
    let stuck = 0; for (const s of street) if (!S.exit(s)) stuck++; expect(stuck).toBeLessThan(street.length * 0.02);
  });
  it('someone can walk up to whoever sits there and bend over to them, close enough to lean in', () => {
    const S = make(), l = standoff({ s: 1 }, { s: 1, sits: 0.56 }), d = l[0] + l[1], none: string[] = [], full: string[] = []; for (const k of KINDS) { const floor = walkable(phys, rooms[k]); for (const s of rooms[k].seats!) { const q = S.beside(s, s.base, d, { x: s.x + Math.sin(s.h) * 2, z: s.z + Math.cos(s.h) * 2 }), off = q ? Math.min(...floor.map((p) => Math.hypot(p.x - q.x, p.z - q.z))) : 9; if (off > 0.34) (q ? none : full).push(`${k} ${(s.x - rooms[k].x).toFixed(1)} ${s.z.toFixed(1)} ${s.top} ${off.toFixed(2)}`); } } expect(none).toEqual([]); /* nobody is sent to a spot they cannot reach */ expect(full.filter((q) => +q.split(' ')[3] < 0.7)).toEqual([]); /* only high stools at a crowded counter are left out */
  });
  it('the nearest free one is offered, and only from close by', () => { const s = street[10], S = make(); expect(S.near(s.x + Math.sin(s.h) * 0.7, s.z + Math.cos(s.h) * 0.7, s.base)?.seat).toEqual(s); expect(S.near(s.x + 40, s.z + 40, s.base)?.d ?? 99).toBeGreaterThan(1); expect(S.near(s.x, s.z, s.base + 3)).toBeNull(); });
  it('nobody sits on someone else, or on a bench that has been knocked over', () => { const s = street[10], at = [s.x + Math.sin(s.h) * 0.7, s.z + Math.cos(s.h) * 0.7] as const; expect(make([{ x: s.x + 0.1, z: s.z }]).near(...at, s.base)?.seat).not.toEqual(s); expect(make([], true).near(...at, s.base)).toBeNull(); });
  it('in a room, only that room is searched', () => { const S = make(), s = rooms.house.seats![0]; expect(S.near(s.x, s.z + 0.5, 0, rooms.house)?.seat).toBeDefined(); expect(S.near(s.x, s.z + 0.5, 0, rooms.loft)).toBeNull(); });
});
describe('sitting', () => {
  const look = lookFrom({ ...newProfile().look, outfit: 'street', gender: 0 }), sit = (hips: number, stance: 'lounge' | 'recline' = 'lounge') => { const rig = new Rig(); rig.stance = stance; rig.seat = hips; for (let i = 0; i < 240; i++) rig.update(1 / 60); return rig; };
  it.each([0.46, 0.5, 0.57, 0.6])('feet rest on the floor from a seat with the hips %s m up', (hips) => { const l = soles({ x: 0, y: hips, z: 0, heading: 0, rig: sit(hips), look }, 'sneakers'); expect(Math.min(...l)).toBeGreaterThan(-0.012); expect(Math.max(...l)).toBeLessThan(0.05); });
  it('feet rest on the ring of a bar stool', () => { const l = soles({ x: 0, y: 0.86, z: 0, heading: 0, rig: sit(0.86), look }, 'sneakers'); expect(Math.min(...l)).toBeGreaterThan(0.12); expect(Math.max(...l)).toBeLessThan(0.45); });
  it('hips go down to the seat without dipping below it or jumping', () => { const rig = new Rig(), raise = { v: 0 }; let was = 0, low = 9, step = 0; for (let i = 0; i < 150; i++) { const on = i > 30; rig.stance = on ? 'lounge' : 'move'; rig.seat = 0.57; raise.v += ((on ? 0.57 : 0) - raise.v) * (1 - Math.exp(-6 / 60)); rig.update(1 / 60); const h = 0.95 + rig.y + raise.v; if (i > 5) step = Math.max(step, Math.abs(h - was)); was = h; low = Math.min(low, h); } expect(low).toBeGreaterThan(0.55); expect(was).toBeCloseTo(0.57, 1); expect(step).toBeLessThan(0.06); });
});
describe('getting up', () => {
  it('hips only ever rise, and the feet stay on the floor', () => { const look = lookFrom({ ...newProfile().look, outfit: 'street', gender: 0 }), rig = new Rig(); let raise = 0.57, was = 0; rig.stance = 'lounge'; rig.seat = 0.57; rig.under = [-raise, -raise]; for (let i = 0; i < 200; i++) rig.update(1 / 60); was = 0.95 + rig.y + raise; for (let i = 0; i < 90; i++) { rig.stance = 'move'; raise *= Math.exp(-6 / 60); rig.under = [-raise, -raise]; rig.update(1 / 60); const h = 0.95 + rig.y + raise; expect(h).toBeGreaterThan(was - 0.004); was = h; expect(Math.min(...soles({ x: 0, y: raise, z: 0, heading: 0, rig, look }, 'sneakers'))).toBeGreaterThan(-0.03); } expect(was).toBeGreaterThan(0.9); });
});
void THREE; void ({} as Seat);
