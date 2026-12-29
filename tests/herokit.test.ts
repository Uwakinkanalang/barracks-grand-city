import { describe, expect, it } from 'vitest';
import BOOK from '../src/game/heroes.json';
import { Heroes } from '../src/game/hero';
import { kit, slots } from '../src/ui/kit';
import { ART } from '../src/ui/powerart';
import { boxOf, buttons, FIXED, STICK, type Now } from '../src/ui/pads';

/** A page with this hero on it. */
function page(on: string, form: string, o: { can?: string[]; weapon?: string; doing?: string[]; player?: any } = {}) {
  const hero = BOOK.heroes.find((h) => h.id === on), F = hero?.forms.find((f) => f.id === form) as any, g: any = { net: { send() {}, sent: [] }, hud: { toast() {} }, audio: { dry() {} }, menus: {}, input: { touch: { on: true } } };
  g.player = { x: 0, y: 0, z: 0, speed: 0, rush: 0, weapon: o.weapon || 'fists', vehicle: null, interior: '', alive: true, aloft: false, rope: null, clung: null, ...o.player }; g.feats = { doing: (id: string) => !!o.doing?.includes(id), load: null };
  g.hero = new Heroes(g); g.hero.welcome({ may: [], on, form, can: o.can || [...(hero?.powers || []), ...(F?.adds || [])], others: {}, tough: false, tune: { damage: 100, energy: 100, rest: 100, speed: 100 } }); return g;
}
const now = (o: Partial<Now> = {}): Now => ({ seat: 'foot', gun: false, armed: false, fight: false, more: false, ...o }), acts = (o: Partial<Now>) => buttons(now(o)).map((b) => b.act);
const every: [string, string, any][] = BOOK.heroes.flatMap((h) => h.forms.map((f): [string, string, any] => [h.id, f.id, f]));

