// @ts-nocheck: the project has no Node type definitions, and only these tests need them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFlats } from '../server/flats.mjs';
import { startServer } from '../server/server.mjs';

let dir, srv; const wait = (ms) => new Promise((r) => setTimeout(r, ms)), H = (...l) => Object.fromEntries(l.map((k) => [k, { wall: 1, accent: 2, open: 'ask' }]));
const boot = async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); };
beforeEach(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-flats-')); await boot(); }); afterEach(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
class Player {
  log = []; closed = ''; constructor(name) { this.name = name; }
  async join(homes = {}) { this.log = []; this.closed = ''; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); this.ws.onclose = (e) => { this.closed = e.reason || 'closed'; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: {}, homes, biz: {} }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async get(t, ok = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await wait(8)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}"`); }
  async none(t, ms = 150) { await wait(ms); expect(this.log.filter((m) => m.t === t)).toEqual([]); }
  async leave() { this.ws.close(); while (!this.closed) await wait(5); await wait(30); }
}
const seen = async (p, id, home) => (await p.get('person', (m) => m.p.id === id && !!m.p.homes[home] )).p;
describe('a room that is being paid for', () => {
  it('waits for that payment, even if the buyer says hello or looks around in the meantime', () => { const D = { people: { p1: {}, p2: {} } }, F = createFlats(D); F.hold('pinto3', 'p1'); F.settle('p1', {}, true); expect(F.of('pinto3')).toBe('p1'); F.done('pinto3', 'p1', false); expect(F.of('pinto3')).toBe(''); F.hold('pinto3', 'p2'); F.done('pinto3', 'p2', true); expect(F.of('pinto3')).toBe('p2'); delete D.people.p2; expect(F.of('pinto3')).toBe(''); });
});
describe('a room that only one person can have', () => {
  it('goes to whoever was first; the other hears that it is taken', async () => { const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); await b.join(); a.send({ t: 'me', homes: H('pinto3', 'lodge') }); await seen(b, a.id, 'pinto3'); b.send({ t: 'me', homes: H('pinto3', 'lodge') }); expect(await b.get('taken')).toEqual({ t: 'taken', home: 'pinto3' }); const p = await seen(a, b.id, 'lodge'); expect(Object.keys(p.homes)).toEqual(['lodge']); await a.none('taken'); });
  it('stays theirs while they are away, also after the city was restarted', async () => { const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); a.send({ t: 'me', homes: H('pinto3') }); await wait(60); await a.leave(); await srv.stop(); await boot(); const w = await b.join(H('pinto3')); expect(w.people.find((p) => p.name === 'Asha').homes.pinto3).toBeTruthy(); expect(await b.get('taken')).toMatchObject({ home: 'pinto3' }); await a.join(H('pinto3')); await a.none('taken'); });
  it('is free again once it is sold', async () => { const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); await b.join(); a.send({ t: 'me', homes: H('pinto3') }); await seen(b, a.id, 'pinto3'); a.send({ t: 'me', homes: {} }); await b.get('person', (m) => m.p.id === a.id && !m.p.homes.pinto3); b.send({ t: 'me', homes: H('pinto3') }); expect((await seen(a, b.id, 'pinto3')).homes.pinto3).toBeTruthy(); await b.none('taken'); });
  it('is one each: a second room in the same building is not kept', async () => { const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); await b.join(); a.send({ t: 'me', homes: H('pinto8') }); await seen(b, a.id, 'pinto8'); a.send({ t: 'me', homes: H('pinto2', 'pinto8') }); expect(await a.get('taken')).toMatchObject({ home: 'pinto2' }); expect(Object.keys((await seen(b, a.id, 'pinto8')).homes)).toEqual(['pinto8']); });
  it('other homes can still be bought by everyone', async () => { const a = new Player('Asha'), b = new Player('Bruno'); await a.join(H('narra')); await b.join(H('narra')); await b.none('taken'); });
});
