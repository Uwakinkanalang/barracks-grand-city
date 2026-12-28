import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Fight } from '../src/game/fight';
import { Company } from '../src/game/company';
import { Npc } from '../src/game/npc';
import { groundHeight } from '../src/world/citymap';

const X = 2, Z = 200, G = groundHeight(X, Z), any = () => new Proxy({}, { get: () => () => {} }) as any;
beforeEach(() => profile.setState(newProfile(), true));
/** A player next to a gang, on open ground. */
function yard(...at: [number, number][]) {
  const p: any = { x: X, y: G, z: Z, heading: 0, speed: 0, vy: 0, hp: 100, alive: true, stance: 'ground', vehicle: null, interior: null, inst: '', acts: 0, weapon: 'fists', cheat: { fly: false }, rig: { play() {}, clip: null, guard: 0 }, crouch: false, hurt: vi.fn() };
  const crew = at.map(([x, z]) => { const n = new Npc('gang', X + x, Z + z); n.heading = Math.atan2(-x, -z); n.hp = 5000; return n; }), g: any = { player: p, npcs: crew, vehicles: [], cam: { yaw: 0, shake() {}, punch() {} }, fx: any(), audio: any(), slashes: any(), hud: { toast() {}, strikes: any() }, pickups: any(), net: { on: false, remotes: new Map() }, streets: { din() {}, claim: () => true, wound() {} }, nav: { pushOut: (q: any) => q, inside: () => false, clear: () => true }, combat: { melee: vi.fn(), fire: vi.fn() }, police: { provoked: 0 }, wanted: { stars: 0 }, surface: groundHeight, crime() {}, stat() {}, freeze() {}, slow() {}, after: (_: number, f: () => void) => f(), city: { pois: [] }, god: false, time: 0 };
  g.fight = new Fight(g); g.company = new Company(g); const run = (s: number) => { for (let i = 0; i < s * 30; i++) for (const n of g.npcs) n.update(g, 1 / 30); }, calm = () => crew.every((n) => n.state === 'guard' && !n.alerted); return { g, p, crew, run, calm };
}
describe('a gang', () => {
  it('leaves someone alone who only stands there', () => { const s = yard([0, 2], [3, 3]); s.run(12); expect(s.calm()).toBe(true); expect(s.g.combat.melee).not.toHaveBeenCalled(); });
  it('fights back when hit, and friends close by join in', () => { const s = yard([0, 2], [8, 3], [60, 3]); s.crew[0].hurt(s.g, 5, 'player'); expect(s.crew.map((n) => n.state)).toEqual(['fight', 'fight', 'guard']); s.run(4); expect(s.g.combat.melee).toHaveBeenCalled(); });
  it('does not blame the player for what someone else did', () => { const s = yard([0, 2]); s.crew[0].hurt(s.g, 5, null); expect(s.calm()).toBe(true); s.crew[0].hurt(s.g, 5, new Npc('cop', 0, 0)); expect(s.calm()).toBe(true); s.crew[0].fling(s.g, 5, 3, 3, 0, null); expect(s.crew[0].state).toBe('down'); s.run(6); expect(s.calm()).toBe(true); });
  it('gets up angry after the player knocked them over', () => { const s = yard([0, 2]); s.crew[0].fling(s.g, 5, 3, 3, 0, 'player'); s.run(6); expect(s.crew[0].state).toBe('fight'); });
  it('lets it go once the player is dead or far away', () => { const s = yard([0, 2]); s.crew[0].hurt(s.g, 5, 'player'); s.p.alive = false; s.run(1); expect(s.calm()).toBe(true); s.p.alive = true; s.run(3); expect(s.calm()).toBe(true); s.crew[0].hurt(s.g, 5, 'player'); s.p.x += 90; s.run(1); expect(s.calm()).toBe(true); });
  it('taken over from another player does not carry on their fight', () => { const s = yard([0, 2]), n = s.crew[0]; n.state = 'fight'; n.wake(s.g); expect(n.state).toBe('guard'); });
  it('is not hit by a punch meant for someone else', () => { const s = yard([1.4, 0.4], [0, 1.3]), [calm, foe] = s.crew; foe.alerted = true; foe.state = 'fight'; const hit = vi.spyOn(calm, 'strike'), got = vi.spyOn(foe, 'strike'); for (let i = 0; i < 90; i++) { s.g.fight.press('light'); s.g.fight.update(1 / 60, true, 0, 0); } expect(got).toHaveBeenCalled(); expect(hit).not.toHaveBeenCalled(); });
});
describe('the police', () => { it('still come for someone who is wanted', () => { const s = yard(), c = new Npc('cop', X, Z + 5); s.g.npcs.push(c); s.g.wanted.stars = 1; s.run(2); expect(c.state).toBe('fight'); }); });
