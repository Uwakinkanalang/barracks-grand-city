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
    /* again a longer truce for a busy computer */ const own = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')), slow = await startServer({ port: 0, host: '127.0.0.1', data: own, dist: own, quiet: true, truce: 1200 }), a = await new Player('Asha').join(slow.port), b = await new Player('Bruno').join(slow.port); await a.at(0, 0); await b.at(0, 1.5); await nap(1300); a.punch(b); await b.get('hit'); await b.at(0, 1.5, { hp: 0 }); expect((await a.get('note', (m) => /knocked out/.test(m.text))).text).toContain('Bruno'); a.punch(b); await b.none('hit', 60); await b.at(0, 1.5, { hp: 100 }); a.punch(b); await b.none('hit', 50); await nap(1300); a.punch(b); await b.get('hit'); await bye(a, b); await slow.stop(); fs.rmSync(own, { recursive: true, force: true });
  });
  it('respects people who keep out of fights, and people who blocked each other', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 1.5); b.send({ t: 'calm', on: true }); expect((await a.get('person', (m) => m.p.id === b.id && m.p.calm)).p.calm).toBe(true); a.punch(b); await b.none('hit'); b.punch(a); await a.none('hit'); b.send({ t: 'calm', on: false }); await nap(30); a.punch(b); await b.get('hit');
    b.send({ t: 'block', to: a.id, on: true }); await nap(30); a.punch(b); await b.none('hit'); b.punch(a); await a.none('hit'); b.send({ t: 'block', to: a.id, on: false }); await bye(a, b);
  });
});

