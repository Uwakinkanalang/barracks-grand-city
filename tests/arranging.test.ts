import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Physics } from '../src/game/physics';
import { Arranger, overhead } from '../src/game/decor';
import type { Room, RoomKind } from '../src/world/interiors';
import { EXTRAS, type Pieces } from '../src/world/pieces';
import { HOMES, clear, furnish } from './rooms';

let phys: Physics, rooms: Record<RoomKind, Room>, A: Arranger, P: Pieces, used = '', saved: string[] = [];
beforeAll(async () => { ({ phys, rooms } = await furnish(HOMES)); }, 60000);
const open = (k: RoomKind, plan = '') => { P = rooms[k].pieces!; P.arrange(plan); used = ''; saved = []; A = new Arranger(P, (id) => (id === used ? 'Vee is using it' : ''), (p) => saved.push(p)); return rooms[k]; }, at = (id: string) => P.placed.find((q) => q.part.id === id)?.at;
beforeEach(() => { open('house'); });

describe('arranging furniture', () => {
  it('drags a piece over the floor and leaves it where it fits', () => { A.take('plant3'); A.move(0.42, -2.02); expect(A.why).toBe(''); expect(A.drop()).toBe(true); expect(at('plant3')).toMatchObject({ x: 0.4, z: -2 }); expect(saved).toHaveLength(1); expect(P.held).toBe(''); });
  it('finds the closest free place when let go right next to something', () => { const bed = at('bed1')!; A.take('plant3'); A.move(bed.x + 0.6, bed.z + 0.4); expect(A.why).toMatch(/bed/i); expect(A.drop()).toBe(true); const q = at('plant3')!; expect(Math.hypot(q.x - bed.x - 0.6, q.z - bed.z - 0.4)).toBeLessThan(0.9); expect(P.why('plant3', q)).toBe(''); });
  it('puts it back when there is no room anywhere near', () => { const was = { ...at('sofa1')! }; A.take('sofa1'); A.move(-1.6, -3.6); expect(A.why).not.toBe(''); expect(A.drop()).toBe(false); expect(at('sofa1')).toEqual(was); expect(saved).toHaveLength(0); expect(A.why).not.toBe(''); });
  it('does nothing when it is only tapped', () => { A.take('sofa1'); A.drop(); expect(A.id).toBe('sofa1'); expect(saved).toHaveLength(0); });
  it('turns it by an eighth, and moves it a little if it has to', () => { A.take('plant3'); A.move(0.4, -2); A.drop(); A.turn(); expect(at('plant3')!.r).toBe(3); const s = at('shelf1')!, r = s.r; A.pick('shelf1'); A.turn(); expect(at('shelf1')!.r).not.toBe(r); expect(P.why('shelf1', at('shelf1')!)).toBe(''); });
  it('can always turn a bed a quarter in a room with space', () => { P.arrange('rug1;table2;rug2;table3;sofa1'); A.take('bed1'); A.move(1, 1); A.drop(); for (const r of [3, 6, 9, 12, 15, 18, 21, 0]) { A.pick('bed1'); A.turn(); expect(at('bed1')!.r).toBe(r); expect(A.why).toBe(''); } });
  it('turns a bed next to a wall so that there is still a way to it', () => { A.pick('bed1'); for (let i = 0; i < 3; i++) { const r = at('bed1')!.r; A.turn(); expect(at('bed1')!.r).not.toBe(r); } const R = rooms.house; expect(P.reach(R.spots!.bed.x, R.spots!.bed.z)).toBe(true); });
  it('puts it away and takes it out of storage again', () => { A.pick('sofa1'); A.away(); expect(at('sofa1')).toBeUndefined(); expect(A.id).toBe(''); expect(P.stored.map((p) => p.id)).toContain('sofa1'); expect(A.add('sofa1', 0, 0)).toBe(true); expect(A.id).toBe('sofa1'); expect(P.why('sofa1', at('sofa1')!)).toBe(''); });
  it('adds new things until there are enough', () => { open('pent'); let n = 0; while (A.add('stool', 0, 0) && n < 40) n++; expect(n).toBe(EXTRAS); expect(new Set(P.placed.map((q) => q.part.id)).size).toBe(P.placed.length); expect(A.why).toMatch(/enough|many/i); A.pick('stool.3'); A.away(); expect(A.add('stool', 0, 0)).toBe(true); });
  it('says so when there is no room left', () => { open('studio', 'sofa1'); for (let i = 0; i < 12 && A.add('bigsofa', 0, 0); i++); expect(A.why).toMatch(/room/i); });
  it('undoes one step at a time, back to the start', () => { const start = P.plan; A.take('plant3'); A.move(0.4, -2); A.drop(); const one = P.plan; A.pick('sofa2'); A.away(); A.undo(); expect(P.plan).toBe(one); A.undo(); expect(P.plan).toBe(start); expect(A.undos).toBe(0); A.undo(); expect(P.plan).toBe(start); expect(saved.at(-1)).toBe(start); });
  it('puts the whole home back as it was sold, and that can be undone', () => { A.pick('sofa2'); A.away(); const was = P.plan; A.reset(); expect(P.plan).toBe(''); A.undo(); expect(P.plan).toBe(was); });
  it('leaves alone what somebody is using', () => { used = 'sofa1'; A.pick('sofa1'); A.take('sofa1'); expect(A.why).toBe('Vee is using it'); A.move(3, 3); A.drop(); A.turn(); A.away(); expect(at('sofa1')).toBeTruthy(); expect(saved).toHaveLength(0); });
  it('hangs a picture on the wall nearest to the pointer', () => { A.take('picture1'); A.move(-6, 3.1); expect(A.drop()).toBe(true); expect(at('picture1')).toMatchObject({ x: -6.25, r: 6 }); });
  it('never closes off the bed', () => { open('studio'); const R = rooms.studio; P.arrange('rug1;table2;tv1;table1;sofa1'); for (const [x, z] of [[-1.9, 0.4], [0, 0.4], [1.9, 0.4]] as const) { A.add('sofa', x, z); A.take(A.id); A.move(x, z); A.drop(); } expect(P.reach(R.spots!.bed.x, R.spots!.bed.z)).toBe(true); });
});

