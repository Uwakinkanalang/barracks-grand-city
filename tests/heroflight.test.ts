import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { newProfile, profile } from '../src/core/store';
import { Flash } from '../src/game/flash';
import { Heroes } from '../src/game/hero';
import { Physics } from '../src/game/physics';
import { Player } from '../src/game/player';
import { BOUNDS, generateCity } from '../src/world/citymap';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); }, 30000);
beforeEach(() => { profile.setState({ ...newProfile() }, true); phys.pull = 1; });
/** A floor in open air: inside the city's limits, above every roof around it and below the height nobody may fly over. */
const FLOOR = 100, SPOT = { x: 0, z: 0 }; let laid = false;
const clear = (x: number, z: number) => { for (let i = -160; i <= 160; i += 20) for (let k = -170; k <= 170; k += 20) if (phys.cast(x + i, 225, z + k, 0, -1, 0, 225 - FLOOR + 5) >= 0) return false; return true; };
const lay = () => { for (let z = BOUNDS.maxZ - 180; z > BOUNDS.minZ + 180; z -= 60) for (let x = BOUNDS.minX + 170; x < BOUNDS.maxX - 170; x += 60) if (clear(x, z)) { SPOT.x = x; SPOT.z = z; phys.box(x, FLOOR - 1, z, 160, 1, 170); phys.box(x + 120, FLOOR + 30, z + 40, 30, 30, 1); phys.world.step(); return; } throw new Error('no open air'); };
const yard = (side = 0) => { if (!laid) { laid = true; lay(); } return { x: SPOT.x + side, z: SPOT.z }; };
/** The real player with the real body, on a flat floor far from the city, as this hero. */
function body(on: string, form: string, can: string[], at = yard()) {
  const keys = new Set<string>(), quiet = () => new Proxy({}, { get: () => () => {} }), audio = { slam: vi.fn() }, g: any = { mode: 'play', phys, input: { moveX: 0, moveY: 0, touch: { on: false }, device: 'mouse', down: (a: string) => keys.has(a), hit: () => false }, cam: { yaw: 0, pitch: 0, first: false, shake: vi.fn(), kick: 0 }, rail: { ride: null, drop() {} }, company: { hand: null, led: null, loose() {} }, phone: { hold: 0 }, fight: { busy: false, hang: 0, move: null }, tasks: { cancel() {} }, audio: new Proxy(audio, { get: (o: any, k) => o[k] || (() => {}) }), hud: { toast: vi.fn(), hurt: vi.fn() }, fx: quiet(), vehicles: [], menus: {}, admin: { on: true }, nav: { inside: () => false }, net: { me: 'p1' }, downed: vi.fn(), after() {} };
  g.speedster = new Flash(g); g.hero = new Heroes(g); g.hero.welcome({ may: [], on, form, can, others: {} }); const p: any = (g.player = new Player(g)); p.place(at.x, at.z, 0); p.y = FLOOR; p.walk.place(at.x, FLOOR, at.z); p.prev.set(at.x, FLOOR, at.z);
  const run = (s: number) => { let high = -99, fast = 0; for (let i = 0; i < Math.round(s * 60); i++) { p.step(1 / 60); phys.world.step(); high = Math.max(high, p.y - FLOOR); fast = Math.max(fast, Math.hypot(p.vx, p.vy, p.vz)); } return { high, fast, up: p.y - FLOOR, far: Math.hypot(p.x - at.x, p.z - at.z) }; }, jump = () => { p.wantJump = 0.14; }, off = () => { run(0.2); jump(); run(0.25); jump(); return run(0.4); };
  return { g, p, keys, run, jump, off, audio };
}
describe('flying as a hero', () => {
  it('takes off with a second jump in the air, and hovers when nothing is pressed', () => { const s = body('bakal', 'route', ['fly']); s.off(); expect(s.p.aloft).toBe(true); s.run(1.5); const y = s.p.y; expect(y).toBeGreaterThan(FLOOR + 1); s.run(2); expect(s.p.y).toBeCloseTo(y, 1); expect(s.p.stance).toBe('air'); });
  it('stays on the ground without the power', () => { for (const [h, f, can] of [['', '', ['fly']], ['bakal', 'route', []]] as const) { const s = body(h, f, [...can]); s.off(); expect(s.p.aloft).toBe(false); expect(s.run(2).up).toBeCloseTo(0, 0); } });
  it('goes up, down and where the camera looks, and is much faster with Shift', () => { const s = body('bakal', 'route', ['fly']); s.off(); s.keys.add('jump'); expect(s.run(1.5).up).toBeGreaterThan(12); s.keys.clear(); s.run(1); s.g.input.moveY = 1; const slow = s.run(1).fast; s.keys.add('sprint'); const fast = s.run(1.5).fast; expect(fast).toBeGreaterThan(slow * 2); expect(fast).toBeLessThanOrEqual(s.g.hero.flight + 0.1); s.g.cam.pitch = 0.6; const y = s.p.y; s.run(0.5); expect(s.p.y).toBeGreaterThan(y + 5); });
  it('is faster in a mightier form', () => { const top = (f: string) => { const s = body('sinag', f, ['fly']); s.off(); s.g.input.moveY = 1; s.keys.add('sprint'); return s.run(1.6).fast; }; expect(top('eclipse')).toBeGreaterThan(top('dawn') * 1.4); });
  it('does not go through a wall', () => { const s = body('bakal', 'route', ['fly'], yard(120)); s.off(); s.g.input.moveY = 1; s.keys.add('sprint'); s.run(2.5); expect(s.p.z - SPOT.z).toBeLessThan(39); expect(s.p.z - SPOT.z, 'but gets as far as the wall').toBeGreaterThan(34); });
  it('lands without harm, and hard landings shake the ground', () => { const s = body('bakal', 'route', ['fly']); s.off(); s.keys.add('jump'); s.run(1.5); s.keys.clear(); s.keys.add('crouch'); s.keys.add('sprint'); s.run(3); expect(s.p.aloft).toBe(false); expect(s.p.stance).toBe('ground'); expect(s.p.hp).toBe(100); expect(s.audio.slam).toHaveBeenCalled(); });
  it('falls softly when the power is taken away in the air', () => { const s = body('bakal', 'route', ['fly']); s.off(); s.keys.add('jump'); s.run(1.5); s.keys.clear(); s.g.hero.heard({ may: [], on: '', form: '', can: [] }); s.run(4); expect(s.p.aloft).toBe(false); expect(s.p.y).toBeCloseTo(FLOOR, 0); expect(s.p.hp).toBe(100); });
});
describe('jumping and running as a hero', () => {
  it('jumps over a house, and much farther with Shift', () => { const s = body('perlas', 'reef', ['jump']); s.run(0.2); s.jump(); const h = s.run(2.5); expect(h.high).toBeGreaterThan(5); expect(s.p.hp).toBe(100); const l = body('perlas', 'reef', ['jump']); l.run(0.2); l.keys.add('sprint'); l.g.input.moveY = 1; l.jump(); const r = l.run(2.2); expect(r.high).toBeGreaterThan(12); expect(r.far).toBeGreaterThan(50); l.g.input.moveY = 0; l.keys.clear(); l.run(2.5); expect(l.p.stance).toBe('ground'); expect(l.p.hp).toBe(100); expect(l.p.speed).toBeLessThan(1); });
  it('goes highest from standing still', () => { const s = body('perlas', 'reef', ['jump']); s.run(0.2); s.keys.add('sprint'); s.jump(); expect(s.run(2.5).high).toBeGreaterThan(28); });
  it('leaves everyone else with their own legs', () => { const s = body('', '', []); s.run(0.2); s.keys.add('sprint'); s.jump(); expect(s.run(1.5).high).toBeLessThan(1.6); });
  it('runs like lightning only with that power', () => { const go = (can: string[]) => { const s = body('kidlat', 'spark', can); s.keys.add('sprint'); s.g.input.moveY = 1; return s.run(2).fast; }; expect(go(['run'])).toBeGreaterThan(45); expect(go([])).toBeLessThan(8); });
});
