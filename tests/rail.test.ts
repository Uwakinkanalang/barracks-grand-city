import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { profile } from '../src/core/store';
import { Rail, TICKET, roam } from '../src/game/rail';
import { LINES, PLATFORM, carAt, doorsOf, dueIn, fromCar, sideAt, toCar, tripOf } from '../src/world/metro';
import { HALTS, WALL, lift, localAt, spotAt } from '../src/world/stations';
import { DOORS, FLOOR, SEATS } from '../src/world/stationMesh';
import { cleanState } from '../server/clean.mjs';

const STEP = 1 / 60; let now = 0; beforeEach(() => { now = 1_700_000_000; vi.spyOn(Date, 'now').mockImplementation(() => now * 1000); profile.setState({ tickets: 0, cash: 500, bank: 0 }); }); afterEach(() => { vi.restoreAllMocks(); });
function world() {
  const p = { x: 0, y: 0, z: 0, heading: 0, speed: 0, alive: true, interior: null as string | null, vehicle: null, busy: false, hits: [] as number[], pos: { set() {} }, carried(x: number, y: number, z: number) { p.x = x; p.y = y; p.z = z; }, slide(x: number, y: number, z: number) { p.x = x; p.y = y; p.z = z; }, go(x: number, y: number, z: number, _s: number, then?: () => void) { p.x = x; p.y = y; p.z = z; then?.(); }, knock(_x: number, _z: number, d: number) { p.hits.push(d); } };
  const g = { mode: 'play', player: p, cam: { yaw: 0, first: false }, input: { moveX: 0, moveY: 0, device: 'mouse', down: () => false, hit: (_k: string) => false }, hud: { toasts: [] as string[], toast(t: string) { g.hud.toasts.push(t); } }, audio: { ui() {}, doors() {} }, company: { loose() {} }, menus: { opened: null as unknown, panel(q: unknown) { g.menus.opened = q; } } }, rail = new Rail(g as never), run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += STEP) { now += STEP; rail.tick(STEP); each?.(); rail.step(STEP); } }, asks = () => { const out: { key: string; text: string; act: () => void }[] = []; rail.prompts((key, text, act) => out.push({ key, text, act })); return out; };
  return { g, p, rail, run, asks };
}
const L = LINES[0], every = Array.from({ length: L.trains }, (_, k) => k), cubao = HALTS.find((h) => h.stop.name === 'CUBAO')!;
/** Put the player on the platform in front of an open door and let time run until there is a train. */
function atDoor(w: ReturnType<typeof world>, dir: 1 | -1 = 1) { const k = dir, q = spotAt(cubao, 5 * k, 0); w.p.carried(q.x, lift(cubao), q.z); for (let i = 0; i < 400; i++) { const t = every.map((n) => tripOf(L, n, w.rail.clock)).find((a) => a.at === cubao.stop && a.dir === dir && doorsOf(a) === 1 && a.left > 8); if (t) return; w.run(0.5); } throw new Error('no train came'); }

