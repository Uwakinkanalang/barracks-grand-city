import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer } from '../server/server.mjs';
import { newProfile, profile } from '../src/core/store';
import { HOTELS, ROOMMATES, checkIn, keyOf } from '../src/game/economy';
import { Hotel } from '../src/game/hotel';
import { Life } from '../src/game/life';
import { generateCity } from '../src/world/citymap';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-')); let srv: any;
const LOOK = { gender: 1, skin: '#7f5338', hair: 3, hairColor: '#1b1512', outfit: 'street', accessory: 2 }, STAY = { id: 'pahinga', no: 304, plus: false }, SHOW = { k: 'youtube', v: 'dQw4w9WgXcQ' };
class Player {
  log: Msg[] = []; ws!: WebSocket; id = ''; closed = '';
  constructor(readonly name: string) {}
  async join(extra: object = {}) { this.log = []; this.closed = ''; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); this.ws.onclose = (e) => { this.closed = e.reason || 'closed'; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: LOOK, homes: {}, biz: {}, ...extra }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true, ms = 2500) { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 8))) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; if (this.closed) break; } throw new Error(`${this.name} never got "${t}" (${this.closed || this.log.map((m) => m.t).join()})`); }
  async none(t: string, ms = 200) { await new Promise((r) => setTimeout(r, ms)); expect(this.log.filter((m) => m.t === t)).toEqual([]); }
  async leave() { this.ws.close(); while (!this.closed) await new Promise((r) => setTimeout(r, 5)); await new Promise((r) => setTimeout(r, 30)); }
}
const at = (inst: string, x = 3300) => ({ t: 'state', s: [x, 0, 0, 1.2, 0, 'move', 'fists', 0, 0, inst, 0, x, 0] }), nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); }); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
/** Someone with a room, and friends who were let in. */
const party = async (...names: string[]) => { const o = new Player('Host'), l = names.map((n) => new Player(n)); await o.join({ stay: STAY }); await o.get('keys'); for (const f of l) { await f.join(); await f.get('keys'); o.send({ t: 'room', k: 'invite', to: f.id }); const q = await f.get('ask'); expect(q).toMatchObject({ kind: 'room', hotel: 'pahinga', no: 304, name: 'Host' }); f.send({ t: 'answer', id: q.id, yes: true }); await f.get('keys', (m) => m.list.length === 1); } return [o, ...l]; }, done = async (l: Player[]) => { l[0].send({ t: 'me', stay: null }); await nap(30); await Promise.all(l.map((p) => p.leave())); };

