// @ts-nocheck: the project has no Node type definitions, and only these tests need them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../server/server.mjs';
import COMMANDS from '../src/game/commands.json';
import LIFE from '../src/game/life.json';
import { standinBot, standinDiscord } from './standin';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let dir, srv;
const boot = async (k = {}) => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true, ...k }); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-cmd-')); }); afterEach(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
class Player {
  log = []; closed = '';
  /** Whoever plays at `localhost` sits at this computer; the others come in by another name. */
  constructor(name, headers = { host: 'friend.test' }) { this.name = name; this.headers = headers; }
  async join() { this.log = []; this.closed = ''; const ws = this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`, { headers: this.headers }); this.ws.on('message', (d) => this.log.push(JSON.parse(d))); this.ws.on('close', (c, r) => { if (this.ws !== ws) return; this.code = c; this.closed = String(r) || 'closed'; }); this.ws.on('error', () => {}); await new Promise((r) => this.ws.on('open', r)); this.send({ t: 'hello', v: LIFE.protocol, name: this.name, token: this.name + '-secret-token-000000', look: {} }); const w = await this.get('welcome'); this.id = w.you; this.rank = w.rank || ''; return w; }
  send(m) { this.ws.send(JSON.stringify(m)); } cmd(text) { this.send({ t: 'cmd', text }); }
  async get(t, ok = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await wait(5)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || JSON.stringify(this.log.filter((m) => m.t !== 'person')).slice(0, 400)})`); }
  order(what) { return this.get('order', (m) => m.do === what); } said(re) { return this.get('note', (m) => re.test(m.text)); }
  async none(t, ms = 120, ok = () => true) { await wait(ms); expect(this.log.filter((m) => m.t === t && ok(m))).toEqual([]); }
  async gone() { for (let i = 0; i < 300 && !this.closed; i++) await wait(5); return this.closed; }
  async leave() { this.ws.close(); await this.gone(); await wait(30); }
}
const at = (x, z, inst = '', out = [x, z]) => ({ t: 'state', s: [x, 0, z, 1.2, 0, 'move', 'fists', 0, 0, inst, 0, ...out] }), HERE = { host: 'localhost' };
/** The one at this computer, who is admin, and some friends. */
const crowd = async (...names) => { await boot({ owner: true }); const l = [new Player('Boss', HERE), ...names.map((n) => new Player(n))]; for (const p of l) await p.join(); await wait(20); for (const p of l) p.log = []; return l; };

