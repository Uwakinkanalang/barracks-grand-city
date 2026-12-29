import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Company } from '../src/game/company';
import { Energy } from '../src/render/energy';
import { Feats } from '../src/game/feats';
import { Fight } from '../src/game/fight';
import { Flash } from '../src/game/flash';
import { Heroes } from '../src/game/hero';
import { Npc } from '../src/game/npc';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Player } from '../src/game/player';
import { Vehicle } from '../src/game/vehicle';
import { Rig, type Stance } from '../src/render/characters';
import { CASTS } from '../src/render/moves';
import { specOf } from '../src/render/vehicles';
import { generateCity, groundHeight } from '../src/world/citymap';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); }, 30000);
beforeEach(() => profile.setState({ ...newProfile(), weapons: { fists: { mag: 0, ammo: 0 }, bat: { mag: 0, ammo: 0 }, pistol: { mag: 12, ammo: 60 } } } as any, true));
const any = () => new Proxy({}, { get: () => () => {} }) as any, X = 2, Z = 200, G = groundHeight(X, Z);
const spawn = (x = -180, z = 300, id = 'marlowe') => { const v = new Vehicle(phys, specOf(id), '#fff', x, z, Math.PI); return v; };
const run = (v: Vehicle, s: number, each?: () => void) => { for (let t = 0; t < s; t += STEP) { each?.(); v.preStep(true); phys.world.step(); v.postStep(); v.interpolate(1); } };

