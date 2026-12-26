import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unsqueeze } from '../src/render/squeeze';

interface Level { n: number; i: number; w: number; idx: number }
// A model file cut short by a crash keeps its size but turns to zeros, which draws as nothing at all.
describe.each(['cars', 'jeeps', 'people', 'props'])('%s.bin', async (name) => {
  const b = fs.readFileSync(new URL(`../src/assets/${name}.bin`, import.meta.url)), { head, body } = await unsqueeze<{ items: Record<string, Level[]> }>(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
  it('has complete geometry in every detail level', () => {
    const broken: string[] = [];
    for (const [item, levels] of Object.entries(head.items)) levels.forEach((l, k) => {
      const idx = l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i); let top = 0; for (const v of idx) if (v > top) top = v;
      if (!l.i || top !== l.n - 1) broken.push(`${item}, level ${k}`);
    });
    expect(Object.keys(head.items).length).toBeGreaterThan(5); expect(broken).toEqual([]);
  });
});
