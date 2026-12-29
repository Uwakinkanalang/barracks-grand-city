// @ts-nocheck: the project has no Node type definitions, and only these tests need them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../server/server.mjs';
import { cleanLook, cleanSave } from '../server/clean.mjs';
import { unsqueeze } from '../src/render/squeeze';
import { OUTFITS, STAR, accessorize, dress, lookFrom, owns, comesAs, star, starter, wardrobeOf } from '../src/render/characters';
import { PARTS, SIGNATURE_PARTS } from '../src/render/people';
import { HEROES, guise } from '../src/game/hero';
import { heroLook } from '../src/render/herolook';
import { newProfile, profile } from '../src/core/store';
import { Interact } from '../src/game/interact';
import { Salon } from '../src/game/salon';
import LIFE from '../src/game/life.json';
import { standinBot, standinDiscord } from './standin';

const base = newProfile().look, names = (l) => l.parts.map((p) => PARTS[p]), his = { ...base, sign: true, outfit: 'babym', accessory: 0 };
afterEach(() => { star.mine = false; });

describe('the look of one person', () => {
  it('has a head, brows, hair and a hoop of its own, and the clothes of the pictures', () => {
    const l = lookFrom(his), n = names(l); expect(n).toEqual(expect.arrayContaining(['headm', 'browsm', 'eyes', 'hairm', 'stud', 'loosetee', 'forearms', 'baggy', 'trainers', 'digital'])); for (const p of ['head', 'brows', 'headf', 'tee', 'cargo', 'sneakers', 'hair1', 'hair8']) expect(n).not.toContain(p); expect(n.filter((p) => p.startsWith('hair'))).toHaveLength(1);
    expect(l.star).toBe(true); expect(l.gender).toBe(0); expect(l.face).toBeUndefined(); expect(names(lookFrom({ ...his, gender: 1, face: [3, 50], hair: 3 }))).toEqual(n);
  });
  it('shows somebody ordinary in much the same clothes until its pieces are here', () => { const s = lookFrom(his).spare; expect(names(s)).toEqual(expect.arrayContaining(['head', 'tee', 'cargo', 'sneakers'])); expect(names(s).filter((p) => SIGNATURE_PARTS.has(p))).toEqual([]); expect(s.star).toBeFalsy(); });
  it('keeps the face in other clothes, and the hair lies flat under a hat', () => { const l = names(lookFrom({ ...his, outfit: 'velvet' })); expect(l).toEqual(expect.arrayContaining(['headm', 'hairm', 'stud', 'ziptop'])); expect(l).not.toContain('loosetee'); const hat = names(lookFrom({ ...his, accessory: accessorize(0, 0) })); expect(hat).toContain('hair2'); expect(hat).not.toContain('hairm'); expect(hat).toContain('headm'); });
  it('wears one watch at a time', () => { const n = names(lookFrom({ ...his, accessory: 16 })); expect(n).toContain('watch'); expect(n).not.toContain('digital'); });
  it('stays with him when a hero shows a face', () => { const f = HEROES.flatMap((h) => h.forms.map((q) => guise(h.id, q.id))).map((q) => heroLook(lookFrom(his), q)).filter((l) => names(l).includes('headm')); expect(f.length).toBeGreaterThan(0); for (const l of f) expect(l.star).toBe(true); });
  it('is on nobody else\'s list, and nobody starts out in it', () => {
    expect(OUTFITS.map((o) => o.id)).not.toContain(STAR.id); expect(owns({ outfits: ['babym'] }, STAR)).toBe(false); expect(wardrobeOf({ outfits: [] }).map((o) => o.id)).not.toContain('babym'); star.mine = true; expect(owns({ outfits: [] }, STAR)).toBe(true); expect(wardrobeOf({ outfits: [] }).map((o) => o.id)).toContain('babym'); for (let i = 0; i < 300; i++) expect(starter(base).outfit).not.toBe('babym'); expect(dress(his, 'dusk')).toEqual({ outfit: 'dusk', accessory: 16 });
  });
  it('is kept as a plain yes or no', () => { expect(cleanLook(his).sign).toBe(true); expect(cleanLook({ ...his, sign: false }).sign).toBe(false); for (const v of [undefined, 1, 'true', {}]) expect('sign' in cleanLook({ ...base, sign: v })).toBe(false); expect(cleanSave({ started: true, look: his }).look.sign).toBe(true); });
});