describe('who is an admin', () => {
  it('is nobody, unless whoever runs the city says so', async () => { await boot(); const a = new Player('Boss', HERE), b = new Player('Kai'); expect((await a.join()).rank).toBeUndefined(); await b.join(); for (const c of ['/kick Kai', '/time 3', '/bring all', '/ghost', '/admin Boss']) a.cmd(c); expect((await a.said(/slash/i)).text, 'no word about commands').not.toMatch(/admin|command/i); await b.none('order'); await b.none('clock', 10, (m) => m.set); expect(b.closed).toBe(''); });
  it('is whoever plays on the computer the city runs on, if it was started that way', async () => {
    await boot({ owner: true }); for (const [i, [h, rank]] of [[{ host: 'localhost:5179' }, 'host'], [{ host: '127.0.0.1' }, 'host'], [{ host: 'kai.localhost:5179' }, ''], [{ host: '192.168.1.13:5179' }, ''], [{ host: 'localhost', 'x-forwarded-for': '1.2.3.4' }, ''], [{ host: 'localhost', 'cf-connecting-ip': '1.2.3.4' }, '']].entries()) { const p = new Player('Guest' + i, h); await p.join(); expect(p.rank, JSON.stringify(h)).toBe(rank); }
    await srv.stop(); await boot({ owner: true, proxied: true }); const p = new Player('Boss', HERE); await p.join(); expect(p.rank, 'never behind an internet host').toBe('');
  });
  it('can hand that on to others, who keep it, but who cannot hand it on themselves or throw out whoever runs the city', async () => {
    const [a, b, c] = await crowd('🌭| Baby M.', 'Kai'); a.cmd('/admin baby m'); expect((await b.get('rank')).rank).toBe('admin'); await a.said(/Baby M/); await b.leave(); expect((await b.join()).rank).toBe('admin'); await srv.stop(); await boot({ owner: true }); for (const p of [a, b, c]) await p.join(); expect([a.rank, b.rank, c.rank]).toEqual(['host', 'admin', '']);
    b.cmd('/admin Kai'); await b.said(/runs the city/i); b.cmd('/unadmin Boss'); await b.said(/runs the city/i); for (const w of ['kick', 'ban', 'freeze']) { b.cmd(`/${w} Boss`); await b.said(/runs the city/i); } await c.none('rank'); expect(a.closed).toBe(''); b.cmd('/heal Kai'); await c.order('heal'); a.cmd('/unadmin Baby M'); expect((await b.get('rank')).rank).toBe(''); b.cmd('/time 3'); await b.said(/slash/i); await b.leave(); expect((await b.join()).rank).toBeUndefined();
  });
  it('goes by the Discord number and never by a name', async () => {
    const bot = await standinBot(), disc = await standinDiscord(), BABY = '100000000000000007', FAKE = '100000000000000008'; bot.wallets.set(BABY, 100); bot.wallets.set(FAKE, 100); bot.nicks[BABY] = '🌭| Baby M.'; disc.names[FAKE] = 'Baby M.'; await boot({ admins: [BABY], owner: true, discord: { id: 'app', secret: 'hush', site: disc.url }, bcash: { url: bot.url, secret: 'quiet' }, pause: 15 });
    const url = `http://127.0.0.1:${srv.port}`, cookies = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; '), go = (p, cookie = '') => fetch(url + p, { redirect: 'manual', headers: { cookie } }), login = async (id) => { const a = await go('/auth/discord'), s = new URL(a.headers.get('location')).searchParams.get('state'); return cookies(await go(`/auth/discord/back?code=${id}&state=${s}`, cookies(a))); };
    const a = new Player('Whoever', { cookie: await login(BABY), host: 'city.example' }), f = new Player('Baby M.', { cookie: await login(FAKE), host: 'city.example' }); await a.join(); await f.join(); expect([a.rank, f.rank]).toEqual(['host', '']); expect(JSON.stringify(f.log)).not.toContain(BABY);
    a.cmd('/money 5000'); await a.said(/Bcash/); a.cmd('/money 5000 all'); await a.said(/Bcash/); await f.none('pay', 150); expect(bot.moves.filter((m) => Math.abs(m[1]) >= 5000)).toEqual([]); await a.leave(); await f.leave(); await bot.stop(); await disc.stop();
  });
});

describe('changing the city for everyone', () => {
  it('sets the time, by number or by name', async () => { const [a, b] = await crowd('Kai'); for (const [w, h] of [['21', 21], ['0', 0], ['6:30', 6.5], ['noon', 12], ['night', 22], ['Morning', 8], ['evening', 18.5]]) { a.cmd('/time ' + w); expect((await b.get('clock', (m) => Math.abs(m.hour - h) < 0.02)).hour).toBeCloseTo(h, 1); } a.cmd('/time 25'); await a.said(/0 to 23/); a.cmd('/time'); await a.said(/0 to 23/); await b.none('clock', 60, (m) => m.set); });
  it('sets the weather and the gravity, also for whoever comes in later', async () => {
    const [a, b] = await crowd('Kai'); a.cmd('/weather storm'); expect(await b.get('world')).toMatchObject({ weather: 'storm', gravity: 1 }); a.cmd('/gravity moon'); const m = await b.get('world'); expect(m.weather).toBe('storm'); expect(m.gravity).toBeLessThan(0.3); expect(m.gravity).toBeGreaterThan(0.05); const c = new Player('Late'); expect((await c.join()).world).toEqual({ weather: 'storm', gravity: m.gravity }); a.cmd('/weather auto'); expect((await c.get('world')).weather).toBeNull(); a.cmd('/gravity normal'); expect((await c.get('world')).gravity).toBe(1); a.cmd('/weather frogs'); await a.said(/clear/); await b.none('world', 60, (q) => q.weather === 'frogs');
  });
  it('goes back to normal by itself a while after the last admin left', async () => { await boot({ owner: true, lull: 40 }); const a = new Player('Boss', HERE), b = new Player('Kai'); await a.join(); await b.join(); a.cmd('/weather storm'); await b.get('world'); await b.none('world', 150); await a.leave(); expect(await b.get('world', () => true, 12000)).toMatchObject({ weather: null, gravity: 1 }); }, 15000);
  it('shows a message to everyone', async () => { const l = await crowd('Kai', 'Lee'); l[0].cmd('/say Race at the monument <b>now</b>!'); for (const p of l) expect(await p.get('shout')).toEqual({ t: 'shout', text: 'Race at the monument <b>now</b>!' }); l[0].cmd('/say   '); await l[0].said(/message/i); });
});

