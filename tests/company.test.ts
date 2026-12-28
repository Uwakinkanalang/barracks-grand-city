import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile, settings } from '../src/core/store';
import { Combat, WEAPONS } from '../src/game/combat';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Player } from '../src/game/player';
import { Remote } from '../src/net/net';
import { groundHeight } from '../src/world/citymap';

const X = 2, Z = 200, G = groundHeight(X, Z), DT = 1 / 60, LOOK = newProfile().look;
/** A street with the player and some other players on it. */
function street(weapon = 'fists') {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, sent: any[] = [], toasts: string[] = [];
  const p: any = { x: X, y: G, z: Z, heading: 0, speed: 0, hp: 100, alive: true, stance: 'ground', vehicle: null, interior: null, inst: '', acts: 0, weapon, rig: { play() {}, clip: null, guard: 0 }, crouch: false, struck: vi.fn() };
  const g: any = { player: p, npcs: [], vehicles: [], mode: 'play', cam: { yaw: 0, shake() {}, punch() {} }, fx: quiet(), gore: quiet(), audio: quiet(), slashes: quiet(), hud: { toast: (t: string) => toasts.push(t), hitmark: vi.fn(), strikes: { number() {}, combo() {}, shout() {} } }, nav: { clear: () => true }, phys: { cast: () => -1, castCar: () => null }, surface: groundHeight, crime() {}, alarm() {}, flash() {}, freeze() {}, slow() {} };
  g.net = { on: true, me: 'me', here: '', people: new Map(), remotes: new Map(), send: (m: any) => sent.push(m), nameOf: (id: string) => g.net.people.get(id)?.name || 'Someone' }; const F = (g.fight = new Fight(g)), C = (g.company = new Company(g)); g.combat = new Combat(g);
  const other = (id: string, d: number, side = 0) => { const r = new Remote(g, id, id, LOOK); r.x = X + side; r.y = G; r.z = Z + d; r.hp = 100; g.net.remotes.set(id, r); g.net.people.set(id, { id, name: id, look: LOOK, homes: {}, biz: {}, on: true }); return r; };
  const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += DT) { each?.(); C.update(DT); F.update(DT, true, 0, 0); if (F.busy) { p.x += F.vx * DT; p.z += F.vz * DT; } } };
  return { g, p, F, C, sent, toasts, other, run, hits: () => sent.filter((m) => m.t === 'hit') };
}
beforeEach(() => { profile.setState(newProfile(), true); settings.setState({ calm: false }); });

