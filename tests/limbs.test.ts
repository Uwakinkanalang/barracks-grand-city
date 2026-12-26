import { describe, expect, it } from 'vitest';
import { angles, euler, solve, trace, type Aim, type Mat, type Vec } from '../src/render/limbs';

const aim = (o: Partial<Aim> = {}): Aim => ({ bend: 0, twist: 0, roll: 0, nod: 0, look: 0, feet: [[0.1, -0.8, 0.05], [-0.1, -0.8, -0.05]], toes: [0, 0], toeOut: [0, 0], knees: [[0, 0, 1], [0, 0, 1]], hands: [[0.24, 0.05, 0.1], [-0.24, 0.05, 0.1]], elbows: [[0.3, -0.3, -1], [-0.3, -0.3, -1]], wrists: [[0, 0, 0], [0, 0, 0]], ...o });
const off = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
describe('reaching with hands and feet', () => {
  it('puts ankles and wrists exactly where they were asked to be, whatever the back does', () => {
    const t = new Float32Array(48);
    for (const o of [{}, { bend: 0.6, roll: 0.3 }, { twist: -0.5, bend: -0.1 }, { feet: [[0.2, -0.1, 0.62], [-0.15, 0.1, 0.55]] as [Vec, Vec] }, { hands: [[0.3, 0.35, 0.4], [-0.1, 0.4, 0.45]] as [Vec, Vec], bend: 0.3 }]) { const q = aim(o); solve(q, t); const r = trace(t); for (const i of [0, 1]) { expect(off(r.feet[i], q.feet[i])).toBeLessThan(0.002); expect(off(r.hands[i], q.hands[i])).toBeLessThan(0.002); } }
  });
  it('bends knees and elbows the right way, and points them where asked', () => { const t = new Float32Array(48); solve(aim({ feet: [[0.1, -0.5, 0.1], [-0.1, -0.5, 0.1]] }), t); expect(t[33]).toBeGreaterThan(0.5); expect(t[42]).toBeGreaterThan(0.5); expect(t[15]).toBeLessThan(0); expect(t[24]).toBeLessThan(0); for (const k of trace(t).knees) expect(k[2]).toBeGreaterThan(0.2); });
  it('stretches toward something out of reach instead of breaking', () => { const t = new Float32Array(48); solve(aim({ hands: [[1.5, 1, 1.5], [-0.2, 0, 0]] }), t); for (const v of t) expect(Number.isFinite(v)).toBe(true); expect(Math.abs(t[15])).toBeLessThan(0.15); });
  it('keeps the soles flat and the head where it looks', () => { const t = new Float32Array(48); solve(aim({ bend: 0.7, nod: 0.1, look: 0.4, feet: [[0.1, -0.6, 0.3], [-0.1, -0.7, 0]] }), t); const H = trace(t).head as Mat, want = euler(0.1, 0.4, 0); H.forEach((v, i) => expect(v).toBeCloseTo(want[i], 4)); });
  it('lifts a knee past level smoothly, and says so in its angles', () => { const t = new Float32Array(48); let last: Vec | null = null, jump = 0; for (let k = 0; k <= 60; k++) { solve(aim({ knees: [[0, 0.8, 0.6], [0, 0, 1]], feet: [[0.14, -0.6 + k * 0.008, 0.35], [-0.1, -0.8, 0]] }), t); const n = trace(t).knees[0]; if (last) jump = Math.max(jump, off(n, last)); last = n; expect(Math.abs(t[31])).toBeLessThan(1.6); } expect(t[30]).toBeLessThan(-1.7); expect(jump).toBeLessThan(0.03); });
  it('reads back the angles it was given', () => { const o: number[] = []; for (const a of [[0.3, 0.5, -0.4], [-1.9, 0.2, 0.1], [2.2, -0.3, 0.2]]) { angles(euler(a[0], a[1], a[2]), 0, o); a.forEach((v, i) => expect(o[i]).toBeCloseTo(v, 4)); } });
});