describe('switching it on and off', () => {
  it('comes by itself when that person logs in for the first time, and stays off once they said so', () => { const l = comesAs({ ...base, outfit: 'dusk', accessory: 1 | 16 }, true, true); expect(l).toMatchObject({ sign: true, outfit: 'babym', accessory: 0 }); const off = { ...base, sign: false }; expect(comesAs(off, true, true)).toEqual(off); expect(comesAs(base, true, false)).toEqual(base); expect(comesAs(his, true, true)).toEqual(his); });
  it('is taken off in a city where somebody is not that person', () => { const l = comesAs(his, false, true); expect(l.sign).toBeFalsy(); expect(l.outfit).toBe('dusk'); expect(comesAs(base, false, true)).toEqual(base); });
  it('is on the wardrobe\'s list for them alone, and hides the skins that do nothing to it', () => {
    const g = { player: { refreshLook() {} }, audio: { ui() {} }, city: { pois: [] } }, rows = () => new Interact(g).wardrobe().rows(), own = () => rows().find((r) => /own face/i.test(r.label)); profile.setState({ ...newProfile() }, true); expect(own()).toBeUndefined(); star.mine = true; expect(own().on).toBeFalsy(); expect(rows().some((r) => r.label === 'Baby M')).toBe(true); expect(rows().some((r) => r.label === 'Skin')).toBe(true); own().act(); expect(profile.getState().look.sign).toBe(true); expect(own().on).toBe(true); expect(rows().some((r) => r.label === 'Skin')).toBe(false); own().act(); expect(profile.getState().look.sign).toBe(false);
  });
  it('leaves nothing to cut at the barber while it is on', () => { profile.setState({ ...newProfile(), look: his }, true); const rows = new Salon({}).panel().rows(); expect(rows).toHaveLength(1); expect(rows[0].note).toMatch(/wardrobe/i); profile.setState({ look: { ...his, sign: false } }); expect(new Salon({}).panel().rows().length).toBeGreaterThan(12); });
});

describe('its model', () => {
  it('has every piece at four levels, the hoop at his left ear and the watch on his left wrist', async () => {
    const b = fs.readFileSync(new URL('../src/assets/signature.bin', import.meta.url)), { head, body } = await unsqueeze(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); expect(Object.keys(head.items).sort()).toEqual([...SIGNATURE_PARTS].sort()); expect(b.length).toBeLessThan(2.2e6);
    const box = (n, k = 0) => { const l = head.items[n][k], P = new Int16Array(body, l.p, l.n * 4), lo = [9, 9, 9], hi = [-9, -9, -9]; for (let v = 0; v < l.n; v++) for (let c = 0; c < 3; c++) { const q = P[v * 4 + c] / 16000; lo[c] = Math.min(lo[c], q); hi[c] = Math.max(hi[c], q); } return { lo, hi }; };
    for (const n of SIGNATURE_PARTS) { expect(head.items[n], n).toHaveLength(4); expect(head.items[n][3].i / 3, n).toBeLessThan(900); } expect(box('stud').lo[0]).toBeGreaterThan(0.06); expect(box('stud').hi[1]).toBeLessThan(1.68); expect(box('digital').lo[0]).toBeGreaterThan(0.4); expect(Math.abs(box('trainers').lo[1])).toBeLessThan(0.004);
    for (const k of [0, 1, 2, 3]) { const l = head.items.hairm[k], P = new Int16Array(body, l.p, l.n * 4); let eyes = 0, far = 0; for (let v = 0; v < l.n; v++) { const [x, y, z] = [0, 1, 2].map((c) => P[v * 4 + c] / 16000); if (z > 0.055 && y > 1.635 && y < 1.69 && Math.abs(x) < 0.05) eyes++; if (Math.hypot(x, z) > 0.2 || y > 1.9 || y < 1.5) far++; } expect([k, eyes, far]).toEqual([k, 0, 0]); }
  });
});

