// @ts-nocheck: the project has no Node type definitions, and only this test needs them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';
import { isPublic } from '../server/tv.mjs';
import { ADS, advertAt } from '../src/game/adverts';
import { FOODS } from '../server/pantry.mjs';
import { WEAPONS } from '../src/game/combat';
import { MARKS } from '../src/ui/marks';
import { corners, face } from '../src/game/tv';
import { furnish, walkable } from './rooms';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), PLACES = ['store', 'gun', 'clothes', 'food', 'gym', 'kitchen', 'club', 'salon', 'pets'];

describe('a television on the wall of a shop', () => {
  let rooms: any, phys: any; beforeAll(async () => { ({ rooms, phys } = await furnish(PLACES as any)); }, 60000);
  const clear = (R: any, a: number[], b: number[]) => { for (let i = 1; i < 60; i++) { const k = i / 60, [x, y, z] = a.map((v, n) => v + (b[n] - v) * k); for (const s of R.solids) { const c = Math.cos(s.rot), n = Math.sin(s.rot), u = (x - s.x) * c - (z - s.z) * n, v = (x - s.x) * n + (z - s.z) * c; if (y < s.h && Math.abs(u) < s.w / 2 && Math.abs(v) < s.d / 2) return false; } } return true; };
  it.each(PLACES)('hangs above head height in the %s, inside the room, with nothing in front of it', (k) => { const R = rooms[k], t = R.tv, f = face(t); expect(t.w).toBeGreaterThanOrEqual(1.8); expect(t.w / t.h).toBeCloseTo(16 / 9, 1); expect(t.y).toBeGreaterThan(1.3); expect(t.y + t.h).toBeLessThan((R.height || 3.3) - 0.04); for (const c of corners(t)) { expect(R.fits(c[0], c[2])).toBe(true); expect(clear(R, c.map((v, i) => v + [f.x, 0, f.z][i] * 0.04), c.map((v, i) => v + [f.x, 0, f.z][i] * 0.5))).toBe(true); } });
  it.each(PLACES)('can be seen from where the remote is offered in the %s', (k) => { const R = rooms[k], s = R.spots.tv, f = face(R.tv), eye = [s.x, 1.65, s.z]; expect(R.fits(s.x, s.z)).toBe(true); expect(R.solids.every((q: any) => !(Math.abs(s.x - q.x) < q.w / 2 && Math.abs(s.z - q.z) < q.d / 2 && !q.rot))).toBe(true); expect((s.x - R.tv.x) * f.x + (s.z - R.tv.z) * f.z).toBeGreaterThan(1.2); for (const c of corners(R.tv)) expect(clear(R, eye, c.map((v, i) => v + [f.x, 0, f.z][i] * 0.04))).toBe(true); });
  it.each(PLACES)('leaves a key free for the remote in the %s, even with a friend standing by', (k) => { const R = rooms[k], s = R.spots.tv, far = (q: any, r: number) => expect(Math.hypot(q.x - s.x, q.z - s.z)).toBeGreaterThan(r); far(R.door, 1.6); if (R.counter && k !== 'kitchen' && k !== 'club') far(R.counter, k === 'gym' ? 1.7 : 2.1); for (const q of R.seats || []) far(q, 1.2); for (const [n, q] of Object.entries(R.spots)) if (n !== 'tv') far(q, 1.3); expect(walkable(phys, R).some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.15)).toBe(true); });
  it('shows a diner where they sit', () => { const R = rooms.food, f = face(R.tv); expect(R.seats.filter((s: any) => { const dx = R.tv.x - s.x, dz = R.tv.z - s.z, d = Math.hypot(dx, dz); return (dx * Math.sin(s.h) + dz * Math.cos(s.h)) / d > 0.5 && (-dx * f.x - dz * f.z) > 0; }).length).toBeGreaterThan(1); });
});

