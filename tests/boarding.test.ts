import { beforeAll, describe, expect, it } from 'vitest';
import { ACTS, BIKE, onDoor, onWheel, packAct, settle, spot, timing, unpackAct, type Act, type Perch } from '../src/render/boarding';
import { trace, turnY, type Vec } from '../src/render/limbs';
import { VEHICLES, astride, doorTurn, helmTurn, needleTurn, rigOf, seatOf } from '../src/render/vehicles';
import { around } from '../src/game/seating';
import * as THREE from 'three';
// @ts-ignore: plain JavaScript, shared with the server
import { cleanState } from '../server/clean.mjs';
import { Rig } from '../src/render/characters';
import { setupCars } from './cars';

beforeAll(setupCars);
const CARS = VEHICLES.filter((v) => !astride(v)).map((v) => v.id);
const perch = (id: string, act: Act | null, more: Partial<Perch> = {}): Perch => { const car = rigOf(id), s = seatOf(id); return { car, seat: car ? [s![0], s![1], s![2]] : [...BIKE.seat], act, t: 0, side: 1, steer: 0, gas: 0, brake: 0, rest: 1, floor: () => 0, size: 1, fit: s ? Math.min(1, (s[3] - s[1]) / 0.86) : 1, off: { x: 0, z: 0, yaw: 0 }, ...more }; };
interface Moment { t: number; door: number; hips: Vec; feet: Vec[]; hands: Vec[]; crown: Vec; yaw: number }
/** Play an act from start to end and note where everything is, in the car's own frame. */
const play = (p: Perch, dt = 1 / 60): Moment[] => { const t = new Float32Array(48), out: Moment[] = []; for (p.t = 0; p.t <= timing(p.act!, p.car, p.seat).dur + 1e-6; p.t += dt) { const o = settle(p, t), r = trace(t), k = p.size * o.fit, w = (v: Vec): Vec => { const q = turnY([v[0] * k, v[1] * k, v[2] * k], o.yaw); return [q[0] + o.x, q[1] + o.y, q[2] + o.z]; }; out.push({ t: p.t, door: o.door, hips: [o.x, o.y, o.z], feet: r.feet.map(w), hands: r.hands.map(w), crown: w(r.crown), yaw: o.yaw }); } return out; };
const far = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), at = (m: Moment[], t: number) => m[Math.min(m.length - 1, Math.round(t * 60))];

