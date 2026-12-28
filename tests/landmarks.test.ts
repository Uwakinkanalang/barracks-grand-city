import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Footholds } from '../src/game/footholds';
import { G_CAR, G_LEDGE, G_STATIC, Physics, RAPIER } from '../src/game/physics';
import { Walker } from '../src/game/walker';
import { ARCH, CHURCH, CURB, MONUMENT, REDHOTEL, generateCity, groundHeight } from '../src/world/citymap';
import { Mould } from '../src/world/mould';

const city = generateCity(), DT = 1 / 60, C = CHURCH, R = REDHOTEL, high = CURB + R.h; let phys: Physics, holds: Footholds, mould: Mould;
beforeAll(async () => {
  const pen: any = new Proxy({}, { get: (o: any, k: string) => (k in o ? o[k] : k === 'measureText' ? (t: string) => ({ width: String(t).length * 20 }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k.startsWith('create') ? () => ({ addColorStop: () => {}, data: new Uint8ClampedArray(4) }) : () => {}), set: (o: any, k: string, v) => { o[k] = v; return true; } }); vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }), createElementNS: () => ({ style: {} }) });
  await RAPIER.init(); const { landmarks } = await import('../src/world/manila'), { redHotel } = await import('../src/world/redhotel'); mould = new Mould(); landmarks(mould); redHotel(mould); phys = new Physics(city, []); holds = new Footholds(phys, { lumps: mould.list, houses: [], placed: [] }); phys.world.step();
}, 60000);
const at = (x: number, z: number) => { holds.settle(x, z); phys.world.step(); };
const top = (x: number, z: number, from = 60, mask = G_STATIC | G_LEDGE) => { const t = phys.cast(x, from, z, 0, -1, 0, from, mask); return from - t; };
const drop = (x: number, y: number, z: number) => { at(x, z); const w = new Walker(phys); w.place(x, y, z); phys.world.step(); for (let i = 0; i < 90; i++) { w.move(0, w.grounded ? -1.5 : -6, 0, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } return w; };

describe('landmarks are solid too', () => {
  it('the church: its roof, its dome and both towers', () => { at(C.x, C.z); const y = CURB + C.h; expect(top(C.x + 4, C.z + 5)).toBeGreaterThan(y + 1); expect(top(C.x + 4, C.z + 5)).toBeLessThan(y + 4.2); expect(top(C.x, C.z - 6)).toBeGreaterThan(y + 9); for (const s of [-1, 1]) expect(top(C.x + (s * (C.w + C.tower)) / 2, C.z + C.d / 2 - C.tower / 2)).toBeGreaterThan(CURB + 20); });
  it('someone who lands on its roof stays on it', () => { const w = drop(C.x + 4, CURB + C.h + 5, C.z + 5); expect(w.y).toBeGreaterThan(CURB + C.h + 0.4); });
  it('the monument and the arch', () => { at(MONUMENT.x, MONUMENT.z); expect(top(MONUMENT.x, MONUMENT.z - 0.2)).toBeGreaterThan(13); at(ARCH.x, ARCH.z); expect(top(ARCH.x + 3, ARCH.z)).toBeGreaterThan(9); });
  it('the roof of the Usap Lang, with its wall, its rooms and its machines', () => { at(R.x, R.z); expect(top(R.x - R.w / 2 + 0.14, R.z)).toBeCloseTo(high + 0.9, 1); expect(top(R.x - 6, R.z - 5)).toBeCloseTo(high + 2.7, 1); expect(top(R.x + 2.5, R.z - 5)).toBeGreaterThan(high + 1.6); expect(top(R.x + 5, R.z + 5)).toBeCloseTo(high, 1); });
  it('and the golden roof over its door', () => { at(R.x, R.z); expect(top(R.door, R.z + R.d / 2 + 2.5, 12)).toBeGreaterThan(R.ground); expect(drop(R.door, 12, R.z + R.d / 2 + 2.5).y).toBeGreaterThan(R.ground); });
  it('but the way in stays open, and cars, shots and cameras pass under and through as before', () => {
    at(R.door, R.z + R.d / 2); const front = R.z + R.d / 2; for (let z = front + 0.6; z < front + 6; z += 0.4) for (const h of [0.5, 1, 1.7]) for (let a = 0; a < 6.28; a += 0.8) expect(phys.cast(R.door, CURB + h, z, Math.sin(a), 0, Math.cos(a), 0.4, G_LEDGE), `${z}`).toBe(-1);
    const bay = R.x + R.w / 2 - R.bay / 2; at(bay, R.z); expect(phys.cast(bay, 1.6, front + 6, 0, 0, -1, 30, G_STATIC | G_LEDGE | G_CAR)).toBe(-1); expect(mould.list.every((l) => l.ledge)).toBe(true);
  });
  it('without costing much', () => { holds.settle(9000, 9000); const t = performance.now(); holds.settle(C.x, C.z); holds.settle(R.x, R.z); expect(mould.list.length).toBeLessThan(6000); expect(performance.now() - t).toBeLessThan(120); });
});