describe('sharing a hotel room', () => {
  it('keeps out everyone who was not let in', async () => {
    const o = new Player('Host'), v = new Player('Vee'); await o.join({ stay: STAY }); await v.join(); const room = `stay:pahinga:${o.id}`; v.send(at(room)); expect((await o.get('s')).s[0][1][9]).toBe('hidden'); v.send({ t: 'room', k: 'in', owner: o.id }); v.send({ t: 'tv', home: 'pahinga', owner: o.id, show: SHOW, pos: 0 }); v.send({ t: 'tvs', home: 'pahinga', owner: o.id }); await o.none('tv'); await v.none('tv', 10); await done([o, v]);
  });
  it('has room for more than two: everyone the guest invites sees each other there', async () => {
    const l = await party('Asha', 'Bruno'), [o, a, b] = l, room = `stay:pahinga:${o.id}`; for (const f of [a, b]) f.send({ t: 'room', k: 'in', owner: o.id }); for (const f of l) f.send(at(room)); for (const f of l) for (const q of l) if (f !== q) await f.get('s', (m) => m.s.some(([id, s]: any) => id === q.id && s[9] === room)); expect((await o.get('keys', (m) => m.mates.length === 2)).mates.sort()).toEqual([a.id, b.id].sort()); await done(l);
  });
  it('lets a friend knock, and the one inside decides', async () => {
    const o = new Player('Host'), v = new Player('Vee'); await o.join({ stay: STAY }); const w = await v.join(); expect(w.people.find((p: any) => p.id === o.id).stay).toEqual({ id: 'pahinga', no: 304 });
    for (const yes of [false, true]) { v.send({ t: 'room', k: 'knock', hotel: 'pahinga', no: 304 }); const q = await o.get('ask'); expect(q).toMatchObject({ kind: 'knock', name: 'Vee', no: 304 }); o.send({ t: 'answer', id: q.id, yes }); if (yes) expect((await v.get('keys', (m) => m.list.length > 0)).list).toEqual([{ owner: o.id, id: 'pahinga', no: 304, plus: false }]); else expect((await v.get('note', (m) => /not/.test(m.text))).kind).toBe('warn'); }
    v.send({ t: 'room', k: 'knock', hotel: 'pahinga', no: 305 }); expect((await v.get('note', (m) => /nobody/i.test(m.text))).kind).toBe('warn'); await done([o, v]);
  });
  it('takes the key cards back when the room is given up, changed, or its guest wants to be alone', async () => {
    const l = await party('Asha', 'Bruno'), [o, a, b] = l, room = `stay:pahinga:${o.id}`; a.send({ t: 'room', k: 'in', owner: o.id }); a.send(at(room)); await o.get('s', (m) => m.s[0][1][9] === room); o.send({ t: 'room', k: 'drop', who: a.id }); const k = await a.get('keys', (m) => !m.list.length); expect(k.why).toContain('Host'); a.send(at(room, 3301)); await o.get('s', (m) => m.s[0][1][9] === 'hidden'); await b.none('keys', 60);
    o.send({ t: 'me', stay: { ...STAY, plus: true, no: 304 } }); await b.none('keys', 60); o.send({ t: 'me', stay: null }); expect((await b.get('keys', (m) => !m.list.length)).why).toBeTruthy(); o.send({ t: 'room', k: 'invite', to: b.id }); await b.none('ask'); await done(l);
  });
  it('keeps the key cards through a short interruption', async () => { const l = await party('Asha'), [o, a] = l; await o.leave(); a.log = []; await a.none('keys', 60); for (const extra of [{}, { stay: STAY }]) { await o.join(extra); expect((await o.get('keys')).mates).toEqual([a.id]); if (!('stay' in extra)) await o.leave(); } await a.leave(); await a.join(); expect((await a.get('keys')).list.length).toBe(1); await done(l); });
  it('shows everyone in the room the same television', async () => {
    const l = await party('Asha'), [o, a] = l, room = { home: 'pahinga', owner: o.id }; a.send({ t: 'room', k: 'in', owner: o.id }); o.send({ t: 'tv', home: 'pahinga', show: SHOW, pos: 5 }); expect(await a.get('tv')).toMatchObject({ ...room, show: SHOW }); a.send({ t: 'tv', ...room, show: null }); expect((await o.get('tv')).show).toBeNull(); a.send({ t: 'tv', ...room, show: SHOW, pos: 0 }); await o.get('tv'); a.send({ t: 'left' }); await nap(30); o.send({ t: 'tv', home: 'pahinga', show: null }); await a.none('tv', 80); o.send({ t: 'tv', home: 'pahinga', show: SHOW, pos: 0 }); await nap(30); o.send({ t: 'me', stay: null }); expect((await o.get('tv')).show, 'the next guest finds it switched off').toBeNull(); await done(l);
  });
  it('has a limit, ignores nonsense, and does not mix up homes with hotels', async () => {
    const names = Array.from({ length: ROOMMATES }, (_, i) => 'Mate' + i), l = await party(...names), [o, a] = l, x = new Player('Extra'); await x.join(); o.send({ t: 'room', k: 'invite', to: x.id }); expect((await o.get('note', (m) => /full/i.test(m.text))).kind).toBe('warn'); await x.none('ask', 60); expect(ROOMMATES).toBeGreaterThanOrEqual(3);
    a.send({ t: 'room', k: 'in', owner: o.id }); a.send(at(`stay:pahinga:${o.id}`)); await o.get('s', (m) => m.s[0][1][9].startsWith('stay')); o.send({ t: 'me', homes: { loft: { wall: 1, accent: 1, open: 'none' } } }); await a.none('out', 80); a.send({ t: 'pantry', id: 'f1', home: 'pahinga', owner: o.id, take: { egg: 1 }, put: {} }); await o.none('pantry', 80);
    for (const m of [{ k: 'invite' }, { k: 'invite', to: '__proto__' }, { k: 'drop', who: 5 }, { k: 'in' }, { k: 'knock', hotel: 'constructor', no: 'x' }, {}]) x.send({ t: 'room', ...m }); x.send({ t: 'me', stay: { id: 'nowhere', no: 304 } }); x.send({ t: 'me', stay: 7 }); x.send({ t: 'chat', text: 'still here' }); await o.get('chat'); await done([...l, x]);
  }, 15000);
});

