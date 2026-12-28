import { describe, expect, it } from 'vitest';
import { LAND, coastShift, outside, quarterAt, riverDepth, roadGap, type Quarter } from '../src/world/land';
import { across, corners4, houses, placeHouses } from '../src/world/barrio';

const H = houses();

describe('the houses of the wider city', () => {
  it('are many, and the same in every game', () => { expect(H.length).toBeGreaterThan(6000); expect(H.length).toBeLessThan(16000); expect(JSON.stringify(placeHouses().slice(0, 900))).toBe(JSON.stringify(H.slice(0, 900))); });
  it('leave streets, pavements, the river and the old city free', () => {
    const bad: string[] = []; for (const h of H) for (const [x, z] of corners4(h)) { const why = !outside(x, z) ? 'old city' : !(roadGap(x, z) > -0.01) ? 'road' : !(riverDepth(x, z) < -3) ? 'river' : !(Math.abs(x) < LAND.x) ? 'edge' : !(z < LAND.coast + coastShift(x)) ? 'sea' : ''; if (why) bad.push(`${h.kind} in the ${why} at ${x.toFixed()},${z.toFixed()}`); } expect(bad).toEqual([]);
  });
  it('do not stand in each other', () => {
    const bad: string[] = [], cells = new Map<string, typeof H>(); for (const h of H) if (h.y < 1) { const k = Math.floor(h.x / 40) + ',' + Math.floor(h.z / 40); cells.set(k, [...(cells.get(k) || []), h]); }
    for (const [k, l] of cells) { const [i, j] = k.split(',').map(Number), all = [0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => cells.get(i + a + ',' + (j + b)) || [])); for (const a of l) for (const b of all) if (a !== b && across(a, b, 0)) bad.push(`${a.x.toFixed()},${a.z.toFixed()} and ${b.x.toFixed()},${b.z.toFixed()}`); } expect(bad).toEqual([]);
  });
  it('give every quarter its own look', () => {
    const by = new Map<Quarter, typeof H>(); for (const h of H) { const q = quarterAt(h.x, h.z); by.set(q, [...(by.get(q) || []), h]); } expect(by.size).toBe(21); for (const [q, l] of by) expect(l.length, q).toBeGreaterThan(40);
    const mean = (q: Quarter) => by.get(q)!.reduce((s, h) => s + h.h, 0) / by.get(q)!.length; expect(mean('Bonifacio')).toBeGreaterThan(mean('Tondo') * 1.4); expect(Math.max(...by.get('Ortigas')!.map((h) => h.y + h.h))).toBeGreaterThan(80);
  });
  it('include churches, schools and covered courts', () => { for (const k of ['church', 'belfry', 'school', 'court', 'mall']) expect(H.filter((h) => h.kind === k).length, k).toBeGreaterThan(0); });
});
