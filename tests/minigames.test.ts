import { describe, expect, it } from 'vitest';
import { FUN, H, START, W, type Cabinet } from '../src/arcade';
import { Bomber } from '../src/arcade/bomber';
import { Fly } from '../src/arcade/fly';
import { Run } from '../src/arcade/run';
import { Snake } from '../src/arcade/snake';
import { cleanSave } from '../server/clean.mjs';

/** Let a game run with nobody or its own demo player at the controls. */
const run = (g: Cabinet, secs: number, dt = 1 / 60, auto = false) => { for (let t = 0; t < secs && !g.over; t += dt) { if (auto) g.auto(); g.step(dt); } return g; };
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('every game on the machine', () => {
  it.each(FUN)('%s starts, keeps score, ends, and says what can be heard', (id) => { const all = new Set<string>(); for (const s of seeds.slice(0, 4)) { const g = START[id](s); expect([g.score, g.over]).toEqual([0, false]); run(g, 200, 1 / 30, true); expect(g.score).toBeGreaterThan(0); expect(Number.isInteger(g.score)).toBe(true); for (const h of g.heard) all.add(h); } expect(all.size).toBeGreaterThan(1); });
  it.each(FUN)('%s is over by itself when nobody plays', (id) => { const g = run(START[id](3), 120); expect(g.over).toBe(true); const was = g.score; g.press('go', true); g.press('left', true); g.step(1); expect(g.score).toBe(was); });
  it.each(FUN)('%s plays the same at 30 and 144 pictures a second', (id) => { const at = (dt: number) => { const g = START[id](5); for (let t = 0; t < 3 - 1e-9; t += dt) g.step(dt); return [g.score, g.over]; }; expect(at(1 / 30)).toEqual(at(1 / 144)); });
  it.each(FUN)('%s does not jump ahead after the page was away', (id) => { const g = START[id](2); g.step(60); expect(g.over).toBe(false); });
  it.each(FUN)('%s can be drawn at any moment', (id) => { const bad: string[] = [], c = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : (...a: unknown[]) => { for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(String(k)); return { addColorStop() {} }; }), set: () => true }) as unknown as CanvasRenderingContext2D; (globalThis as { Path2D?: unknown }).Path2D ??= class {}; const g = START[id](4); for (let i = 0; i < 1500; i++) { g.auto(); g.step(1 / 30); if (i % 7 === 0) g.draw(c, i / 30); } g.draw(c, 99); expect(bad).toEqual([]); });
  it('keeps the best scores with the character', () => { const s = cleanSave({ started: true, best: Object.fromEntries(FUN.map((id, i) => [id, 100 + i])) }); expect(s?.best).toEqual(Object.fromEntries(FUN.map((id, i) => [id, 100 + i]))); });
});

describe('Fly Uwak', () => {
  it('falls, and goes up with every flap', () => { const g = new Fly(1), y = g.y; run(g, 0.3); expect(g.y).toBeGreaterThan(y); const low = g.y; g.press('go', true); run(g, 0.15); expect(g.y).toBeLessThan(low); });
  it('does not go on flapping while the key is held', () => { const g = new Fly(1); g.press('go', true); const v = g.v; g.step(0.1); g.press('go', true); expect(g.v).toBeGreaterThan(v); });
  it('counts every gap once', () => { const g = new Fly(2); let last = 0; for (let i = 0; i < 60 * 40 && !g.over; i++) { g.auto(); g.step(1 / 60); expect(g.score - last).toBeLessThanOrEqual(1); last = g.score; } expect(g.score).toBe(g.posts.filter((p) => p.got).length + g.gone); });
  it('can always be flown: a careful bird gets through forty gaps', () => { for (const s of seeds) expect(run(new Fly(s), 90, 1 / 60, true).score, `seed ${s}`).toBeGreaterThanOrEqual(40); });
  it('ends at a post, at the ground, and never above the screen', () => { const a = new Fly(1); for (let i = 0; i < 300 && !a.over; i++) { a.press('go', true); a.press('go', false); a.step(1 / 60); expect(a.y).toBeGreaterThanOrEqual(0); } expect(a.over || a.hit).toBe(true); });
  it('gets harder, up to a point', () => { const g = new Fly(1); const easy = [g.speed, g.gap]; g.score = 30; expect(g.speed).toBeGreaterThan(easy[0]); expect(g.gap).toBeLessThan(easy[1]); g.score = 5000; expect(g.gap).toBeGreaterThan(75); expect(g.speed).toBeLessThan(230); });
});

