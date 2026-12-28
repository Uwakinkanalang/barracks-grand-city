// @ts-nocheck: the project has no Node type definitions, and only these tests need them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../server/server.mjs';
import LIFE from '../src/game/life.json';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let dir, srv;
const boot = async (k = {}) => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true, owner: true, truce: 0, ...k }); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-hero-')); }); afterEach(async () => { await srv?.stop(); srv = null; fs.rmSync(dir, { recursive: true, force: true }); });
class Player {
  log = []; closed = ''; constructor(name, host = 'friend.test') { this.name = name; this.host = host; }
  async join() { this.log = []; this.closed = ''; const ws = this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`, { headers: { host: this.host } }); ws.on('message', (d) => this.log.push(JSON.parse(d))); ws.on('close', (c, r) => { if (this.ws === ws) this.closed = String(r) || 'closed'; }); ws.on('error', () => {}); await new Promise((r) => ws.on('open', r)); this.send({ t: 'hello', v: LIFE.protocol, name: this.name, token: this.name + '-secret-token-000000', look: {} }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m) { this.ws.send(JSON.stringify(m)); } cmd(text) { this.send({ t: 'cmd', text }); }
  async get(t, ok = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await wait(5)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || JSON.stringify(this.log.filter((m) => m.t !== 'person')).slice(0, 500)})`); }
  said(re) { return this.get('note', (m) => re.test(m.text)); } own(ok = () => true) { return this.get('hero', (m) => m.id === undefined && ok(m)); } sees(who, n) { return this.get('hero', (m) => m.id === who.id && m.on === n); }
  async none(t, ok = () => true, ms = 100) { await wait(ms); expect(this.log.filter((m) => m.t === t && ok(m))).toEqual([]); }
  /** Stand somewhere. */ at(x, z, y = 0, more = {}) { const s = [x, y, z, 0, 0, 'move', 'fists', 0, 0, '', 0, x, z, more.car || null, more.hp ?? 100]; this.send({ t: 'state', s }); }
  async leave() { this.ws.close(); for (let i = 0; i < 300 && !this.closed; i++) await wait(5); await wait(30); }
}
const crowd = async (...names) => { await boot(); const l = [new Player('Boss', 'localhost'), ...names.map((n) => new Player(n))]; for (const p of l) await p.join(); await wait(20); for (const p of l) p.log = []; return l; };
const book = async (p) => { p.log = p.log.filter((m) => m.t !== 'supers'); p.send({ t: 'supers' }); return p.get('supers'); };
const Q = [0, 0, 0, 1], car = (id, x, z, spec = 'marlowe', keep = 0) => [id, x, 0.5, z, ...Q, 0, 0, 0, 100, spec, '#ff0000', '', keep], man = (id, x, z) => [id, x, 0, z, 0, 0, 'walk', 'move', 'fists', 0, 0, 0, 100, 'ped', 'ped:12', 0];

