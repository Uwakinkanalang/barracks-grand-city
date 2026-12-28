import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { unpack } from '../tools/sdf.mjs';

/** Heads made from Google GNM: what they must keep from the ones before them, so that everything people wear still fits, and what is new. */
interface L { count: number; idx: Uint32Array; attrs: Record<string, Int16Array> }
const EYE = [0.0315, 1.681, 0.0735]; let P: Record<string, L[]>;
const spots = (l: L) => Array.from({ length: l.count }, (_, v) => [l.attrs.p[v * 4] / 16000, l.attrs.p[v * 4 + 1] / 16000, l.attrs.p[v * 4 + 2] / 16000]);
beforeAll(async () => { P = await unpack(new URL('../src/assets/people.bin', import.meta.url)); });

describe.each(['head', 'headf'])('%s', (name) => {
  it('is as large as before on top and at the back, so that hair and hats fit', () => { const p = spots(P[name][0]); expect(Math.max(...p.map((q) => q[1]))).toBeGreaterThan(1.801); expect(Math.max(...p.map((q) => q[1]))).toBeLessThan(1.808); expect(Math.min(...p.map((q) => q[2]))).toBeGreaterThan(-0.115); });
  it('ends in the same neck, so that collars fit', () => { const p = spots(P[name][0]).filter((q) => q[1] < 1.5); expect(p.length).toBeGreaterThan(100); for (const q of p) expect(Math.hypot(q[0], q[2] + 0.015), q.map((v) => v.toFixed(3)).join()).toBeLessThan(0.082); });
  it('has lids that lie around the eyeball and never inside it', () => { const e = spots(P.eyes[0]).filter((q) => q[0] > 0), far = Math.max(...e.map((q) => Math.hypot(q[0] - EYE[0], q[1] - EYE[1], q[2] - EYE[2]))); expect(far).toBeLessThan(0.0162); const l = P[name][0], near = spots(l).map((q, v) => ({ d: Math.hypot(Math.abs(q[0]) - EYE[0], q[1] - EYE[1], q[2] - EYE[2]), skin: l.attrs.s[v * 4 + 3] > 0 })).filter((q) => q.d < 0.02); expect(near.length).toBeGreaterThan(300); /* what is tucked in behind a lid does not count */ expect(Math.min(...near.filter((q) => q.skin).map((q) => q.d))).toBeGreaterThan(0.0143); });
  it('knows for every spot where it lies on the baked skin, with the face well inside the picture', () => { for (const l of P[name]) { const c = l.attrs.c; expect(c).toBeInstanceOf(Int16Array); expect(c.length).toBe(l.count * 2); spots(l).forEach((q, v) => { if (q[2] > 0.06 && q[1] > 1.58 && q[1] < 1.72) for (const k of [0, 1]) { expect(c[v * 2 + k] / 8192).toBeGreaterThan(0.02); expect(c[v * 2 + k] / 8192).toBeLessThan(0.98); } }); } });
  it('has four levels of detail, each much lighter than the last', () => { const t = P[name].map((l) => l.idx.length / 3); expect(t[0]).toBeGreaterThan(14000); expect(t[0]).toBeLessThan(20500); expect(t[1]).toBeLessThan(7600); expect(t[2]).toBeLessThan(2300); expect(t[3]).toBeLessThan(500); });
  it('both halves are alike', () => { const p = spots(P[name][0]), l = p.filter((q) => q[0] > 0.01).length, r = p.filter((q) => q[0] < -0.01).length; expect(Math.abs(l - r) / l).toBeLessThan(0.04); });
});
describe('what people wear on the face', () => {
  /** How far each spot of the head sticks out of something worn, seen straight from the front or straight from the side. */
  const poke = (worn: number[][], head: number[][], see: number, flat: [number, number], near: number) => { let most = -1; for (const w of worn) for (const h of head) if (Math.abs(h[flat[0]] - w[flat[0]]) < near && Math.abs(h[flat[1]] - w[flat[1]]) < near) most = Math.max(most, Math.abs(h[see]) - Math.abs(w[see])); return most; };
  const outer = (l: number[][], see: number, flat: [number, number], g: number) => { const m = new Map<string, number[]>(); for (const q of l) { const k = flat.map((c) => Math.round(q[c] / g)).join(), o = m.get(k); if (!o || Math.abs(q[see]) > Math.abs(o[see])) m.set(k, q); } return [...m.values()]; };
  it.each(['shades', 'specs'])('%s sit before the brows and outside the temples', (n) => { const g = spots(P[n][0]).filter((q) => q[0] > 0), h = spots(P.head[0]).filter((q) => q[0] > 0); expect(poke(outer(g.filter((q) => q[2] > 0.086 && q[0] < 0.056), 2, [0, 1], 0.004), h.filter((q) => q[2] > 0.06), 2, [0, 1], 0.0025)).toBeLessThan(0); expect(poke(outer(g.filter((q) => q[2] > 0.022 && q[2] < 0.078), 0, [1, 2], 0.004), h.filter((q) => q[1] > 1.682 && q[1] < 1.694), 0, [1, 2], 0.0025)).toBeLessThan(0); });
  it('the bandana covers nose and mouth', () => { const b = outer(spots(P.bandana[0]).filter((q) => q[2] > 0.05 && Math.abs(q[0]) < 0.05), 2, [0, 1], 0.004), h = spots(P.head[0]).filter((q) => q[2] > 0.05 && q[1] < 1.645 && q[1] > 1.57 && Math.abs(q[0]) < 0.045); expect(poke(b, h, 2, [0, 1], 0.0025)).toBeLessThan(-0.0005); });
});
/** The very lines the graphics card runs, read from the source and run here. */
const src = fs.readFileSync(new URL('../src/render/people.ts', import.meta.url), 'utf8'), body = /float pbLid\(vec3 r,float shut\)\{([\s\S]*?) \}\n/.exec(src)![1].replace(/vec3 e=vec3\(/, 'let e=V(').replace(/float /g, 'let ');
const smoothstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, kit = { V: (x: number, y: number, z: number) => ({ x, y, z }), length: (e: { x: number; y: number; z: number }) => Math.hypot(e.x, e.y, e.z), abs: Math.abs, max: Math.max, atan: Math.atan2, step: (e: number, v: number) => (v < e ? 0 : 1), mix: (a: number, b: number, t: number) => a + (b - a) * t, smoothstep };
const lid = new Function('r', 'shut', 'aM', ...Object.keys(kit), body) as (...a: unknown[]) => number, sign = /pbTurn\((-?)l\)\*\(p\.yz-c\)/.exec(src)![1] ? -1 : 1;
const shutting = (q: number[], part = 0) => { const a = sign * lid({ x: q[0], y: q[1], z: q[2] }, 1, { w: part }, ...Object.values(kit)), y = q[1] - EYE[1], z = q[2] - EYE[2]; return [q[0], EYE[1] + Math.cos(a) * y - Math.sin(a) * z, EYE[2] + Math.sin(a) * y + Math.cos(a) * z]; };
describe('closing the eyes', () => {
  it('brings the upper lid down to the lower one', () => { for (const n of ['head', 'headf']) { const rim = spots(P[n][0]).filter((q) => { const e = [Math.abs(q[0]) - EYE[0], q[1] - EYE[1], q[2] - EYE[2]], f = Math.atan2(e[1], e[2]); return Math.hypot(...e) < 0.0156 && Math.abs(e[0] - 0.001) < 0.006 && f > 0.05 && f < 0.3; }); expect(rim.length).toBeGreaterThan(8); for (const q of rim) { const c = shutting(q); expect(c[1] - q[1], q.map((v) => v.toFixed(4)).join()).toBeLessThan(-0.005); expect(c[1] - EYE[1]).toBeLessThan(-0.002); } } });
  it('and leaves the brows, the nose and the lower lid alone', () => { for (const q of spots(P.head[0])) { const e = [Math.abs(q[0]) - EYE[0], q[1] - EYE[1]]; if (q[1] > 1.702 || Math.abs(e[0]) > 0.0145 || e[1] < -0.0075) expect(Math.abs(shutting(q)[1] - q[1])).toBeLessThan(0.0008); } });
});
describe('the baked skin', () => {
  it('is quick to download', () => { for (const f of ['skin-relief', 'skin-tone']) { const s = fs.statSync(new URL(`../src/assets/${f}.webp`, import.meta.url)).size; expect(s).toBeGreaterThan(5000); expect(s).toBeLessThan(400_000); } });
});
