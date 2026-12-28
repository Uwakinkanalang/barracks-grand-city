import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cleanHomes, cleanPlan } from '../server/clean.mjs';
import { ASLEEP, abed, beside } from '../src/game/bed';
import type { Physics } from '../src/game/physics';
import { face } from '../src/game/tv';
import type { Room, RoomKind } from '../src/world/interiors';
import { CATALOGUE, EXTRAS, readPlan, writePlan, type Pieces } from '../src/world/pieces';
import { HOMES, clear, furnish, walkable } from './rooms';

let phys: Physics, rooms: Record<RoomKind, Room>, group: THREE.Group;
beforeAll(async () => { ({ phys, rooms, group } = await furnish(HOMES)); }, 60000);
const P = (k: RoomKind): Pieces => rooms[k].pieces!, set = (k: RoomKind, plan: string) => { P(k).arrange(plan); phys.world.step(); return rooms[k]; }, count = (R: Room) => [R.solids.length, R.seats!.length, Object.keys(R.spots!).sort().join()];

describe('a furnished home', () => {
  it.each(HOMES)('is made of pieces that can each be picked up: the %s', (k) => { set(k, ''); const l = P(k).placed; expect(l.length).toBeGreaterThan(9); expect(new Set(l.map((q) => q.part.id)).size).toBe(l.length); for (const id of ['bed1', 'sofa1', 'tv1', 'wardrobe1', 'plant1', 'picture1', 'rug1']) expect(l.some((q) => q.part.id === id), id).toBe(true); });
  it.each(HOMES)('breaks none of its own rules: the %s', (k) => { set(k, ''); for (const q of P(k).placed) expect(P(k).why(q.part.id, q.at), q.part.id).toBe(''); });
  it.each(HOMES)('is the same again after everything was moved and put back: the %s', (k) => { const was = count(set(k, '')), s = JSON.stringify(rooms[k].solids), n = phys.world.colliders.len(); set(k, P(k).placed.map((q) => q.part.id).join(';')); expect(rooms[k].seats).toEqual([]); expect(phys.world.colliders.len()).toBeLessThan(n); expect(count(set(k, ''))).toEqual(was); expect(JSON.stringify(rooms[k].solids)).toBe(s); expect(phys.world.colliders.len()).toBe(n); });
  it('keeps the kitchen, the inner walls and everything on the ceiling where they are', () => { const l = P('house').placed.map((q) => q.part.kind); for (const no of ['kitchen', 'fridge', 'stove', 'pendant', 'window']) expect(l).not.toContain(no); });
});

describe('moving a piece', () => {
  it('takes its seats, its solid shape and what is done there along', () => {
    const R = set('house', ''), old = R.seats!.slice(0, 3).map((s) => ({ ...s })), at = P('house').placed.find((q) => q.part.id === 'sofa1')!.at; expect(clear(phys, R.x + at.x, at.z)).toBe(false);
    set('house', 'table1;table2;table3;chair1;chair2;chair3;chair4;rug2;sofa2;sofa1,220,150,6'); expect(clear(phys, R.x + at.x, at.z)).toBe(true); expect(clear(phys, R.x + 2.2, 1.5)).toBe(false); const seats = R.seats!; expect(seats).toHaveLength(3); for (const s of seats) { expect(Math.hypot(s.x - R.x - 2.2, s.z - 1.5)).toBeLessThan(1.1); expect(s.h).toBeCloseTo(Math.PI / 2, 5); expect(old.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 0.05)).toBe(false); }
  });
  it('moves the picture of the television with it, and where to stand', () => { const R = set('studio', 'rug1;table2;tv1,0,60,0'), t = R.tv!, s = R.spots!.tv, f = face(t); expect(Math.hypot(t.x - R.x, t.z - 0.6)).toBeLessThan(0.05); expect(t.rot).toBeCloseTo(0, 5); expect((s.x - t.x) * f.x + (s.z - t.z) * f.z).toBeGreaterThan(0.5); });
  it('leaves nothing behind when it is put away', () => { const R = set('loft', 'bed1;tv1;wardrobe1;shelf1'); expect(R.bed).toBeUndefined(); expect(R.tv).toBeUndefined(); for (const id of ['bed', 'tv', 'closet', 'desk']) expect(R.spots).not.toHaveProperty(id); expect(R.spots).toHaveProperty('fridge'); expect(P('loft').stored.map((p) => p.id).sort()).toEqual(['bed1', 'shelf1', 'tv1', 'wardrobe1']); });
  it('is drawn where it stands, and only once', () => {
    const near = (x: number, z: number) => { let n = 0; group.getObjectByName('room-house')!.traverse((o) => { const g = (o as THREE.Mesh).geometry?.getAttribute?.('position'); if (g && o.name.startsWith('loose')) for (let i = 0; i < g.count; i++) if (Math.hypot(g.getX(i) - x, g.getZ(i) - z) < 0.3 && g.getY(i) > 0.3) n++; }); return n; }, R = set('house', 'chair1;chair2;chair3;chair4;table4'), at = { x: R.x + 2.8, z: -2.55 }; expect(near(at.x, at.z)).toBe(0); set('house', 'chair1;chair2;chair3;chair4;table4;plant3,280,-255,0'); expect(near(at.x, at.z)).toBeGreaterThan(20);
  });
});