const city = generateCity(), hotel = HOTELS[2], door = city.pois.find((p) => p.id === hotel.id)!;
/** A hotel with the player at a named spot, online with one friend who has a room there. */
function make(inst: string, spot: string, keys: any[] = [], people: any[] = []) {
  const spots: any = {}; for (const k of ['lift', 'stairs', 'staff', 'vend', 'basin', 'phone', 'bed', ...Array.from({ length: 8 }, (_, i) => 'd' + (i + 1))]) spots[k] = { x: Object.keys(spots).length * 20 + 40, z: 0, h: 0 }; const here = spot === 'desk' ? { x: 1000, z: 0 } : spot === 'door' ? { x: 0, z: 0 } : spots[spot], said: any = {};
  const R: any = { door: { x: 0, z: 0 }, counter: { x: 1000, z: 0 }, spots, slides: [], write: vi.fn(), seats: [] }, tasks: any = { now: null, start: vi.fn((d: any) => { tasks.now = d; }), cancel: vi.fn(() => { tasks.now = null; }) };
  const g: any = { hour: 20, city, wanted: { stars: 0 }, npcs: [], vehicles: [], rooms: new Proxy({}, { get: () => R }), player: { ...here, y: 0, inst, interior: 'lobby', rig: {}, alive: true, place: vi.fn() }, net: { on: true, me: 'p1', send: vi.fn(), remotes: new Map(), keys, mates: [], others: people, people: new Map(people.map((p) => [p.id, p])), nameOf: (id: string) => people.find((p) => p.id === id)?.name || 'Someone' }, cam: { snap: vi.fn() }, audio: new Proxy({}, { get: () => vi.fn() }), hud: { banner: vi.fn(), toast: vi.fn(), say: vi.fn() }, menus: { panel: vi.fn(), close: vi.fn() }, enterRoom: vi.fn((_k: string, _q: unknown, i: string, then?: () => void) => { g.player.inst = i; then?.(); }), leaveRoom: vi.fn(), after: vi.fn((_s: number, f: () => void) => f()), fade: vi.fn(), tasks };
  const H = (g.hotel = new Hotel(g)), near = (x: number, z: number, r: number) => Math.hypot(g.player.x - x, g.player.z - z) < r; return { g, H, said, look: () => { for (const k of Object.keys(said)) delete said[k]; H.inside(R, ((k: string, text: string, act: () => void) => { said[k] ??= { text, act }; }) as any, near); return said.interact; }, rows: () => g.menus.panel.mock.calls.at(-1)[0].rows() as any[] };
}
const KAI = { id: 'p7', name: 'Kai', on: true, homes: {}, biz: {}, stay: { id: hotel.id, no: 304 } }, KEY = { owner: 'p7', id: hotel.id, no: 304, plus: false };
beforeEach(() => profile.setState({ ...newProfile(), cash: 5000, day: 3, hour: 20 }, true));
describe('visiting a friend in their hotel room', () => {
  it('starts at the reception, where they are called', () => { const s = make('lobby:' + hotel.id, 'desk', [], [KAI]); s.look().act(); s.rows().find((r) => /visit kai/i.test(r.label)).act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'knock', hotel: hotel.id, no: 304 }); });
  it('goes up in the lift and through the right door with the key card', () => {
    const s = make('lobby:' + hotel.id, 'lift', [KEY], [KAI]); expect(s.look().text).toContain('floor 3'); s.said.interact.act(); s.g.tasks.now.done(1); expect(s.g.enterRoom.mock.calls[0].slice(0, 3)).toEqual(['hall', door, `hall:${hotel.id}:3`]);
    const h = make(`hall:${hotel.id}:3`, 'd4', [KEY], [KAI]); expect(h.look().text).toMatch(/open room 304/i); h.said.interact.act(); expect(h.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'in', owner: 'p7' }); expect(h.g.enterRoom.mock.calls[0].slice(0, 3)).toEqual([hotel.room, door, `stay:${hotel.id}:p7`]); expect(h.g.hud.banner.mock.calls[0].join(' ')).toContain('Kai');
  });
  it('asks which floor when there are two rooms to go to', () => { const no = checkIn(hotel.id, 20, 24, true); const s = make('lobby:' + hotel.id, 'lift', [KEY], [KAI]); s.look().act(); const rows = s.rows(); expect(rows.map((r) => r.label).sort()).toEqual([`Floor ${Math.floor(no / 100)}`, 'Floor 3'].sort()); rows.find((r) => r.label === 'Floor 3').act(); s.g.tasks.now.done(1); expect(s.g.enterRoom.mock.calls[0][2]).toBe(`hall:${hotel.id}:3`); });
  it('knocks on a door where someone is, and hears nothing at the others', () => { const s = make(`hall:${hotel.id}:3`, 'd4', [], [KAI]); expect(s.look().text).toMatch(/knock/i); s.said.interact.act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'knock', hotel: hotel.id, no: 304 }); const e = make(`hall:${hotel.id}:3`, 'd5', [], [KAI]); e.look().act(); expect(e.g.net.send).not.toHaveBeenCalled(); expect(e.g.hud.toast).toHaveBeenCalled(); });
  it('leads back to the right floor, and can order food but not check out', () => { const s = make(`stay:${hotel.id}:p7`, 'door', [KEY], [KAI]); s.look().act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'left' }); expect(s.g.enterRoom.mock.calls[0][2]).toBe(`hall:${hotel.id}:3`); const p = make(`stay:${hotel.id}:p7`, 'phone', [KEY], [KAI]); p.look().act(); const rows = p.rows(); expect(rows.some((r) => /tapsilog/i.test(r.label))).toBe(true); expect(rows.some((r) => /check out|more hours|invite/i.test(r.label))).toBe(false); });
  it('ends in the lobby when the key card is taken back, and not because their own time is up', () => { const s = make(`stay:${hotel.id}:p7`, 'bed', [KEY], [KAI]); for (let i = 0; i < 300; i++) s.H.update(0.5); expect(s.g.enterRoom).not.toHaveBeenCalled(); s.H.heard({ list: [], mates: [], why: 'Kai checked out.' }); expect(s.g.enterRoom.mock.calls[0][2]).toBe('lobby:' + hotel.id); expect(s.g.hud.say.mock.calls.flat().join(' ')).toContain('Kai checked out.'); expect(s.g.net.keys).toEqual([]); });
  it('says where to go when the key card arrives', () => { const s = make('', 'desk', [], [KAI]); s.g.player.interior = null; s.g.waypoint = null; s.H.heard({ list: [KEY], mates: [] }); const t = s.g.hud.toast.mock.calls.flat().join(' '); expect(t).toContain('304'); expect(t).toContain(hotel.name); });
});
describe('having friends over in a hotel room', () => {
  const lee = { id: 'p8', name: 'Lee', on: true, homes: {}, biz: {} };
  it('is offered at the desk, on the telephone and in the list of players, with a way to take the key card back', () => {
    const no = checkIn(hotel.id, 20, 24, false); for (const [inst, spot] of [['lobby:' + hotel.id, 'desk'], [`stay:${hotel.id}:me`, 'phone']]) { const s = make(inst, spot, [], [KAI, lee]); s.look().act(); s.rows().find((r) => /who can come in/i.test(r.label)).act(); s.rows().find((r) => /lee/i.test(r.label)).act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'invite', to: 'p8' }); s.g.net.mates = ['p8']; s.rows().find((r) => /lee/i.test(r.label)).act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'drop', who: 'p8' }); }
    const s = make('', 'desk', [], [lee]), L: any = Object.create(Life.prototype); L.g = Object.assign(s.g, { lifts: { with: () => [] }, net: Object.assign(s.g.net, { staff: [], team: () => [] }) }); const row = L.person('p8').rows().find((r: any) => /room/i.test(r.label)); expect(row.label).toContain(String(no)); row.act(); expect(s.g.net.send).toHaveBeenCalledWith({ t: 'room', k: 'invite', to: 'p8' }); expect(L.asking({ kind: 'room', name: 'Kai', hotel: hotel.id, no: 304 })).toMatch(/Kai.*304.*/); expect(L.asking({ kind: 'knock', name: 'Kai', hotel: hotel.id, no: 304 })).toMatch(/Kai.*304/);
  });
  it('tells the city about the room for as long as there is one, also while being asked to pay for more', () => { const s = make(`stay:${hotel.id}:me`, 'bed'); expect(s.H.card).toBeNull(); const no = checkIn(hotel.id, 20, 3, false); expect(s.H.card).toEqual({ id: hotel.id, no, plus: false }); s.g.hour = 23.5; profile.setState({ hour: 23.5 }); expect(s.H.card).toEqual({ id: hotel.id, no, plus: false }); s.g.player.inst = 'lobby:' + hotel.id; expect(s.H.card).toBeNull(); });
  it('gives nobody the number of a room someone else has', () => { for (let i = 0; i < 60; i++) { profile.setState({ cash: 5000 }); const taken = new Set(Array.from({ length: 8 }, (_, k) => hotel.floors * 100 + k + 1).slice(1)); expect(checkIn(hotel.id, 20, 3, true, taken)).toBe(hotel.floors * 100 + 1); } expect(keyOf(hotel.id, 20)!.no).toBe(hotel.floors * 100 + 1); });
});