describe('what a hero sees of their powers', () => {
  it('is nothing for everybody else, at home and in a car', () => { expect(kit(page('', ''))).toBeNull(); expect(kit(page('bantay', 'watch', { player: { vehicle: {} } }))).toBeNull(); expect(kit(page('bantay', 'watch', { player: { interior: 'loft' } }))).toBeNull(); });
  it('is one sign for each power on a button, in the same order for everyone, each with a drawing of its own', () => {
    for (const [h, f] of every) { const k = kit(page(h, f))!; expect(k.chips.length, h).toBeGreaterThan(0); const o = ['fire', 'aim', 'reload', 'power', 'sight', 'grab']; expect(k.chips.map((c) => o.indexOf(c.key))).toEqual(k.chips.map((c) => o.indexOf(c.key)).sort((a, b) => a - b)); for (const c of k.chips) { expect(ART[c.id], c.id).toBeTruthy(); expect(c.name).toBeTruthy(); } }
    const on = BOOK.powers.filter((p) => ['fire', 'aim', 'reload', 'power', 'sight', 'grab'].includes(p.key)); expect(new Set(on.map((p) => ART[p.id])).size).toBe(on.length);
  });
  it('shows how long a power rests, what is left of the energy, and what there is not enough energy for', () => {
    const g = page('sinag', 'dawn'), of = (id: string) => kit(g)!.chips.find((c) => c.id === id)!; expect(kit(g)).toMatchObject({ energy: 1, low: false }); expect(of('ray')).toMatchObject({ left: 0, part: 0, dry: false }); expect(g.hero.spend('ray', { x: 0, y: 1, z: 9 })).toBe(true); expect(of('ray')).toMatchObject({ left: 9, part: 1 }); expect(kit(g)!.energy).toBeCloseTo(0.55); g.hero.tick(4.5); expect(of('ray').part).toBeCloseTo(0.5);
    g.hero.energy = 10; expect(of('ray').dry).toBe(true); expect(kit(g)!.low).toBe(true); expect(of('bolt').dry).toBe(false);
  });
  it('shows which ones are going on right now, and that a gun has their buttons', () => { const c = (g: any, id: string) => kit(g)!.chips.find((q) => q.id === id)!; expect(c(page('bantay', 'watch', { doing: ['xray'] }), 'xray').on).toBe(true); expect(c(page('bantay', 'watch'), 'xray').on).toBe(false); const g = page('bantay', 'watch', { weapon: 'pistol' }); expect(c(g, 'heat').asleep).toBe(true); expect(c(g, 'ice').asleep).toBe(true); expect(c(g, 'xray').asleep).toBe(false); expect(c(g, 'lift').asleep).toBe(false); });
  it('says how they move', () => {
    expect(kit(page('bantay', 'watch'))).toMatchObject({ mode: BOOK.heroes.find((h) => h.id === 'bantay')!.forms.find((f) => f.id === 'watch')!.name, speed: 0, high: 0 }); expect(kit(page('bantay', 'watch', { player: { aloft: true, y: 50 } }))).toMatchObject({ mode: 'Hovering', speed: 0 }); const f = kit(page('bantay', 'watch', { player: { aloft: true, y: 50, rush: 50 } }))!; expect(f).toMatchObject({ mode: 'Flying', speed: 180 }); expect(f.high).toBeGreaterThan(40); expect(kit(page('lambat', BOOK.heroes.find((h) => h.id === 'lambat')!.forms[0].id, { player: { rope: {}, rush: 12, y: 9 } }))!.mode).toBe('Swinging');
  });
});
describe('the buttons of a hero on a phone', () => {
  const SCREENS = [[640, 320], [667, 375], [844, 390], [915, 412], [1180, 820]], all: Partial<Now>[] = every.flatMap(([h, f]) => [{}, { air: true }, { load: true }, { more: true }, { armed: true, more: true }, { fight: true }].map((o) => ({ ...o, hero: slots(page(h, f)), mask: true })));
  it('cover every power that has a button, each with its own drawing', () => { for (const [h, f] of every) { const g = page(h, f), B = buttons(now({ hero: slots(g) })); for (const c of kit(g)!.chips) expect(B.find((b) => b.act === c.key), `${h} ${c.id}`).toMatchObject({ icon: 'p:' + c.id, name: c.name }); } });
  it('never overlap each other, the stick, the map or the corner, and stay on the screen', () => {
    const gap = (a: any, b: any) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h); for (const [W, H] of SCREENS) for (const o of all) { const B = buttons(now(o)).map((b) => ({ n: b.icon, ...boxOf(b, W, H) })), R = [...FIXED.map((f) => ({ n: f.n, x: W - f.r - f.w, y: f.t, w: f.w, h: f.h })), { n: 'stick', x: STICK.l, y: H - STICK.b - STICK.d, w: STICK.d, h: STICK.d }]; B.forEach((a, i) => { expect(a.x).toBeGreaterThanOrEqual(8); expect(a.y).toBeGreaterThanOrEqual(8); for (const b of B.slice(i + 1)) expect(Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) - a.w / 2 - b.w / 2, `${a.n} ${b.n}`).toBeGreaterThanOrEqual(3); for (const b of R) expect(gap(a, b), `${a.n} ${b.n} at ${W}x${H}`).toBeGreaterThanOrEqual(3); }); }
  });
  it('have one for going down in the air, one for throwing a car and one for putting it down', () => { const hero = slots(page('bantay', 'watch')); expect(acts({ hero })).not.toContain('crouch'); expect(buttons(now({ hero, air: true })).find((b) => b.act === 'crouch')!.name).toBe('Down'); const L = buttons(now({ hero, load: true })); expect(L.find((b) => b.act === 'fire')!.name).toMatch(/throw/i); expect(L.find((b) => b.act === 'crouch')!.name).toMatch(/down/i); expect(L.map((b) => b.act)).not.toContain('grab'); });
  it('leave aiming and changing to a gun, and lead to the heroes and the weapons behind the three dots', () => { const hero = slots(page('bantay', 'watch', { weapon: 'pistol' })); expect(Object.keys(hero).sort()).toEqual(['grab', 'sight']); const B = buttons(now({ hero, gun: true, armed: true })); expect(B.find((b) => b.act === 'aim')!.icon).toBe('aim'); expect(B.map((b) => b.act)).toEqual(expect.arrayContaining(['next', 'sight', 'grab'])); expect(acts({ mask: true, more: true })).toContain('heroes'); expect(acts({ more: true })).not.toContain('heroes'); expect(acts({ hero: slots(page('bantay', 'watch')), armed: true, mask: true, more: true })).toContain('next'); });
  it('never have two for the same thing, and stay where they are', () => { for (const o of all) expect(new Set(acts(o)).size).toBe(acts(o).length); const hero = slots(page('bantay', 'watch')), at = (o: Partial<Now>, a: string) => { const b = buttons(now(o)).find((q) => q.act === a)!; return [b.x, b.y]; }; for (const a of ['jump', 'aim', 'reload', 'sight', 'grab']) expect(at({ hero }, a)).toEqual(at({ hero, air: true }, a)); });
});
