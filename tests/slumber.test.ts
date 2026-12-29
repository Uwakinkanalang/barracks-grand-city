import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile, settings } from '../src/core/store';
import { ASLEEP, NESTLE, RAISED, abed, beside, lane, level, type Bed } from '../src/game/bed';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Game } from '../src/game/game';
import { Slumber } from '../src/game/slumber';
import { Tasks } from '../src/game/tasks';
import { Remote } from '../src/net/net';
import { Rig, eyesOf, limbFix, lookFrom, skeleton, type CharView } from '../src/render/characters';
import type { RoomKind } from '../src/world/interiors';
import { drawn, setup } from './people';
import { HOMES, clear, furnish, walkable } from './rooms';

beforeAll(setup); beforeEach(() => { profile.setState(newProfile(), true); settings.setState({ calm: false }); });
const WIDE: Bed = { x: 2000, z: 0, w: 1.7, top: 0.59, side: 1, both: true }, NARROW: Bed = { ...WIDE, w: 1.25, both: false };

/** The player beside a bed, with the city's answers given by hand. */
function night(bed: Bed, online = true) {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, sent: any[] = [], toasts: string[] = [], out = beside(bed), later: { t: number; f: () => void }[] = [], p: any = { x: out.x, y: 0, z: out.z, pos: new THREE.Vector3(out.x, 0, out.z), heading: 0, speed: 0, alive: true, look: { scale: 1 }, stance: 'ground', vehicle: null, aboard: null, interior: 'studio', inst: 'home:studio:me', busy: false, pin: null, carry: false, rig: new Rig(), stroll: null, getUp(x: number, z: number) { p.x = p.pos.x = x; p.z = p.pos.z = z; } };
  const g: any = { player: p, npcs: [], mode: 'play', time: 0, hour: 22, fx: quiet(), audio: quiet(), hud: { toast: (t: string) => toasts.push(t), strikes: quiet(), night: vi.fn() }, menus: { panel: vi.fn(), close: vi.fn(), open: '' }, cam: { yaw: 0, pitch: 0 }, interact: { prompts: [] }, kitchen: { packUp() {} }, rest: vi.fn(), fade: vi.fn(), after: (t: number, f: () => void) => later.push({ t, f }), phys: { cast: () => -1 }, surface: () => 0, rooms: { studio: { kind: 'studio', bed } }, input: { moveX: 0, moveY: 0, press: '', hit: (k: string) => g.input.press === k } };
  g.net = { on: online, me: 'me', here: 'home:studio:me', people: new Map(), remotes: new Map(), send: (m: any) => sent.push(m), nameOf: (id: string) => id }; g.fight = new Fight(g); g.tasks = new Tasks(g); g.company = new Company(g); const Z = (g.slumber = new Slumber(g)), R = g.rooms.studio;
  const run = (s: number) => { for (let t = 0; t < s - 1e-6; t += 1 / 60) { for (const l of [...later]) if ((l.t -= 1 / 60) <= 0) { later.splice(later.indexOf(l), 1); l.f(); } g.tasks.update(1 / 60); Z.update(1 / 60); if (p.pin) { p.x = p.pos.x = p.pin.x; p.z = p.pos.z = p.pin.z; p.rig.stance = p.pin.stance; } } }, press = (k: string) => { g.input.press = k; g.tasks.update(1 / 60); g.input.press = ''; };
  /** Somebody else in the same bed. */ const mate = (tie: string) => { let r = g.net.remotes.get('Bruno') as Remote; if (!r) { r = new Remote(g, 'Bruno', 'Bruno', newProfile().look); g.net.remotes.set('Bruno', r); } r.inst = g.net.here; r.tie = tie; r.rig.stance = 'asleep'; r.x = bed.x; r.z = out.z; return r; };
  const extra = () => g.tasks.extras.map((q: any) => q.text), bedded = () => { Z.want(R); if (online) g.company.tied({ tie: 'bed:0' }); }; return { g, p, Z, R, sent, toasts, run, press, mate, extra, bedded };
}

