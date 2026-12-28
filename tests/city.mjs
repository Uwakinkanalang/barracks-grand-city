// A real city with real connections, for tests that need more than one player.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../server/server.mjs';
import LIFE from '../src/game/life.json';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const city = { dir: '', srv: null, get url() { return `http://127.0.0.1:${this.srv.port}`; }, async boot(k = {}) { this.srv = await startServer({ port: 0, host: '127.0.0.1', data: this.dir, dist: this.dir, quiet: true, owner: true, truce: 0, ...k }); }, async stop() { await this.srv?.stop(); this.srv = null; }, async again() { await this.stop(); await this.boot(); } };
/** Call this once in a test file: every test gets a city of its own. */
export function eachCity(word) { beforeEach(() => { city.dir = fs.mkdtempSync(path.join(os.tmpdir(), `barracks-${word}-`)); }); afterEach(async () => { await city.stop(); fs.rmSync(city.dir, { recursive: true, force: true }); }); }
export class Player {
  log = []; closed = ''; constructor(name, host = 'friend.test') { this.name = name; this.host = host; }
  async join() { this.log = []; this.closed = ''; const ws = this.ws = new WebSocket(`ws://127.0.0.1:${city.srv.port}/play`, { headers: { host: this.host } }); ws.on('message', (d) => this.log.push(JSON.parse(d))); ws.on('close', (c, r) => { if (this.ws === ws) this.closed = String(r) || 'closed'; }); ws.on('error', () => {}); await new Promise((r) => ws.on('open', r)); this.send({ t: 'hello', v: LIFE.protocol, name: this.name, token: this.name + '-secret-token-000000', look: {} }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m) { this.ws.send(JSON.stringify(m)); } cmd(text) { this.send({ t: 'cmd', text }); }
  async get(t, ok = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await wait(5)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || JSON.stringify(this.log.filter((m) => m.t !== 'person')).slice(0, 700)})`); }
  said(re) { return this.get('note', (m) => re.test(m.text)); } own(ok = () => true) { return this.get('hero', (m) => m.id === undefined && ok(m)); } sees(who, n) { return this.get('hero', (m) => m.id === who.id && m.on === n); }
  async none(t, ok = () => true, ms = 100) { await wait(ms); expect(this.log.filter((m) => m.t === t && ok(m))).toEqual([]); }
  /** Ask the library something and wait for the answer. */
  async ask(m) { const n = Math.round(Math.random() * 1e9); this.send({ t: 'library', n, ...m }); return this.get('library', (r) => r.n === n); }
  at(x, z, y = 0, more = {}) { const s = [x, y, z, 0, 0, 'move', 'fists', 0, 0, '', 0, x, z, more.car || null, more.hp ?? 100]; this.send({ t: 'state', s }); }
  async leave() { this.ws.close(); for (let i = 0; i < 300 && !this.closed; i++) await wait(5); await wait(30); }
}
/** Whoever runs the city, and everybody else. */
export const crowd = async (...names) => { await city.boot(); const l = [new Player('Boss', 'localhost'), ...names.map((n) => new Player(n))]; for (const p of l) await p.join(); await wait(20); for (const p of l) p.log = []; return l; };