describe('a bed that was turned', () => {
  it.each([0, 3, 6, 12, 18])('is slept in with the head on the pillow, facing %i', (r) => {
    const R = set('house', `table1;table2;rug1;sofa1;sofa2;table3;table4;rug2;lamp1;shelf1;wardrobe1;plant2;tv1;bed1,100,100,${r}`), b = R.bed!, a = (r * Math.PI) / 12, q = abed(b, ASLEEP + 2, b.x), mid = { x: R.x + 1, z: 1 }; expect(b).toBeTruthy();
    const head = (q.x - mid.x) * Math.sin(a) + (q.z - mid.z) * Math.cos(a), off = (q.x - mid.x) * Math.cos(a) - (q.z - mid.z) * Math.sin(a); expect(head).toBeCloseTo(-0.02, 1); expect(off).toBeCloseTo(0, 2); expect(Math.cos(q.h - a)).toBeCloseTo(1, 3); const out = beside(b); expect(clear(phys, out.x, out.z, 0.3)).toBe(true); expect(Math.hypot(R.spots!.bed.x - out.x, R.spots!.bed.z - out.z)).toBeLessThan(0.01);
  });
  it('is got into from the side that is free', () => { const R = set('studio', 'table1;wardrobe1;tv1;sofa1;table2;plant1;bed1,254,120,0'); expect(R.bed!.side).toBe(-1); expect(R.bed!.both).toBeFalsy(); set('studio', 'table1;wardrobe1;tv1;sofa1;table2;plant1;bed1,0,-20,0'); expect(R.bed!.both).toBe(true); });
  it('cannot be closed in from both sides', () => { set('studio', ''); expect(P('studio').why('wardrobe1', { x: -1.3, z: -1.7, r: 6 })).toMatch(/bed/i); });
});

describe('where things may stand', () => {
  beforeAll(() => { set('house', ''); });
  it.each([['through a wall', { x: 6, z: 0, r: 0 }, /wall/i], ['in front of the door', { x: 0, z: 4, r: 0 }, /door/i], ['on top of something else', { x: -4.2, z: -3, r: 0 }, /bed/i], ['in front of the stove', { x: 4.6, z: -3.7, r: 0 }, /stove/i], ['through the inner wall', { x: -1.6, z: -2, r: 0 }, /wall/i]] as const)('never %s', (_n, at, why) => { expect(P('house').why('sofa1', at)).toMatch(why); });
  it('a rug lies under anything', () => { expect(P('house').why('rug1', { x: 1.3, z: 0.4, r: 3 })).toBe(''); expect(P('house').why('rug1', { x: 5.6, z: 0.4, r: 0 })).toMatch(/wall/i); });
  it('a picture hangs on a wall, away from windows and tall furniture', () => { const at = (x: number, z: number, r: number) => P('house').why('picture1', { x, z, r }); expect(at(-6.25, 3.2, 6)).toBe(''); expect(at(1, 1, 0)).toMatch(/wall/i); expect(at(2.9, -4.75, 0)).toMatch(/window|kitchen/i); expect(at(0, 4.75, 12)).toMatch(/door/i); expect(at(-6.25, -1.6, 6)).toMatch(/picture/i); expect(at(-1.53, -2.4, 6)).toBe(''); });
  it('a picture slides along the nearest wall, with its back to it', () => { const q = P('house').hang('picture1', 6, 1); expect(q).toMatchObject({ r: 18 }); expect(q.x).toBeCloseTo(6.25, 2); expect(P('house').hang('picture1', -6, -5)).toMatchObject({ x: expect.closeTo(-5.55, 1) }); });
  it('pieces stand flush against a wall when they come close', () => { const q = P('house').snap('shelf1', { x: 6.02, z: 3, r: 18 }); expect(q.x).toBeCloseTo(6.25 - 0.17, 2); expect(P('house').snap('shelf1', { x: 4, z: 3, r: 18 }).x).toBeCloseTo(4, 2); });
});