describe('Run Soldier', () => {
  it('jumps higher when the key is held', () => { const top = (hold: number) => { const g = new Run(1); g.things.length = 0; g.press('go', true); let y = 0; for (let t = 0; t < 0.8; t += 1 / 120) { if (t >= hold) g.press('go', false); g.step(1 / 120); y = Math.max(y, g.y); } return y; }; expect(top(0.5)).toBeGreaterThan(top(0.05) * 1.5); expect(top(0.05)).toBeGreaterThan(24); });
  it('a jump pressed just before landing still counts', () => { const g = new Run(1); g.press('go', true); for (let i = 0; i < 400; i++) { g.step(1 / 120); if (g.vy < 0 && g.y < 14 && g.y > 0) break; } g.press('go', false); g.press('go', true); run(g, 0.15); expect(g.y).toBeGreaterThan(0); });
  it('gets under a drone by ducking and not by standing', () => { const meet = (duck: boolean) => { const g = new Run(1); g.things.length = 0; g.things.push({ k: 'drone', x: 200, w: 28, h: 22, y: 36, t: 0 }); if (duck) g.press('down', true); run(g, 1.2); return g.hit; }; expect(meet(false)).toBe(true); expect(meet(true)).toBe(false); });
  it('can always be survived: a careful soldier runs for a minute', () => { for (const s of seeds) { const g = new Run(s); run(g, 60, 1 / 60, true); expect(g.over, `seed ${s}`).toBe(false); } });
  it('gets faster, up to a point', () => { const g = new Run(1), v = g.speed; g.time = 40; expect(g.speed).toBeGreaterThan(v); g.time = 9999; expect(g.speed).toBeLessThan(480); });
});

describe('B-Snake', () => {
  const still = (g: Snake) => { g.food = { x: 0, y: 0 }; return g; }, beat = (g: Snake, n = 1) => { for (let i = 0; i < n; i++) g.move(); };
  it('turns, but never back into itself', () => { const g = still(new Snake(1)), [h] = g.body; g.press('left', true); beat(g); expect(g.body[0]).toEqual({ x: h.x + 1, y: h.y }); g.press('up', true); beat(g); expect(g.body[0]).toEqual({ x: h.x + 1, y: h.y - 1 }); });
  it('remembers two quick turns', () => { const g = still(new Snake(1)), [h] = g.body; g.press('up', true); g.press('left', true); beat(g, 2); expect(g.body[0]).toEqual({ x: h.x - 1, y: h.y - 1 }); });
  it('grows by eating, and the next snack never lies under the snake', () => { const g = new Snake(1); for (let i = 0; i < 40; i++) { const n = g.body.length; g.food = { x: g.body[0].x + g.dir.x, y: g.body[0].y + g.dir.y }; if (g.food.x > g.w - 3) { g.press(g.body[0].y > 5 ? 'up' : 'down', true); g.food = { x: 0, y: 0 }; beat(g); g.press('left', true); beat(g); continue; } if (g.over || g.food.x < 2) break; beat(g); expect(g.body.length).toBeGreaterThanOrEqual(n); expect(g.body.some((b) => b.x === g.food.x && b.y === g.food.y)).toBe(false); } expect(g.score).toBeGreaterThan(20); });
  it('may follow its own tail', () => { const g = still(new Snake(1)); g.body = [{ x: 5, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 5 }]; g.dir = { x: 0, y: -1 }; g.press('right', true); beat(g); expect(g.hit).toBe(false); });
  it('ends at the wall and at its own body', () => { const a = still(new Snake(1)); beat(a, 40); expect(a.hit).toBe(true); const b = still(new Snake(1)); b.body = [{ x: 5, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 5 }, { x: 6, y: 4 }]; b.dir = { x: 0, y: -1 }; b.press('right', true); beat(b); expect(b.hit).toBe(true); });
  it('its demo player eats well', () => { let n = 0; for (const s of seeds.slice(0, 5)) n += run(new Snake(s), 60, 1 / 30, true).score; expect(n / 5).toBeGreaterThan(120); });
});