describe('heroes belong to admins and to whoever they give one to', () => {
  it('cannot be had by anyone else, whatever they send', async () => {
    const [a, b] = await crowd('Kai'); for (const s of ['bantay', 'give Kai bantay', 'make Kai sinag', 'all off', 'power all fly on']) b.cmd('/hero ' + s); for (const m of [{ t: 'hero', on: 'bantay' }, { t: 'hero', id: b.id, may: ['bantay'] }, { t: 'heroes' }, { t: 'save', d: { heroes: { may: ['bantay'] } } }]) b.send(m);
    expect((await b.said(/slash/i)).text).not.toMatch(/hero|admin/i); await b.none('hero', () => true, 150); await a.none('hero', (m) => m.id === b.id, 10); expect(b.log.some((m) => m.t === 'heroes')).toBe(false);
  });
  it('an admin becomes one hero after another at once, and everyone sees it', async () => {
    const [a, b] = await crowd('Kai'); a.cmd('/hero bantay'); expect(await a.own((m) => m.on === 'bantay')).toMatchObject({ form: 'watch', can: ['fly', 'lift', 'heat', 'ice', 'jump', 'xray'] }); expect(await b.sees(a, 'bantay')).toMatchObject({ form: 'watch' });
    a.cmd('/hero sinag high noon'); expect(await a.own((m) => m.on === 'sinag')).toMatchObject({ form: 'noon' }); a.cmd('/hero sinag eclipse'); expect((await a.own((m) => m.form === 'eclipse')).can).toContain('sense'); await b.get('hero', (m) => m.id === a.id && m.form === 'eclipse'); a.cmd('/hero off'); await a.own((m) => m.on === ''); await b.sees(a, '');
  });
  it('a player only gets the hero they were given, and switches it on and off', async () => {
    const [a, b, c] = await crowd('Kai', 'Lee'); a.cmd('/hero give Kai lambat'); expect(await b.own()).toMatchObject({ may: ['lambat'], on: '' }); b.cmd('/hero lambat brass'); expect(await b.own((m) => m.on === 'lambat')).toMatchObject({ form: 'brass' }); await c.sees(b, 'lambat');
    b.cmd('/hero bakal'); await b.said(/not yours/i); b.cmd('/hero give Lee lambat'); await b.said(/\/hero/); await c.none('hero', (m) => m.id === undefined, 80); b.cmd('/hero off'); await b.own((m) => m.on === ''); await c.sees(b, '');
  });
  it('ends the moment it is taken away, and is still there after a restart', async () => {
    const [a, b, c] = await crowd('Kai', 'Lee'); for (const h of ['anino', 'perlas']) a.cmd('/hero give Kai ' + h); await b.own((m) => m.may.length === 2); b.cmd('/hero anino'); await c.sees(b, 'anino'); b.log = []; a.cmd('/hero remove Kai anino'); expect(await b.own((m) => m.on === '')).toMatchObject({ may: ['perlas'], can: [] }); await c.sees(b, '');
    await wait(1300); await srv.stop(); await boot(); const w = await b.join(); expect(w.cast).toMatchObject({ may: ['perlas'], on: '' });
  });
  it('an admin turns a player into a hero and back again', async () => { const [a, b] = await crowd('Kai'); a.cmd('/hero make Kai kidlat surge'); expect(await b.own((m) => m.on)).toMatchObject({ on: 'kidlat', form: 'surge', may: [] }); b.cmd('/hero off'); await b.own((m) => m.on === ''); a.cmd('/hero make Kai kidlat'); await b.own((m) => m.on); a.cmd('/hero undo Kai'); await b.own((m) => m.on === ''); });
  it('single powers can be switched off for one hero, one player or everyone', async () => { const [a, b] = await crowd('Kai'); a.cmd('/hero give Kai bantay'); await b.own(); b.cmd('/hero bantay'); await b.own((m) => m.on); a.cmd('/hero power Kai heat off'); expect((await b.own((m) => !m.can.includes('heat'))).can).toContain('fly'); a.cmd('/hero power bantay ice off'); await b.own((m) => !m.can.includes('ice')); a.cmd('/hero power all fly off'); await b.own((m) => !m.can.includes('fly')); a.cmd('/hero power all fly on'); await b.own((m) => m.can.includes('fly')); });
  it('stops for everyone at once in an emergency', async () => { const [a, b] = await crowd('Kai'); a.cmd('/hero give Kai bakal'); await b.own(); b.cmd('/hero bakal'); await b.own((m) => m.on); a.cmd('/hero all stop'); await b.own((m) => m.on === ''); b.cmd('/hero bakal'); await b.said(/right now/); a.cmd('/hero all allow'); await a.said(/again/); b.cmd('/hero bakal'); await b.own((m) => m.on === 'bakal'); });
  it('takes the place of Flash, and the other way round', async () => { const [a] = await crowd(); a.cmd('/flash on'); await a.get('flash', (m) => m.on > 0); a.cmd('/hero kidlat'); await a.own((m) => m.on); await a.get('flash', (m) => m.on === 0); a.cmd('/flash on'); await a.own((m) => m.on === ''); });
  it('shows admins the whole library, who has what, and a history', async () => { const [a, b] = await crowd('Kai'); a.cmd('/hero give Kai perlas'); await b.own(); a.log = []; a.send({ t: 'heroes' }); const p = await a.get('heroes'); expect(p.people.find((q) => q.name === 'Kai')).toMatchObject({ may: ['perlas'], admin: false }); expect(p.log.at(-1)).toMatchObject({ by: 'Boss', what: 'give perlas', who: 'Kai' }); });
});
