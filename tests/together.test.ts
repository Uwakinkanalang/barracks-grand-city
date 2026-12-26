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

describe('hitting another player', () => {
  it('lands on somebody within reach, and everyone near sees it', async () => {
    const [a, b, c] = await crowd('Asha', 'Bruno', 'Cora'); await a.at(0, 0); await b.at(0, 1.5); await c.at(8, 0); a.punch(b); expect(await b.get('hit')).toMatchObject({ from: a.id, to: b.id, d: 12, x: 0, z: 1, w: 'fists' }); expect(await c.get('hit')).toMatchObject({ to: b.id }); await a.none('hit'); await bye(a, b, c);
  });
  it('leaves someone who has only just arrived alone', async () => {
    /* a longer truce, so a busy computer cannot use it up before the first blow */ const own = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')), slow = await startServer({ port: 0, host: '127.0.0.1', data: own, dist: own, quiet: true, truce: 1200 }), a = await new Player('Asha').join(slow.port); await nap(700); const b = await new Player('Bruno').join(slow.port); await a.at(0, 0); await b.at(0, 1.5); a.punch(b); await b.none('hit', 60); await nap(1300); a.punch(b); await b.get('hit'); await bye(a, b); await slow.stop(); fs.rmSync(own, { recursive: true, force: true });
  });
  it('does not reach far, through walls of a building, or into a car', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 30); a.punch(b); await b.none('hit'); a.punch(b, { w: 'pistol' }); await b.get('hit'); a.punch(b, { w: 'pistol', to: 'nobody' }); a.punch(a);
    await b.at(0, 1, { inst: 'shop' }); a.punch(b); await b.none('hit'); await a.at(0, 0, { inst: 'shop' }); a.punch(b); await b.none('hit'); /* indoors is peaceful */ await a.at(0, 0); await b.at(0, 1, { car: 'pip' }); a.punch(b); await b.none('hit'); await bye(a, b);
  });
  it('never hurts more than a weapon can, however often it is asked', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 1.5); a.punch(b, { d: 9999, x: 50, z: 0, push: 900, lift: 900, stun: 900 }); const m = await b.get('hit'); expect(m.d).toBeLessThanOrEqual(45); expect(Math.hypot(m.x, m.z)).toBeCloseTo(1, 2); expect(m.push).toBeLessThanOrEqual(10); expect(m.lift).toBeLessThanOrEqual(10); expect(m.stun).toBeLessThanOrEqual(2);
    for (let i = 0; i < 20; i++) a.punch(b, { d: 45 }); await nap(120); const sum = b.log.filter((q) => q.t === 'hit').reduce((n, q) => n + q.d, 0); expect(sum).toBeGreaterThan(20); expect(sum).toBeLessThan(130); for (const bad of [{ w: 'nuke' }, { d: 'much' }, { d: -40 }]) { b.log = []; await nap(20); a.punch(b, bad); const h = await b.get('hit', undefined, 80).catch(() => null); expect(h?.d || 0).toBe(0); } await bye(a, b);
  });
  it('tells who knocked out whom, and leaves someone who just got up alone for a while', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 1.5); a.punch(b); await b.get('hit'); await b.at(0, 1.5, { hp: 0 }); expect((await a.get('note', (m) => /knocked out/.test(m.text))).text).toContain('Bruno'); a.punch(b); await b.none('hit', 60); await b.at(0, 1.5, { hp: 100 }); a.punch(b); await b.none('hit', 50); await nap(130); a.punch(b); await b.get('hit'); await bye(a, b);
  });
  it('respects people who keep out of fights, and people who blocked each other', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 1.5); b.send({ t: 'calm', on: true }); expect((await a.get('person', (m) => m.p.id === b.id && m.p.calm)).p.calm).toBe(true); a.punch(b); await b.none('hit'); b.punch(a); await a.none('hit'); b.send({ t: 'calm', on: false }); await nap(30); a.punch(b); await b.get('hit');
    b.send({ t: 'block', to: a.id, on: true }); await nap(30); a.punch(b); await b.none('hit'); b.punch(a); await a.none('hit'); b.send({ t: 'block', to: a.id, on: false }); await bye(a, b);
  });
});