describe('what a shop shows when nobody has put anything on', () => {
  it.each(PLACES)('is a few adverts for the %s, short enough to read', (k) => { const l = ADS[k]; expect(l.length).toBeGreaterThanOrEqual(3); for (const a of l) { expect(a.big.length).toBeLessThanOrEqual(26); expect(a.small.length).toBeLessThanOrEqual(60); expect(MARKS[a.mark]).toBeTruthy(); } });
  it('gives the prices of the shop itself', () => { expect(ADS.store.some((a) => a.small.includes(String(FOODS.cola.price)))).toBe(true); expect(ADS.gun.some((a) => a.small.includes(String(WEAPONS.bat.price)))).toBe(true); });
  it('takes turns, the same for everyone', () => { const n = ADS.store.length, seen = Array.from({ length: n }, (_, i) => advertAt('store', i * 8000 + 100)); expect(new Set(seen).size).toBe(n); expect(advertAt('store', 7999)).toBe(advertAt('store', 0)); expect(advertAt('house' as any, 0)).toBeNull(); });
});

describe('sharing it', () => {
  it('works in places anyone can walk into', () => { for (const k of ['store', 'gym', 'biz:noodle', 'biz:club']) expect(isPublic(k), k).toBe(true); for (const k of ['', 'hq', 'home:loft:p1', 'tour:loft', 'store ', '__proto__', 'biz:', 'biz:a:b']) expect(isPublic(k), k).toBe(false); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')); let srv: any; beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true, idle: 150 }); }); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const join = async (name: string) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`), log: any[] = []; ws.onmessage = (e) => log.push(JSON.parse(e.data)); await new Promise((r) => { ws.onopen = r; }); const p = { ws, log, send: (m: object) => ws.send(JSON.stringify(m)), at: async (inst: string) => { p.send({ t: 'state', s: [3000, 0, 1, 0, 0, 'move', 'fists', 0, 0, inst, 0, 0, 0] }); await nap(60); }, async get(t: string) { for (let i = 0; i < 150; i++) { const k = log.findIndex((m) => m.t === t); if (k >= 0) return log.splice(k, 1)[0]; await nap(8); } throw new Error(`no ${t}: ${log.map((m) => m.t)}`); } }; p.send({ t: 'hello', v: 1, name, token: name.toLowerCase() + '-secret-token-000', look: {}, homes: {}, biz: {} }); p.id = (await p.get('welcome')).you; return p; };
  const show = { k: 'youtube', v: 'aqz-KE-bpKQ' };
  it('reaches everyone in the same shop and nobody else', async () => {
    const [a, b, c] = await Promise.all([join('Ada'), join('Ben'), join('Cai')]); await a.at('store'); await b.at('store'); await c.at('gym'); a.send({ t: 'tv', place: 'store', show, pos: 5, paused: false }); expect(await b.get('tv')).toMatchObject({ place: 'store', show, by: a.id }); await nap(60); expect(c.log.some((m) => m.t === 'tv')).toBe(false);
    b.send({ t: 'tv', place: 'store', show: { k: 'vimeo', v: '76979871' }, pos: 0 }); expect((await a.get('tv')).show.k).toBe('vimeo'); c.send({ t: 'tv', place: 'store', show, pos: 0 }); c.send({ t: 'tv', place: 'hq', show, pos: 0 }); a.send({ t: 'tv', place: 'store', show: { k: 'device', v: '0123456789abcdef' }, pos: 0 }); await nap(80); expect(b.log.some((m) => m.t === 'tv')).toBe(false); c.send({ t: 'tvs', place: 'store' }); expect((await c.get('tv')).show.k).toBe('vimeo');
    /* someone who walks in sees what is on; once the shop has been empty for a while the adverts are back */ await b.at(''); await b.at('store'); b.send({ t: 'tvs', place: 'store' }); expect((await b.get('tv')).show.k).toBe('vimeo'); await a.at(''); await b.at(''); await nap(220); b.send({ t: 'tvs', place: 'store' }); expect((await b.get('tv')).show).toBeNull(); for (const p of [a, b, c]) p.ws.close();
  });
  it('can be turned off by anyone there', async () => { const [a, b] = await Promise.all([join('Dee'), join('Eli')]); await a.at('biz:club'); await b.at('biz:club'); a.send({ t: 'tv', place: 'biz:club', show, pos: 0 }); await b.get('tv'); b.send({ t: 'tv', place: 'biz:club', show: null }); expect((await a.get('tv')).show).toBeNull(); a.ws.close(); b.ws.close(); });
});
