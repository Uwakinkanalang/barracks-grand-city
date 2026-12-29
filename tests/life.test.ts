import { beforeEach, describe, expect, it } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { HOMES, WORK, doorOf } from '../src/game/economy';
import { Tasks, ZONE } from '../src/game/tasks';
import { address } from '../src/net/net';
import { generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';

beforeEach(() => profile.setState(newProfile(), true));
describe('places to live and work', () => {
  const city = generateCity(), nav = new Nav(city);
  it('has a door you can stand at for every home, business, the gym and the freight yard', () => { for (const id of [...HOMES.map((h) => doorOf(h.id)), ...Object.keys(WORK), 'gym']) { const q = city.pois.find((p) => p.id === id); expect(q, id).toBeTruthy(); expect(nav.inside(q!.x, q!.z, 0.3), id).toBe(false); } });
  it('keeps doors far enough apart that two never answer at once', () => { const P = city.pois.filter((p) => ['home', 'gym', 'work', 'property'].includes(p.type)); for (const a of P) for (const b of city.pois) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), a.id + ' and ' + b.id).toBeGreaterThan(5); });
});
describe('timed actions', () => {
  const make = () => { const g: any = { mode: 'play', player: { alive: true, pin: null, vehicle: null }, interact: { prompts: [] }, audio: { ui() {} }, cam: {}, input: { moveX: 0, moveY: 0, hit: () => false } }; return { g, t: new Tasks(g) }; }, pin = { x: 0, z: 0, h: 0, stance: 'work' as const };
  it('finishes a waiting task by itself and lets the player go', () => { const { g, t } = make(); let form = -1; t.start({ label: 'x', secs: 1, pin, done: (f) => { form = f; } }); expect(g.player.pin).toBeTruthy(); for (let i = 0; i < 70; i++) t.update(1 / 60); expect(form).toBe(1); expect(g.player.pin).toBe(null); });
  it('rewards good timing and forgives bad timing', () => { const play = (off: number) => { const { t } = make(); let form = -1; t.start({ label: 'x', taps: 3, pin, done: (f) => { form = f; } }); for (let i = 0; i < 4000 && t.now; i++) { t.update(1 / 240); const d = t.now; if (d && d.t > 0.3 && d.flash < 0.2 && Math.abs(Math.abs(d.at - d.zone) - off) < 0.02) t.tap(); } return form; }; expect(play(0)).toBeGreaterThan(0.9); expect(play(ZONE + 0.05)).toBe(0); });
  it('is cancelled by walking away, without a reward', () => { const { g, t } = make(); let done = 0, quit = 0; t.start({ label: 'x', secs: 5, pin, done: () => done++, quit: () => quit++ }); g.input.moveY = 1; for (let i = 0; i < 60; i++) t.update(1 / 60); expect([done, quit, g.player.pin]).toEqual([0, 1, null]); });
});
describe('server addresses', () => {
  it('accepts what a friend would paste', () => { expect(address('192.168.1.20:5179')).toBe('ws://192.168.1.20:5179/play'); expect(address(' http://192.168.1.20:5179/ ')).toBe('ws://192.168.1.20:5179/play'); expect(address('https://city.example')).toBe('wss://city.example/play'); expect(address('')).toBe('ws://localhost:5179/play'); });
  it('refuses anything that is not a web address', () => { for (const s of ['javascript:alert(1)', 'file:///c/x', 'not an address!']) expect(() => address(s)).toThrow(); });
});
