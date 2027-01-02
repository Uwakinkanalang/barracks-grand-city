import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';
import { SEATS } from '../server/rides.mjs';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')); let srv: any;
const LOOK = { gender: 1, skin: '#7f5338', hair: 3, hairColor: '#1b1512', outfit: 'street', accessory: 2 }, nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
class Player {
  log: Msg[] = []; ws!: WebSocket; id = '';
  constructor(readonly name: string) {}
  async join(port = srv.port) { this.ws = new WebSocket(`ws://127.0.0.1:${port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: LOOK, homes: {}, biz: {} }); this.id = (await this.get('welcome')).you; return this; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true, ms = 2000) { for (const end = Date.now() + ms; Date.now() < end; await nap(8)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; } throw new Error(`${this.name} never got "${t}" (${this.log.map((m) => m.t).join()})`); }
  async none(t: string, ms = 150) { await nap(ms); expect(this.log.filter((m) => m.t === t)).toEqual([]); }
  /** Stand or drive somewhere. */
  async at(x: number, z: number, o: { hp?: number; inst?: string; car?: string; speed?: number; stance?: string } = {}) { this.send({ t: 'state', s: [x, 0.15, z, 0, o.speed || 0, o.stance || 'move', 'fists', 0, 0, o.inst || '', 0, x, z, o.car ? [o.car, '#e2b714', 0, 0, 0, 1, o.speed || 0, 0, 0, 0, 0, 0, 0] : null, o.hp ?? 100] }); await nap(25); }
  /** The newest thing this player was told about somebody. */
  async sees(p: Player, ok: (s: any[]) => boolean) { return (await this.get('s', (m) => m.s.some(([id, s]: any) => id === p.id && ok(s)))).s.find(([id]: any) => id === p.id)[1]; }
  punch(p: Player, o: object = {}) { this.send({ t: 'hit', to: p.id, w: 'fists', d: 12, x: 0, z: 1, push: 2, lift: 0, stun: 0.5, ...o }); }
  async leave() { this.ws.close(); await nap(40); }
}
beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true, truce: 120 }); }); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
const crowd = async (...names: string[]) => { const l = await Promise.all(names.map((n) => new Player(n).join())); await Promise.all(l.map((p, i) => p.at(300 + i * 90, 0))); await nap(140); /* newcomers are safe for a moment */ return l; }, bye = (...l: Player[]) => Promise.all(l.map((p) => p.leave()));

describe('carrying another player', () => {
  const setup = async () => { const [a, b, c] = await crowd('Asha', 'Bruno', 'Cora'); await a.at(0, 0); await b.at(0, 1.5); await c.at(1, 0); return [a, b, c]; };
  const tied = (p: Player, tie: string) => p.get('tie', (m) => m.tie === tie);
  for (const [kind, style, asks] of [['princess', 'princess', false], ['piggy', 'piggy', false], ['askprincess', 'princess', true], ['askpiggy', 'piggy', true]] as const) it(`${kind}: waits for a yes, then ties the right two`, async () => {
    const [a, b, c] = await setup(); a.send({ t: 'greet', to: b.id, kind }); const q = await b.get('ask'); await a.none('tie');
    c.send({ t: 'answer', id: q.id, yes: true }); await a.none('tie'); b.send({ t: 'answer', id: q.id, yes: true });
    const [who, load] = asks ? [b, a] : [a, b]; await tied(who, `carry-${style}:${load.id}`); await tied(load, `held-${style}:${who.id}`);
    c.send({ t: 'greet', to: b.id, kind }); await b.none('ask'); load.send({ t: 'loose' }); await tied(who, ''); await tied(load, ''); for (const p of [a, b, c]) await p.leave();
  });
  it('does nothing on a no or from too far, and ends when someone leaves', async () => {
    const [a, b, c] = await setup(); a.send({ t: 'greet', to: b.id, kind: 'piggy' }); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: false }); await a.none('tie');
    await c.at(0, 40); c.send({ t: 'greet', to: b.id, kind: 'piggy' }); await b.none('ask');
    a.send({ t: 'greet', to: b.id, kind: 'princess' }); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: true }); await tied(b, `held-princess:${a.id}`); await a.leave(); await tied(b, ''); await b.leave(); await c.leave();
  });
});
