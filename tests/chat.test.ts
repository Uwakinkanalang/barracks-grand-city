import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';
import { spoken, stamp } from '../src/net/chat';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-chat-')), nap = (ms: number) => new Promise((r) => setTimeout(r, ms)); let srv: any;
const boot = async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); }; beforeAll(boot); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
class Player {
  log: Msg[] = []; ws!: WebSocket; id = ''; shut = false; constructor(readonly name: string) {}
  async join() { this.log = []; this.shut = false; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); this.ws.onclose = () => { this.shut = true; }; await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: { gender: 1, skin: '#7f5338', hair: 3, hairColor: '#1b1512', outfit: 'street', accessory: 2 }, homes: {}, biz: {} }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string) { for (const end = Date.now() + 2500; Date.now() < end; await nap(8)) { const i = this.log.findIndex((m) => m.t === t); if (i >= 0) return this.log.splice(i, 1)[0]; } throw new Error(`${this.name} never got "${t}"`); }
  async leave() { this.ws.close(); while (!this.shut) await nap(5); await nap(30); }
}
describe('what was said before', () => {
  it('is there for someone who joins later, with who said it and when, even after the city restarted', async () => {
    const a = new Player('Asha'), t0 = Date.now(); expect((await a.join()).room).toEqual([]); a.send({ t: 'chat', text: 'first' }); const live = await a.get('chat'); expect(live.at).toBeGreaterThanOrEqual(t0); await nap(720); a.send({ t: 'chat', text: 'second' }); await a.get('chat');
    const b = new Player('Bruno'), w = await b.join(); expect(w.room).toEqual([{ from: a.id, name: 'Asha', text: 'first', at: live.at }, expect.objectContaining({ text: 'second' })]); await a.leave(); await b.leave(); await srv.stop(); await boot(); const c = new Player('Cora'); expect((await c.join()).room.map((m: any) => m.text)).toEqual(['first', 'second']); await c.leave();
  });
  it('leaves out people the player has blocked, and keeps the last hundred messages', async () => {
    const a = new Player('Asha'), b = new Player('Bruno'); await a.join(); await b.join(); b.send({ t: 'block', to: a.id, on: true }); await nap(40); await b.leave(); expect((await b.join()).room).toEqual([]); b.send({ t: 'block', to: a.id, on: false }); await a.leave(); await b.leave(); await srv.stop();
    const f = path.join(dir, 'world.json'), d = JSON.parse(fs.readFileSync(f, 'utf8')); d.room = Array.from({ length: 100 }, (_, i) => ({ from: a.id, name: 'Asha', text: 'n' + i, at: i })); fs.writeFileSync(f, JSON.stringify(d)); await boot(); await a.join(); a.send({ t: 'chat', text: 'newest' }); await a.get('chat'); await a.leave(); const l = (await a.join()).room; expect(l).toHaveLength(100); expect(l[0].text).toBe('n1'); expect(l[99].text).toBe('newest'); await a.leave();
  });
});
describe('the list in the game', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
  it('says when something was said, with the day once that is not today', () => { const now = at(27, 14, 30); expect(stamp(at(27, 9, 5), now)).toBe('09:05'); expect(stamp(at(26, 23, 59), now)).toBe('Yesterday 23:59'); expect(stamp(at(24, 8), now)).toBe('24 Dec 08:00'); expect(stamp(at(27, 14, 31), now), 'a clock that runs ahead').toBe('14:31'); });
  it('hides someone who is blocked while playing', () => { const room = [{ from: 'a', name: 'Asha', text: 'x', at: 1 }, { from: 'b', name: 'Bruno', text: 'y', at: 2 }]; expect(spoken(room, ['a'])).toEqual([room[1]]); expect(spoken(room, [])).toHaveLength(2); });
});
