import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { LIPS, together, standoff, legsFor, type Hips } from '../src/render/kiss';
import { CUSHION } from '../src/game/seats';
import { Rig, lookFrom, type CharView } from '../src/render/characters';
import { drawn, setup } from './people';

beforeAll(setup);
const look = (gender: number, height = 0) => lookFrom({ ...newProfile().look, outfit: 'street', gender: gender as 0, body: [height, 0, 0, 0, 0, 0] as any });
/** The lips as they are drawn: the point of the face furthest ahead, a hand's breadth above the chin. */
const seen = (c: CharView) => { const p = drawn(c, c.look.gender ? 'headf' : 'head'), bare: CharView = { ...c, x: 0, y: 0, z: 0, heading: 0, rig: new Rig(), look: { ...c.look, scale: 1 } }; bare.rig.a.fill(0); const q = drawn(bare, c.look.gender ? 'headf' : 'head'); let best = 0; q.forEach((v, i) => { if (v[1] > 1.53 + LIPS[1] - 0.012 && v[1] < 1.53 + LIPS[1] + 0.012 && Math.abs(v[0]) < 0.012 && (v[2] > q[best][2] || best === 0)) best = i; }); return { at: p[best], rest: q[best], all: p }; };
const hipsOf = (c: CharView): Hips => ({ x: c.x, y: c.y + (0.95 + c.rig.y) * c.look.scale, z: c.z, h: c.heading, s: c.look.scale, floor: 0, seated: c.rig.stance === 'lounge' });
/** Let two people kiss for a while, the way the game does it every frame. */
function hold(A: CharView, B: CharView, secs = 3) { for (let i = 0; i < secs * 60; i++) { const [p, q] = together(hipsOf(A), hipsOf(B)); A.rig.meet = p; B.rig.meet = q; for (const c of [A, B]) c.rig.update(1 / 60); } }
const gap = (A: CharView, B: CharView) => { const p = seen(A).at, q = seen(B).at; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const person = (l: CharView['look'], x: number, z: number, heading: number, stance: 'kiss' | 'lounge', y = 0): CharView => { const rig = new Rig(); rig.stance = stance; if (y) rig.seat = y; return { x, y, z, heading, rig, look: l }; };
const SIZES: [number, number][] = [[0, -100], [0, 0], [0, 100], [1, -100], [1, 0], [1, 100]], pairs = SIZES.flatMap((a, i) => SIZES.slice(i).map((b) => [a, b] as const));

describe('a kiss', () => {
  it('eyes close while lips touch, and open again afterwards', () => {
    const la = look(0), lb = look(1), [m, n] = standoff({ s: la.scale }, { s: lb.scale }), A = person(la, 0, -m, 0, 'kiss'), B = person(lb, 0, n, Math.PI, 'kiss'); hold(A, B, 2.5); expect(A.rig.lids).toBeGreaterThan(0.9); expect(B.rig.lids).toBeGreaterThan(0.9);
    for (const c of [A, B]) { c.rig.meet = null; c.rig.stance = 'move'; } let least = 1; for (let i = 0; i < 90; i++) { A.rig.update(1 / 60); least = Math.min(least, A.rig.lids); } expect(least).toBeLessThan(0.05);
  });
  it('knows where the lips are', () => { for (const g of [0, 1]) { const q = seen(person(look(g), 0, 0, 0, 'kiss')).rest; expect(Math.abs(q[2] - LIPS[2])).toBeLessThan(0.004); } });
  it.each(pairs)('standing: lips meet for %s and %s', (a, b) => {
    const la = look(...a), lb = look(...b), [m, n] = standoff({ s: la.scale }, { s: lb.scale }), A = person(la, 0, -m, 0, 'kiss'), B = person(lb, 0, n, Math.PI, 'kiss'), up = (la.scale - lb.scale) * 1.58; A.rig.tiptoe = legsFor(up).toes; B.rig.tiptoe = legsFor(-up).toes; hold(A, B); const d = gap(A, B); expect(d).toBeLessThan(0.016); expect(m + n).toBeLessThan(0.75);
  });
  it.each([0.52, 0.64, 0.75])('side by side on a couch, %s m apart', (w) => { for (const [a, b] of pairs) { const la = look(...a), lb = look(...b), y = 0.46 + CUSHION, A = person(la, w / 2, 0, 0, 'lounge', y), B = person(lb, -w / 2, 0, 0, 'lounge', y); hold(A, B, 2); const d = gap(A, B); expect(d).toBeLessThan(0.016); } });
  it.each([0, 0.6, -1.1, 1.5])('bending down to someone in a chair, from %s rad off to the side', (side) => { for (const [a, b] of pairs.concat(pairs.map(([p, q]) => [q, p] as const))) { const la = look(...a), lb = look(...b), y = 0.46 + CUSHION, [m, n] = standoff({ s: la.scale }, { s: lb.scale, sits: y }), D = m + n, A = person(la, Math.sin(side) * D, Math.cos(side) * D, side + Math.PI, 'kiss'), B = person(lb, 0, 0, 0, 'lounge', y); hold(A, B, 2); const d = gap(A, B); expect(A.rig.meet!.back[0]).toBeLessThan(1.18); expect(d).toBeLessThan(0.016); } });
});