describe('a hug, a kiss or a hand', () => {
  it('happens only if the other one wants it, and puts them face to face', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 2); a.send({ t: 'greet', to: b.id, kind: 'hug' }); const q = await b.get('ask'); expect(q).toMatchObject({ kind: 'hug', name: 'Asha' }); await a.none('greet', 60); b.send({ t: 'answer', id: q.id, yes: true }); const [m, n] = [await a.get('greet'), await b.get('greet')]; expect([m.with, n.with, m.kind, n.kind]).toEqual([b.id, a.id, 'hug', 'hug']);
    expect(m.wait).toBe(n.wait); expect(m.wait).toBeGreaterThan(0.4); expect(m.wait).toBeLessThan(2.3);
    const d = Math.hypot(m.x - n.x, m.z - n.z); expect(d).toBeGreaterThan(0.2); expect(d).toBeLessThan(0.7); expect(m.x + Math.sin(m.h) * d).toBeCloseTo(n.x, 2); expect(m.z + Math.cos(m.h) * d).toBeCloseTo(n.z, 2); expect(Math.abs(Math.abs(m.h - n.h) - Math.PI)).toBeLessThan(0.01);
    a.send({ t: 'greet', to: b.id, kind: 'kiss' }); const k = await b.get('ask'); b.send({ t: 'answer', id: k.id, yes: false }); expect((await a.get('note', (x) => /Bruno/.test(x.text) && x.kind === 'warn')).text).toBeTruthy(); await a.none('greet'); await bye(a, b);
  });
  it('needs both of them close, on foot, in the same place and still there at the answer', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 40); const go = () => a.send({ t: 'greet', to: b.id, kind: 'hug' }); go(); await b.none('ask'); await b.at(0, 2, { car: 'pip' }); go(); await b.none('ask'); await b.at(0, 2, { inst: 'gym' }); go(); await b.none('ask'); await b.at(0, 2); a.send({ t: 'greet', to: b.id, kind: 'slap' }); await b.none('ask'); go(); const q = await b.get('ask'); await b.at(0, 60); b.send({ t: 'answer', id: q.id, yes: true }); await b.none('greet'); await a.none('greet', 20); await bye(a, b);
  });
  it('keeps two people hand in hand until one lets go, walks off or leaves', async () => {
    const [a, b, c] = await crowd('Asha', 'Bruno', 'Cora'); const hold = async () => { await a.at(0, 0); await b.at(0, 1.5); await c.at(5, 0); a.send({ t: 'greet', to: b.id, kind: 'hands' }); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: true }); expect(await b.get('tie')).toMatchObject({ tie: `hand:${a.id}` }); expect(await a.get('tie')).toMatchObject({ led: b.id }); };
    await hold(); c.log = []; await b.at(0, 1.4); expect((await c.sees(b, (s) => !!s[15]))[15]).toBe(`hand:${a.id}`); a.send({ t: 'loose' }); expect((await b.get('tie')).tie).toBe(''); await a.get('tie', (m) => !m.led); c.log = []; await b.at(0, 1.3); expect((await c.sees(b, () => true))[15] || '').toBe('');
    await hold(); b.send({ t: 'loose' }); await a.get('tie', (m) => !m.led); await b.get('tie', (m) => !m.tie); await hold(); await a.at(0, 0, { inst: 'shop' }); await b.get('tie', (m) => !m.tie); await a.get('tie', (m) => !m.led); await hold(); await a.leave(); await b.get('tie', (m) => !m.tie); await bye(b, c);
  });
});

describe('riding along', () => {
  it('has seats for as many as fit', () => { expect(SEATS).toMatchObject({ marlowe: 3, vanta: 1, wasp: 1, jeepney: 11, tricycle: 2 }); });
  it('gives each passenger a seat of their own beside a driver who has stopped', async () => {
    const [a, b, c, d] = await crowd('Asha', 'Bruno', 'Cora', 'Dado'); await a.at(0, 0, { car: 'vanta' }); await b.at(2, 0); await c.at(-2, 0); await d.at(3, 3); b.send({ t: 'ride', of: a.id }); expect(await b.get('tie')).toMatchObject({ tie: `seat:${a.id}:1` }); expect((await a.get('note', (m) => /Bruno/.test(m.text))).text).toBeTruthy(); c.send({ t: 'ride', of: a.id }); expect((await c.get('note', (m) => m.kind === 'warn')).text).toMatch(/full/); await c.none('tie', 40);
    d.log = []; await b.at(0, 0); expect((await d.sees(b, (s) => !!s[15]))[15]).toBe(`seat:${a.id}:1`); b.send({ t: 'loose' }); await b.get('tie', (m) => !m.tie); await a.at(0, 0, { car: 'marlowe' }); b.send({ t: 'ride', of: a.id }); c.send({ t: 'ride', of: a.id }); d.send({ t: 'ride', of: a.id }); expect([(await b.get('tie')).tie, (await c.get('tie')).tie, (await d.get('tie')).tie].map((s) => s.split(':')[2]).sort()).toEqual(['1', '2', '3']); await bye(a, b, c, d);
  });
  it('lets nobody into a moving, distant or empty car, or a car of someone who blocked them', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await b.at(2, 0); const no = async () => { b.log = []; b.send({ t: 'ride', of: a.id }); await b.none('tie', 80); }; await a.at(0, 0); await no(); await a.at(0, 0, { car: 'pip', speed: 14 }); await no(); await a.at(60, 0, { car: 'pip' }); await no(); await a.at(0, 0, { car: 'pip' }); a.send({ t: 'block', to: b.id, on: true }); await nap(25); await no(); a.send({ t: 'block', to: b.id, on: false }); await nap(25); b.send({ t: 'ride', of: a.id }); await b.get('tie', (m) => !!m.tie); await bye(a, b);
  });
  it('lets passengers out when the driver gets out, leaves the city or asks them to go', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); const sit = async () => { await a.at(0, 0, { car: 'pip' }); await b.at(2, 0); b.send({ t: 'ride', of: a.id }); await b.get('tie', (m) => !!m.tie); }; await sit(); await a.at(1, 0); await b.get('tie', (m) => !m.tie); await sit(); a.send({ t: 'eject', who: b.id }); await b.get('tie', (m) => !m.tie); await sit(); a.punch(b); await b.none('hit'); await a.leave(); await b.get('tie', (m) => !m.tie); await b.leave();
  });
});