describe('a hug, a kiss or a hand', () => {
  it('ties both of them together, so that everyone sees who belongs to whom and it ends for both at once', async () => {
    const [a, b, c] = await crowd('Asha', 'Bruno', 'Cora'), agree = async (kind: string) => { a.send({ t: 'greet', to: b.id, kind }); const q = await b.get('ask'); b.send({ t: 'answer', id: q.id, yes: true }); }; await a.at(0, 0); await b.at(0, 2); await c.at(5, 0);
    await agree('kiss'); const [m, n] = [await a.get('greet'), await b.get('greet')]; expect([m.mx, m.mz, n.mx, n.mz]).toEqual([0, 1, 0, 1]); expect((await a.get('tie')).tie).toBe('kiss:' + b.id); expect((await b.get('tie')).tie).toBe('kiss:' + a.id); const seen = await c.get('s', (x) => x.s.some(([id, s]: any) => id === a.id && s[15] === 'kiss:' + b.id)); expect(seen).toBeTruthy();
    c.send({ t: 'greet', to: a.id, kind: 'hug' }); await a.none('ask'); /* not in the middle of a kiss */ b.send({ t: 'loose' }); expect((await a.get('tie')).tie).toBe(''); expect((await b.get('tie')).tie).toBe('');
    await agree('hug'); await a.get('tie', (x) => x.tie === 'hug:' + b.id); await a.at(0, 0, { hp: 0 }); expect((await b.get('tie', (x) => x.tie === '')).tie).toBe(''); await a.at(0, 0); await agree('hug'); await b.get('tie', (x) => x.tie === 'hug:' + a.id); await a.leave(); expect((await b.get('tie', (x) => x.tie === '')).tie).toBe(''); await bye(b, c);
  });
  it('lets people kiss on a couch, next to each other or with one bending over, and only after a yes', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'), S = { stance: 'lounge' }; await a.at(0, 0, S); await b.at(1.5, 0, S); a.send({ t: 'greet', to: b.id, kind: 'kiss' }); expect((await a.get('note', (x) => /next to/.test(x.text))).kind).toBe('warn'); await b.none('ask'); await b.at(0.75, 0, S); a.send({ t: 'greet', to: b.id, kind: 'hug' }); await b.none('ask');
    a.send({ t: 'greet', to: b.id, kind: 'kiss' }); let q = await b.get('ask'); b.send({ t: 'answer', id: q.id, yes: true }); expect(await a.get('greet')).toMatchObject({ kind: 'kiss', with: b.id, sit: 'both' }); expect(await b.get('greet')).toMatchObject({ with: a.id, sit: 'both' }); await a.get('tie', (x) => x.tie === 'kiss:' + b.id); a.send({ t: 'loose' }); await b.get('tie', (x) => x.tie === '');
    await b.at(1, 1); a.send({ t: 'greet', to: b.id, kind: 'kiss' }); q = await b.get('ask'); b.send({ t: 'answer', id: q.id, yes: true }); expect(await a.get('greet')).toMatchObject({ sit: 'me' }); expect(await b.get('greet')).toMatchObject({ sit: 'them' }); await bye(a, b);
  });
  it('happens only if the other one wants it, and puts them face to face', async () => {
    const [a, b] = await crowd('Asha', 'Bruno'); await a.at(0, 0); await b.at(0, 2); a.send({ t: 'greet', to: b.id, kind: 'hug' }); const q = await b.get('ask'); expect(q).toMatchObject({ kind: 'hug', name: 'Asha' }); await a.none('greet', 60); b.send({ t: 'answer', id: q.id, yes: true }); const [m, n] = [await a.get('greet'), await b.get('greet')]; expect([m.with, n.with, m.kind, n.kind]).toEqual([b.id, a.id, 'hug', 'hug']);
    expect(m.wait).toBe(n.wait); expect(m.wait).toBeGreaterThan(0.4); expect(m.wait).toBeLessThan(2.3);
    const d = Math.hypot(m.x - n.x, m.z - n.z); expect(d).toBeGreaterThan(0.2); expect(d).toBeLessThan(0.7); expect(m.x + Math.sin(m.h) * d).toBeCloseTo(n.x, 2); expect(m.z + Math.cos(m.h) * d).toBeCloseTo(n.z, 2); expect(Math.abs(Math.abs(m.h - n.h) - Math.PI)).toBeLessThan(0.01);
    a.send({ t: 'loose' }); await b.get('tie', (x) => x.tie === ''); a.send({ t: 'greet', to: b.id, kind: 'kiss' }); const k = await b.get('ask'); b.send({ t: 'answer', id: k.id, yes: false }); expect((await a.get('note', (x) => /Bruno/.test(x.text) && x.kind === 'warn')).text).toBeTruthy(); await a.none('greet'); await bye(a, b);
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

describe('sharing a bed', () => {
  const HQ = { inst: 'hq' }, IN = { inst: 'hq', stance: 'asleep' };
  /** Two people next to the same bed, the first one already in it. */
  const start = async (...names: string[]) => { const l = await crowd(...names); await Promise.all(l.map((p, i) => p.at(1601, i * 0.4, HQ))); l[0].send({ t: 'bed' }); expect((await l[0].get('tie')).tie).toBe('bed:0'); await l[0].at(1601, 0, IN); return l; };
  const share = async (a: Player, b: Player) => { b.send({ t: 'bed' }); const q = await a.get('ask'); expect(q).toMatchObject({ kind: 'bed', name: b.name }); a.send({ t: 'answer', id: q.id, yes: true }); expect((await a.get('tie')).tie).toBe('bed:1'); expect((await b.get('tie')).tie).toBe('bed:0'); await b.at(1601, 0.4, IN); };
  it('gives the first one the bed, and asks them before anyone lies down beside them', async () => {
    const [a, b, c] = await start('Asha', 'Bruno', 'Cora'); b.send({ t: 'bed' }); const q = await a.get('ask'); await b.none('tie', 60); a.send({ t: 'answer', id: q.id, yes: false }); expect((await b.get('note', (m) => m.kind === 'warn')).text).toContain('Asha'); await b.none('tie', 40);
    await share(a, b); c.log = []; await b.at(1601, 0.41, IN); expect((await c.sees(b, (s) => !!s[15]))[15]).toBe('bed:0'); /* two is all it takes */ c.send({ t: 'bed' }); expect((await c.get('note', (m) => m.kind === 'warn')).text).toMatch(/taken/); await c.get('bed'); await c.none('tie', 40); await bye(a, b, c);
  });
  it('is free again when someone gets up, walks away from it or leaves', async () => {
    const [a, b] = await start('Asha', 'Bruno'); await share(a, b); b.send({ t: 'loose' }); await b.get('tie', (m) => !m.tie); await share2(a, b); b.send({ t: 'state', s: [0, 0.15, 0, 0, 0, 'move', 'fists', 0, 0, '', 0, 0, 0, null, 100] }); await b.get('tie', (m) => !m.tie); await b.at(1601, 0.4, HQ); await share2(a, b); await a.leave(); await b.at(1601, 0.4, HQ); b.send({ t: 'loose' }); await b.get('tie', (m) => !m.tie); b.send({ t: 'bed' }); expect((await b.get('tie')).tie).toBe('bed:0'); await b.leave();
    async function share2(p: Player, q: Player) { q.send({ t: 'bed' }); p.send({ t: 'answer', id: (await p.get('ask')).id, yes: true }); expect((await q.get('tie')).tie).toBe('bed:0'); await q.at(1601, 0.4, IN); }
  });
  it('only exists in homes and the Barracks, and never next to someone who blocked them', async () => {
    const [a, b] = await start('Asha', 'Bruno'); for (const inst of ['', 'gym', 'biz:arcade', 'home:studio:nobody']) { await b.at(1601, 0.4, { inst }); b.send({ t: 'bed' }); } await a.none('ask'); await b.none('tie', 20); await b.at(1601, 0.4, HQ); a.send({ t: 'block', to: b.id, on: true }); await nap(25); b.send({ t: 'bed' }); await a.none('ask'); expect((await b.get('note', (m) => m.kind === 'warn')).text).toMatch(/taken/); a.send({ t: 'block', to: b.id, on: false }); await bye(a, b);
  });
  it('gives someone their place back after a short interruption without asking again', async () => { const [a, b] = await start('Asha', 'Bruno'); await b.at(1601, 0.4, IN); b.send({ t: 'bed', again: true }); expect((await b.get('tie')).tie).toBe('bed:0'); expect((await a.get('tie')).tie).toBe('bed:1'); await a.none('ask', 40); await bye(a, b); });
  it('lets a kiss in bed last until one of them stops, also out of a cuddle, and only after a yes', async () => {
    const [a, b] = await start('Asha', 'Bruno'), ask = (kind: string) => b.send({ t: 'greet', to: a.id, kind }), yes = async (kind: string, on = true) => { const q = await a.get('ask'); expect(q.kind).toBe(kind); await a.none('tie', 40); a.send({ t: 'answer', id: q.id, yes: on }); }; ask('smooch'); await a.none('ask'); /* not from beside the bed */ await share(a, b);
    ask('smooch'); await yes('smooch', false); await a.none('tie', 60); ask('smooch'); await yes('smooch'); expect((await a.get('tie')).tie).toBe(`bed:1:${b.id}:kiss`); expect((await b.get('tie')).tie).toBe(`bed:0:${a.id}:kiss`); ask('smooch'); ask('cuddle'); await a.none('ask'); await a.none('tie', 200); /* it goes on by itself */
    b.send({ t: 'apart' }); expect((await a.get('tie')).tie).toBe('bed:1'); expect((await b.get('tie')).tie).toBe('bed:0'); ask('cuddle'); await yes('cuddle'); await a.get('tie', (m) => m.tie === 'bed:1:' + b.id); ask('smooch'); await yes('smooch'); await a.get('tie', (m) => m.tie.endsWith(':kiss')); a.send({ t: 'loose' }); expect((await b.get('tie', (m) => !m.tie.includes(a.id))).tie).toBe('bed:0'); await bye(a, b);
  });
  it('lets two people cuddle if both want to, until one of them lets go or gets up', async () => {
    const [a, b, c] = await start('Asha', 'Bruno', 'Cora'); const up = () => b.send({ t: 'greet', to: a.id, kind: 'cuddle' }); up(); await a.none('ask'); /* not from beside the bed */ await share(a, b); const hold = async () => { up(); const q = await a.get('ask'); expect(q.kind).toBe('cuddle'); await a.none('tie', 40); a.send({ t: 'answer', id: q.id, yes: true }); expect((await a.get('tie')).tie).toBe('bed:1:' + b.id); expect((await b.get('tie')).tie).toBe('bed:0:' + a.id); };
    await hold(); a.send({ t: 'apart' }); expect((await a.get('tie')).tie).toBe('bed:1'); expect((await b.get('tie')).tie).toBe('bed:0'); await hold(); b.send({ t: 'loose' }); expect((await a.get('tie')).tie).toBe('bed:1'); expect((await b.get('tie')).tie).toBe(''); await b.at(1601, 0.4, HQ); b.send({ t: 'bed' }); a.send({ t: 'answer', id: (await a.get('ask')).id, yes: true }); await b.get('tie'); await b.at(1601, 0.4, IN); await hold(); await b.leave(); expect((await a.get('tie')).tie).toBe('bed:1'); await bye(a, c);
  });
});

describe('offering food', () => {
  const near = async () => { const l = await crowd('Asha', 'Bruno', 'Cora'); await l[0].at(0, 0); await l[1].at(0, 1.5); await l[2].at(6, 0); return l; };
  it('asks first, takes it from the giver, and only then hands it over', async () => {
    const [a, b, c] = await near(); a.send({ t: 'treat', to: b.id, k: 'adobo' }); const q = await b.get('ask'); expect(q).toMatchObject({ kind: 'treat', k: 'adobo', name: 'Asha' }); await a.none('treat', 40); b.send({ t: 'answer', id: q.id, yes: true }); const h = await a.get('treat'); expect(h).toMatchObject({ k: 'adobo', to: b.id }); await b.none('treat', 40);
    a.send({ t: 'handed', id: h.id, ok: true }); expect(await b.get('treat')).toMatchObject({ k: 'adobo', from: a.id }); expect(await c.get('passed')).toMatchObject({ from: a.id, to: b.id, k: 'adobo' }); expect(await a.get('passed')).toMatchObject({ k: 'adobo' }); /* once */ a.send({ t: 'handed', id: h.id, ok: true }); await b.none('treat', 60); await bye(a, b, c);
  });
  it('comes to nothing when they say no, are too far away, or the food is gone', async () => {
    const [a, b, c] = await near(); const offer = (o: object = {}) => a.send({ t: 'treat', to: b.id, k: 'apples', ...o }); offer(); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: false }); expect((await a.get('note', (m) => m.kind === 'warn')).text).toContain('Bruno'); await a.none('treat', 40); for (const bad of [{ k: 'gold' }, { k: 'constructor' }, { k: 7 }, { to: a.id }, { to: 'nobody' }]) offer(bad); await b.none('ask', 60);
    offer(); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: true }); const h = await a.get('treat'); a.send({ t: 'handed', id: h.id, ok: false }); expect((await b.get('note', (m) => m.kind === 'warn')).text).toContain('Asha'); await b.none('treat', 40); /* nobody else can answer for the giver */ offer(); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: true }); const k = await a.get('treat'); c.send({ t: 'handed', id: k.id, ok: true }); await b.none('treat', 40); a.send({ t: 'handed', id: k.id, ok: true }); await b.get('treat'); await b.at(0, 40); offer(); await b.none('ask', 40); await bye(a, b, c);
  });
  it('also reaches someone sitting at the table, and comes back if they leave before getting it', async () => { const [a, b, c] = await near(); await b.at(0, 1.5, { stance: 'lounge' }); a.send({ t: 'treat', to: b.id, k: 'cola' }); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: true }); const h = await a.get('treat'); await b.leave(); a.send({ t: 'handed', id: h.id, ok: true }); expect(await a.get('treat')).toMatchObject({ k: 'cola', back: true }); await bye(a, c); });
});