describe('sleeping', () => {
  it('lasts until the player wants to get up', () => { const s = night(WIDE, false); s.bedded(); s.run(ASLEEP + 60); expect(s.p.rig.stance).toBe('asleep'); expect(s.g.rest).toHaveBeenCalledTimes(1); expect(s.g.tasks.now.label).toBe('Get up'); s.press('interact'); expect(s.g.tasks.now.label).toBe('Getting up'); s.run(ASLEEP + 0.5); expect(s.g.tasks.now).toBeNull(); expect(s.p.pin).toBeNull(); expect(s.p.x).toBeCloseTo(beside(WIDE).x, 2); });
  it('keeps the room in sight in a city with others, where no time is skipped and nothing has to be saved', () => { const s = night(WIDE); s.bedded(); s.run(ASLEEP + 10); expect(s.g.rest).toHaveBeenCalledTimes(1); expect(s.g.hud.night).not.toHaveBeenCalled(); expect(s.g.fade).not.toHaveBeenCalled(); expect(s.p.rig.stance).toBe('asleep'); });
  it('shows the hours going by for someone who plays alone, because they really do', () => { const s = night(WIDE, false); s.bedded(); s.run(ASLEEP + 10); expect(s.g.rest).toHaveBeenCalledTimes(1); expect(s.g.hud.night).toHaveBeenCalledTimes(1); expect(s.g.fade).toHaveBeenLastCalledWith(1, 0); });
  it('says nothing about saving', () => { const g: any = { hour: 22, time: 900, restedAt: 0, net: { on: true }, player: { heal: vi.fn() }, persist: vi.fn(), hud: { toast: vi.fn() } }; Game.prototype.rest.call(g); expect(g.player.heal).toHaveBeenCalledWith(100); expect(g.persist).not.toHaveBeenCalled(); expect(g.hud.toast).toHaveBeenCalledTimes(1); expect(g.hud.toast.mock.calls[0][0]).toBe('Well rested'); expect(g.hour).toBe(22); });
  it('also ends when they walk away', () => { const s = night(WIDE, false); s.bedded(); s.run(ASLEEP + 5); s.g.input.moveY = 1; s.run(0.5); s.g.input.moveY = 0; s.run(ASLEEP + 0.5); expect(s.p.pin).toBeNull(); });
  it('asks the city for a place first, and says when there is none', () => { const s = night(WIDE); s.Z.want(s.R); expect(s.sent).toEqual([{ t: 'bed' }]); expect(s.g.tasks.now).toBeNull(); s.g.company.tied({ tie: 'bed:0' }); expect(s.g.tasks.now.label).toBe('Get up'); s.run(1); s.g.tasks.cancel(); expect(s.sent.at(-1)).toEqual({ t: 'loose' }); });
  it('does not pull someone into bed who has walked off meanwhile', () => { const s = night(WIDE); s.Z.want(s.R); s.p.x += 4; s.g.company.tied({ tie: 'bed:0' }); expect(s.g.tasks.now).toBeNull(); expect(s.sent.at(-1)).toEqual({ t: 'loose' }); expect(s.toasts.at(-1)).toMatch(/walked away/); });
  it('goes on through a short loss of the connection', () => { const s = night(WIDE); s.bedded(); s.run(ASLEEP + 5); s.g.net.on = false; s.g.company.reset(); s.run(4); expect(s.p.rig.stance).toBe('asleep'); s.g.net.on = true; s.sent.length = 0; s.run(3); expect(s.sent).toEqual([{ t: 'bed', again: true }]); s.g.company.tied({ tie: 'bed:0' }); s.run(5); expect(s.sent).toHaveLength(1); expect(s.p.rig.stance).toBe('asleep'); /* and gives up the bed only if it is taken */ s.g.company.reset(); s.run(3); s.Z.refused(); s.run(0.1); expect(s.g.tasks.now?.label).not.toBe('Get up'); });
});