describe('finding a piece under the pointer', () => {
  const X = () => P.room.x, down = (x: number, z: number, tilt = 0) => P.pick({ x: X() + x, y: 9, z: z + tilt * 9 }, { x: 0, y: -1, z: -tilt });
  it('picks what is on top', () => { const t = at('tv1')!, s = at('sofa1')!; expect(down(t.x, t.z)).toBe('tv1'); expect(down(s.x, s.z)).toBe('sofa1'); expect(down(at('table1')!.x, at('table1')!.z)).toBe('table1'); });
  it('picks a rug only where nothing stands on it', () => { const r = at('rug1')!; let rug = 0; for (let i = -8; i <= 8; i++) if (down(r.x + i * 0.2, r.z) === 'rug1') rug++; expect(rug).toBeGreaterThan(0); });
  it('picks a picture on the wall from above', () => { const p = at('picture1')!; expect(down(p.x + 0.05, p.z)).toBe('picture1'); });
  it('picks nothing on bare floor', () => { expect(down(0.4, -2)).toBe(''); });
});

describe('the view from above', () => {
  const seen = (k: RoomKind, W: number, H: number, bar: number) => { const s = rooms[k].pieces!.size, v = overhead(s, W / H, bar / H), t = Math.tan((v.fov * Math.PI) / 360), f = [0, -Math.sin(v.pitch), -Math.cos(v.pitch)], u = [0, Math.cos(v.pitch), -Math.sin(v.pitch)]; return { v, pts: [-1, 1].flatMap((a) => [-1, 1].map((b) => { const p = [(a * s.w) / 2, -v.y, (b * s.d) / 2 - v.z], w = p[1] * f[1] + p[2] * f[2]; return { x: p[0] / w / t / (W / H), y: (p[1] * u[1] + p[2] * u[2]) / w / t + bar / H }; })) }; };
  it.each(HOMES.flatMap((k) => [[k, 1280, 720, 130], [k, 812, 375, 110], [k, 390, 800, 170]] as const))('shows the whole %s on a screen of %i by %i', (k, W, H, bar) => { const { v, pts } = seen(k, W, H, bar); for (const p of pts) { expect(Math.abs(p.x)).toBeLessThanOrEqual(1.001); expect(p.y).toBeLessThanOrEqual(1.001); expect(p.y).toBeGreaterThanOrEqual(-1 + (2 * bar) / H - 0.001); } const s = rooms[k].pieces!.size; expect(Math.abs(v.z)).toBeLessThan(s.d / 2); expect(v.y).toBeGreaterThan(s.h); });
});

describe('getting out from between the furniture', () => {
  it('leads to floor from where the door can be reached', () => { const R = open('house'); const s = at('sofa1')!, q = P.floor(R.x + s.x, s.z); expect(P.reach(q.x, q.z)).toBe(true); expect(clear(phys, q.x, q.z, 0.27)).toBe(true); expect(Math.hypot(q.x - R.x - s.x, q.z - s.z)).toBeLessThan(1.6); });
  it('leaves someone alone who can walk away', () => { const R = open('house'); expect(P.floor(R.x, 2.6)).toEqual({ x: R.x, z: 2.6 }); });
});