describe.each(CARS)('getting into and out of the %s', (id) => {
  it('opens the door before going through it, and shuts it after', () => {
    const r = rigOf(id)!; for (const act of ['in', 'jack', 'out'] as const) { const m = play(perch(id, act)); expect(m[0].door).toBe(0); expect(m.at(-1)!.door).toBe(0); expect(Math.max(...m.map((q) => q.door))).toBeCloseTo(1, 1); for (const q of m) if (Math.abs(q.hips[0] - r.side) < 0.18) expect(q.door, `${act} at ${q.t.toFixed(2)}`).toBeGreaterThan(0.6); }
  });
  it('keeps the head under the roof', () => { const r = rigOf(id)!; for (const act of ['in', 'jack', 'out'] as const) for (const q of play(perch(id, act))) if (q.crown[0] < r.side * 0.84) expect(q.crown[1], `${act} at ${q.t.toFixed(2)}`).toBeLessThan(r.roof + 0.03); });
  it('pulls the door by its handle', () => { const r = rigOf(id)!; for (const q of play(perch(id, 'in'))) if (q.t > 0.27 && q.t < 0.42) expect(far(q.hands[0], onDoor(r, r.handle, q.door)), q.t.toFixed(2)).toBeLessThan(0.16); });
  it('stands on the road, never in it, and does not slide', () => { for (const act of ['in', 'out'] as const) { const m = play(perch(id, act)); for (const q of m) for (const f of q.feet) expect(f[1]).toBeGreaterThan(0.075); const still = (i: number, a: number, b: number) => far(at(m, a).feet[i], at(m, b).feet[i]); if (act === 'in') { expect(still(0, 0.02, 0.48)).toBeLessThan(0.012); expect(still(1, 0.02, 0.26)).toBeLessThan(0.012); expect(still(0, 0.84, 1.2)).toBeLessThan(0.02); } else { expect(still(0, 0.7, 1.02)).toBeLessThan(0.03); expect(far(m.at(-1)!.feet[0], m.at(-4)!.feet[0])).toBeLessThan(0.02); } } });
  it('moves without a jerk', () => { for (const act of ['in', 'jack', 'out'] as const) { let last: Moment | null = null, top = 0, when = ''; for (const q of play(perch(id, act))) { if (last) for (const [n, a, b] of [['foot', q.feet[0], last.feet[0]], ['foot', q.feet[1], last.feet[1]], ['hand', q.hands[0], last.hands[0]], ['hand', q.hands[1], last.hands[1]], ['head', q.crown, last.crown], ['hips', q.hips, last.hips]] as [string, Vec, Vec][]) { const d = far(a, b) * (n === 'head' || n === 'hips' ? 1.6 : 1); if (d > top) { top = d; when = `${act} ${n} ${q.t.toFixed(2)}`; } } last = q; } expect(top, when).toBeLessThan(0.17); } });
  it('ends up in the seat with both hands on the wheel', () => { const p = perch(id, 'in'), r = p.car!, e = play(p).at(-1)!; expect(far(e.hips, p.seat)).toBeLessThan(0.005); expect(e.yaw).toBeCloseTo(0); for (const i of [0, 1] as const) expect(far(e.hands[i], onWheel(r, i, 0))).toBeLessThan(0.05); });
  it('looks the same through the other door', () => { const a = play(perch(id, 'in')), b = play(perch(id, 'in', { side: -1 })); a.forEach((q, i) => { expect(b[i].hips[0]).toBeCloseTo(-q.hips[0], 5); expect(b[i].feet[1][0]).toBeCloseTo(-q.feet[0][0], 4); expect(b[i].door).toBe(q.door); }); });
  it('has a door that swings outward around its hinge, and leaves the rest of the car alone', () => { const r = rigOf(id)!, edge = new THREE.Vector3(r.side, 0.8, r.gap[0]), pin = new THREE.Vector3(r.hinge[0], 0.8, r.hinge[1]); for (const s of [0, 1] as const) { const m = doorTurn(r, s, 1), e = edge.clone(), h = pin.clone(); if (s) { e.x *= -1; h.x *= -1; } expect(h.clone().applyMatrix4(m).distanceTo(h)).toBeLessThan(1e-6); expect(Math.abs(e.clone().applyMatrix4(m).x)).toBeGreaterThan(r.side + 0.6); expect(e.clone().applyMatrix4(doorTurn(r, s, 0)).distanceTo(e)).toBeLessThan(1e-6); const o = onDoor(r, [r.side, 0.8, r.gap[0]], 0.7); if (!s) expect(edge.clone().applyMatrix4(doorTurn(r, 0, 0.7)).distanceTo(new THREE.Vector3(...o))).toBeLessThan(1e-6); } });
});

describe('sitting in a vehicle', () => {
  it('turns the hands with the wheel, the same way as the car', () => { for (const id of CARS) { const r = rigOf(id)!, top = new THREE.Vector3(r.helm[0], r.helm[1] + 0.16, r.helm[2] + 0.07).applyMatrix4(helmTurn(r, 0.3)); expect(top.x).toBeGreaterThan(r.helm[0] + 0.08); expect(onWheel(r, 0, 0.3)[1]).toBeLessThan(onWheel(r, 0, 0)[1] - 0.05); expect(onWheel(r, 1, 0.3)[1]).toBeGreaterThan(onWheel(r, 1, 0)[1]); } });
  it('swings the needles from left to right as speed builds', () => { const r = rigOf('marlowe')!, tip = (k: number, n: 0 | 1 = 0) => new THREE.Vector3(r.dial[0], r.dial[1] + 0.03, r.dial[2]).applyMatrix4(needleTurn(r, n, k)); expect(tip(0.2).x).toBeGreaterThan(r.dial[0] + 0.01); expect(tip(0.8).x).toBeLessThan(r.dial[0] - 0.01); expect(tip(0.5).y).toBeGreaterThan(r.dial[1] + 0.02); expect(tip(0.5, 1).x).toBeCloseTo(r.dial[0] - r.dial[4], 3); });
  it('puts a foot down when a bike stands still, and both up while it rides', () => { const t = new Float32Array(48), foot = (rest: number) => { const p = perch('wasp', null, { rest }), o = settle(p, t); return trace(t).feet.map((f) => f[1] + o.y); }; expect(foot(1)[0]).toBeLessThan(0.12); expect(Math.min(...foot(0))).toBeGreaterThan(0.35); });
  it('swings a leg over the bike, not through it', () => { let high = 0; for (const act of ['mount', 'off'] as const) { for (const q of play(perch('wasp', act))) if (Math.abs(q.feet[1][0]) < 0.12) { expect(q.feet[1][1]).toBeGreaterThan(0.85); high++; } } expect(high).toBeGreaterThan(4); });
  it('starts from wherever someone happens to stand', () => { const off = { x: 0.12, z: -0.1, yaw: 0.6 }, m = play(perch('marlowe', 'in', { off })), s = spot(rigOf('marlowe'), 1); expect(m[0].hips[0]).toBeCloseTo(s.x + 0.12, 2); expect(m[0].yaw).toBeCloseTo(s.yaw + 0.6, 2); expect(far(m.at(-1)!.hips, perch('marlowe', 'in').seat)).toBeLessThan(0.005); });
});

