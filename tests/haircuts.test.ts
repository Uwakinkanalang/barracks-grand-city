import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unsqueeze } from '../src/render/squeeze';
import { HAIR_NAMES, lookFrom } from '../src/render/characters';
import { COSTUME_PARTS, PARTS } from '../src/render/people';
import { newProfile } from '../src/core/store';
// @ts-ignore: plain JavaScript, shared with the server
import { cleanLook } from '../server/clean.mjs';

const base = newProfile().look, bin = (n: string) => { const b = fs.readFileSync(new URL(`../src/assets/${n}.bin`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const parts = (l: { parts: number[] }) => l.parts.map((p) => PARTS[p] as string), NEW = [7, 8, 9, 10, 11];
interface Lod { n: number; p: number }
describe('the haircuts to choose from', () => {
  it('are twelve, each with its own name and its own model', () => { expect(new Set(HAIR_NAMES).size).toBe(12); for (let i = 1; i < HAIR_NAMES.length; i++) for (const gender of [0, 1] as const) expect(parts(lookFrom({ ...base, gender, hair: i, accessory: 0 })), HAIR_NAMES[i]).toContain('hair' + i); });
  it('are all kept by the server, and nothing beyond them', () => { for (let i = 0; i < HAIR_NAMES.length; i++) expect(cleanLook({ ...base, hair: i }).hair).toBe(i); expect(cleanLook({ ...base, hair: 99 }).hair).toBe(HAIR_NAMES.length - 1); });
  it('the later ones come with the costumes, and until then someone has a cut that is already there', () => { for (const i of NEW) { expect(COSTUME_PARTS.has(('hair' + i) as never)).toBe(true); const l = lookFrom({ ...base, hair: i }); expect(l.spare, HAIR_NAMES[i]).toBeTruthy(); expect(parts(l.spare!).filter((p) => COSTUME_PARTS.has(p as never))).toEqual([]); expect(parts(l.spare!).some((p) => p.startsWith('hair'))).toBe(true); expect(l.spare!.hair).toBeLessThan(7); } });
  it('do not stick through a cap or a helmet', () => { for (const i of [4, 5, 6, 7, 8, 9]) for (const hat of [1, 32]) expect(parts(lookFrom({ ...base, hair: i, accessory: hat })), HAIR_NAMES[i]).toContain('hair2'); });
  it('leave the eyes free, cover the crown and stay near the head', async () => {
    const { head, body } = await unsqueeze<{ items: Record<string, Lod[]> }>(bin('wardrobe')); for (const i of NEW) for (const [k, l] of head.items['hair' + i].entries()) {
      const P = new Int16Array(body, l.p, l.n * 4); let eyes = 0, top = 0, far = 0; for (let v = 0; v < l.n; v++) { const x = P[v * 4] / 16000, y = P[v * 4 + 1] / 16000, z = P[v * 4 + 2] / 16000; if (z > 0.055 && y > 1.635 && y < 1.692 && Math.abs(x) < 0.05) eyes++; if (y > 1.8) top++; if (Math.hypot(x, z) > 0.26 || y > 1.9 || y < 1.38) far++; }
      expect(eyes, `${HAIR_NAMES[i]} in the eyes, level ${k}`).toBe(0); expect(top, HAIR_NAMES[i]).toBeGreaterThan(2); expect(far, HAIR_NAMES[i]).toBe(0); }
  });
});
