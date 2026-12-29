import { beforeEach, describe, expect, it, vi } from 'vitest';
import BOOK from '../src/game/heroes.json';
import { newProfile, profile } from '../src/core/store';
import { CHANGES, Changes } from '../src/game/change';
import { Heroes, guise } from '../src/game/hero';
import { Rig, lookFrom } from '../src/render/characters';
import { heroLook } from '../src/render/herolook';
import { PARTS } from '../src/render/people';
import { Energy } from '../src/render/energy';

beforeEach(() => profile.setState({ ...newProfile() }, true));
const own = lookFrom({ skin: '#c08a60', hair: 1, hairColor: '#1a1a1a', outfit: 0, accessory: 0 } as any), quiet = () => new Proxy({}, { get: (t: any, k) => (t[k] ||= vi.fn()) });
function city() {
  const g: any = { mode: 'play', fx: quiet(), audio: quiet(), glow: { add: vi.fn() }, hud: quiet(), menus: {}, admin: {}, input: { touch: {} }, cam: { shake: vi.fn(), first: false }, flash: vi.fn(), energy: new Energy(), vehicles: [], setCrew: vi.fn(), feats: null };
  g.player = { x: 0, y: 0, z: 0, pos: { x: 0, y: 0, z: 0 }, heading: 0, rig: new Rig(), look: own, clothes: own, vehicle: null, interior: '', select: vi.fn(), refreshLook: vi.fn(), alive: true, visible: true }; g.me = () => ({ ...g.player, x: 0, y: 0, z: 0 });
  const kai: any = { id: 'b', x: 6, y: 0, z: 0, heading: 0, rig: new Rig(), look: own, clothes: own, car: null, inst: '', near: () => true, turned: vi.fn() }; g.net = { me: 'a', here: '', remotes: new Map([['b', kai]]), send: vi.fn() }; g.hero = new Heroes(g); g.changes = new Changes(g);
  const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) { g.energy.begin(); g.changes.step(1 / 60); g.changes.draw(1 / 60); g.energy.end(1 / 60); } }; return { g, kai, run, be: (on: string, form: string, id?: string) => g.hero.heard({ ...(id && { id }), on, form, can: [] }) };
}
describe('turning into a hero', () => {
  it('takes a breath: the light gathers first, then the new look is there, and soon all is quiet again', () => {
    const { g, run, be } = city(); be('bantay', 'watch'); expect(g.changes.shown('', g.hero.now)).toEqual({ who: null, pieces: 0 }); run(0.3); expect(g.energy.count).toBeGreaterThan(0); expect(g.player.rig.charge).toBeGreaterThan(0.2); expect(g.changes.shown('', g.hero.now).who).toBe(null);
    run(0.6); expect(g.changes.shown('', g.hero.now).who).toBe(g.hero.now); expect(g.fx.ring).toHaveBeenCalled(); expect(g.cam.shake).toHaveBeenCalled(); run(2.5); expect(g.changes.busy).toBe(0);
  });
  it('the powers are there right away, whatever the show is doing', () => { const { g } = city(); g.hero.heard({ on: 'bantay', form: 'watch', can: ['fly'] }); expect(g.hero.has('fly')).toBe(true); });
  it('is seen on others too, and quicker from one form to the next', () => {
    const { g, kai, run, be } = city(); be('sinag', 'dawn', 'b'); expect(g.changes.shown('b', g.hero.of('b')).who).toBe(null); run(1.2); const dawn = g.hero.of('b'); expect(g.changes.shown('b', dawn).who).toBe(dawn); be('sinag', 'noon', 'b'); expect(g.changes.shown('b', g.hero.of('b')).who).toBe(dawn); run(0.45); expect(g.changes.shown('b', g.hero.of('b')).who!.form.id).toBe('noon'); expect(kai.turned).toHaveBeenCalled();
  });
  it('and back: they are themselves again after a moment', () => { const { g, run, be } = city(); be('perlas', 'reef'); run(2); g.hero.heard({}); expect(g.changes.shown('', null).who!.hero.id).toBe('perlas'); run(0.5); expect(g.changes.shown('', null).who).toBe(null); });
  it('changing your mind in the middle never shows a hero who is long gone', () => { const { g, run, be } = city(); be('bantay', 'watch'); run(0.2); be('kidlat', 'spark'); run(0.2); g.hero.heard({}); run(3); expect(g.changes.shown('', g.hero.now).who).toBe(null); expect(g.changes.busy).toBe(0); });
  it('armor comes on piece by piece, the helmet last', () => {
    const { g, run, be } = city(); be('bakal', 'hauler'); run(0.7); const seen: number[] = []; for (let i = 0; i < 90; i++) { run(1 / 60); const s = g.changes.shown('', g.hero.now); seen.push(s.who ? s.pieces : 0); } const w = g.hero.now.form.wear; expect(new Set(seen).size).toBeGreaterThan(3); expect([...seen].sort((a, b) => a - b)).toEqual(seen); expect(seen.at(-1)).toBe(w.parts.length); expect(w.parts.at(-1)).toBe('casque');
    const half = heroLook(own, g.hero.now, 2), all = heroLook(own, g.hero.now), names = (l: any) => l.parts.map((p: number) => PARTS[p]); expect(names(half)).toEqual(expect.arrayContaining(['suit', 'armor', 'eyes'])); expect(names(half)).not.toContain('casque'); expect(names(all)).not.toContain('eyes'); expect(heroLook(own, g.hero.now, 2)).toBe(half);
  });
  it('the feathers that fall are those of the crow, whatever was worn before', () => { const { g, kai, run, be } = city(); g.chars = { wings: { unfold: vi.fn(), shed: vi.fn(), dart: vi.fn() } }; be('uwak', 'dusk', 'b'); run(1.5); const W = g.chars.wings, black = (c: any) => Math.max(...c.feather) < 0.02 && c.feather[2] >= c.feather[1]; expect(W.unfold).toHaveBeenCalledWith(kai.rig); expect(W.shed).toHaveBeenCalledTimes(1); expect(black(W.shed.mock.calls[0][5]), JSON.stringify(W.shed.mock.calls[0][5])).toBe(true); expect(W.dart.mock.calls.length).toBeGreaterThan(100); expect(W.dart.mock.calls.every((c: any[]) => black(c[6]))).toBe(true); });
  it('every hero has a show of their own', () => { const kinds = BOOK.heroes.map((h: any) => h.change); for (const k of kinds) expect(CHANGES).toContain(k); expect(new Set(kinds).size).toBe(kinds.length); });
  it('nobody poses at the wheel or in the air', () => { const { g, be } = city(); g.player.rig.play = vi.fn(); be('bantay', 'watch'); expect(g.player.rig.play).toHaveBeenCalledTimes(1); g.player.vehicle = {}; be('bantay', 'storm'); expect(g.player.rig.play).toHaveBeenCalledTimes(1); });
  it('coming into the city does not set it off: those who are heroes already simply are', () => { const { g } = city(); g.hero.welcome({ may: [], on: 'bantay', form: 'watch', can: [], others: { b: { id: 'anino', form: 'deep' } } }); expect(g.changes.busy).toBe(0); expect(g.changes.shown('b', g.hero.of('b')).who!.hero.id).toBe('anino'); });
  it('someone who leaves takes their light with them', () => { const { g, run, be } = city(); be('sinag', 'dawn', 'b'); g.net.remotes.delete('b'); run(0.1); expect(g.changes.busy).toBe(0); });
});
describe('the glow around the strongest forms', () => {
  it('shows around them as long as they are that form, and not through their own eyes', () => { const { g, run, be } = city(); be('sinag', 'eclipse'); run(4); expect(g.energy.count).toBeGreaterThan(0); g.cam.first = true; run(0.05); expect(g.energy.count).toBe(0); });
  it('jets burn while flying', () => { const { g, run, be } = city(); be('bakal', 'route'); run(4); const still = g.energy.count; g.player.rig.stance = 'soar'; run(0.05); expect(g.energy.count).toBeGreaterThan(still + 2); });
  it('knows the forms by their guise', () => expect(guise('sinag', 'eclipse')!.form.aura).toBeTruthy());
});
