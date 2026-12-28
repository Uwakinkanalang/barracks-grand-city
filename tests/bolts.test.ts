import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeSettings, settings } from '../src/core/store';
import { LEVELS } from '../src/game/flash';
import { Bolts } from '../src/render/bolts';
import { Storm, rush } from '../src/render/storm';

beforeEach(() => settings.setState(mergeSettings({})));
const count = (b: Bolts) => b.count;
describe('lightning', () => {
  it('is one draw with room for only so many pieces, and none once they are gone', () => { const b = new Bolts(); expect(b.group.children).toHaveLength(1); expect(b.group.children[0].visible).toBe(false); for (let i = 0; i < 2000; i++) b.add(0, 1, 0, 1, 2, 0, 0.03, 0.2, 0); expect(count(b)).toBe(Bolts.MAX); b.update(0.01); expect(b.group.children[0].visible).toBe(true); b.update(0.5); expect(count(b)).toBe(0); expect(b.group.children[0].visible).toBe(false); });
  it('goes from one point to the other in jagged pieces that hang together', () => { const b = new Bolts(), l: number[][] = []; b.add = (...q: any[]) => void l.push(q); b.arc(0, 0, 0, 0, 3, 0, { parts: 6, wild: 0.3 }); expect(l).toHaveLength(6); expect(l[0].slice(0, 3)).toEqual([0, 0, 0]); expect(l[5].slice(3, 6)).toEqual([0, 3, 0]); for (let i = 1; i < 6; i++) expect(l[i].slice(0, 3)).toEqual(l[i - 1].slice(3, 6)); expect(l.some((q) => Math.abs(q[3]) + Math.abs(q[5]) > 0.02)).toBe(true); for (const q of l) expect(Math.hypot(q[3], q[5])).toBeLessThan(0.5); });
});
/** Somebody who runs with Flash for a while, and what that draws. */
function runner(o: { level?: number; speed?: number; fine?: number; seconds?: number; fps?: number; away?: number; dash?: boolean } = {}) {
  const { level = 3, speed = 30, fine = 1, seconds = 1, fps = 60, away = 0, dash = false } = o, made = { arcs: 0, parts: 0, sparks: 0, dust: 0, streaks: 0, splash: 0 }, b = new Bolts(), add = b.add.bind(b); b.add = (...q: Parameters<Bolts['add']>) => { made.parts++; add(...q); }; const fx: any = { sparks: () => made.sparks++, dust: () => made.dust++, streak: () => made.streaks++, splash: () => made.splash++, ring: () => {}, impact: () => {} }, s = new Storm(b, fx, { crackle: vi.fn(), zap: vi.fn() } as any), eye = new THREE.Vector3(away, 2, 0); let most = 0, z = 0;
  for (let i = 0; i < seconds * fps; i++) { z += speed / fps; s.around('p1', { x: 0, y: 0, z, level, speed, ground: 0, dash: dash && i === 3 ? 1 : 0, mine: true }, eye, fine, 1 / fps); b.update(1 / fps); most = Math.max(most, b.count); eye.z = z; } return { made, most, s, b };
}
describe('what is seen of someone with Flash', () => {
  it('crackles while standing, and leaves lightning behind while running, more so at higher levels', () => { const still = runner({ speed: 0 }), slow = runner({ level: 1, speed: 15 }), fast = runner({ level: 5, speed: 78 }); expect(still.made.parts).toBeGreaterThan(10); expect(still.made.sparks).toBe(0); expect(slow.made.parts).toBeGreaterThan(still.made.parts); expect(fast.made.parts).toBeGreaterThan(slow.made.parts); expect(fast.made.sparks).toBeGreaterThan(3); });
  it('stays within a small number of pieces, whatever the speed', () => { for (const level of [1, 2, 3, 4, 5]) for (const fps of [20, 60, 144]) { const r = runner({ level, speed: LEVELS[level - 1].run, fps }); expect(r.most, `${level} at ${fps}`).toBeLessThan(200); expect(r.made.sparks).toBeLessThan(25); } });
  it('is about as much on a slow computer as on a fast one, and less with few details', () => { const a = runner({ fps: 25, seconds: 3 }).made.parts, b = runner({ fps: 120, seconds: 3 }).made.parts; expect(a / b).toBeGreaterThan(0.5); expect(a / b).toBeLessThan(2); expect(runner({ fine: 0.4 }).made.parts).toBeLessThan(runner().made.parts * 0.65); });
  it('is left out for whoever is too far away to see it', () => { expect(runner({ away: 400 }).made.parts).toBe(0); expect(runner({ away: 90 }).made.parts).toBeLessThan(runner().made.parts * 0.7); });
  it('flares up with a dash, and forgets people who left', () => { expect(runner({ dash: true, speed: 5 }).made.parts).toBeGreaterThan(runner({ speed: 5 }).made.parts + 15); const r = runner(); r.s.end(); r.s.end(); expect(r.s.size).toBe(0); });
});
describe('what speed does to the picture', () => {
  it('widens the view and blurs the edges, a little more with every bit of speed', () => { let last = { wide: -1, blur: -1 }; for (const v of [12, 25, 38, 55, 78]) { const r = rush(v, true); expect(r.wide).toBeGreaterThan(last.wide); expect(r.blur).toBeGreaterThan(last.blur); last = r; } expect(last.wide).toBeLessThanOrEqual(30); expect(rush(7, true)).toEqual({ wide: 0, blur: 0 }); expect(rush(78, false)).toEqual({ wide: 0, blur: 0 }); });
  it('leaves out the blur for those who do not want it', () => { expect(settings.getState().blur).toBe(true); expect(mergeSettings({ blur: false } as any).blur).toBe(false); });
});
