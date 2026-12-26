import fs from 'node:fs';
import { loadPeople, sculpt } from '../src/render/people';
import { unsqueeze } from '../src/render/squeeze';
import { BONES, limbFix, skeleton, type CharView } from '../src/render/characters';

/** Load the sculpted people from disk, then measure them the way the graphics card draws them. */
export async function setup() { const b = fs.readFileSync(new URL('../src/assets/people.bin', import.meta.url)), real = globalThis.fetch; globalThis.fetch = (async () => ({ arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })) as never; await loadPeople('people'); globalThis.fetch = real; const { head, body } = await unsqueeze<{ items: Record<string, Lod[]> }>(whole()); raw = { items: head.items, body }; }
const W = new Float64Array(BONES * 12), D = new Float32Array(BONES * 12);
interface Lod { n: number; p: number; q: number; m: number; s: number }
let raw: { items: Record<string, Lod[]>; body: ArrayBuffer } | null = null;
const whole = () => { const b = fs.readFileSync(new URL('../src/assets/people.bin', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const file = () => { if (!raw) throw new Error('Call setup() first'); return raw; };
/** Lowest drawn point of each shoe, in world metres. */
export function soles(c: CharView, shoe: 'sneakers' | 'boots') {
  void sculpt; skeleton(c, W, D, 0, limbFix()); const { items, body } = file(), l = items[shoe][0], P = new Int16Array(body, l.p, l.n * 4), Q = new Int8Array(body, l.q, l.n * 4), M = new Int8Array(body, l.m, l.n * 4), S = new Uint8Array(body, l.s, l.n * 4), low = [9, 9];
  for (let v = 0; v < l.n; v++) { const i = v * 4, k = c.look.gender, f = (P[i + 3] / 32000) * c.look.bulk * (c.look.bulk > 0 ? 0.034 : 0.02), p = [0, 1, 2].map((e) => P[i + e] / 16000 + M[i + e] * 0.001 * k + (Q[i + e] / 127) * f), w = S[i + 2] / 255, y = (b: number) => D[b * 12 + 4] * p[0] + D[b * 12 + 5] * p[1] + D[b * 12 + 6] * p[2] + D[b * 12 + 7], h = y(S[i]) * w + y(S[i + 1]) * (1 - w), side = p[0] > 0 ? 0 : 1; if (h < low[side]) low[side] = h; }
  return low;
}

/** The point of each shoe that is lowest right now, and where that same point of the shoe is in the world. */
export function prints(c: CharView, shoe: 'sneakers' | 'boots', mark?: number[]) {
  skeleton(c, W, D, 0, limbFix()); const { items, body } = file(), l = items[shoe][0], P = new Int16Array(body, l.p, l.n * 4), Q = new Int8Array(body, l.q, l.n * 4), M = new Int8Array(body, l.m, l.n * 4), S = new Uint8Array(body, l.s, l.n * 4), low = [9, 9], id = [-1, -1];
  const at = (v: number, row: number) => { const i = v * 4, k = c.look.gender, f = (P[i + 3] / 32000) * c.look.bulk * (c.look.bulk > 0 ? 0.034 : 0.02), p = [0, 1, 2].map((e) => P[i + e] / 16000 + M[i + e] * 0.001 * k + (Q[i + e] / 127) * f), w = S[i + 2] / 255, y = (b: number) => D[b * 12 + row * 4] * p[0] + D[b * 12 + row * 4 + 1] * p[1] + D[b * 12 + row * 4 + 2] * p[2] + D[b * 12 + row * 4 + 3]; return y(S[i]) * w + y(S[i + 1]) * (1 - w); };
  for (let v = 0; v < l.n; v++) { const h = at(v, 1), side = P[v * 4] > 0 ? 0 : 1; if (h < low[side]) { low[side] = h; id[side] = v; } }
  return { low, id, was: mark?.map((v) => [at(v, 0), at(v, 1), at(v, 2)]), now: id.map((v) => [at(v, 0), at(v, 1), at(v, 2)]) };
}
/** Every drawn point of one part of someone, in the world. */
export function drawn(c: CharView, part: string) {
  skeleton(c, W, D, 0, limbFix()); const { items, body } = file(), l = items[part][0], P = new Int16Array(body, l.p, l.n * 4), Q = new Int8Array(body, l.q, l.n * 4), M = new Int8Array(body, l.m, l.n * 4), S = new Uint8Array(body, l.s, l.n * 4), out: number[][] = [];
  for (let v = 0; v < l.n; v++) { const i = v * 4, k = c.look.gender, f = (P[i + 3] / 32000) * c.look.bulk * (c.look.bulk > 0 ? 0.034 : 0.02), p = [0, 1, 2].map((e) => P[i + e] / 16000 + M[i + e] * 0.001 * k + (Q[i + e] / 127) * f), w = S[i + 2] / 255; out.push([0, 1, 2].map((row) => { const at = (b: number) => D[b * 12 + row * 4] * p[0] + D[b * 12 + row * 4 + 1] * p[1] + D[b * 12 + row * 4 + 2] * p[2] + D[b * 12 + row * 4 + 3]; return at(S[i]) * w + at(S[i + 1]) * (1 - w); })); }
  return out;
}
