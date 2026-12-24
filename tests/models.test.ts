import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Level { n: number; i: number; w: number; idx: number }
// A model file cut short by a crash keeps its size but turns to zeros, which draws as nothing at all.
describe.each(['cars', 'people', 'props'])('%s.bin', (name) => {
  const b = fs.readFileSync(new URL(`../src/assets/${name}.bin`, import.meta.url)), size = b.readUInt32LE(0), head = JSON.parse(b.toString('utf8', 4, 4 + size)) as { items: Record<string, Level[]> }, body = b.buffer.slice(b.byteOffset + 4 + size, b.byteOffset + b.length);
  it('has complete geometry in every detail level', () => {
    const broken: string[] = [];
    for (const [item, levels] of Object.entries(head.items)) levels.forEach((l, k) => {
      const idx = l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i); let top = 0; for (const v of idx) if (v > top) top = v;
      if (!l.i || top !== l.n - 1) broken.push(`${item}, level ${k}`);
    });
    expect(Object.keys(head.items).length).toBeGreaterThan(5); expect(broken).toEqual([]);
  });
});