describe('doing something to one player, or to all', () => {
  it('finds a player by part of their name, whatever is around it', async () => {
    const [a, b, c, d] = await crowd('🌭| Baby M.', 'Kai', 'Kaila'); for (const [w, p] of [['baby', b], ['BABY M', b], ['kai', c], ['kail', d]]) { a.cmd('/heal ' + w); expect(await p.order('heal'), w).toEqual({ t: 'order', do: 'heal' }); } a.cmd('/heal ka'); await a.said(/Kai.*Kaila|Kaila.*Kai/); a.cmd('/heal zoe'); await a.said(/zoe/i); for (const p of [b, c, d]) await p.none('order', 20); a.cmd('/heal'); await a.order('heal'); a.cmd('/heal all'); for (const p of [a, b, c, d]) await p.order('heal');
  });
  it('knows each cheat, and tells the game of whoever it is for', async () => {
    const [a, b] = await crowd('Kai'); for (const w of ['god', 'fly', 'fix', 'heal', 'armor', 'guns']) { a.cmd('/' + w); await a.order(w); } a.cmd('/speed 3'); expect((await a.order('speed')).n).toBe(3); a.cmd('/speed 99'); expect((await a.order('speed')).n).toBe(5); a.cmd('/jump'); expect((await a.order('jump')).n).toBeUndefined(); a.cmd('/car Vanta'); expect((await a.order('car')).id).toBe('vanta'); a.cmd('/car'); await a.said(/which/i); a.cmd('/wanted 3 Kai'); expect((await b.order('wanted')).n).toBe(3); a.cmd('/wanted 0 all'); expect((await b.order('wanted')).n).toBe(0); expect((await a.order('wanted')).n).toBe(0); a.cmd('/wanted kai'); await a.said(/0 to 5/); a.cmd('/guns kai'); await b.order('guns'); await a.none('order');
    for (const c of COMMANDS) { a.log = []; a.cmd('/' + c.id); for (let i = 0; i < 100 && !a.log.some((m) => ['order', 'note', 'world', 'clock', 'rank'].includes(m.t)); i++) await wait(5); if (c.id !== 'help') expect(a.log.length, c.id).toBeGreaterThan(0); expect(a.log.some((m) => /no such|do not know/i.test(m.text || '')), c.id).toBe(false); }
  });
  it('travels to a player or a place, and brings people over', async () => {
    const [a, b, c] = await crowd('Kai', 'Lee'); a.cmd('/go Kai'); await a.said(/Kai/); a.send(at(10, 20)); b.send(at(3300, 5, 'home:loft:' + b.id, [150, -60])); c.send(at(-80, 90)); await a.get('s'); await wait(60); a.cmd('/go kai'); expect(await a.order('put')).toMatchObject({ x: 150, z: -60 }); a.cmd('/go San Brano'); expect((await a.order('go')).to).toBe('San Brano'); a.cmd('/go'); expect((await a.order('go')).to).toBe('');
    a.cmd('/bring lee'); expect(await c.order('put')).toEqual({ t: 'order', do: 'put', x: 10, z: 20 }); a.cmd('/bring all'); for (const p of [b, c]) expect(await p.order('put')).toMatchObject({ x: 10, z: 20 }); await a.none('order'); a.cmd('/bring boss'); await a.said(/yourself/i);
  });
  it('freezes and frees', async () => { const [a, b] = await crowd('Kai'); a.cmd('/freeze kai'); expect(await b.order('freeze')).toMatchObject({ on: true }); a.cmd('/free kai'); expect(await b.order('freeze')).toMatchObject({ on: false }); a.cmd('/freeze all'); await b.order('freeze'); await a.none('order'); await a.leave(); expect(await b.order('freeze'), 'nobody stays frozen when the last admin leaves').toMatchObject({ on: false }); });
  it('sends game money, where that is not the Bcash of the Discord server', async () => { const [a, b] = await crowd('Kai'); a.cmd('/money 500 kai'); expect(await b.get('pay')).toMatchObject({ amount: 500, kind: 'gift', why: 'Grand City' }); a.cmd('/money 250'); expect(await a.get('pay')).toMatchObject({ amount: 250 }); a.cmd('/money -5'); await a.said(/amount/i); a.cmd('/money 99999999999'); await a.said(/amount/i); });
});