describe('two in one bed', () => {
  it.each([['wide', WIDE], ['narrow', NARROW]] as const)('leaves room for both in a %s one', (_n, b) => { const a = lane(b, 0, true, false), c = lane(b, 1, true, false); expect(a - c).toBeGreaterThan(0.55); for (const x of [a, c]) expect(Math.abs(x - b.x)).toBeLessThan(b.w / 2 - 0.2); expect(lane(b, 0, true, true) - lane(b, 1, true, true)).toBeLessThan(0.45); });
  it('puts someone who is alone where they always lay', () => { expect(lane(WIDE, 0, false, false)).toBeCloseTo(abed(WIDE, 99).x, 5); expect(lane(NARROW, 0, false, false)).toBe(NARROW.x); });
  it('moves over without a jump when someone comes in, and the newcomer takes the near side', () => {
    const s = night(NARROW); s.bedded(); s.run(ASLEEP + 5); expect(s.p.x).toBeCloseTo(NARROW.x, 2); s.mate('bed:0'); s.g.company.tied({ tie: 'bed:1' }); let was = s.p.x, step = 0; for (let i = 0; i < 180; i++) { s.run(1 / 60); step = Math.max(step, Math.abs(s.p.x - was)); was = s.p.x; } expect(step).toBeLessThan(0.02); expect(s.p.x).toBeCloseTo(lane(NARROW, 1, true, false), 2); expect(s.p.rig.stance).toBe('asleep');
    s.g.net.remotes.clear(); s.run(3); expect(s.p.x).toBeCloseTo(NARROW.x, 2);
  });
  it('lets the one at the far side out on that side if there is floor, and never through the other one', () => {
    const s = night(WIDE); s.bedded(); s.run(ASLEEP + 5); s.mate('bed:0'); s.g.company.tied({ tie: 'bed:1' }); s.run(3); s.press('interact'); let near = -9; for (let i = 0; i < 60 * 5; i++) { s.run(1 / 60); near = Math.max(near, s.p.x); } expect(s.p.pin).toBeNull(); expect(near).toBeLessThan(WIDE.x); expect(s.p.x).toBeCloseTo(beside({ ...WIDE, side: -1 }).x, 2);
    const t = night(NARROW); t.bedded(); t.run(ASLEEP + 5); t.mate('bed:0'); t.g.company.tied({ tie: 'bed:1' }); t.run(3); t.g.fade.mockClear(); t.press('interact'); t.run(0.2); expect(t.g.fade).toHaveBeenCalledWith(0, 1); expect(t.p.x).toBeLessThan(NARROW.x); t.run(1); expect(t.p.pin).toBeNull(); expect(t.p.x).toBeCloseTo(beside(NARROW).x, 2); expect(t.g.fade).toHaveBeenLastCalledWith(1, 0);
  });
});

describe('cuddling', () => {
  const both = () => { const s = night(WIDE); s.bedded(); s.run(ASLEEP + 5); const r = s.mate('bed:0'); s.g.company.tied({ tie: 'bed:1' }); s.run(3); return { ...s, r }; };
  it('leaves the choice between a cuddle and a kiss, each on its own button', () => { const s = both(); expect(s.g.tasks.extras.map((q: any) => q.key)).toEqual(['job', 'enter']); s.sent.length = 0; s.press('enter'); expect(s.sent).toEqual([{ t: 'greet', to: 'Bruno', kind: 'smooch' }]); expect(s.g.tasks.now.label).toBe('Get up'); s.g.company.tied({ tie: 'bed:1:Bruno' }); s.r.tie = 'bed:0:me'; s.run(1); expect(s.extra()).toEqual(['Let go of Bruno', 'Kiss Bruno']); });
  it('keeps kissing for as long as both like, and then they lie side by side again', () => { const s = both(); s.g.company.tied({ tie: 'bed:1:Bruno:kiss' }); s.r.tie = 'bed:0:me:kiss'; s.run(120); expect(s.p.rig.snug).toBe(3); expect(s.r.rig.snug).toBe(-3); expect(s.p.x).toBeCloseTo(lane(WIDE, 1, true, 'kiss'), 2); expect(s.g.tasks.now.label).toBe('Get up'); expect(s.extra()).toEqual(['Stop kissing']); s.sent.length = 0; s.press('job'); expect(s.sent).toEqual([{ t: 'apart' }]); s.g.company.tied({ tie: 'bed:1' }); s.r.tie = 'bed:0'; s.run(3); expect(s.p.rig.snug).toBe(0); expect(s.p.x).toBeCloseTo(lane(WIDE, 1, true, false), 2); });
  it('still gets out of bed with that button when nobody else is there', () => { const s = night(WIDE); s.bedded(); s.run(ASLEEP + 5); s.press('enter'); expect(s.g.tasks.now?.label).not.toBe('Get up'); });
  it('is offered on the second button once both lie down, and only happens after a yes', () => { const s = both(); expect(s.extra()).toEqual(['Cuddle with Bruno', 'Kiss Bruno']); s.sent.length = 0; s.press('job'); expect(s.sent).toEqual([{ t: 'greet', to: 'Bruno', kind: 'cuddle' }]); s.run(0.5); expect(s.p.rig.snug).toBe(0); s.r.rig.stance = 'lounge'; expect(s.extra()).toEqual([]); });
  it('brings them together, and either can end it without getting up', () => { const s = both(); s.g.company.tied({ tie: 'bed:1:Bruno' }); s.r.tie = 'bed:0:me'; s.run(3); expect(s.p.x).toBeCloseTo(lane(WIDE, 1, true, true), 2); expect(s.p.rig.snug).toBe(1); expect(s.r.rig.snug).toBe(-2); expect(s.extra()).toEqual(['Let go of Bruno', 'Kiss Bruno']); s.sent.length = 0; s.press('job'); expect(s.sent).toEqual([{ t: 'apart' }]); s.g.company.tied({ tie: 'bed:1' }); s.r.tie = 'bed:0'; s.run(3); expect(s.p.rig.snug).toBe(0); expect(s.r.rig.snug).toBe(0); expect(s.p.rig.stance).toBe('asleep'); expect(s.p.x).toBeCloseTo(lane(WIDE, 1, true, false), 2); });
  it('is not offered to someone alone in bed, or by somebody beside it', () => { const s = night(WIDE); s.bedded(); s.run(ASLEEP + 5); expect(s.extra()).toEqual([]); const r = s.mate(''); r.rig.stance = 'move'; s.run(0.1); expect(s.extra()).toEqual([]); });
});