describe('tickets', () => {
  it('come from the machine and cost money', () => { const w = world(), s = cubao.sides[0], q = spotAt(cubao, (WALL + 1.4) * s.k, s.machine * s.g); w.p.carried(q.x, lift(cubao), q.z); const a = w.asks().find((x) => /ticket/i.test(x.text))!; a.act(); const panel = w.g.menus.opened as { rows: () => { label: string; act?: () => unknown }[] }; panel.rows()[0].act!(); expect(profile.getState().tickets).toBe(1); expect(profile.getState().cash).toBe(500 - TICKET); profile.setState({ cash: 5 }); panel.rows()[0].act!(); expect(profile.getState().tickets).toBe(1); });
  it('open the gate, one for every way in, and the way out is free', () => {
    const w = world(); for (const s of cubao.sides) { const put = (u: number) => { const q = spotAt(cubao, u * s.k, s.gate * s.g); w.p.carried(q.x, lift(cubao), q.z); }, u = () => localAt(cubao, w.p.x, w.p.z).u * s.k; profile.setState({ tickets: 0 }); put(WALL + 1.2); w.asks()[0].act(); expect(u()).toBeGreaterThan(WALL); expect(w.g.hud.toasts.length).toBeGreaterThan(0); profile.setState({ tickets: 2 }); w.asks()[0].act(); expect(u()).toBeLessThan(WALL - 0.6); expect(profile.getState().tickets).toBe(1); w.asks()[0].act(); expect(u()).toBeGreaterThan(WALL + 0.6); expect(profile.getState().tickets).toBe(1); }
  });
});
describe('riding', () => {
  it('starts at an open door, goes along with the train and ends on the next platform', () => {
    const w = world(); atDoor(w); const b = w.asks().find((q) => q.key === 'enter')!; expect(b.text).toContain('Taft'); b.act(); expect(w.rail.ride).not.toBeNull(); const next = tripOf(L, w.rail.ride!.k, w.rail.clock).next; let off = 0, top = 0;
    for (let i = 0; i < 400 && tripOf(L, w.rail.ride!.k, w.rail.clock).at !== next; i++) w.run(0.25, () => { const R = w.rail.ride!, a = tripOf(L, R.k, w.rail.clock), q = toCar(carAt(L, a, R.c), w.p.x, w.p.z); top = Math.max(top, a.v); if (a.v > 5) off = Math.max(off, Math.abs(q.x) - 1.1); }); expect(top).toBeGreaterThan(10); expect(off).toBeLessThan(0.4); w.run(3); const o = w.asks().find((q) => q.key === 'enter')!; expect(o.text.toUpperCase()).toContain(next.name); o.act(); w.run(4); expect(w.rail.ride).toBeNull(); const h = HALTS.find((q) => q.stop === next)!, q = localAt(h, w.p.x, w.p.z); expect(w.p.y).toBeCloseTo(lift(h), 1); expect(Math.abs(q.v)).toBeLessThan(PLATFORM / 2); expect(Math.abs(q.u)).toBeGreaterThan(3.5); expect(Math.abs(q.u)).toBeLessThan(6);
  });
  it('is offered all along the platform beside the train, not only right at a door', () => { const w = world(); atDoor(w); for (const u of [3.7, 5, 6.4]) for (let v = -20; v <= 20; v += 1.1) { const q = spotAt(cubao, u, v); w.p.carried(q.x, lift(cubao), q.z); expect(w.asks().some((a) => a.key === 'enter'), `${u} ${v}`).toBe(true); } });
  it('leads people into the aisle, away from the door, unless they walk themselves', () => { const w = world(); atDoor(w); w.asks().find((q) => q.key === 'enter')!.act(); expect(Math.abs(w.rail.ride!.x)).toBeGreaterThan(0.9); w.run(1.5); expect(Math.abs(w.rail.ride!.x)).toBeLessThan(0.15); expect(w.p.speed).toBeLessThan(0.1); });
  it('is not offered while the doors are shut', () => { const w = world(); atDoor(w); for (let i = 0; i < 200; i++) { w.run(0.25); const open = every.some((n) => { const a = tripOf(L, n, w.rail.clock); return a.at === cubao.stop && a.dir === 1 && doorsOf(a) > 0.5; }); if (!open) break; } expect(w.asks().some((q) => q.key === 'enter')).toBe(false); });
  it('begins and ends by simply walking through the door', () => {
    const w = world(); atDoor(w); const a0 = every.map((n) => ({ n, a: tripOf(L, n, w.rail.clock) })).find((q) => q.a.at === cubao.stop && q.a.dir === 1)!, car = carAt(L, a0.a, 0), side = -1, q = fromCar(car, side * 1.55, DOORS[1]); w.p.carried(q.x, lift(cubao), q.z); w.rail.step(STEP); expect(w.rail.ride).toMatchObject({ k: a0.n, c: 0 });
    const out = fromCar(car, side, 0), dx = out.x - car.x, dz = out.z - car.z; w.g.cam.yaw = Math.atan2(dx, dz); w.run(0.8); expect(w.rail.ride).not.toBeNull(); w.g.input.moveY = 1; w.run(2.5); expect(w.rail.ride).toBeNull(); expect(Math.abs(localAt(cubao, w.p.x, w.p.z).u)).toBeGreaterThan(3.45);
  });
  it('lets people sit down, stay put, and get up again', () => { const w = world(); atDoor(w); w.asks().find((q) => q.key === 'enter')!.act(); w.run(0.5); const sit = w.asks().find((q) => /sit/i.test(q.text))!; sit.act(); w.run(1); const R = w.rail.ride!; expect(R.seat).toBeGreaterThanOrEqual(0); expect(R.x).toBeCloseTo(SEATS[R.seat].x, 1); expect(w.rail.pose!.stance).toBe('lounge'); w.asks().find((q) => /stand/i.test(q.text))!.act(); w.run(0.6); expect(w.rail.ride!.seat).toBe(-1); expect(Math.abs(w.rail.ride!.x)).toBeLessThan(0.65); });
  it('keeps feet out of the benches and the walls', () => { let q = { x: 0, z: 0 }; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1; for (let i = 0; i < 6000; i++) { q = roam(q.x, q.z, rnd() * 0.3, rnd() * 0.3); expect(Math.abs(q.z)).toBeLessThan(6.95); if (Math.abs(q.x) > 0.62) expect(DOORS.some((d) => Math.abs(q.z - d) < 0.5)).toBe(true); expect(Math.abs(q.x)).toBeLessThan(1.05); } });
  it('can be done from every platform a train stops at', () => { for (const h of HALTS) for (const dir of [1, -1] as const) { if (h.end === dir) continue; const k = Math.sign(sideAt(h.line, h.stop.s, dir)); for (const c of [-1, 0, 1]) for (const d of DOORS) { const q = localAt(h, ...(Object.values(fromCar(carAt(h.line, { s: h.stop.s, dir }, c), -k * 1.7, d)) as [number, number])); expect(q.u * k, h.stop.name).toBeGreaterThan(3.45); expect(Math.abs(q.v)).toBeLessThan(PLATFORM / 2); } expect(dueIn(h.line, h.stop, dir, now)).toBeLessThan(h.line.period); } });
});
describe('the rails', () => {
  it('are dangerous when a train comes, and a standing train is a wall', () => {
    const w = world(); let t = 0, a = tripOf(L, 0, 0); for (; t < L.period; t += 0.5) { a = tripOf(L, 0, t); if (a.v > 10) break; } const c = carAt(L, a, 0); w.rail.clock = t; vi.spyOn(Date, 'now').mockImplementation(() => w.rail.clock * 1000); w.p.carried(c.x, L.y, c.z); w.rail.step(STEP); expect(w.p.hits[0]).toBeGreaterThan(20);
    for (t = 0; t < L.period; t += 0.5) { a = tripOf(L, 0, t); if (a.at && a.since < 0.3) break; } const s = carAt(L, a, 0), q = fromCar(s, 0.9, 2.4); w.rail.clock = t; w.p.hits.length = 0; w.p.carried(q.x, L.y, q.z); w.rail.step(STEP); expect(w.p.hits.length).toBe(0); expect(Math.abs(toCar(s, w.p.x, w.p.z).x)).toBeGreaterThan(1.4);
  });
  it('are no place to be saved: whoever leaves up there comes back at the foot of the stairs', () => { const w = world(), q = spotAt(cubao, 5, 3); w.p.carried(q.x, lift(cubao), q.z); const h = w.rail.home!; expect(Math.hypot(h.x - cubao.x, h.z - cubao.z)).toBeLessThan(45); expect(Math.abs(localAt(cubao, h.x, h.z).u)).toBeGreaterThan(12); w.p.carried(100, 0, 100); expect(w.rail.home).toBeNull(); });
});
describe('the clock of the trains', () => {
  it('follows the city, without jumps for small differences', () => { const w = world(); w.run(2); expect(w.rail.clock).toBeCloseTo(now, 1); now += 0.4; const was = w.rail.clock; now += STEP; w.rail.tick(STEP); expect(w.rail.clock - was).toBeLessThan(0.05); w.run(8); expect(w.rail.clock).toBeCloseTo(now, 1); now += 30; w.rail.tick(STEP); expect(w.rail.clock).toBeCloseTo(now, 1); });
});
describe('riders seen by others', () => {
  const base = [10, 11.6, 20, 1, 0, 'rail', 'fists', 0, 0, '', 0, 10, 20, null, 90];
  it('are sent with the car they stand in', () => { expect(cleanState([...base, null, [0, 1, -1, 0.5, -3.2]])![16]).toEqual([0, 1, -1, 0.5, -3.2]); expect(cleanState([...base, 'hand:x', [9, 77, 5, 99, -99]])).toMatchObject({ 15: null, 16: [7, 15, 1, 2, -8] }); expect(cleanState(base)!.length).toBe(15); expect(cleanState([...base, null, 'x'])!.length).toBe(15); });
  it('stand on the same spot of the same train everywhere', () => { const w = world(); atDoor(w); w.asks().find((q) => q.key === 'enter')!.act(); w.run(1); const r = w.rail.wire!, s = w.rail.seen(r); expect(s.x).toBeCloseTo(w.p.x, 1); expect(s.z).toBeCloseTo(w.p.z, 1); expect(s.y).toBeCloseTo(L.y + 0.1 + FLOOR, 5); });
});
