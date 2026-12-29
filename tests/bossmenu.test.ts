import fs from 'node:fs';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeSettings, settings } from '../src/core/store';
import { Admin } from '../src/game/admin';
import BOSS from '../src/game/bulkan.json';
import { foe, ranks, type Boss } from '../src/game/bulkan';
import { suggest } from '../src/game/commands';
import { Flash } from '../src/game/flash';
import { Heroes } from '../src/game/hero';
import { BONES } from '../src/render/giantRig';
import { unsqueeze } from '../src/render/squeeze';

beforeEach(() => settings.setState(mergeSettings({})));
function game() {
  const g: any = { mode: 'play', god: false, city: { pois: [] }, waypoint: null, vehicles: [], input: { touch: { on: false } }, net: { on: true, me: 'p1', send: vi.fn(), others: [{ id: 'p2', name: 'Kai', on: true }], people: new Map(), remotes: new Map(), nameOf: () => 'Someone' }, giant: { here: null }, bulkan: { here: null }, undead: { on: false, set() {} }, audio: new Proxy({}, { get: () => () => {} }), hud: { toast: vi.fn(), social: { open: vi.fn() } }, player: { cheat: { fly: false, jump: 1, held: false }, interior: null, x: 0, z: 0 }, menus: { open: '', panel: vi.fn(() => { g.menus.open = 'panel'; }), close: vi.fn(() => { g.menus.open = ''; }), redraw: vi.fn() } };
  g.speedster = new Flash(g); g.hero = new Heroes(g); const A = (g.admin = new Admin(g)); A.rank = 'admin'; const panel = () => g.menus.panel.mock.calls.at(-1)[0], rows = () => panel().rows() as any[], row = (re: RegExp) => { const r = rows().find((q) => re.test(q.label)); if (!r) throw new Error(`no ${re} in ${rows().map((q) => q.label).join(' | ')}`); return r; }, sent = () => g.net.send.mock.calls.map((c: any[]) => c[0]);
  return { g, A, panel, rows, row, press: (re: RegExp) => row(re).act(), sent, said: () => sent().filter((m: any) => m.t === 'cmd').at(-1)?.text };
}
const news = (o: object = {}, here: object | null = null): any => ({ t: 'bulkan', set: { ...BOSS.start, ...o }, here: here && { hp: 9000, max: 20000, x: 10, z: 20, phase: 1, frozen: false, since: 65000, top: [['p2', 'Kai', 8000], ['p1', 'Boss', 3000]], ...here } }), open = (o?: object, here: object | null = null) => { const s = game(); s.A.show(); s.press(/^monster boss$/i); s.A.boss(news(o, here)); return s; };