describe('being invisible', () => {
  it('hides an admin from everyone else, also from whoever joins later, until they show themselves again', async () => {
    const [a, b] = await crowd('Kai'); a.send(at(10, 20)); await b.get('s'); a.cmd('/ghost'); expect((await a.order('ghost')).on).toBe(true); expect((await b.get('person', (m) => m.p.id === a.id)).p.on, 'their body goes away').toBe(false); const p = (await b.get('person', (m) => m.p.id === a.id)).p; expect(p.on, 'but nobody hears that they left').toBe(true); expect(JSON.stringify(p)).not.toContain('ghost'); await wait(80); b.log = []; for (let i = 0; i < 4; i++) { a.send(at(11 + i, 20)); await wait(40); } await b.none('s', 1100); const c = new Player('Late'), w = await c.join(); expect(w.states).toEqual([]); expect(w.people.find((p) => p.id === a.id).on).toBe(true); expect(JSON.stringify(w)).not.toMatch(/ghost|admin/);
    a.cmd('/ghost'); expect((await a.order('ghost')).on).toBe(false); a.send(at(20, 20)); await b.get('s'); await c.get('s');
  });
});

describe('keeping order', () => {
  it('removes someone, who can come back', async () => { const [a, b] = await crowd('Kai'); a.cmd('/kick kai'); expect(await b.gone()).toMatch(/removed/i); expect(b.closed).not.toMatch(/admin/i); expect(b.code).toBeGreaterThan(4000); expect(b.code).toBeLessThan(5000); await b.join(); expect(b.closed).toBe(''); });
  it('keeps someone out for good, until they are let back in', async () => {
    const [a, b] = await crowd('Kai'); a.cmd('/ban kai'); expect(await b.gone()).toMatch(/banned/i); await expect(b.join()).rejects.toThrow(/banned/i); await srv.stop(); await boot({ owner: true }); await a.join(); await expect(b.join()).rejects.toThrow(/banned/i); a.cmd('/unban'); await a.said(/Kai/); a.cmd('/unban zoe'); await a.said(/zoe/i); a.cmd('/unban kai'); await a.said(/Kai/); await b.join(); expect(b.closed).toBe(''); a.cmd('/unban'); await a.said(/nobody/i);
  });
  it('does not do it to oneself, nor to everyone at once', async () => { const [a, b] = await crowd('Kai'); for (const w of ['/kick all', '/ban all', '/kick boss', '/ban boss', '/freeze boss']) { a.cmd(w); expect((await a.get('note')).kind).toBe('warn'); } await wait(60); expect([a.closed, b.closed]).toEqual(['', '']); });
  it('shrugs off nonsense, and never says commands out loud', async () => { const [a, b] = await crowd('Kai'); for (const m of [{}, { text: 5 }, { text: '/' }, { text: '/constructor' }, { text: '/__proto__ kai' }, { text: '/heal __proto__' }, { text: ' /frob' }, { text: 'x'.repeat(5000) }]) a.send({ t: 'cmd', ...m }); await a.said(/help/i); b.send({ t: 'chat', text: '/kick Boss' }); await b.none('chat', 100); a.send({ t: 'chat', text: 'still here' }); await b.get('chat'); });
});

describe('what other players notice', () => {
  it('is never who did something, or that there are admins at all', async () => {
    const [a, b, c] = await crowd('Kai', 'Lee'); for (const [p, x] of [[a, 10], [b, 40], [c, 70]]) p.send(at(x, 20)); await wait(80);
    for (const w of ['/heal all', '/armor kai', '/guns all', '/wanted 2 all', '/wanted 0 kai', '/bring all', '/time night', '/weather fog', '/gravity moon', '/say Hello', '/money 50 all', '/freeze all', '/free all', '/ghost', '/ghost', '/admin lee', '/unadmin lee', '/kick lee']) { a.cmd(w); await wait(15); } await c.gone(); b.cmd('/heal'); b.cmd('/zzz'); await b.said(/slash/i); await wait(60);
    const seen = b.log.filter((m) => !['person', 's', 'w'].includes(m.t)); expect(seen.length).toBeGreaterThan(9); expect(JSON.stringify(seen)).not.toMatch(/boss|admin|command/i); expect(JSON.stringify(b.log)).not.toMatch(/"ghost"|"rank"|"admin"/); expect(c.closed).not.toMatch(/boss|admin/i);
  });
  it('except by another admin, who does get to know who it was', async () => { const [a, b] = await crowd('Kai'); a.cmd('/admin kai'); await b.get('rank'); a.cmd('/heal kai'); expect(await b.order('heal')).toMatchObject({ by: 'Boss' }); });
});
