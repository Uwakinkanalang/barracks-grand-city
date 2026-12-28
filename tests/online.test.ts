import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COURT, HOOPS, SPOTS, aim } from '../server/hoops.mjs';
import { startServer } from '../server/server.mjs';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')); let srv: any;
const LOOK = { gender: 1, skin: '#7f5338', hair: 3, hairColor: '#1b1512', outfit: 'street', accessory: 2 };
class Player {
  log: Msg[] = []; ws!: WebSocket; id = ''; closed = '';
  constructor(readonly name: string, readonly token = name.toLowerCase() + '-secret-token-000') {}
  async join(extra: object = {}) { this.log = []; this.closed = ''; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); this.ws.onclose = (e) => { this.closed = e.reason || 'closed'; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.token, look: LOOK, homes: {}, biz: {}, ...extra }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 8))) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || this.log.map((m) => m.t).join()})`); }
  async none(t: string, ms = 250) { await new Promise((r) => setTimeout(r, ms)); expect(this.log.filter((m) => m.t === t)).toEqual([]); }
  async leave() { this.ws.close(); while (!this.closed) await new Promise((r) => setTimeout(r, 5)); await new Promise((r) => setTimeout(r, 30)); }
}
const at = (x: number, z: number, inst = '') => [x, 0.15, z, 1.2, 3, 'move', 'fists', 0, 0, inst, 0, x, z];
const boot = async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); };
beforeAll(boot); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('online play', () => {
  it('lets players see each other arrive, move and leave', async () => {
    const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); const w = await b.join(); expect(w.people.find((p: any) => p.id === a.id)).toMatchObject({ name: 'Asha', on: true }); expect((await a.get('person', (m) => m.p.id === b.id)).p.on).toBe(true);
    b.send({ t: 'state', s: [...at(10, 20), ['wasp', '#e2b714', 0, 0, 0, 1, 12, 0, 1, 0, 0, 0.1]] }); const s = (await a.get('s')).s[0]; expect(s[0]).toBe(b.id); expect(s[1].slice(0, 3)).toEqual([10, 0.15, 20]); expect(s[1][13][0]).toBe('wasp'); await b.none('s', 120);
    a.send({ t: 'chat', text: '  hello\u0000 there  ' }); expect(await b.get('chat')).toMatchObject({ name: 'Asha', text: 'hello there' }); await b.leave(); expect((await a.get('person', (m) => m.p.id === b.id && !m.p.on)).p.name).toBe('Bruno'); await a.leave();
  });
  it('gives each person their own identity without revealing their secret', async () => {
    const a = new Player('Asha'), b = new Player('Bruno'); const w = await a.join(); expect(JSON.stringify(w)).not.toMatch(/secret|key/); await b.join(); const copy = new Player('Asha', 'someone-elses-token-1'); await expect(copy.join()).rejects.toThrow(/already uses that name/); const again = new Player('Asha'); await again.join(); expect(again.id).toBe(a.id); await new Promise((r) => setTimeout(r, 40)); expect(a.closed).toMatch(/another window/); await again.leave(); await b.leave();
  });
  it('shows how a home is furnished only to whoever is inside', async () => {
    const o = new Player('Owner'), v = new Player('Vee'), w = new Player('Walker'), loft = { wall: 2, accent: 3, open: 'all', plan: 'sofa1,-120,85,6' }; await o.join({ homes: { loft } }); const seen = await v.join(); await w.join(); expect(JSON.stringify(seen)).not.toContain('sofa1'); v.send({ t: 'visit', owner: o.id, home: 'loft' }); expect(await v.get('visit')).toMatchObject({ owner: o.id, home: 'loft', plan: 'sofa1,-120,85,6' });
    o.send({ t: 'me', homes: { loft: { ...loft, plan: 'sofa1,0,0,0;<b>;tv1' } } }); expect(await v.get('plan')).toEqual({ t: 'plan', owner: o.id, home: 'loft', plan: 'sofa1,0,0,0;tv1' }); expect(JSON.stringify(await v.get('person', (m) => m.p.id === o.id && m.p.on))).not.toContain('sofa1'); o.send({ t: 'me', homes: { loft: { ...loft, wall: 5, plan: 'sofa1,0,0,0;tv1' } } }); await v.none('plan', 80); await w.none('plan', 10);
    o.send({ t: 'me', homes: { loft: { wall: 5, accent: 3, open: 'all' } } }); expect(await v.get('plan')).toMatchObject({ plan: '' }); v.send({ t: 'left' }); await new Promise((r) => setTimeout(r, 30)); o.send({ t: 'me', homes: { loft } }); await v.none('plan', 80); await Promise.all([o.leave(), v.leave(), w.leave()]);
  });
  it('opens a home to visitors only as its owner chose', async () => {
    const o = new Player('Owner'), v = new Player('Vee'); await o.join({ homes: { loft: { wall: 2, accent: 3, open: 'ask' } } }); await v.join();
    v.send({ t: 'state', s: at(3300, 0, `home:loft:${o.id}`) }); expect((await o.get('s')).s[0][1][9]).toBe('hidden'); // walking in uninvited shows nobody anything
    v.send({ t: 'visit', owner: o.id, home: 'loft' }); const q = await o.get('ask'); expect(q).toMatchObject({ kind: 'visit', name: 'Vee', home: 'loft' }); await v.none('visit', 80); o.send({ t: 'answer', id: q.id, yes: true }); expect(await v.get('visit')).toMatchObject({ owner: o.id, home: 'loft' });
    v.send({ t: 'state', s: at(3300, 0, `home:loft:${o.id}`) }); expect((await o.get('s', (m) => m.s[0][1][9] !== 'hidden')).s[0][1][9]).toBe(`home:loft:${o.id}`); o.send({ t: 'me', homes: { loft: { wall: 2, accent: 3, open: 'none' } } }); await v.get('out'); v.send({ t: 'visit', owner: o.id, home: 'loft' }); expect((await v.get('note', (m) => /visitors/.test(m.text))).kind).toBe('warn');
    o.send({ t: 'me', homes: { loft: { wall: 2, accent: 3, open: 'all' } } }); await v.get('person', (m) => m.p.homes.loft?.open === 'all'); await o.leave(); v.send({ t: 'visit', owner: o.id, home: 'loft' }); await v.get('visit'); await v.leave(); // open homes can be visited while the owner is away
  });
  it('shows everyone in the room what the owner puts on TV, at the same moment', async () => {
    const o = new Player('Owner'), v = new Player('Vee'), w = new Player('Walker'); await o.join({ homes: { loft: { wall: 2, accent: 3, open: 'all' } } }); await v.join(); await w.join(); const show = { k: 'youtube', v: 'aqz-KE-bpKQ' }, ask = { t: 'tvs', home: 'loft', owner: o.id };
    v.send(ask); await v.none('tv', 80); v.send({ t: 'visit', owner: o.id, home: 'loft' }); await v.get('visit'); v.send(ask); expect(await v.get('tv')).toMatchObject({ home: 'loft', owner: o.id, show: null }); // nothing on yet
    o.send({ t: 'tv', home: 'loft', show: { ...show, evil: 1 }, pos: 40, paused: false }); const m = await v.get('tv'); expect(m).toEqual({ t: 'tv', home: 'loft', owner: o.id, show, pos: 40, paused: false, by: o.id }); await w.none('tv', 80); await o.none('tv', 10); // only people inside hear about it
    await new Promise((r) => setTimeout(r, 300)); v.send(ask); expect((await v.get('tv')).pos).toBeGreaterThan(40.25); o.send({ t: 'tv', home: 'loft', show, pos: 12.5, paused: true }); expect(await v.get('tv')).toMatchObject({ pos: 12.5, paused: true }); await new Promise((r) => setTimeout(r, 120)); v.send(ask); expect((await v.get('tv')).pos).toBe(12.5);
    o.send({ t: 'tv', home: 'loft', show: null }); expect((await v.get('tv')).show).toBeNull(); o.send({ t: 'tv', home: 'loft', show, pos: 5, paused: false }); await v.get('tv'); await o.leave(); expect((await v.get('tv')).show).toBeNull(); await v.leave(); await w.leave(); // the owner takes the remote along
  });
  it('tells the room that someone watches a film from their own device, until they stop or walk out', async () => {
    const o = new Player('Owner'), v = new Player('Vee'), show = { k: 'device', v: 'k3j2h1g0' }, on = { t: 'tv', home: 'loft', show, pos: 0, paused: false }; await o.join({ homes: { loft: { wall: 2, accent: 3, open: 'all' } } }); await v.join(); v.send({ t: 'visit', owner: o.id, home: 'loft' }); await v.get('visit');
    v.send({ ...on, owner: o.id }); expect(await o.get('tv')).toMatchObject({ show, by: v.id }); o.send({ ...on, paused: true }); await v.none('tv', 80); // nobody else can wind a film that only plays there
    v.send({ t: 'left' }); expect((await o.get('tv')).show).toBeNull(); o.send(on); o.send({ ...on, show: { k: 'youtube', v: 'aqz-KE-bpKQ' } }); o.send({ t: 'tvs', home: 'loft', owner: o.id }); expect((await o.get('tv')).show.k).toBe('youtube'); await o.leave(); await v.leave();
  });
  it('lets guests use the TV, and tells the owner and everyone else in the room', async () => {
    const o = new Player('Owner'), v = new Player('Vee'), u = new Player('Uma'), w = new Player('Walker'), show = { k: 'youtube', v: 'aqz-KE-bpKQ', list: 'RDaqz-KE-bpKQ' }, homes = { loft: { wall: 2, accent: 3, open: 'all' } }; await o.join({ homes }); for (const p of [v, u, w]) await p.join(); for (const p of [v, u]) { p.send({ t: 'visit', owner: o.id, home: 'loft' }); await p.get('visit'); }
    v.send({ t: 'tv', home: 'loft', owner: o.id, show, pos: 3, paused: false }); for (const p of [o, u]) expect(await p.get('tv')).toMatchObject({ home: 'loft', owner: o.id, show, pos: 3, by: v.id }); await v.none('tv', 60); await w.none('tv', 10);
    w.send({ t: 'tv', home: 'loft', owner: o.id, show: null }); await o.none('tv', 80); u.send({ t: 'tv', home: 'loft', owner: o.id, show: null }); expect((await o.get('tv')).show).toBeNull(); expect((await v.get('tv')).show).toBeNull(); // only people inside can reach the remote
    v.send({ t: 'left' }); v.send({ t: 'tv', home: 'loft', owner: o.id, show, pos: 0, paused: false }); await o.none('tv', 80); await o.leave(); u.send({ t: 'tv', home: 'loft', owner: o.id, show, pos: 0, paused: false }); u.send({ t: 'tvs', home: 'loft', owner: o.id }); expect((await u.get('tv', (m) => !!m.show)).by).toBe(u.id); // the door is open, the owner is out
    await o.join({ homes }); o.send({ t: 'tvs', home: 'loft', owner: o.id }); expect((await o.get('tv')).show).toEqual(show); await o.leave(); u.send({ t: 'tv', home: 'loft', owner: o.id, show, pos: 0, paused: false }); await u.leave(); await o.join({ homes }); o.send({ t: 'tvs', home: 'loft', owner: o.id }); expect((await o.get('tv')).show).toBeNull(); await o.leave(); await v.leave(); await w.leave(); // whoever leaves last turns it off
  });
  it('opens the fridge to guests, and the owner\'s own game hands things over', async () => {
    const o = new Player('Owner'), v = new Player('Vee'), w = new Player('Walker'), homes = { loft: { wall: 2, accent: 3, open: 'all', fridge: { eggs: 3 } } }, want = { t: 'pantry', id: 'a1', home: 'loft', owner: '', take: { eggs: 2, gold: 5 }, put: { milk: 1 }, all: false }; await o.join({ homes }); await v.join(); await w.join(); want.owner = o.id;
    v.send(want); expect(await v.get('served')).toMatchObject({ id: 'a1', took: {}, kept: {} }); await o.none('pantry', 40); v.send({ t: 'visit', owner: o.id, home: 'loft' }); await v.get('visit'); v.send(want); const q = await o.get('pantry'); expect(q).toMatchObject({ home: 'loft', take: { eggs: 2 }, put: { milk: 1 }, all: false }); expect(q.take.gold).toBeUndefined();
    w.send({ t: 'served', id: q.id, took: { eggs: 2 }, kept: {} }); await v.none('served', 60); o.send({ t: 'served', id: q.id, took: { eggs: 9, beef: 4 }, kept: { milk: 1 } }); expect(await v.get('served')).toEqual({ t: 'served', id: 'a1', took: { eggs: 2 }, kept: { milk: 1 } }); o.send({ t: 'served', id: q.id, took: { eggs: 2 }, kept: {} }); await v.none('served', 60); // answered once, and never with more than was asked for
    v.send({ ...want, id: 'a2' }); await o.get('pantry'); await o.leave(); expect(await v.get('served')).toMatchObject({ id: 'a2', took: {}, kept: {} }); v.send({ ...want, id: 'a3' }); expect((await v.get('served')).why).toMatch(/away/); await v.leave(); await w.leave();
  });
  it('lets nobody else pick when the owner says so, and passes on nothing but known players', async () => {
    const o = new Player('Owner'), v = new Player('Vee'); await o.join({ homes: { loft: { wall: 2, accent: 3, open: 'all', keep: true } } }); await v.join(); v.send({ t: 'visit', owner: o.id, home: 'loft' }); await v.get('visit'); const show = { k: 'youtube', v: 'aqz-KE-bpKQ' };
    v.send({ t: 'tv', home: 'loft', owner: o.id, show, pos: 0, paused: false }); await o.none('tv', 80); v.send({ t: 'pantry', id: 'b1', home: 'loft', owner: o.id, take: { eggs: 1 }, put: {} }); expect((await v.get('served')).why).toMatch(/themselves/); await o.none('pantry', 40); for (const bad of [{ k: 'file', v: 'https://192.168.0.1/a.mp4' }, { k: 'iframe', v: 'https://evil.example' }, 'x', { k: 'youtube', v: '"onload=' }]) o.send({ t: 'tv', home: 'loft', show: bad, pos: 0, paused: false }); o.send({ t: 'tv', home: 'palace', show, pos: 0 }); await v.none('tv', 120);
    o.send({ t: 'tv', home: 'loft', show, pos: 'soon', paused: 'no' }); expect(await v.get('tv')).toMatchObject({ pos: 0, paused: false }); o.send({ t: 'me', homes: {} }); await v.get('out'); v.send({ t: 'tvs', home: 'loft', owner: o.id }); await v.none('tv', 80); await o.leave(); await v.leave();
  });
  it('hires by offer, splits the pay, and holds the owner\'s share while they are away', async () => {
    const o = new Player('Boss'), w = new Player('Wren'), biz = { noodle: { level: 1, hiring: false, share: 0.6 } }; await o.join({ biz }); await w.join(); o.send({ t: 'offer', to: w.id, biz: 'noodle' }); const q = await w.get('ask'); expect(q).toMatchObject({ kind: 'job', biz: 'noodle', share: 0.6 }); w.send({ t: 'job', owner: o.id, biz: 'noodle' }); await w.get('note', (m) => /no longer work/.test(m.text)); await w.none('pay', 60);
    w.send({ t: 'answer', id: q.id, yes: true }); expect((await w.get('staff', (m) => m.list.length === 1)).list[0]).toMatchObject({ ownerName: 'Boss', share: 0.6 }); w.send({ t: 'job', owner: o.id, biz: 'noodle' }); const p1 = await w.get('pay'), p2 = await o.get('pay'); expect([p1.amount, p1.kind, p2.amount, p2.kind]).toEqual([48, 'wage', 32, 'staff']);
    w.send({ t: 'job', owner: o.id, biz: 'noodle' }); await w.none('pay', 200); // no faster than the work itself takes
    w.send({ t: 'got', id: p1.id }); o.send({ t: 'got', id: p2.id }); await new Promise((r) => setTimeout(r, 40)); await o.leave(); const k = srv.world.d.contracts[0]; for (let i = 0; i < 3; i++) { k.last = 0; w.send({ t: 'job', owner: o.id, biz: 'noodle' }); w.send({ t: 'got', id: (await w.get('pay')).id }); }
    await w.leave(); await srv.stop(); await boot(); await o.join({ biz }); const back = await o.get('pay'); expect(back).toMatchObject({ amount: 96, n: 3, kind: 'staff' }); expect((await o.get('staff')).list[0]).toMatchObject({ workerName: 'Wren', jobs: 4, earned: 192, made: 128 }); // survives a restart
    await o.leave(); await o.join({ biz }); expect((await o.get('pay')).id).toBe(back.id); o.send({ t: 'got', id: back.id }); await new Promise((r) => setTimeout(r, 40)); await o.leave(); await o.join({ biz }); await o.none('pay', 120); // sent again until confirmed, then never again
    await w.join(); o.send({ t: 'fire', biz: 'noodle', worker: w.id }); await w.get('note', (m) => /let you go/.test(m.text)); expect((await w.get('staff', (m) => !m.list.length)).list).toEqual([]); await o.leave(); await w.leave();
  });
  it('takes on anyone while a business is hiring, up to its limit', async () => {
    const o = new Player('Boss'), W = ['Uma', 'Vik', 'Xan'].map((n) => new Player(n)); await o.join({ biz: { club: { level: 1, hiring: true, share: 0.5 } } }); for (const w of W) await w.join(); await o.leave(); for (const w of W) { w.send({ t: 'apply', owner: o.id, biz: 'club' }); await w.get('note', (m) => /hired|no room/.test(m.text)); } expect(srv.world.d.contracts.filter((c: any) => c.biz === 'club').length).toBe(2); W[0].send({ t: 'quit', owner: o.id, biz: 'club' }); await W[0].get('staff', (m) => !m.list.length); for (const w of W) await w.leave();
  });
  it('shares one basketball between everyone on the court', async () => {
    const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); const start = await a.get('hoop'); expect(start.b).toHaveLength(2); await b.join(); const x = COURT.x + SPOTS[0][0], z = COURT.z; a.send({ t: 'state', s: at(x + 1, z) }); b.send({ t: 'state', s: at(x - 1, z) }); a.log = []; b.log = [];
    a.send({ t: 'hoop', k: 'take', i: 0 }); const got = await b.get('hoop'); expect(got.b[0].slice(0, 2)).toEqual([0, a.id]); b.send({ t: 'hoop', k: 'take', i: 0 }); await b.none('hoop', 120); a.log = [];
    const p = { x: SPOTS[0][0] + 1, y: 2.4, z: 0 }, v = aim(p, HOOPS[0]); a.send({ t: 'hoop', k: 'throw', i: 0, p: [p.x, p.y, p.z], v: [v.x, v.y, v.z] }); expect((await b.get('hoop')).b[0].slice(0, 2)).toEqual([0, '']); const hit = await b.get('hoop', (m) => m.e?.length > 0); expect(hit.e[0]).toMatchObject({ k: 'in', by: a.id, pts: 2 }); expect(hit.s).toEqual([[a.id, 2]]);
    a.send({ t: 'state', s: at(COURT.x + SPOTS[1][0], z) }); a.send({ t: 'hoop', k: 'take', i: 1 }); expect((await b.get('hoop')).b[0][1]).toBe(a.id); await a.leave(); expect((await b.get('hoop')).b[0].slice(0, 2)).toEqual([1, '']); // whoever leaves the city leaves the ball
    b.send({ t: 'state', s: at(COURT.x + SPOTS[1][0], z, 'gym') }); b.send({ t: 'hoop', k: 'take', i: 1 }); await b.none('hoop', 120); await b.leave();
  });
  it('ignores nonsense and never crashes', async () => {
    const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); await b.join({ look: { skin: 'javascript:1', hair: 1e9 }, homes: { palace: {}, loft: 'x' }, biz: { noodle: { level: 99, share: 5 }, freight: {} } });
    expect(await a.get('person', (m) => m.p.id === b.id)).toMatchObject({ p: { look: { skin: '#a9744f', hair: 11 }, homes: { loft: { open: 'ask' } }, biz: { noodle: { level: 3, share: 0.8 } } } });
    for (const m of ['x', '[]', 'null', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"state","s":[1]}', '{"t":"answer","id":"a1"}', '{"t":"visit"}', '{"t":"offer"}', '{"t":"job"}', '{"t":"hoop"}', '{"t":"hoop","k":"throw","i":0,"p":[1],"v":null}', '{"t":"hoop","k":"toString","i":1}', '{"t":"me","homes":5,"biz":[1]}', `{"t":"chat","text":${JSON.stringify('<b>' + 'y'.repeat(400))}}`]) b.ws.send(m); b.send({ t: 'state', s: [NaN, null, 'x', 1e99, -5, '<i>', {}, 2, 9, 'a b', 999, 0, 0, ['<x>', 'red', 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]] });
    const s = (await a.get('s')).s[0][1]; expect(s.slice(0, 5)).toEqual([0, 0, 0, 7, 0]); expect(s[13].slice(0, 3)).toEqual(['marlowe', '#888888', 1]); expect((await a.get('chat')).text.length).toBe(120); const bad = new Player('X'); await expect(bad.join()).rejects.toThrow(/at least 2 letters/); await a.leave(); await b.leave();
  });
  it('serves only the game, and only to its own pages', async () => {
    fs.writeFileSync(path.join(dir, 'index.html'), '<title>ok</title>'); fs.writeFileSync(path.join(os.tmpdir(), 'barracks-outside.txt'), 'private'); const u = `http://127.0.0.1:${srv.port}`; expect(await (await fetch(u + '/')).text()).toContain('ok'); for (const p of ['/..%2fbarracks-outside.txt', '/..%5cbarracks-outside.txt', '/%2e%2e/barracks-outside.txt', '/nope', '/%zz']) expect((await fetch(u + p)).status).toBeGreaterThanOrEqual(400); fs.rmSync(path.join(os.tmpdir(), 'barracks-outside.txt')); expect((await (await fetch(u + '/status')).json()).game).toBe('barracks');
    const http = await import('node:http'), code = await new Promise<number>((r) => { const q = http.request({ port: srv.port, host: '127.0.0.1', path: '/play', headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', origin: 'https://evil.example' } }); q.on('response', (s: any) => r(s.statusCode)); q.on('upgrade', () => r(101)); q.on('error', () => r(0)); q.end(); }); expect(code).toBe(403);
  });
});
