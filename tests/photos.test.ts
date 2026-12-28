// @ts-nocheck: the project has no Node type definitions, and only this test needs them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Photos, jpeg } from '../server/photos.mjs';
import { startServer } from '../server/server.mjs';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), seg = (m: number, ...b: number[]) => [0xff, m, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], text = (s: string) => [...Buffer.from(s)];
/** The skeleton of a real JPEG: every part a decoder needs, plus where it was taken. */
const photo = (o: { w?: number; h?: number; fill?: number; n?: number; exif?: boolean; tail?: string } = {}) => { const { w = 640, h = 480, fill = 7, n = 400, exif = true, tail = '' } = o; return Buffer.from([0xff, 0xd8, ...seg(0xe0, ...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0), ...(exif ? seg(0xe1, ...text('Exif\0\0GPS 14.6N 121.0E')) : []), ...seg(0xfe, ...text('made at home')), ...seg(0xdb, 0, ...Array(64).fill(1)), ...seg(0xc0, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0), ...seg(0xc4, 0, ...Array(16).fill(0)), ...seg(0xda, 1, 1, 0, 0, 63, 0), ...Array(n).fill(fill), 0xff, 0x00, 0xff, 0xd0, 5, 5, 0xff, 0xd9, ...text(tail)]); };

describe('a photo that arrives', () => {
  it('keeps the picture and drops where and with what it was taken', () => { const b = jpeg(photo({ tail: '<script>' }))!; const s = b.toString('latin1'); expect(s).not.toMatch(/GPS|Exif|made at home|script/); expect([b[0], b[1], b.at(-2), b.at(-1)]).toEqual([0xff, 0xd8, 0xff, 0xd9]); expect(jpeg(b)!.equals(b)).toBe(true); expect(b.length).toBeGreaterThan(400); });
  it.each([['nothing', Buffer.alloc(0)], ['a web page', Buffer.from('<html><script>alert(1)</script></html>')], ['half a photo', photo().subarray(0, 300)], ['one without a size', Buffer.from([0xff, 0xd8, ...seg(0xda, 1, 1, 0, 0, 63, 0), 1, 2, 0xff, 0xd9])], ['a huge one', photo({ w: 9000, h: 9000 })], ['a dot', photo({ w: 2, h: 2 })], ['lengths that lie', Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0xff, 0xff, 1, 2, 3])]])('is refused when it is %s', (_n, b) => { expect(jpeg(b)).toBeNull(); });
});

describe('the photos of the city', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-photos-')); afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  it('are kept by what is on them, once', () => { const P = new Photos(path.join(dir, 'a')), a = P.keep('p1', photo(), []), b = P.keep('p2', photo({ exif: false }), []); expect(a.id).toMatch(/^[a-f0-9]{20}$/); expect(b.id).toBe(a.id); expect(fs.readdirSync(path.join(dir, 'a')).filter((f) => f.endsWith('.jpg'))).toEqual([a.id + '.jpg']); expect(P.keep('p1', photo({ fill: 9 }), []).id).not.toBe(a.id); });
  it('says why it cannot take one', () => { const P = new Photos(path.join(dir, 'b')); expect(P.keep('p1', Buffer.from('nope'), []).why).toMatch(/photo/i); expect(P.keep('p1', photo({ n: 200000 }), []).why).toMatch(/large/i); });
  it('stops at a sensible number for each player', () => { const P = new Photos(path.join(dir, 'c')), up: string[] = []; for (let i = 0; i < 24; i++) up.push(P.keep('p1', photo({ n: 100 + i }), up).id); expect(new Set(up).size).toBe(24); expect(P.keep('p1', photo({ n: 900 }), up).why).toMatch(/24/); expect(P.keep('p1', photo({ n: 100 }), up).id).toBe(up[0]); expect(P.keep('p1', photo({ n: 900 }), up.slice(1)).id).toBeTruthy(); });
  it('throws away what hangs nowhere any more, but not at once', () => { const P = new Photos(path.join(dir, 'd')), a = P.keep('p1', photo({ n: 101 }), []).id, b = P.keep('p1', photo({ n: 102 }), []).id; P.sweep([a]); expect([P.has(a), P.has(b)]).toEqual([true, true]); P.sweep([a], Date.now() + 2 * 3600e3); expect([P.has(a), P.has(b)]).toEqual([true, false]); expect(new Photos(path.join(dir, 'd')).has(a)).toBe(true); });
});

describe('hanging one up online', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')); let srv: any; beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: path.join(dir, 'site'), quiet: true }); }); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const join = async (name: string) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`), log: any[] = []; ws.onmessage = (e) => log.push(JSON.parse(e.data)); await new Promise((r) => { ws.onopen = r; }); const p = { ws, log, send: (m: object) => ws.send(JSON.stringify(m)), async get(t: string, ok = (_m: any) => true) { for (let i = 0; i < 250; i++) { const k = log.findIndex((m) => m.t === t && ok(m)); if (k >= 0) return log.splice(k, 1)[0]; await nap(8); } throw new Error(`no ${t}: ${log.map((m) => m.t)}`); } }; p.send({ t: 'hello', v: 1, name, token: name.toLowerCase() + '-secret-token-000', look: {}, homes: { loft: { wall: 0, accent: 0, open: 'all' } }, biz: {} }); await p.get('welcome'); return p; };
  const parts = (b: Buffer) => { const s = b.toString('base64'), l: string[] = []; for (let i = 0; i < s.length; i += 7000) l.push(s.slice(i, i + 7000)); return l; };
  it('takes it in pieces and serves it to anyone who knows its name', async () => {
    const a = await join('Asha'), b = photo({ n: 30000 }), l = parts(b); expect(l.length).toBeGreaterThan(3); for (let i = 0; i < l.length; i++) { a.send({ t: 'photo', i, of: l.length, d: l[i] }); const r = await a.get('photo'); if (i < l.length - 1) expect(r.i).toBe(i); else expect(r.id).toMatch(/^[a-f0-9]{20}$/), (a as any).id = r.id; }
    const r = await fetch(`http://127.0.0.1:${srv.port}/photo/${(a as any).id}.jpg`); expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('image/jpeg'); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('access-control-allow-origin')).toBe('*'); expect(Buffer.from(await r.arrayBuffer()).equals(jpeg(b)!)).toBe(true); a.ws.close();
  });
  it('gives away nothing else, not even what the city keeps next to the photos', async () => { const kept = path.join(dir, 'world.json'); for (let i = 0; i < 400 && !fs.existsSync(kept); i++) await nap(20); expect(fs.existsSync(kept)).toBe(true); for (const q of ['/photo/', '/photo/../world.json', '/photo/%2e%2e%2fworld.json', '/photo/0123456789abcdef0123.jpg', '/photo/list.json', '/photos/']) expect((await fetch(`http://127.0.0.1:${srv.port}${q}`)).status, q).toBe(404); }, 20000);
  it('refuses what is no photo, comes out of order or never ends', async () => { const b = await join('Bruno'); b.send({ t: 'photo', i: 0, of: 1, d: Buffer.from('<svg onload=x>').toString('base64') }); expect((await b.get('photo')).why).toMatch(/photo/i); b.send({ t: 'photo', i: 2, of: 3, d: 'AAAA' }); expect((await b.get('photo')).why).toBeTruthy(); b.send({ t: 'photo', i: 0, of: 5000, d: 'AAAA' }); expect((await b.get('photo')).why).toBeTruthy(); b.send({ t: 'photo', i: 0, of: 2, d: 5 }); expect((await b.get('photo')).why).toBeTruthy(); b.ws.close(); });
});
