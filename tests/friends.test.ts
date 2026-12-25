import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-phone-')); let srv: any; const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
class Phone {
  log: Msg[] = []; ws!: WebSocket; id = ''; closed = '';
  constructor(readonly name: string) {}
  async join() { this.log = []; this.closed = ''; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); const ws = this.ws; ws.onclose = () => { if (this.ws === ws) this.closed = 'closed'; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: {}, homes: {}, biz: {} }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true) { for (const end = Date.now() + 2500; Date.now() < end; await nap(6)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || this.log.map((m) => m.t).join()})`); }
  async none(t: string, ms = 150) { await nap(ms); expect(this.log.filter((m) => m.t === t)).toEqual([]); }
  async leave() { this.ws.close(); while (!this.closed) await nap(5); await nap(25); }
}
const boot = async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); };
beforeAll(boot); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('friends', () => {
  it('needs both people to agree, and remembers it', async () => {
    const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); a.send({ t: 'friend', to: b.id, on: true }); expect((await a.get('book', (m) => m.sent.length === 1)).sent).toEqual([b.id]); expect(await b.get('book', (m) => m.asked.length === 1)).toMatchObject({ asked: [a.id], friends: [] });
    await b.leave(); await srv.stop(); await boot(); await a.join(); await b.join(); expect(await b.get('book')).toMatchObject({ asked: [a.id] }); b.send({ t: 'friend', to: a.id, on: true }); expect(await b.get('book', (m) => m.friends.length === 1)).toMatchObject({ friends: [a.id], asked: [], sent: [] }); expect(await a.get('book', (m) => m.friends.length === 1)).toMatchObject({ friends: [b.id], sent: [] });
    a.send({ t: 'friend', to: b.id, on: false }); expect((await b.get('book', (m) => !m.friends.length)).friends).toEqual([]); await a.leave(); await b.leave();
  });
});
describe('messages', () => {
  it('reach only the person they are for, even if they were away', async () => {
    const a = new Phone('Ana'), b = new Phone('Ben'), c = new Phone('Cam'); await a.join(); await b.join(); const w = await c.join(); a.send({ t: 'dm', to: b.id, text: '  meet at the\u0000 pier ' }); expect(await b.get('dm')).toMatchObject({ with: a.id, m: { from: a.id, text: 'meet at the pier' } }); expect(await a.get('dm')).toMatchObject({ with: b.id, m: { from: a.id } }); await c.none('dm');
    await b.leave(); await nap(700); a.send({ t: 'dm', to: b.id, text: 'you there?' }); await a.get('dm'); await srv.stop(); await boot(); await a.join(); await b.join(); expect((await b.get('book')).unread).toEqual({ [a.id]: 2 }); b.send({ t: 'thread', with: a.id }); expect((await b.get('thread')).list.map((m: any) => m.text)).toEqual(['meet at the pier', 'you there?']); expect((await b.get('book', (m) => !Object.keys(m.unread).length)).last[a.id].text).toBe('you there?');
    const w2 = await c.join(); for (const seen of [w, w2]) expect(JSON.stringify(seen)).not.toMatch(/pier|unread|blocked|friends/); c.send({ t: 'thread', with: a.id }); expect((await c.get('thread')).list).toEqual([]); for (const p of [a, b, c]) await p.leave();
  });
  it('stop at a block, and so does everything else', async () => {
    const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); b.send({ t: 'friend', to: a.id, on: true }); a.send({ t: 'friend', to: b.id, on: true }); await b.get('book', (m) => m.friends.length === 1); b.send({ t: 'block', to: a.id, on: true }); expect(await b.get('book', (m) => m.blocked.length === 1)).toMatchObject({ blocked: [a.id], friends: [] }); b.log = []; a.log = [];
    a.send({ t: 'dm', to: b.id, text: 'hey' }); a.send({ t: 'friend', to: b.id, on: true }); a.send({ t: 'meet', to: b.id }); a.send({ t: 'wire', id: 'w-blocked', to: b.id, amount: 5 }); expect((await a.get('wired')).ok).toBe(false); await b.none('dm'); expect(b.log.filter((m) => ['ask', 'pay', 'book'].includes(m.t))).toEqual([]);
    b.send({ t: 'block', to: a.id, on: false }); await b.get('book', (m) => !m.blocked.length); await nap(700); a.send({ t: 'dm', to: b.id, text: 'sorry' }); expect((await b.get('dm')).m.text).toBe('sorry'); await a.leave(); await b.leave();
  });
  it('keep only the latest', async () => { const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); const key = Object.keys(srv.world.d.texts)[0]; srv.world.d.texts[key] = Array.from({ length: 60 }, (_, i) => ({ from: a.id, text: String(i), at: i })); a.send({ t: 'dm', to: b.id, text: 'last' }); await a.get('dm'); a.send({ t: 'thread', with: b.id }); const l = (await a.get('thread')).list; expect(l.length).toBeLessThanOrEqual(40); expect(l.at(-1).text).toBe('last'); await a.leave(); await b.leave(); });
});
describe('calling a friend over', () => {
  it('rings, and tells both once they answer', async () => { const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); a.send({ t: 'meet', to: b.id }); const q = await b.get('ask'); expect(q).toMatchObject({ kind: 'meet', name: 'Ana', from: a.id }); b.send({ t: 'answer', id: q.id, yes: true }); expect(await b.get('meet')).toMatchObject({ with: a.id }); await a.get('note', (m) => /on the way/.test(m.text)); a.send({ t: 'meet', to: b.id }); b.send({ t: 'answer', id: (await b.get('ask')).id, yes: false }); expect((await a.get('note', (m) => /can't|cannot|not/.test(m.text))).kind).toBe('warn'); await b.leave(); a.send({ t: 'meet', to: b.id }); await a.get('note', (m) => /away/.test(m.text)); await a.leave(); });
});
describe('sending money', () => {
  it('pays once, however often the request is repeated', async () => {
    const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); for (let i = 0; i < 3; i++) a.send({ t: 'wire', id: 'w-1', to: b.id, amount: 250 }); for (let i = 0; i < 3; i++) expect(await a.get('wired')).toMatchObject({ id: 'w-1', ok: true }); const p = await b.get('pay'); expect(p).toMatchObject({ amount: 250, kind: 'gift', why: 'Ana' }); await b.none('pay'); b.send({ t: 'got', id: p.id }); await nap(30);
    await b.leave(); a.send({ t: 'wire', id: 'w-2', to: b.id, amount: 40 }); await a.get('wired'); await srv.stop(); await boot(); await a.join(); a.send({ t: 'wire', id: 'w-2', to: b.id, amount: 40 }); expect((await a.get('wired')).ok).toBe(true); await b.join(); expect(await b.get('pay')).toMatchObject({ amount: 40, kind: 'gift' }); await b.none('pay'); await a.leave(); await b.leave();
  });
  it('refuses what makes no sense, and keeps a lid on very large sums', async () => {
    const a = new Phone('Ana'), b = new Phone('Ben'); await a.join(); await b.join(); b.log = []; const bad: [any, any][] = [[b.id, 0], [b.id, -5], [b.id, 1.5], [b.id, 1e9], [b.id, 'x'], [a.id, 5], ['p999', 5], ['constructor', 5]]; for (const [i, [to, amount]] of bad.entries()) { a.send({ t: 'wire', id: 'bad' + i, to, amount }); expect((await a.get('wired', (m) => m.id === 'bad' + i)).ok, `${to} ${amount}`).toBe(false); }
    let ok = 0; for (let i = 0; i < 8; i++) { a.send({ t: 'wire', id: 'big' + i, to: b.id, amount: 50000 }); if ((await a.get('wired', (m) => m.id === 'big' + i)).ok) ok++; } expect(ok).toBeGreaterThan(1); expect(ok).toBeLessThan(8); a.send({ t: 'wire', to: b.id, amount: 5 }); a.send({ t: 'wire', id: {}, to: b.id, amount: 5 }); await a.none('wired', 80); await a.leave(); await b.leave();
  });
});
describe('nonsense', () => { it('never takes the city down', async () => { const a = new Phone('Ana'); await a.join(); for (const t of ['friend', 'block', 'dm', 'thread', 'meet', 'wire']) for (const x of [undefined, null, 5, '__proto__', 'constructor', 'p1|p2', {}]) a.send({ t, to: x, with: x, on: true, text: x, id: x, amount: x }); await nap(60); const b = new Phone('Ben'); await b.join(); expect((await b.get('book')).friends).toEqual([]); expect(({} as any).unread).toBeUndefined(); await a.leave(); await b.leave(); }); });
describe('the city clock', () => { it('tells every player the time, so all see the same weather', async () => { const a = new Phone('Ana'), w = await a.join(); expect(Math.abs(w.now - Date.now())).toBeLessThan(2000); await a.leave(); }); });