describe('adding things', () => {
  it.each(CATALOGUE.map((c) => [c.kind, c] as const))('there is room for one more in the penthouse: %s', (kind) => { set('pent', ''); const id = kind + '.1', at = P('pent').spare(id)!; expect(at, kind).toBeTruthy(); expect(P('pent').why(id, at)).toBe(''); set('pent', `${id},${Math.round(at.x * 100)},${Math.round(at.z * 100)},${at.r}`); expect(P('pent').placed.some((q) => q.part.id === id)).toBe(true); });
  it('stops at a sensible number', () => { const l = Array.from({ length: 40 }, (_, i) => `chair.${i + 1},0,0,0`).join(';'); expect(cleanPlan(l).split(';')).toHaveLength(EXTRAS); });
});

describe('a layout from someone else', () => {
  it('survives the trip there and back', () => { const m = readPlan('sofa1,-120,85,6;tv1;frame.2,625,10,18,0123456789abcdef0123'); expect(m.get('sofa1')).toEqual({ x: -1.2, z: 0.85, r: 6 }); expect(m.get('tv1')).toBeNull(); expect(m.get('frame.2')!.photo).toBe('0123456789abcdef0123'); expect(writePlan(m)).toBe('sofa1,-120,85,6;tv1;frame.2,625,10,18,0123456789abcdef0123'); });
  it.each([[42, ''], ['<b>x</b>,1,2,3', ''], ['sofa1,NaN,2,3', ''], ['sofa1,1,2,99', ''], ['sofa1,1,2,3;sofa1,4,5,6', 'sofa1,1,2,3'], ['sofa1,1,2,3,../../etc', ''], ['constructor;sofa1', 'sofa1'], ['x'.repeat(9000), '']])('is taken apart by the city: %j', (a, b) => { expect(cleanPlan(a)).toBe(b); });
  it('travels with a home, and only when there is one', () => { const h = cleanHomes({ lodge: { wall: 0, accent: 0, open: 'all', plan: 'bed1,0,0,6' }, loft: { wall: 0, accent: 0, open: 'all', plan: '' } }); expect(h.lodge.plan).toBe('bed1,0,0,6'); expect(h.loft).not.toHaveProperty('plan'); });
  it('never lets anything stand in the doorway, in a wall or out of the house', () => { for (const bad of ['sofa1,0,400,0', 'sofa1,900,0,0', 'sofa1,-160,-200,0', 'plant.1,0,430,0', 'plant.1,2000,0,0', 'nonsense1,0,0,0', 'nonsense.1,0,0,0']) { const R = set('house', bad); expect(walkable(phys, R).length, bad).toBeGreaterThan(800); expect(R.seats!.some((s) => Math.hypot(s.x - R.x - 1.3, s.z - 0.2) < 1.2), bad).toBe(true); for (const s of R.solids) expect(R.fits(s.x, s.z), bad).toBe(true); } set('house', ''); });
  it('tells who is shut in behind furniture', () => { const R = set('studio', ''); expect(P('studio').reach(R.x, 1)).toBe(true); set('studio', 'rug1;table2;sofa1,0,60,0;sofa.1,-185,60,0;sofa.2,185,60,0;tv1;table1'); expect(P('studio').reach(R.door.x, R.door.z)).toBe(true); expect(P('studio').reach(R.x + 0.5, -0.8)).toBe(false); set('studio', ''); });
});