describe('the page about the monster boss', () => {
  it('asks the city while it is open, and tells it when nobody looks any more', () => { const s = open(); expect(s.sent()).toContainEqual({ t: 'bulkan', ask: true }); expect(s.g.menus.redraw).toHaveBeenCalled(); s.g.menus.open = ''; s.A.update(); s.A.update(); expect(s.sent().filter((m: any) => m.ask === false)).toHaveLength(1); });
  it('calls it here, next to a player, or at the marker on the map', () => { const s = open(); s.press(/^call it here$/i); expect(s.said()).toBe('/bulkan spawn'); expect(s.row(/marker/i).off).toBe(true); s.g.waypoint = { x: 120.4, z: -33.6 }; s.press(/marker/i); expect(s.said()).toBe('/bulkan spawn 120 -34'); s.press(/next to a player/i); s.press(/^Kai$/); expect(s.said()).toBe('/bulkan spawn Kai'); });
  it('shows how the fight goes and who does most, and has what ends or stops it', () => { const s = open({}, {}); expect(s.panel().sub()).toMatch(/9,000 of 20,000/); expect(s.panel().sub()).toMatch(/burning/i); expect(s.rows().some((r) => /^call it here$/i.test(r.label))).toBe(false); s.press(/send it away/i); expect(s.said()).toBe('/bulkan despawn'); s.press(/^freeze it$/i); expect(s.said()).toBe('/bulkan freeze'); s.A.boss(news({}, { frozen: true })); s.press(/move again/i); expect(s.said()).toBe('/bulkan unfreeze'); s.press(/^heal it$/i); expect(s.said()).toBe('/bulkan heal'); s.press(/^hurt it$/i); expect(s.said()).toMatch(/^\/bulkan hurt \d+$/); s.press(/who fights/i); expect(s.rows()[0].label).toBe('Kai'); expect(s.rows()[0].note).toMatch(/8,000/); });
  it('changes every setting there is, within what the city allows', () => {
    for (const [re, cmd] of [[/^health$/i, 'health'], [/^height$/i, 'height'], [/^blows$/i, 'damage'], [/^heat of the steam$/i, 'steam'], [/^walking$/i, 'speed'], [/^reward$/i, 'reward']] as const) { const s = open(); s.press(re); const l = s.rows().filter((r) => !/^back$/i.test(r.label)), [lo, hi] = BOSS.limits[cmd]; expect(l.filter((r) => r.on), cmd).toHaveLength(1); expect(l.length).toBeGreaterThan(4); for (const r of l) { r.act(); const m = new RegExp(`^/bulkan ${cmd} (auto|\\d+)$`).exec(s.said()); expect(m, s.said()).not.toBeNull(); if (m![1] !== 'auto') { expect(+m![1]).toBeGreaterThanOrEqual(lo); expect(+m![1]).toBeLessThanOrEqual(hi); } } }
    const d = open(); d.press(/^difficulty$/i); d.press(/^nightmare$/i); expect(d.said()).toBe('/bulkan difficulty nightmare'); const p = open({ off: ['throw'] }); p.press(/what it can do/i); expect(p.row(/lava rocks/i).on).toBe(false); p.press(/lava rocks/i); expect(p.said()).toBe('/bulkan ability throw on'); p.press(/^steam$/i); expect(p.said()).toBe('/bulkan ability steam off'); const r = open(); r.press(/as at first/i); expect(r.said()).toBe('/bulkan reset');
  });
  it('shows a setting that is none of the usual steps', () => { const s = open({ height: 33 }); expect(s.row(/^height$/i).price).toMatch(/33/); s.press(/^height$/i); expect(s.rows().filter((r) => r.on)).toHaveLength(1); });
  it('survives something odd', () => { const s = open(); s.A.boss({ t: 'bulkan', set: 7, here: 'x' } as any); s.A.boss({ t: 'bulkan', set: {}, here: { top: 4 } } as any); expect(s.rows().length).toBeGreaterThan(3); });
});
describe('typing it', () => {
  const k = { host: false, players: ['Kai'], cars: [], places: [] }, l = (t: string) => suggest(t, k).map((h) => h.fill);
  it('suggests what comes next', () => { expect(l('/bulkan ')).toEqual(expect.arrayContaining(['/bulkan spawn ', '/bulkan despawn', '/bulkan ability ', '/bulkan difficulty '])); expect(l('/bulkan spawn K')).toEqual(['/bulkan spawn Kai']); expect(l('/bulkan difficulty n')).toEqual(expect.arrayContaining(['/bulkan difficulty normal', '/bulkan difficulty nightmare'])); expect(l('/bulkan ability st')).toEqual(expect.arrayContaining(['/bulkan ability steam ', '/bulkan ability stomp '])); expect(l('/bulkan ability steam ')).toEqual(['/bulkan ability steam on', '/bulkan ability steam off']); });
});
describe('what everyone sees of the fight', () => {
  const b = (o = {}) => ({ hp: 5000, max: 20000, phase: 2, frozen: false, fallen: -1, top: [['p2', 'Kai', 9000], ['p1', 'Ann', 6000]], ...o }) as unknown as Boss;
  it('has a bar with marks where it gets angrier, and its three hardest hitters', () => { const f = foe(b(), 'p1'); expect(f.left).toBeCloseTo(0.25); expect(f.marks).toEqual([0.66, 0.33]); expect(f.word).toMatch(/rage/i); expect(f.top).toEqual([{ name: 'Kai', me: false, n: 9000 }, { name: 'You', me: true, n: 6000 }]); expect(foe(b({ frozen: true }), 'p1').word).toMatch(/frozen/i); });
  it('says at the end who did how much, how long it took and what the player gets', () => { const e = ranks({ name: 'Bulkan', top: [['p2', 'Kai', 15000], ['p1', 'Ann', 5000]], sum: 20000, secs: 125, pay: 250000, me: 'p1' }); expect(e.title).toMatch(/Bulkan/); expect(e.time).toMatch(/2 min(utes)? 5 s/); expect(e.rows).toEqual([{ place: 1, name: 'Kai', me: false, share: '75%' }, { place: 2, name: 'You', me: true, share: '25%' }]); expect(e.pay).toMatch(/250,000/); expect(ranks({ name: 'Bulkan', top: [], sum: 0, secs: 5, pay: 0, me: 'p1' }).pay).toBe(''); });
});
it('has a body that is whole: every corner hangs on bones that exist, and there is a lighter one for far away', async () => {
  const raw = fs.readFileSync('src/assets/bulkan.bin'), { head, body } = await unsqueeze<{ items: { bulkan: any[] }; bones: any[] }>(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), L = head.items.bulkan; expect(raw.length).toBeLessThan(700 * 1024); expect(L.length).toBe(3); expect(head.bones).toEqual(BONES.map((b) => [...b])); expect(L[0].i / 3).toBeLessThan(60000); expect(L[2].i / 3).toBeLessThan(6000);
  for (const l of L) { const p = new Int16Array(body, l.p, l.n * 4), b = new Uint8Array(body, l.b, l.n * 4), w = new Uint8Array(body, l.h, l.n * 4), box = new THREE.Box3(), v = new THREE.Vector3(); let bad = 0; for (let i = 0; i < l.n; i++) { box.expandByPoint(v.set(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]).divideScalar(15000)); if (w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3] !== 255 || b.subarray(i * 4, i * 4 + 4).some((q) => q >= BONES.length)) bad++; } expect(bad).toBe(0); expect(box.min.y).toBeGreaterThan(-0.05); expect(box.min.y).toBeLessThan(0.03); expect(box.max.y).toBeGreaterThan(1.8); }
});
