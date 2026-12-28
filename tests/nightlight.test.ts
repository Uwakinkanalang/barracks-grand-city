import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { F } from '../src/world/citymap';

/** A stand-in for the browser's canvas: it draws nothing, and gives back black pictures of the right size. */
function pen(c: { width: number; height: number }) {
  const own: Record<string, unknown> = { canvas: c, measureText: () => ({ width: 10 }), getImageData: (_x: number, _y: number, w: number, h: number) => { return { data: new Uint8ClampedArray(w * h * 4) }; } }, other = () => { return { addColorStop() {} }; };
  return new Proxy(own, { get: (o, k) => { return k in o ? o[k as string] : other; }, set: (o, k, v) => { o[k as string] = v; return true; } });
}
beforeAll(() => { vi.stubGlobal('document', { createElement: () => { const c = { width: 1, height: 1, getContext: () => pen(c) }; return c; } }); });
afterAll(() => { vi.unstubAllGlobals(); });

describe('the light in the windows after dark', () => {
  it('has a picture for every kind of wall and roof, so that none borrows the windows of another', async () => {
    const { glowArray } = await import('../src/render/textures'); expect((glowArray().image as { depth: number }).depth).toBeGreaterThan(Math.max(...Object.values(F)));
  });
});