describe('a car in the hands of a hero', () => {
  it('goes where it is held, touches nothing, and is drawn there', () => { const v = spawn(); run(v, 0.3); run(v, 0.5, () => v.carry(-175, 30, 290, 1)); expect(v.solid).toBe(false); expect([v.x, v.y, v.z].map(Math.round)).toEqual([-175, 30, 290]); expect(v.pos.y).toBeCloseTo(v.y, 0); expect(v.heading).toBeCloseTo(1, 1); expect(v.health).toBe(1); expect(phys.cast(-175, 40, 290, 0, -1, 0, 9)).toBeLessThan(0); v.dispose(); });
  it('flies off when thrown, falls, and is damaged by the landing and not by the throw', () => { const v = spawn(); run(v, 0.2, () => v.carry(-180, 12, 300, 0)); v.letGo(0, 6, 18); expect(v.solid).toBe(true); run(v, 0.1); expect(v.health).toBe(1); run(v, 0.5); expect(v.z).toBeGreaterThan(306); run(v, 3); expect(v.y).toBeLessThan(3); expect(v.health).toBeLessThan(1); v.dispose(); });
  it('set down gently is as good as before, and can be driven', () => { const v = spawn(); run(v, 0.2, () => v.carry(-180, 0.4, 300, Math.PI)); v.letGo(0, 0, 0); run(v, 1.5); expect(v.health).toBeGreaterThan(0.97); v.driver = 'player'; v.throttle = 1; run(v, 2); expect(Math.abs(v.speed)).toBeGreaterThan(6); v.dispose(); });
});
describe('frozen to the spot', () => {
  it('a car stops, does not answer its pedals, and thaws', () => { const v = spawn(); v.driver = 'player'; run(v, 0.4); v.setSpeed(18); v.throttle = 1; v.stiff = 2; run(v, 1.6); expect(Math.abs(v.speed)).toBeLessThan(0.5); run(v, 2.5); expect(v.stiff).toBeLessThanOrEqual(0); expect(Math.abs(v.speed)).toBeGreaterThan(6); v.dispose(); });
  it('people stand still, do nothing, and carry on afterwards', () => { const s = yard(6); s.foe.hurt(s.g, 5, 'player'); s.foe.stiff = 2; const at = [s.foe.x, s.foe.z]; s.crowd(1.8); expect([s.foe.x, s.foe.z]).toEqual(at); expect(s.foe.rig.speed).toBe(0); s.crowd(2); expect(Math.hypot(s.foe.x - at[0], s.foe.z - at[1])).toBeGreaterThan(0.5); });
});
/** The real player with real powers and fists, and one angry man this far away. */
function yard(far = 1.4, on = 'bantay', form = 'watch', can = ['fly', 'lift', 'heat', 'ice', 'jump', 'xray']) {
  const keys = new Set<string>(), taps = new Set<string>(), foe = new Npc('gang', X, Z + far), sent: any[] = []; foe.y = G; foe.hp = 5000; foe.alerted = true; foe.state = 'fight'; foe.heading = Math.PI;
  const g: any = { mode: 'play', god: false, phys, time: 0, npcs: [foe], vehicles: [], route: [], input: { moveX: 0, moveY: 0, touch: { on: false }, device: 'mouse', down: (a: string) => keys.has(a) || taps.has(a), hit: (a: string) => taps.has(a) }, cam: { yaw: 0, pitch: 0, first: false, pos: { x: X, y: G + 2, z: Z - 4 }, shake() {}, punch() {} }, rail: { ride: null, drop() {} }, phone: { hold: 0 }, tasks: { cancel() {} }, audio: any(), fx: any(), slashes: any(), glow: any(), chars: any(), pickups: any(), menus: any(), hud: { toast: vi.fn(), hurt: vi.fn(), warn: vi.fn(), hitmark() {}, strikes: any() }, net: { on: false, me: 'p1', here: '', remotes: new Map(), send: (m: any) => sent.push(m), nameOf: () => '' }, nav: { inside: () => false, clear: () => true, pushOut: (q: any) => q }, combat: { hitscan: vi.fn(() => null), melee: vi.fn(), fire: vi.fn() }, surface: groundHeight, footing: groundHeight, streets: any(), giant: { ray: () => null, strike() {}, blast() {} }, police: { provoked: 0 }, crime() {}, stat() {}, freeze() {}, slow() {}, flash() {}, alarm() {}, unseat() {}, downed: vi.fn(), after: (_: number, f: () => void) => f(), wanted: { stars: 0 }, city: { pois: [] }, me: () => g.player };
  g.streets.claim = () => true; g.speedster = new Flash(g); g.hero = new Heroes(g); g.energy = new Energy(); g.feats = new Feats(g); g.hero.welcome({ may: [], on, form, can, others: {} }); const p: any = (g.player = new Player(g)); g.fight = new Fight(g); g.company = new Company(g); p.place(X, Z, 0); p.y = G + 0.02;
  const go = (s: number, ...k: string[]) => { for (let i = 0; i < Math.round(s * 60); i++) { if (!i) for (const q of k) taps.add(q); p.step(1 / 60); phys.world.step(); p.pos.set(p.x, p.y, p.z); p.frame(1 / 60, 1); g.feats.update(1 / 60); taps.clear(); g.time += 1 / 60; } }, crowd = (s: number) => { for (let i = 0; i < s * 30; i++) foe.update(g, 1 / 30); };
  go(0.1); return { g, p, foe, keys, taps, go, crowd, sent };
}
describe('strong fists', () => {
  it('hit much harder than those of anyone else, and send people flying', () => { const hit = (on: string) => { const s = yard(1.3, on, on ? 'watch' : ''), was = s.foe.hp; let up = 0; s.taps.add('fire'); for (let i = 0; i < 40; i++) { s.go(1 / 60); s.foe.update(s.g, 1 / 60); up = Math.max(up, s.foe.y - G); } return { lost: was - s.foe.hp, up }; }; const strong = hit('bantay'), weak = hit(''); expect(weak.lost).toBeGreaterThan(0); expect(strong.lost).toBeGreaterThan(weak.lost * 1.8); expect(strong.up).toBeGreaterThan(0.25); });
  it('tell the city what they are', () => { const s = yard(30), r: any = { id: 'p2', x: X, y: G, z: Z + 1.3, heading: Math.PI, inst: '', tie: '', hp: 100, car: null, rig: new Rig(), name: 'Kai', flinch() {}, down: false, out: false }; s.g.company.near = () => [r]; s.g.company.foe = () => true; const hit = vi.fn((..._: any[]) => true); s.g.company.strike = hit; s.go(0.5, 'fire'); expect(hit).toHaveBeenCalled(); expect(hit.mock.calls[0][5]).toBe('super'); });
});
describe('the player as a hero', () => {
  it('shrugs off everything while an admin has made them tough', () => { const s = yard(); s.p.hurt(20, X, Z + 1); expect(s.p.hp).toBeLessThan(100); const hp = s.p.hp; s.g.hero.heard({ may: [], on: 'bantay', form: 'watch', can: ['fly'], tough: true }); s.p.hurt(20, X, Z + 1); expect(s.p.hp).toBeGreaterThanOrEqual(hp); });
  it('caught in a net can neither walk, jump, hit nor use powers', () => { const s = yard(30); s.g.input.moveY = 1; s.p.bind(1); expect(s.p.tied).toBe(1); s.sent.length = 0; s.go(0.8, 'jump', 'fire', 'aim'); expect(Math.hypot(s.p.x - X, s.p.z - Z)).toBeLessThan(0.3); expect(s.g.fight.move).toBeNull(); expect(s.sent).toEqual([]); s.go(1.2); expect(s.p.tied).toBe(0); expect(s.p.z - Z).toBeGreaterThan(1); });
  it('knows what the crosshair covers', () => { const s = yard(30); s.g.cam.pitch = -0.2; const q = s.p.sighted(60, 40); expect(q.hit).toBeNull(); expect(q.dy).toBeCloseTo(Math.sin(-0.2), 4); expect(Math.hypot(q.dx, q.dy, q.dz)).toBeCloseTo(1, 4); s.g.combat.hitscan = () => ({ t: 9, npc: s.foe }); const w = s.p.sighted(60); expect(w.hit).toMatchObject({ npc: s.foe }); expect(w.z).toBeLessThan(q.z); });
  it('can shoot a gun while flying', () => { const s = yard(30); profile.setState({ weapon: 'pistol' } as any); s.p.y = G + 20; s.p.aloft = true; s.p.stance = 'air'; s.go(0.3, 'fire'); expect(s.p.aloft).toBe(true); expect(s.g.combat.fire).toHaveBeenCalled(); });
  it('is drawn flying, not falling', () => { const s = yard(30); s.p.y = G + 20; s.p.aloft = true; s.p.stance = 'air'; s.go(0.3); expect(s.p.rig.stance).toBe('soar'); });
});
describe('the poses', () => {
  const settled = (stance: Stance, more: Partial<Rig> = {}) => { const r = Object.assign(new Rig(), { weapon: 'fists', stance }, more); for (let i = 0; i < 90; i++) r.update(1 / 60); return r; };
  it('stretch out at speed and stand upright while hovering', () => { expect(settled('soar', { speed: 40 } as any).pitch).toBeGreaterThan(1.1); expect(Math.abs(settled('soar', { speed: 0 } as any).pitch)).toBeLessThan(0.1); });
  it('reach up to the line, and lay both hands on the wall', () => { expect(settled('swing').a[21]).toBeLessThan(-2.5); const c = settled('cling'); expect(c.a[12]).toBeLessThan(-1.6); expect(c.a[21]).toBeLessThan(-1.6); });
  it('raise both arms under a car, also while walking', () => { const r = settled('move', { hoist: 1, speed: 3 } as any); expect(r.a[12]).toBeLessThan(-2.4); expect(r.a[21]).toBeLessThan(-2.4); });
  it('play over all of them, and end by themselves', () => { for (const st of ['move', 'air', 'soar', 'swing', 'cling'] as Stance[]) for (const k of Object.keys(CASTS)) { const r = settled(st), was = [...r.a]; r.play(CASTS[k]); for (let i = 0; i < 8; i++) r.update(1 / 60); expect(r.clip, `${k} while ${st}`).toBeTruthy(); expect(r.a.some((q, i) => Math.abs(q - was[i]) > 0.1), `${k} while ${st}`).toBe(true); expect(r.a.every(Number.isFinite)).toBe(true); for (let i = 0; i < 150; i++) r.update(1 / 60); if (k === 'charge') { /* held for as long as the button is */ expect(r.clip).toBeTruthy(); r.hush(CASTS[k]); for (let i = 0; i < 60; i++) r.update(1 / 60); } expect(r.clip).toBeNull(); } });
});
