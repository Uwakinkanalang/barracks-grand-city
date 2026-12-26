import { describe, expect, it } from 'vitest';
import { LEGEND, MARKS, freeSpot, markSvg, missionMark, poiMark, spread, type Mark } from '../src/ui/marks';
import { generateCity } from '../src/world/citymap';
import { MISSIONS } from '../src/game/missions';

const city = generateCity(), all = Object.keys(MARKS) as Mark[];
describe('symbols on the map', () => {
  it('gives every place in the city a symbol of its own kind', () => {
    const by = new Map<string, Set<string>>(); for (const q of city.pois) { const m = poiMark(q, false); if (q.type === 'mission' || q.type === 'npc') continue; expect(m, q.name).not.toBeNull(); expect(all).toContain(m!.mark); const k = q.type === 'property' ? q.id : q.type; if (!by.has(m!.mark)) by.set(m!.mark, new Set()); by.get(m!.mark)!.add(k); }
    for (const [mark, kinds] of by) expect([...kinds], mark).toHaveLength(1);
  });
  it('gives every mission a symbol, and tells a race from a delivery', () => { for (const m of MISSIONS) expect(all).toContain(missionMark(m.kind).mark); expect(missionMark('Race').mark).not.toBe(missionMark('Delivery').mark); expect(missionMark('Story').mark).not.toBe(missionMark('Race').mark); });
  it('shows which homes are yours', () => { const q = city.pois.find((p) => p.type === 'home')!; expect(poiMark(q, true)!.mark).toBe(poiMark(q, false)!.mark); expect(poiMark(q, true)!.color).not.toBe(poiMark(q, false)!.color); });
  it('explains every symbol in the legend', () => { const told = new Set(LEGEND.flatMap((l) => l.marks.map((m) => m.mark))), used = new Set<Mark>([...city.pois.map((q) => poiMark(q, false)?.mark), ...MISSIONS.map((m) => missionMark(m.kind).mark)].filter((m): m is Mark => !!m)); for (const m of [...used, 'flag', 'pin', 'person', 'smile', 'car', 'badge', 'siren', 'skull'] as Mark[]) expect(told, m).toContain(m); });
  it('keeps every symbol inside its badge', () => { for (const m of all) { expect(MARKS[m].fill || MARKS[m].line, m).toBeTruthy(); const n = (MARKS[m].fill + ' ' + (MARKS[m].line || '')).match(/M\s*-?[\d.]+[ ,]-?[\d.]+/g)!; for (const p of n) for (const v of p.slice(1).trim().split(/[ ,]+/)) { expect(+v, m).toBeGreaterThanOrEqual(0); expect(+v, m).toBeLessThanOrEqual(24); } } });
  it('can also be shown in menus', () => { const s = markSvg('home', '#35c2b0'); expect(s).toContain('<svg'); expect(s).toContain('#35c2b0'); });
});
describe('symbols close together', () => {
  it('move apart until each can be read, but stay near their place', () => { const P = [[0, 0], [4, 0], [2, 3], [100, 100]].map(([x, y]) => ({ x, y, r: 8 })), Q = spread(P); for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) expect(Math.hypot(Q[i].x - Q[j].x, Q[i].y - Q[j].y)).toBeGreaterThan(11); Q.forEach((q, i) => expect(Math.hypot(q.x - P[i].x, q.y - P[i].y)).toBeLessThanOrEqual(16)); expect(Q[3]).toMatchObject({ x: 100, y: 100 }); });
  it('leave room for the name of a district', () => { const s = [{ x: 0, y: 0, r: 8 }, { x: 30, y: 4, r: 8 }]; expect(freeSpot(s, 200, 0, 40, 15)).toEqual([200, 0]); const [x, y] = freeSpot(s, 10, 5, 40, 15); expect(s.every((q) => Math.abs(q.x - x) >= 48 || y < q.y - 8 || y - 15 > q.y + 7)).toBe(true); expect(Math.hypot(x - 10, y - 5)).toBeLessThan(45); });
  it('also when two are in exactly the same spot', () => { const Q = spread([{ x: 5, y: 5, r: 8 }, { x: 5, y: 5, r: 8 }]); expect(Math.hypot(Q[0].x - Q[1].x, Q[0].y - Q[1].y)).toBeGreaterThan(11); });
});
