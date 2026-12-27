import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unsqueeze } from '../src/render/squeeze';
// @ts-ignore: plain JavaScript, used by the sculpting tools
import { pack, squeeze } from '../tools/sdf.mjs';

const exact = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
describe('model files', () => {
  it('come out of the squeeze exactly as they went in', async () => {
    const n = 3000, p = new Int16Array(n * 4).map((_, i) => Math.sin(i * 0.01) * 16000), q = new Int8Array(n * 4).map((_, i) => i % 127), f = new Float32Array(n * 3).map((_, i) => i * 0.37), idx = new Uint32Array(5997 * 3).map((_, i) => (Math.floor(i / 3) + (i % 3)) % n);
    const plain = pack({ thing: [{ count: n, idx, attrs: { p, q, f } }] }, { arm: 0.7 }), small = await squeeze(plain), { head, body } = await unsqueeze<{ arm: number; items: Record<string, { n: number; i: number; w: number; idx: number; p: number; q: number; f: number }[]> }>(exact(small)), l = head.items.thing[0];
    expect(small.length).toBeLessThan(plain.length * 0.7); expect(head.arm).toBe(0.7); expect([...new Int16Array(body, l.p, n * 4)]).toEqual([...p]); expect([...new Int8Array(body, l.q, n * 4)]).toEqual([...q]); expect([...new Float32Array(body, l.f, n * 3)]).toEqual([...f]);
    const out = new Uint16Array(body, l.idx, l.i), tri = (a: ArrayLike<number>, i: number) => { const t = [a[i], a[i + 1], a[i + 2]], k = t.indexOf(Math.min(...t)); return [...t.slice(k), ...t.slice(0, k)].join(); }; expect(l.i).toBe(idx.length); for (let i = 0; i < idx.length; i += 3) if (tri(out, i) !== tri(idx, i)) throw new Error('triangle ' + i / 3 + ' differs');
  });
  it('are small enough for a phone: all people, cars, props and the kitchen together, which is what has to arrive before anyone can play', () => { const size = ['people', 'cars', 'jeeps', 'props', 'kitchen'].map((n) => fs.statSync(new URL(`../src/assets/${n}.bin`, import.meta.url)).size); expect(size.reduce((a, b) => a + b)).toBeLessThan(14.5 * 1048576); });
  it('still opens a file that was never squeezed', async () => { const { head } = await unsqueeze<{ items: object }>(exact(pack({ a: [{ count: 3, idx: new Uint32Array([0, 1, 2]), attrs: { p: new Int16Array(12) } }] }))); expect(Object.keys(head.items)).toEqual(['a']); });
});
