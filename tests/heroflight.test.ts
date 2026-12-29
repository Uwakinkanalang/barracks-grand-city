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
  const keys = new Set<string>(), quiet = () => new Proxy({}, { get: () => () => {} }), audio = { slam: vi.fn() }, g: any = { mode: 'play', phys, input: { moveX: 0, moveY: 0, touch: { on: false }, device: 'mouse', down: (a: string) => keys.has(a), hit: () => false }, cam: { yaw: 0, pitch: 0, first: false, shake: vi.fn(), kick: 0 }, rail: { ride: null, drop() {} }, company: { hand: null, led: null, loose() {} }, phone: { hold: 0 }, fight: { busy: false, hang: 0, move: null }, tasks: { cancel() {} }, audio: new Proxy(audio, { get: (o: any, k) => o[k] || (() => {}) }), hud: { toast: vi.fn(), hurt: vi.fn() }, fx: quiet(), vehicles: [], menus: {}, admin: { on: true }, nav: { inside: () => false }, net: { send: vi.fn(), me: 'p1' }, downed: vi.fn(), after() {} };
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
describe('dashing and blinking', () => {
  const sent = (s: any) => s.g.net.send.mock.calls.map((c: any) => c[0]).filter((m: any) => m.t === 'power');
  it('dashes with ordinary legs, for energy, and rests before the next one', () => { const s = body('anino', 'shade', ['dash']); s.run(0.2); s.g.input.moveY = 1; const z = s.p.z; s.p.wantDash = 0.14; const r = s.run(0.3); expect(r.fast).toBeGreaterThan(40); expect(s.p.z - z).toBeGreaterThan(8); expect(s.g.hero.energy).toBeLessThan(95); expect(sent(s)).toHaveLength(1); s.p.wantDash = 0.14; expect(s.run(0.3).fast).toBeLessThan(40); expect(sent(s)).toHaveLength(1); });
  it('does not dash without the power', () => { const s = body('anino', 'shade', []); s.run(0.2); s.g.input.moveY = 1; s.p.wantDash = 0.14; expect(s.run(0.3).fast).toBeLessThan(10); });
  it('blinks only once the city agrees, and never into a wall', () => { const s = body('sinag', 'dawn', ['blink'], yard(120)); s.run(0.2); s.p.blink(); const m = sent(s)[0]; expect(m.p).toBe('blink'); expect(m.z - SPOT.z).toBeGreaterThan(30); expect(m.z - SPOT.z).toBeLessThan(39); s.run(0.2); expect(s.p.z).toBeCloseTo(SPOT.z, 0); s.g.hero.used({ p: 'blink', ok: true, e: 70, x: m.x, y: m.y, z: m.z }); expect(s.p.z).toBeCloseTo(m.z, 1); s.run(1); expect(s.p.stance).toBe('ground'); expect(s.p.hp).toBe(100); });
  it('stays where it is when the city says no', () => { const s = body('sinag', 'dawn', ['blink']); s.run(0.2); s.p.blink(); s.g.hero.used({ p: 'blink', ok: false, why: 'energy', e: 3 }); s.run(0.2); expect(s.p.z).toBeCloseTo(SPOT.z, 0); expect(s.g.hero.energy).toBeLessThan(6); });
  it('gets its energy back, and forgets it all with the hero', () => { const s = body('sinag', 'dawn', ['blink']); s.p.blink(); const e = s.g.hero.energy; expect(s.g.hero.ready('blink')).toBe(false); for (let i = 0; i < 240; i++) s.g.hero.tick(1 / 60); expect(s.g.hero.energy).toBeGreaterThan(e + 20); expect(s.g.hero.ready('blink')).toBe(true); s.g.hero.heard({ may: [], on: '', form: '', can: [] }); expect(s.g.hero.ready('blink')).toBe(false); });
});
describe('swinging and climbing', () => {
  /** Beside a tall wall, standing in the air above the floor's edge. */
  const swinger = (can = ['line', 'climb', 'jump']) => body('lambat', 'harbor', can, yard(120));
  it('holds on to a wall it can reach and swings, faster than it could run', () => { const s = swinger(); s.run(0.2); s.g.cam.pitch = 0.7; s.g.input.moveY = 1; s.keys.add('jump'); s.jump(); s.run(0.4); s.keys.add('aim'); s.run(0.05); expect(s.p.rope).toBeTruthy(); const R = s.p.rope, at = [R.x, R.y, R.z]; expect(R.y).toBeGreaterThan(FLOOR + 8); let far = 0; for (let i = 0; i < 40; i++) { s.run(1 / 60); far = Math.max(far, Math.hypot(s.p.x - at[0], s.p.y + 1.6 - at[1], s.p.z - at[2]) - s.p.rope.l); } expect(far, 'the line does not stretch').toBeLessThan(0.6); });
  it('keeps its speed when it lets go, and lands without harm', () => { const s = swinger(); s.p.vz = 0; s.run(0.1); s.p.y = FLOOR + 40; s.p.walk.place(s.p.x, s.p.y, s.p.z); s.p.stance = 'air'; s.p.coyote = -1; s.g.cam.pitch = 0.5; s.keys.add('aim'); s.run(0.03); expect(s.p.rope).toBeTruthy(); const v = s.run(0.9).fast; expect(v).toBeGreaterThan(12); const h = Math.hypot(s.p.vx, s.p.vz); s.keys.clear(); s.run(0.1); expect(s.p.rope).toBe(null); expect(Math.hypot(s.p.vx, s.p.vz)).toBeGreaterThan(h * 0.8); s.run(5); expect(s.p.stance).toBe('ground'); expect(s.p.hp).toBe(100); });
  it('has nothing to hold on to in the open, or without the power', () => { const s = body('lambat', 'harbor', ['line']); s.run(0.2); s.g.cam.yaw = Math.PI; s.keys.add('aim'); s.run(0.3); expect(s.p.rope).toBe(null); const q = swinger([]); q.run(0.2); q.g.cam.pitch = 0.7; q.keys.add('aim'); q.run(0.3); expect(q.p.rope).toBe(null); });
  const wall = (can?: string[]) => { const s = swinger(can); s.p.z = SPOT.z + 38.2; s.p.walk.place(s.p.x, FLOOR, s.p.z); s.run(0.1); s.g.input.moveY = 1; return s; };
  it('climbs a wall, holds still on it, and goes down again', () => { const s = wall(); expect(s.run(3).up).toBeGreaterThan(8); expect(s.p.clung).toBeTruthy(); s.g.input.moveY = 0; const y = s.p.y; s.run(1.5); expect(s.p.y).toBeCloseTo(y, 0); s.g.input.moveY = -1; s.run(1); expect(s.p.y).toBeLessThan(y - 2.5); });
  it('lets go with crouch and leaps off with jump', () => { const s = wall(); s.run(2.5); s.g.input.moveY = 0; s.keys.add('crouch'); s.run(0.3); expect(s.p.clung).toBe(null); s.keys.clear(); s.run(2); expect(s.p.hp).toBe(100); const q = wall(); q.run(2.5); const z = q.p.z, y = q.p.y; q.g.input.moveY = 0; q.jump(); q.run(0.4); expect(q.p.clung).toBe(null); expect(q.p.z).toBeLessThan(z - 2); expect(q.p.y).toBeGreaterThan(y + 1.5); });
  it('gets around an awning, a balcony and one above the other, and goes on climbing', () => {
    yard(); for (const [side, out, tops] of [[132, 0.9, [5]], [139, 2.4, [6]], [146, 1.3, [4, 8]]] as [number, number, number[]][]) {
      for (const t of tops) phys.box(SPOT.x + side, FLOOR + t, SPOT.z + 39 - out / 2, 3, 0.12, out / 2); phys.world.step(); const s = body('lambat', 'harbor', ['climb'], yard(side)); s.p.z = SPOT.z + 39 - 0.5; s.p.walk.place(s.p.x, FLOOR, s.p.z); s.run(0.1); s.g.input.moveY = 1;
      expect(s.run(9).up, `an edge ${out} m wide`).toBeGreaterThan(tops.at(-1)! + 6); expect(s.p.clung).toBeTruthy(); expect(s.p.hp).toBe(100);
    }
  });
  it('lets go of an edge with crouch and leaps off it with jump', () => {
    yard(); phys.box(SPOT.x + 98, FLOOR + 6, SPOT.z + 37.8, 3, 0.12, 1.2); phys.world.step(); for (const how of ['crouch', 'jump']) { const s = body('lambat', 'harbor', ['climb'], yard(98)); s.p.z = SPOT.z + 38.5; s.p.walk.place(s.p.x, FLOOR, s.p.z); s.run(0.1); s.g.input.moveY = 1; for (let i = 0; i < 300 && !(s.p.z < SPOT.z + 36.6 && s.p.grip > 1); i++) s.run(1 / 60); expect(s.p.clung).toBeTruthy(); const y = s.p.y, z = s.p.z; s.g.input.moveY = 0; if (how === 'jump') s.jump(); else s.keys.add('crouch'); s.run(0.25); expect(s.p.clung, how).toBe(null); if (how === 'jump') expect(s.p.z).toBeLessThan(z - 1); else expect(s.p.y).toBeLessThan(y); s.keys.clear(); s.run(3); expect(s.p.stance).toBe('ground'); expect(s.p.hp).toBe(100); }
  });
  it('waits below an edge when nothing is pressed, and stays put under a roof it cannot get around', () => {
    yard(); phys.box(SPOT.x + 106, FLOOR + 5, SPOT.z + 33, 3, 0.12, 6); phys.world.step(); const s = body('lambat', 'harbor', ['climb'], yard(106)); s.p.z = SPOT.z + 38.5; s.p.walk.place(s.p.x, FLOOR, s.p.z); s.run(0.1); s.g.input.moveY = 1; expect(s.run(4).up).toBeLessThan(5); expect(s.p.clung).toBeTruthy(); expect(s.p.z).toBeGreaterThan(SPOT.z + 37.5);
  });
  it('gets over the top of a wall', () => { const s = wall(); s.keys.add('sprint'); s.p.y = FLOOR + 55; s.p.walk.place(s.p.x, s.p.y, s.p.z); s.p.stance = 'air'; s.p.coyote = -1; expect(s.run(3).high).toBeGreaterThan(60); expect(s.p.clung).toBe(null); });
  it('leaves walls alone without the power', () => { const s = wall(['jump']); expect(s.run(1.5).up).toBeLessThan(0.5); });
});