describe('B-Bomber', () => {
  /* one other, who stays in the far corner */ const alone = (s = 1) => { const g = new Bomber(s); g.men.length = 2; Object.assign(g.men[1], { pace: 0, think: 1e9 }); g.safe = 0; return g; }, open = (g: Bomber) => { for (let i = 0; i < g.map.length; i++) if (g.map[i] === 2) g.map[i] = 0; return g; };
  it('starts everyone in a corner with room to hide', () => { for (const s of seeds) { const g = new Bomber(s); expect(g.men).toHaveLength(4); for (const m of g.men) { expect(g.at(m.x, m.y)).toBe(0); expect([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, y]) => g.at(m.x + x, m.y + y) === 0).length).toBe(2); } } });
  it('walks from square to square and not through walls or crates', () => { const g = open(alone()), m = g.men[0]; g.press('right', true); run(g, 1); expect(m.x).toBeGreaterThan(3); expect(m.y).toBe(0); g.press('right', false); run(g, 0.5); const x = m.x % 2 ? m.x : m.x - 1; m.x = x; m.px = x; g.press('down', true); run(g, 0.5); expect(m.y).toBe(0); });
  it('a bomb clears crates, stops at them and at pillars, and leaves the pillars', () => { const g = alone(); g.map.fill(0); g.map[g.i(1, 1)] = 1; g.map[g.i(3, 0)] = 2; g.map[g.i(4, 0)] = 2; const m = g.men[0]; Object.assign(m, { x: 2, y: 0, px: 2, py: 0, range: 3 }); g.press('go', true); g.press('go', false); Object.assign(m, { x: 9, y: 6, px: 9, py: 6 }); run(g, 2.4); expect([g.at(3, 0), g.at(4, 0), g.at(1, 1)]).toEqual([0, 2, 1]); expect(g.score).toBe(10); });
  it('one bomb sets off the next', () => { const g = open(alone()), m = g.men[0]; m.bombs = 2; m.range = 2; g.press('go', true); g.press('go', false); run(g, 1.2); Object.assign(m, { x: 2, y: 0, px: 2, py: 0 }); g.press('go', true); g.press('go', false); Object.assign(m, { x: 9, y: 6, px: 9, py: 6 }); expect(g.bombs).toHaveLength(2); run(g, 1.3); expect(g.bombs).toHaveLength(0); });
  it('costs a life, and three lives end the game', () => { const g = open(alone()), m = g.men[0]; expect(g.lives).toBe(3); for (let k = 2; k >= 0; k--) { g.safe = 0; g.press('go', true); g.press('go', false); run(g, k ? 3.6 : 2.6); expect(g.lives).toBe(k); } run(g, 3); expect(g.over).toBe(true); expect(m.dead).toBeGreaterThan(0); });
  it('the others know how to run from a bomb', () => { let own = 0, all = 0; for (const s of seeds) { const g = new Bomber(s); g.men[0].x = g.men[0].px = -9; g.lives = 99; run(g, 40, 1 / 30); own += g.men.slice(1).filter((m) => m.dead).length; all += 3; } expect(own / all).toBeLessThan(0.35); });
  it('goes on with a harder round when everyone else is out', () => { const g = new Bomber(1); for (const m of g.men.slice(1)) m.dead = 1; run(g, 3); expect(g.round).toBe(2); expect(g.men.filter((m) => !m.dead)).toHaveLength(4); expect(g.score).toBeGreaterThan(0); });
  it('can be won: its demo player gets past the first round', () => { expect(Math.max(...seeds.slice(0, 8).map((s) => (run(new Bomber(s), 150, 1 / 30, true) as Bomber).round))).toBeGreaterThan(1); });
});

it('everything is drawn on a board of the same size', () => { expect(W / H).toBeCloseTo(5 / 3, 2); });