describe('hitting another player', () => {
  it('works on someone right in front, and tells the city who, how hard and which way', () => {
    const s = street(), b = s.other('Bruno', 1.4); b.rig.play = vi.fn(); s.other('Cora', -1.4); s.F.press('light'); s.run(0.6); expect(s.hits()).toHaveLength(1); const m = s.hits()[0]; expect(m).toMatchObject({ to: 'Bruno', w: 'fists' }); expect(m.d).toBeGreaterThan(4); expect(m.d).toBeLessThan(30); expect(m.z).toBeGreaterThan(0.9); expect(b.rig.play).toHaveBeenCalled();
  });
  it('is not possible through a car, a door or once they are out cold', () => { for (const change of [(r: any) => { r.car = {}; }, (r: any) => { r.inst = 'gym'; }, (r: any) => { r.hp = 0; }]) { const s = street(); change(s.other('Bruno', 1.4)); s.F.press('light'); s.run(0.6); expect(s.hits()).toEqual([]); } });
  it('does not lunge at a passer-by, but does at someone who started it', () => { const s = street(); s.other('Bruno', 4); s.F.press('light'); s.run(0.6); expect(s.p.z - Z).toBeLessThan(1.5); const t = street(); t.other('Bruno', 4); t.C.hear({ from: 'Bruno', to: 'me', w: 'fists', d: 5, x: 0, z: -1, push: 1, lift: 0, stun: 0.3 }); t.F.press('light'); t.run(0.6); expect(t.p.z - Z).toBeGreaterThan(1.5); expect(t.hits()).toHaveLength(1); });
  it('forgets a fight after a while', () => { const s = street(), b = s.other('Bruno', 2); s.C.hear({ from: 'Bruno', to: 'me', w: 'fists', d: 5, x: 0, z: -1, push: 1, lift: 0, stun: 0.3 }); expect(s.C.foe(b)).toBe(true); s.run(15); expect(s.C.foe(b)).toBe(false); });
  it('sends one message for a whole shotgun blast', () => { const s = street('shotgun'); s.other('Bruno', 5); s.g.combat.fire('player', WEAPONS.shotgun, X, G + 1.3, Z + 0.7, 0, 0, 1, 0.01); expect(s.hits()).toHaveLength(1); expect(s.hits()[0].d).toBeGreaterThan(30); expect(s.g.hud.hitmark).toHaveBeenCalled(); });
  it('leaves people alone who keep out of fights, on both sides', () => { const s = street(); s.other('Bruno', 1.4); s.g.net.people.get('Bruno').calm = true; s.F.press('light'); s.run(0.6); expect(s.hits()).toEqual([]); expect(s.toasts.join()).toMatch(/Bruno/); const t = street(); t.other('Bruno', 1.4); settings.setState({ calm: true }); t.F.press('light'); t.run(0.6); expect(t.hits()).toEqual([]); });
});
describe('being hit by another player', () => {
  const blow = { from: 'Bruno', to: 'me', w: 'fists', d: 12, x: 0, z: -1, push: 2, lift: 0, stun: 0.4 };
  it('can be dodged', () => { const s = street(); s.other('Bruno', 1.4); s.C.hear(blow); expect(s.p.struck).toHaveBeenCalledTimes(1); s.F.dodge(1, 0); s.run(0.05); s.C.hear(blow); expect(s.p.struck).toHaveBeenCalledTimes(1); s.C.hear({ ...blow, w: 'pistol' }); expect(s.p.struck).toHaveBeenCalledTimes(2); });
  it('shows a blow between two others without touching the player', () => { const s = street(); s.other('Bruno', 1.4); const c = s.other('Cora', 3); c.rig.play = vi.fn(); s.C.hear({ ...blow, to: 'Cora' }); expect(c.rig.play).toHaveBeenCalled(); expect(s.p.struck).not.toHaveBeenCalled(); });
  /** The real player's way of taking a blow. */
  const real = () => { const g: any = { mode: 'play', god: false, fight: { safe: false, heat: 0, stop: vi.fn() }, company: { loose() {} }, rail: { ride: null, drop() {} }, tasks: { cancel() {} }, hud: { hurt() {} }, cam: { shake() {} }, downed: vi.fn() }, p: any = Object.create(Player.prototype); Object.assign(p, { g, alive: true, hp: 100, armor: 0, stance: 'ground', x: X, y: G, z: Z, rig: { play: vi.fn(), hit: 0 }, reel: 0, shaken: 0, vehicle: null, aboard: null, interior: null, bound: null }); return { g, p }; };
  it('costs health and staggers, but not over and over', () => { const { p } = real(); p.struck(blow, 0, 0); expect(p.hp).toBeLessThan(90); expect(p.reel).toBeGreaterThan(0.2); expect(p.rig.play).toHaveBeenCalledTimes(1); p.reel = 0; p.struck(blow, 0, 0); expect(p.hp).toBeLessThan(78); expect(p.reel).toBe(0); expect(p.rig.play).toHaveBeenCalledTimes(1); });
  it('knocks someone off their feet when it lifts them', () => { const { p } = real(); p.struck({ ...blow, lift: 7 }, 0, 0); expect(p.stance).toBe('down'); expect(p.vy).toBeGreaterThan(2); });
  it('ends in a knock-out that names who did it and costs nothing', () => { const s = street(); s.other('Bruno', 1.4); s.p.struck = () => { s.p.alive = false; expect(s.C.felled).toBe('Bruno'); }; s.C.hear(blow); expect(s.C.felled).toBe(''); expect.assertions(2); });
});