describe('how a cuddle looks', () => {
  /** Two people of any height in each other's arms, with every joint of both. */
  const pair = (b: Bed, one: number, two: number, secs = 4, each?: (P: number[][][]) => void) => {
    const folk = ([1, 0] as const).map((half) => { const rig = new Rig(); rig.snap = true; const look = { ...lookFrom({ ...newProfile().look, gender: half }), scale: half ? one : two }; return { half, rig, look }; }), joints: number[][][] = [[], []];
    for (let t = 0; t < secs; t += 1 / 60) { folk.forEach((f, i) => { const q = abed(b, 99, lane(b, f.half, true, true), f.half ? 0 : NESTLE); f.rig.stance = 'asleep'; f.rig.under = [-q.y!, -q.y!]; f.rig.snug = t < 1 ? 0 : (f.half ? 1 : -2) * b.side; f.rig.update(1 / 60); const W = new Float64Array(192), D = new Float32Array(192); skeleton({ x: q.x, y: q.y!, z: q.z, heading: q.h, rig: f.rig, look: f.look }, W, D, 0, limbFix()); const at = (k: number, up = 0) => [0, 1, 2].map((e) => W[k * 12 + e * 4 + 3] + W[k * 12 + e * 4 + 1] * up); joints[i] = [...Array.from({ length: 16 }, (_, j) => at(j)), at(3, 0.13), at(6, -0.08), at(9, -0.08)]; }); each?.(joints); } return joints;
  }, far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  it.each([[WIDE, 1, 1], [{ ...WIDE, side: -1 as const }, 1, 1], [NARROW, 1.06, 0.93], [NARROW, 0.93, 1.06]] as [Bed, number, number][])('one arm around the other, whose head rests on their shoulder (%#)', (b, one, two) => {
    const [A, B] = pair(b, one, two), near = b.side > 0 ? [4, 6, 17] : [7, 9, 18], over = b.side > 0 ? [4, 17] : [7, 18]; for (const P of [A, B]) for (const [j, p] of P.entries()) { expect(p[1] - b.top, 'joint ' + j).toBeGreaterThan(0.02); expect(p[1] - b.top, 'joint ' + j).toBeLessThan(0.56); expect(Math.abs(p[0] - b.x), 'joint ' + j).toBeLessThan(b.w / 2 + 0.05); }
    expect(far(A[near[2]], B[over[0]]), 'hand on the upper arm').toBeLessThan(0.24); expect(far(B[over[1]], A[2]), 'hand on the ribs').toBeLessThan(0.3); expect(far(A[16], B[16]), 'heads side by side').toBeGreaterThan(0.21); expect(far(B[16], A[near[0]]), 'head on the shoulder').toBeLessThan(0.3); expect(far(A[0], B[0]), 'room between the hips').toBeGreaterThan(0.3);
  });
  it('eases into it, and keeps breathing', () => { let was: number[][][] | null = null, worst = 0, n = 0; pair(WIDE, 1, 1, 5, (P) => { if (was && ++n > 50) /* once they lie still */ P.forEach((p, i) => p.forEach((q, j) => { worst = Math.max(worst, far(q, was![i][j]) * 60); })); was = P.map((p) => p.map((q) => [...q])); }); expect(worst).toBeLessThan(2.6); });
});

