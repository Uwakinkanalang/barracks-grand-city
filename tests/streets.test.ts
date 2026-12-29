import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-streets-')), nap = (ms: number) => new Promise((r) => setTimeout(r, ms)); let srv: any;
class Player {
  log: Msg[] = []; ws!: WebSocket; id = ''; closed = '';
  constructor(readonly name: string) {}
  async join(x: number, z: number) { this.log = []; this.closed = ''; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); this.ws.onclose = (e) => { this.closed = e.reason || 'closed'; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name + '-secret-token-000', look: {}, homes: {}, biz: {} }); const w = await this.get('welcome'); this.id = w.you; this.go(x, z); this.send({ t: 'w' }); return w; }
  go(x: number, z: number, inst = '') { this.send({ t: 'state', s: [inst ? 1800 : x, 0.15, inst ? 0 : z, 0, 0, 'move', 'fists', 0, 0, inst, 0, x, z] }); }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await nap(8)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || JSON.stringify(this.log).slice(0, 400)})`); }
  async none(t: string, ok: (m: Msg) => boolean = () => true, ms = 250) { await nap(ms); expect(this.log.filter((m) => m.t === t && ok(m))).toEqual([]); }
  async leave() { this.ws.close(); while (!this.closed) await nap(5); await nap(30); }
}
const car = (id: string, x: number, z: number, keep = 0, speed = 8) => [id, x, 0.1, z, 0, 0, 0, 1, speed, 0, 128, 100, 'marlowe', '#c2281d', 'ped:77', keep], man = (id: string, x: number, z: number, keep = 0, kind = 'ped') => [id, x, 0.15, z, 1, 1.4, 'walk', 'move', 'fists', 0, 0, 0, 55, kind, kind + ':5', keep];
const has = (id: string, k = 'n') => (m: Msg) => m[k]?.some((e: any) => (Array.isArray(e) ? e[0] : e) === id);
let n = 0; const pair = async (d = 30) => { n++; const x = (n % 5) * 900 - 2000, z = Math.floor(n / 5) * 900 - 2000, a = new Player('Host' + n), b = new Player('Guest' + n); await a.join(x, z); await b.join(x + d, z); await nap(40); return { a, b, x, z, tag: (k: string) => k + 'zz' + n + 'q' }; };
beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); }); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('one street for everybody', () => {
  it('shows a car and a person of one player to whoever is near, in full first and briefly after that', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'), p = tag('p'); a.send({ t: 'w', e: [car(c, x + 10, z), man(p, x + 12, z)] }); const w = await b.get('w', has(c)); expect(w.n.find((e: any) => e[0] === c)).toHaveLength(17); expect(w.n.find((e: any) => e[0] === c)[16]).toBe(a.id); /* whose game moves it */ expect(w.n.find((e: any) => e[0] === p)[13]).toBe('ped');
    a.send({ t: 'w', e: [car(c, x + 14, z).slice(0, 12)] }); const m = await b.get('w', has(c, 'm')); expect(m.m[0][1]).toBe(x + 14); expect(m.m[0]).toHaveLength(12); await a.none('w', has(c, 'm')); a.send({ t: 'w', x: [c] }); await b.get('w', has(c, 'x')); await a.leave(); await b.leave();
  });
  it('tells someone who comes near later about everything there, and takes it away when they leave or go inside', async () => {
    const { a, b, x, z, tag } = await pair(600), c = tag('c'); a.send({ t: 'w', e: [car(c, x, z)] }); await b.none('w', has(c)); b.go(x + 100, z); expect((await b.get('w', has(c))).n[0][12]).toBe('marlowe'); b.go(x + 100, z, 'gym'); await b.get('w', has(c, 'x')); b.go(x + 100, z); await b.get('w', has(c)); b.go(x + 600, z); await b.get('w', has(c, 'x')); await a.leave(); await b.leave();
  });
  it('lets a player take over an ordinary car, and only the first one who tries', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'), d = new Player('Third' + n); await d.join(x, z + 20); a.send({ t: 'w', e: [car(c, x + 10, z)] }); await b.get('w', has(c)); await d.get('w', has(c)); b.send({ t: 'take', id: c }); for (const q of [a, b, d]) expect(await q.get('taken')).toEqual({ t: 'taken', id: c, by: b.id }); d.send({ t: 'take', id: c }); expect(await d.get('taken')).toMatchObject({ by: b.id }); await a.none('taken');
    a.send({ t: 'w', e: [car(c, x + 99, z).slice(0, 12)] }); await d.none('w', (m) => has(c, 'm')(m)); b.send({ t: 'w', e: [car(c, x + 11, z)] }); await d.get('w', has(c, 'm')); await a.get('w', has(c, 'm')); for (const q of [a, b, d]) await q.leave();
  });
  it('does not let anyone take what belongs to a chase or a mission, or something far away', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'), f = tag('cf'); a.send({ t: 'w', e: [car(c, x + 10, z, 1), car(f, x - 200, z)] }); await b.get('w', has(c)); b.send({ t: 'take', id: c }); expect((await b.get('taken')).by).toBe(a.id); b.send({ t: 'take', id: f }); expect((await b.get('taken')).by).toBe(a.id); await a.none('taken'); b.send({ t: 'take', id: 'cnope1' }); await b.get('w', has('cnope1', 'x')); await a.leave(); await b.leave();
  });
  it('hands everything ordinary to a neighbour when its player leaves, and clears away the rest', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'), k = tag('ck'), p = tag('p'), dead = tag('pd'); const corpse = man(dead, x + 5, z); corpse[6] = 'dead'; a.send({ t: 'w', e: [car(c, x + 10, z), car(k, x + 20, z, 1), man(p, x + 5, z), corpse] }); await b.get('w', has(c)); await a.leave(); const ids = [(await b.get('taken')).id, (await b.get('taken')).id].sort(); expect(ids).toEqual([c, p].sort()); expect((await b.get('w', has(k, 'x'))).x).toContain(dead); await b.leave();
  });
  it('passes on what a player drives away from, if somebody is there to take it', async () => {
    const { a, b, x, z, tag } = await pair(150), c = tag('c'), far = tag('cx'); a.send({ t: 'w', e: [car(c, x + 140, z), car(far, x - 200, z)] }); await b.get('w', has(c)); a.send({ t: 'drop', l: [c, far] }); expect(await b.get('taken')).toMatchObject({ id: c, by: b.id }); expect(await a.get('taken')).toMatchObject({ id: c, by: b.id }); await b.none('taken'); await a.leave(); await b.leave();
  });
  it('carries blows and noise to the player whose people they are', async () => {
    const { a, b, x, z, tag } = await pair(), p = tag('p'); a.send({ t: 'w', e: [man(p, x + 25, z, 1, 'cop')] }); await b.get('w', has(p)); b.send({ t: 'w', b: [[p, 34, 0.5, 0.5]] }); expect(await a.get('blow')).toMatchObject({ id: p, n: 34, vx: 0.5, vz: 0.5 }); b.send({ t: 'w', b: [[p, 3, 20, 5, 9]] }); expect(await a.get('blow')).toMatchObject({ vx: 20, vz: 5, vy: 9 }); b.send({ t: 'w', b: [[p, 3, 1, 1, 400]] }); expect((await a.get('blow')).vy).toBeLessThanOrEqual(15); b.send({ t: 'w', b: [[p, 9999, 0, 0]] }); expect((await a.get('blow')).n).toBeLessThanOrEqual(150); b.send({ t: 'din', x: x + 30, z, r: 48 }); expect(await a.get('din')).toMatchObject({ x: x + 30, z, r: 48 }); b.send({ t: 'din', x: x + 900, z, r: 48 }); await a.none('din'); await a.leave(); await b.leave();
  });
  it('shows a police helicopter until it has gone', async () => {
    const { a, b, x, z } = await pair(); a.send({ t: 'w', h: [x, 60, z, 1, x, 0, z] }); expect((await b.get('w', (m) => m.h)).h[0].slice(0, 3)).toEqual([a.id, x, 60]); a.send({ t: 'w', h: 0 }); expect((await b.get('w', (m) => m.h)).h[0]).toEqual([a.id]); await a.leave(); await b.leave();
  });
  it('empties a parking spot for everyone, also for those who join later', async () => {
    const { a, b } = await pair(); a.send({ t: 'slot', i: 41 }); expect(await b.get('slot')).toMatchObject({ i: 41, by: a.id }); await a.get('slot'); b.send({ t: 'slot', i: 41 }); expect(await b.get('slot')).toMatchObject({ i: 41, by: a.id }); await a.none('slot'); const d = new Player('Late' + n), w = await d.join(0, 0); const s = w.slots.find((q: any) => q[0] === 41); expect(s[1]).toBeGreaterThan(80); expect(s[1]).toBeLessThanOrEqual(90); b.send({ t: 'slot', i: 'x' }); b.send({ t: 'slot', i: -4 }); await a.none('slot'); for (const q of [a, b, d]) await q.leave();
  });
  it('asks for the full story when it has never heard of something, and throws away nonsense', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'); a.send({ t: 'w', e: [car(c, x, z).slice(0, 12)] }); await a.get('anew'); const bad = [[], null, 'x', ['c1'], [...car('<b>', x, z)], car(tag('cz'), x + 4000, z), (() => { const q: any = car(tag('cm'), x, z); q[12] = '<img>'; q[13] = 'red'; q[14] = '<i>'; q[5] = NaN; return q; })()]; a.send({ t: 'w', e: bad, x: [1, null], b: [[]], h: ['a'] }); const w = await b.get('w', (m) => m.n); expect(w.n).toHaveLength(1); expect(w.n[0].slice(12)).toEqual(['marlowe', '#888888', '', 0, a.id]); expect(JSON.stringify(w)).not.toMatch(/<|null/); expect(a.closed).toBe(''); await a.leave(); await b.leave();
  });
  it('gives the cars of a page that stopped responding to a neighbour', async () => {
    const { a, b, x, z, tag } = await pair(), c = tag('c'); a.send({ t: 'w', e: [car(c, x + 10, z)] }); await b.get('w', has(c)); const beat = setInterval(() => b.send({ t: 'w' }), 700); expect(await b.get('taken', () => true, 9000)).toMatchObject({ id: c, by: b.id }); clearInterval(beat); await a.leave(); await b.leave();
  }, 15000);
});
