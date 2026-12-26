import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { ASLEEP, abed, beside } from '../src/game/bed';
import { STANCES } from '../src/net/net';
import { Rig, crown, limbFix, lookFrom, showsWeapon, skeleton } from '../src/render/characters';
import type { Room, RoomKind } from '../src/world/interiors';
import { HOMES, clear, furnish, walkable } from './rooms';

const BEDS: RoomKind[] = [...HOMES, 'hq'], look = lookFrom({ ...newProfile().look, gender: 0 }), W = new Float64Array(192), D = new Float32Array(192);
let world: Awaited<ReturnType<typeof furnish>>; beforeAll(async () => { world = await furnish(BEDS); });
/** Go to bed and follow the body until `end` seconds have passed, then report where every joint is. */
function follow(R: Room, end: number, each?: (t: number, at: (b: number) => number[]) => void) {
  const rig = new Rig(), at = (b: number) => [W[b * 12 + 3], W[b * 12 + 7], W[b * 12 + 11]]; rig.snap = true; let h = 0; for (let t = 0; t <= end + 1e-6; t += 1 / 60) { const q = abed(R.bed!, t); rig.stance = q.stance; rig.seat = q.y!; rig.under = [-q.y!, -q.y!]; h = q.h; rig.update(1 / 60); skeleton({ x: q.x, y: q.y!, z: q.z, heading: h, rig, look }, W, D, 0, limbFix()); each?.(t, at); } return { at, rig };
}
describe('sleeping in a bed', () => {
  it.each(BEDS)('lies on the mattress with the head on the pillow: %s', (k) => {
    const R = world.rooms[k], b = R.bed!, { at } = follow(R, ASLEEP + 1.5), head = [0, 1, 2].map((i) => W[36 + 3 + i * 4] + W[36 + 1 + i * 4] * 0.12), mid = b.w > 1.3 ? b.x + b.side * b.w * 0.25 : b.x;
    expect(Math.abs(head[0] - mid), 'across').toBeLessThan(0.14); expect(Math.abs(head[2] - b.z), 'along').toBeLessThan(0.13); expect(head[1] - b.top, 'height').toBeGreaterThan(0.13); expect(head[1] - b.top, 'height').toBeLessThan(0.34);
    for (let j = 0; j < 16; j++) { const p = at(j); expect(p[1] - b.top, 'joint ' + j).toBeGreaterThan(0.03); expect(p[1] - b.top, 'joint ' + j).toBeLessThan(0.42); expect(Math.abs(p[0] - b.x), 'joint ' + j).toBeLessThan(b.w / 2 + 0.03); }
    for (const f of [12, 15]) expect(R.solids.some((s) => Math.abs(at(f)[0] - s.x) < s.w / 2 && Math.abs(at(f)[2] - s.z) < s.d / 2), 'foot ' + f).toBe(true);
  });
  it.each(BEDS)('starts on the edge with the feet on the floor beside it: %s', (k) => { const R = world.rooms[k], b = R.bed!, { at } = follow(R, 1); expect(abed(b, 0.5).stance).toBe('lounge'); for (const f of [12, 15]) { expect(at(f)[1]).toBeLessThan(0.16); expect((at(f)[0] - b.x) * b.side).toBeGreaterThan(b.w / 2); } });
  it('moves smoothly all the way, with no jump between two frames', () => { let was: number[][] | null = null, worst = 0; follow(world.rooms.studio, ASLEEP + 1, (t, at) => { const now = Array.from({ length: 16 }, (_, j) => at(j)); if (was && t > 0.5) now.forEach((p, j) => { worst = Math.max(worst, Math.hypot(p[0] - was![j][0], p[1] - was![j][1], p[2] - was![j][2])); }); was = now; }); expect(worst * 60).toBeLessThan(4); });
  it.each(BEDS)('ends standing somewhere they can walk from: %s', (k) => { const R = world.rooms[k], q = beside(R.bed!); expect(clear(world.phys, q.x, q.z, 0.3)).toBe(true); expect(walkable(world.phys, R).some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 0.12)).toBe(true); });
  it('closes the eyes only once lying down, and opens them again', () => { const { rig } = follow(world.rooms.house, ASLEEP + 1.5); expect(rig.lids).toBeGreaterThan(0.97); rig.stance = 'abed'; let least = 1; for (let i = 0; i < 80; i++) { rig.update(1 / 60); if (i > 40) least = Math.min(least, rig.lids); } expect(least).toBeLessThan(0.5); /* whatever a blink does meanwhile */ });
  it('blinks now and then while awake', () => { const rig = new Rig(); let shut = 0, blinks = 0, was = 0; for (let i = 0; i < 60 * 60; i++) { rig.update(1 / 60); if (rig.lids > 0.6) shut++; if (rig.lids > 0.6 && was <= 0.6) blinks++; was = rig.lids; } expect(blinks).toBeGreaterThan(6); expect(blinks).toBeLessThan(40); expect(shut / 3600).toBeLessThan(0.08); });
  it('is seen by other players, unarmed and with the name just above the pillow', () => { for (const s of ['abed', 'asleep'] as const) { expect(STANCES.has(s)).toBe(true); const r = new Rig(); r.weapon = 'rifle'; r.stance = s; expect(showsWeapon(r)).toBe(false); } const { rig } = follow(world.rooms.house, ASLEEP + 1.5), y = abed(world.rooms.house.bed!, 9).y!, top = crown(rig, y); expect(top - y).toBeGreaterThan(0.2); expect(top - y).toBeLessThan(0.75); });
});