describe('telling others about it', () => {
  it('fits an act, its time and its side into one number', () => { for (const act of Object.keys(ACTS) as Act[]) for (const side of [1, -1] as const) for (const t of [0, 0.4, 2.13]) { const b = unpackAct(packAct({ act, t, side }))!; expect(b.act).toBe(act); expect(b.side).toBe(side); expect(b.t).toBeCloseTo(t, 1); } expect(packAct(null)).toBe(0); expect(unpackAct(0)).toBeNull(); expect(unpackAct(undefined)).toBeNull(); expect(unpackAct(99)).toBeNull(); });
});
describe('walking around a car to its door', () => {
  const W = 1.2, L = 2.6;
  it('goes straight there when nothing is in the way', () => { const n = around({ x: 4, z: 1 }, { x: 1.35, z: -0.4 }, W, L); expect(n).toMatchObject({ x: 1.35, z: -0.4 }); });
  it('goes around the nearer end, never through the car', () => { for (const [z, end] of [[1.5, 1], [-1.5, -1]]) { let p = { x: -1.6, z }, go = 0; const goal = { x: 1.35, z: -0.4 }; for (let i = 0; i < 400; i++) { const n = around(p, goal, W, L), d = Math.hypot(n.x - p.x, n.z - p.z); if (n.left < 0.05) break; const s = Math.min(d, 0.05); p = { x: p.x + ((n.x - p.x) / (d || 1)) * s, z: p.z + ((n.z - p.z) / (d || 1)) * s }; go += s; expect(Math.abs(p.x) < W - 0.02 && Math.abs(p.z) < L - 0.02).toBe(false); if (Math.abs(p.x) < 0.1) expect(Math.sign(p.z)).toBe(end); } expect(Math.hypot(p.x - goal.x, p.z - goal.z)).toBeLessThan(0.06); expect(go).toBeLessThan(9); } });
});
describe('what the city passes on', () => {
  const on = [10, 0.1, 20, 1.2, 3, 'board', 'fists', 0, 0, '', 0, 10, 20], car = ['marlowe', '#aa2211', 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  it('includes someone getting in, and nothing out of range', () => { expect(cleanState([...on, [...car, 10.85], 80])![13][12]).toBe(10.85); expect(cleanState([...on, [...car, -31.2], 80])![13][12]).toBe(-31.2); expect(cleanState([...on, [...car, 5000], 80])![13][12]).toBe(100); });
  it('stays as it was for pages that do not send it', () => { expect(cleanState([...on, car, 80])![13].length).toBe(12); expect(cleanState([...on, [...car, 'x'], 80])![13].length).toBe(12); });
});
describe('walking one way while looking another', () => {
  const go = (dx: number, dz: number, strafe: boolean) => { const r = new Rig(); r.strafe = strafe; let x = 0, z = 0; for (let i = 0; i < 90; i++) { r.speed = 2; x += dx / 30; z += dz / 30; r.stand(x, z, 0); r.update(1 / 60); } return r; };
  it('turns the legs toward the way someone goes, and keeps the chest facing ahead', () => { const r = go(1, 0, true), hips = r.a[1], chest = r.a[1] + r.a[4] + r.a[7]; expect(hips).toBeGreaterThan(0.7); expect(Math.abs(chest)).toBeLessThan(0.45); });
  it('leaves an ordinary walk alone', () => { expect(Math.abs(go(1, 0, false).a[1])).toBeLessThan(0.2); });
});
