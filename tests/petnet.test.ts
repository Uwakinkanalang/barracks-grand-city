import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../server/server.mjs';

interface Msg { t: string; [k: string]: any }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-pets-')), nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), HOME = { wall: 0, accent: 0, open: 'all' }, CAT = { id: 'pcat01', kind: 'puspin', coat: 3, name: 'Muning', home: 'lodge' }, DOG = { id: 'pdog01', kind: 'husky', coat: 0, name: 'Choco', with: true }; let srv: any;
class Page {
  log: Msg[] = []; ws!: WebSocket; id = '';
  constructor(readonly name: string) {}
  async join(more: object = {}) { this.log = []; this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`); this.ws.onmessage = (e) => this.log.push(JSON.parse(e.data)); await new Promise((r) => { this.ws.onopen = r; }); this.send({ t: 'hello', v: 1, name: this.name, token: this.name.toLowerCase() + '-secret-token-000', look: {}, homes: {}, biz: {}, ...more }); const w = await this.get('welcome'); this.id = w.you; return w; }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async get(t: string, ok: (m: Msg) => boolean = () => true) { for (const end = Date.now() + 2500; Date.now() < end; await nap(6)) { const i = this.log.findIndex((m) => m.t === t && ok(m)); if (i >= 0) return this.log.splice(i, 1)[0]; } throw new Error(`${this.name} never got "${t}" (${this.log.map((m) => m.t).join()})`); }
}
const boot = async () => { srv = await startServer({ port: 0, host: '127.0.0.1', data: dir, dist: dir, quiet: true }); };
beforeAll(boot); afterAll(async () => { await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
describe('the city and pets', () => {
  it('shows everybody whose pet is whose, but only animals and homes that can be', async () => {
    const a = new Page('Ana'), b = new Page('Ben'); await b.join(); await a.join({ homes: { lodge: HOME }, pets: [CAT, DOG, { id: 'pbad01', kind: 'dragon', coat: 0, name: 'X' }] }); const p = (await b.get('person', (m) => m.p.id === a.id && m.p.on)).p; expect(p.pets).toEqual([CAT, DOG]);
    a.send({ t: 'me', look: {}, homes: { lodge: HOME }, biz: {}, pets: [{ ...CAT, with: true }, { ...DOG, home: 'spire' }] }); expect((await b.get('person', (m) => m.p.id === a.id && m.p.pets?.[0]?.with)).p.pets).toEqual([{ ...CAT, with: true }, { id: DOG.id, kind: 'husky', coat: 0, name: 'Choco' }]);
    a.send({ t: 'me', look: {}, homes: {}, biz: {} }); const q = (await b.get('person', (m) => m.p.id === a.id && !m.p.homes.lodge)).p; expect(q.pets.map((k: any) => k.home)).toEqual([undefined, undefined]);
    const c = new Page('Cam'), w = await c.join(); expect(w.people.find((k: any) => k.id === a.id).pets.length).toBe(2); expect(w.people.find((k: any) => k.id === b.id).pets).toBeUndefined();
  });
});
