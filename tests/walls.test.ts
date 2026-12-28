import fs from 'node:fs';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { F } from '../src/world/citymap';
import { ACROSS, GROUNDS, LAYERS, cut } from '../src/render/walls';

const asset = (n: string) => new URL(`../src/assets/${n}`, import.meta.url);
/** A grey, 8 bit PNG without interlacing. */
function grey(n: string): { w: number; h: number; at: (x: number, y: number) => number } {
  const b = fs.readFileSync(asset(n)), w = b.readUInt32BE(16), h = b.readUInt32BE(20); expect([b[24], b[25], b[28]]).toEqual([8, 0, 0]); const parts: any[] = []; for (let p = 8; p < b.length; ) { const l = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + l)); p += l + 12; }
  const raw = zlib.inflateSync((globalThis as any).Buffer.concat(parts)), out = new Uint8Array(w * h); for (let y = 0; y < h; y++) { const f = raw[y * (w + 1)]; for (let x = 0; x < w; x++) { const i = y * w + x, a = x ? out[i - 1] : 0, u = y ? out[i - w] : 0, c = x && y ? out[i - w - 1] : 0, e = a + u - c, pa = Math.abs(e - a), pu = Math.abs(e - u), pc = Math.abs(e - c); out[i] = raw[y * (w + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][f]; } }
  return { w, h, at: (x, y) => out[y * w + x] };
}
/** Points on the window panes of one cell, and points that are wall: lamps, grilles and air conditioners are placed by these. */
const PANES: Record<number, { on: number[][]; off: number[][] }> = {
  [F.glass]: { on: [[60, 100], [190, 100]], off: [[128, 100], [60, 232]] }, [F.darkGlass]: { on: [[30, 140], [128, 140], [220, 140]], off: [[128, 12]] }, [F.ribbon]: { on: [[30, 116], [128, 116], [220, 116]], off: [[128, 30], [128, 220]] }, [F.brick]: { on: [[100, 150], [158, 150], [100, 86]], off: [[40, 130], [220, 130], [128, 30], [128, 230]] }, [F.stucco]: { on: [[95, 130], [165, 130]], off: [[30, 130], [128, 225], [128, 130]] },
  [F.deco]: { on: [[90, 92], [170, 92]], off: [[30, 130], [128, 20], [128, 225]] }, [F.stone]: { on: [[106, 160], [150, 160], [106, 70]], off: [[60, 130], [128, 230]] }, [F.siding]: { on: [[98, 74], [156, 74]], off: [[40, 130], [220, 130], [128, 225]] }, [F.shop]: { on: [[60, 150], [190, 150]], off: [[128, 30], [128, 243]] }, [F.balcony]: { on: [[80, 80], [170, 80], [80, 180]], off: [[20, 130], [235, 130], [128, 250]] },
};
describe('the walls of the city', () => {
  it('have their glass where the lamps behind it are', () => {
    const g = grey('walls-glass.png'), T = g.w / ACROSS; expect(g.w).toBe(g.h);
    for (const [l, { on, off }] of Object.entries(PANES)) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const at = ([x, y]: number[]) => g.at(((+l % ACROSS) + (x + i * 256) / 512) * T | 0, (Math.floor(+l / ACROSS) + (y + j * 256) / 512) * T | 0); for (const p of on) expect(at(p), `wall ${l}, glass at ${p}`).toBe(255); for (const p of off) expect(at(p), `wall ${l}, no glass at ${p}`).toBe(0); }
    for (const l of [F.plain, F.roof, F.garage, F.yero]) for (let k = 0; k < 400; k++) expect(g.at((l % ACROSS) * T + ((k * 37) % T), Math.floor(l / ACROSS) * T + ((k * 91) % T))).toBe(0);
  });
  it('arrive quickly, and phones get a smaller picture', () => { const kb = (n: string) => fs.statSync(asset(n)).size / 1024; expect(kb('walls.webp')).toBeLessThan(2600); expect(kb('walls-small.webp')).toBeLessThan(700); expect(kb('walls-relief.webp')).toBeLessThan(900); expect(kb('walls-glass.png')).toBeLessThan(80); expect(kb('walls-small.webp')).toBeGreaterThan(60); expect(kb('ground.webp')).toBeLessThan(2600); expect(kb('ground-small.webp')).toBeLessThan(700); expect(kb('ground-small.webp')).toBeGreaterThan(60); expect(kb('ground-relief.webp')).toBeLessThan(900); });
  it('the ground is made in the order the game reads it', () => { const py = fs.readFileSync(new URL('../tools/ground.py', import.meta.url), 'utf8') as string; expect(py.match(/NAMES = \[(.*?)\]/)![1].replace(/[' ]/g, '').split(',')).toEqual([...GROUNDS]); });
  it('are cut out of the picture one by one, the right way up', () => {
    const R = 4, W = R * ACROSS, px = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) px.set([x, y, 7, 255], (y * W + x) * 4);
    const read = (x: number, y: number, w: number, h: number) => { const o = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) o.set(px.subarray(((y + j) * W + x) * 4, ((y + j) * W + x + w) * 4), j * w * 4); return o; };
    const out = cut(read, R, (x, y, w, h) => { const o = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) o[i * 4] = x + (i % w) === 5 && y + Math.floor(i / w) === 6 ? 255 : 0; return o; }); expect(out.length).toBe(R * R * 4 * LAYERS);
    for (const l of [0, 5, 14]) for (const [x, y] of [[0, 0], [3, 1]]) { const i = (l * R * R + y * R + x) * 4; expect([out[i], out[i + 1], out[i + 2]]).toEqual([(l % ACROSS) * R + x, Math.floor(l / ACROSS) * R + R - 1 - y, 7]); }
    const glass = [...out].map((v, i) => (i % 4 === 3 && v ? i : -1)).filter((i) => i >= 0); expect(glass).toEqual([(5 * R * R + (R - 1 - 2) * R + 1) * 4 + 3]);
  });
});