describe('how a kiss in bed looks', () => {
  /** Two people of any height, lying face to face, with the drawn head of both. */
  const pair = (b: Bed, one: number, two: number, builds: [number, number], secs: number, each: (c: CharView[]) => void) => { const c = ([1, 0] as const).map((half) => { const rig = new Rig(), scale = half ? one : two, look = { ...lookFrom({ ...newProfile().look, gender: builds[half] as 0 }), scale }, q = abed(b, 99, lane(b, half, true, 'kiss'), level(scale), RAISED); rig.snap = true; rig.stance = 'asleep'; rig.under = [-q.y!, -q.y!]; rig.snug = (half ? 3 : -3) * b.side; return { x: q.x, y: q.y!, z: q.z, heading: q.h, rig, look } as CharView; }); for (let t = 0; t < secs; t += 1 / 60) { c.forEach((k, i) => k.rig.update((1 + i * 0.13) / 60)); if (t > 2.5) each(c); } };
  const head = (c: CharView) => drawn(c, c.look.gender ? 'headf' : 'head'), far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  it.each([[WIDE, 1, 1, [0, 1]], [{ ...WIDE, side: -1 as const }, 1, 1, [0, 1]], [WIDE, 1.05, 0.94, [1, 1]], [NARROW, 0.94, 1.05, [0, 0]]] as [Bed, number, number, [number, number]][])('their lips meet, their noses pass each other, and they lie on the mattress (%#)', (b, one, two, builds) => {
    let n = 0, worst = 0, deep = 0; pair(b, one, two, builds, 7, (C) => { if (n++ % 20) return; const s = b.side, [A, B] = C.map(head), eyes = C.map((c) => { const at = new THREE.Vector3(), to = new THREE.Vector3(); eyesOf(c, at, to); return { at, to }; });
      const lips = [A, B].map((P, i) => { const e = eyes[i], W = new Float64Array(192), D = new Float32Array(192); skeleton(C[i], W, D, 0, limbFix()); const up = [W[37], W[41], W[45]], k = C[i].look.scale; let best = -9, at = P[0]; for (const p of P) { const d = p.map((v, j) => v - [e.at.x, e.at.y, e.at.z][j]), h = d[0] * up[0] + d[1] * up[1] + d[2] * up[2], f = d[0] * e.to.x + d[1] * e.to.y + d[2] * e.to.z; if (h < -0.05 * k && h > -0.09 * k && f > best) { best = f; at = p; } } return at; });
      worst = Math.max(worst, far(lips[0], lips[1])); /* how far one face reaches past the other */ deep = Math.max(deep, Math.max(...A.map((p) => p[0] * s)) - Math.min(...B.map((p) => p[0] * s)));
      for (const P of [A, B]) expect(Math.min(...P.map((p) => p[1])) - b.top).toBeGreaterThan(-0.02); });
    expect(worst).toBeLessThan(0.056); expect(deep).toBeLessThan(0.075);
  });
  it('leaves room between their bodies, with a hand on the other one\'s shoulder', () => { pair(WIDE, 1, 1, [0, 1], 4, (C) => { const P = C.map((c) => { const W = new Float64Array(192), D = new Float32Array(192); skeleton(c, W, D, 0, limbFix()); return Array.from({ length: 16 }, (_, k) => [W[k * 12 + 3], W[k * 12 + 7], W[k * 12 + 11]]); }); for (const j of [0, 1, 2]) expect(far(P[0][j], P[1][j])).toBeGreaterThan(0.3); for (const i of [0, 1]) expect(Math.min(far(P[i][i ? 6 : 9], P[1 - i][i ? 7 : 4]), far(P[i][i ? 9 : 6], P[1 - i][i ? 4 : 7]))).toBeLessThan(0.26); /* one arm over the other, not through it */ const seg = (p: number[][], up: number) => [[p[up], p[up + 1]], [p[up + 1], p[up + 2]]], on = (s: number[][], k: number) => s[0].map((v, e) => v + (s[1][e] - v) * k); let gap = 9; for (const a of seg(P[0], 7)) for (const c of seg(P[1], 4)) for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1; v += 0.1) gap = Math.min(gap, far(on(a, u), on(c, v))); expect(gap).toBeGreaterThan(0.09); for (const p of P) for (const q of p) expect(q[1] - WIDE.top).toBeGreaterThan(0.01); }); });
});

describe('the beds in the city', () => {
  const BEDS: RoomKind[] = [...HOMES, 'hq']; let world: Awaited<ReturnType<typeof furnish>>; beforeAll(async () => { world = await furnish(BEDS); }, 30000);
  it.each(BEDS)('are wide enough for two, and say truthfully on which sides there is floor: %s', (k) => { const R = world.rooms[k], b = R.bed!; expect(b.w).toBeGreaterThanOrEqual(1.25); const q = beside({ ...b, side: -b.side as 1 }), free = clear(world.phys, q.x, q.z, 0.3) && walkable(world.phys, R).some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 0.12); expect(!!b.both).toBe(free); });
});