describe('who may wear it', () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let dir, srv; const boot = async (k = {}) => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true, ...k }); };
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-star-')); }); afterEach(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const join = async (name, headers, look) => { const p = { log: [] }, ws = p.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`, { headers }); ws.on('message', (d) => p.log.push(JSON.parse(d))); ws.on('error', () => {}); await new Promise((r) => ws.on('open', r)); ws.send(JSON.stringify({ t: 'hello', v: LIFE.protocol, name, token: name + '-secret-token-000000', look })); p.get = async (t, ok = () => true) => { for (let i = 0; i < 400; i++) { const m = p.log.find((q) => q.t === t && ok(q)); if (m) return m; await wait(5); } throw new Error(`${name} never got ${t}`); }; p.hi = await p.get('welcome'); return p; };
  const seen = (p, name) => { for (const m of [...p.log].reverse()) { if (m.t === 'person' && m.p.name === name) return m.p.look; if (m.t === 'welcome') { const q = m.people.find((x) => x.name === name); if (q) return q.look; } } };
  it('whoever plays at this computer, and the others see it; a friend who claims it gets something ordinary', async () => {
    await boot({ owner: true }); const boss = await join('Boss', { host: 'localhost' }, his), pal = await join('Pal', { host: 'friend.test' }, { ...his }); await wait(60); expect(boss.hi.star).toBe(true); expect(pal.hi.star).toBeUndefined();
    expect(seen(pal, 'Boss')).toMatchObject({ sign: true, outfit: 'babym' }); expect(seen(boss, 'Pal').sign).toBeUndefined(); expect(seen(boss, 'Pal').outfit).toBe('dusk'); pal.ws.send(JSON.stringify({ t: 'me', look: his })); await wait(80); expect(seen(boss, 'Pal').sign).toBeUndefined(); expect(seen(boss, 'Pal').outfit).toBe('dusk'); boss.ws.send(JSON.stringify({ t: 'me', look: { ...his, sign: false } })); await wait(80); expect(seen(pal, 'Boss').sign).toBe(false);
  });
  it('on a city with logins the first admin, by number, and no other admin; the page hears it before joining', async () => {
    const bot = await standinBot(), disc = await standinDiscord(), BABY = '100000000000000007', SECOND = '100000000000000008'; bot.wallets.set(BABY, 100); bot.wallets.set(SECOND, 100); await boot({ admins: [BABY, SECOND], discord: { id: 'app', secret: 'hush', site: disc.url }, bcash: { url: bot.url, secret: 'quiet' }, pause: 15 });
    const url = `http://127.0.0.1:${srv.port}`, cookies = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; '), go = (p, cookie = '') => fetch(url + p, { redirect: 'manual', headers: { cookie } }), login = async (id) => { const a = await go('/auth/discord'), s = new URL(a.headers.get('location')).searchParams.get('state'); return cookies(await go(`/auth/discord/back?code=${id}&state=${s}`, cookies(a))); };
    const c1 = await login(BABY), c2 = await login(SECOND), me = async (c) => (await go('/api/me', c)).json(); expect((await me(c1)).star).toBe(true); expect((await me(c2)).star).toBeUndefined(); expect((await me('')).star).toBeUndefined();
    const a = await join('One', { cookie: c1, host: 'city.example' }, his), b = await join('Two', { cookie: c2, host: 'city.example' }, his); expect(a.hi.star).toBe(true); expect(b.hi.star).toBeUndefined(); expect(a.hi.rank).toBe('host'); expect(b.hi.rank).toBe('host'); await wait(60); const looks = b.hi.people.map((p) => p.look); expect(looks.some((l) => l.sign === true)).toBe(true); expect(a.log.filter((m) => m.t === 'person' && m.p.id !== a.hi.you).every((m) => !m.p.look.sign)).toBe(true); expect(JSON.stringify(b.log)).not.toContain(BABY); await bot.stop(); await disc.stop();
  });
});
