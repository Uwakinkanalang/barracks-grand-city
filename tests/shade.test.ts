import { describe, expect, it } from 'vitest';
import { shadeUnder } from '../src/render/shade';
import { VEHICLES } from '../src/render/vehicleSpecs';

const spec = (id: string) => VEHICLES.find((v) => v.id === id)!;
describe('the soft shadow under a vehicle', () => {
  it('reaches a little past the body on every side, for every vehicle', () => { for (const s of VEHICLES) { const q = shadeUnder(s, 4, 1)!; expect(q.a, s.id).toBeGreaterThan(0.5); if (s.kind !== 'moto') { expect(q.w / 2 - Math.abs(q.x), s.id).toBeGreaterThan(s.wid / 2 - 0.3); expect(q.w, s.id).toBeLessThan(s.wid + 1.2); } expect(q.l, s.id).toBeGreaterThan(s.len * 0.95); expect(q.l, s.id).toBeLessThan(s.len + 1.4); } });
  it('is narrow under a motorbike', () => { expect(shadeUnder(spec('wasp'), 4, 1)!.w).toBeLessThan(1.3); });
  it('fades as the wheels leave the road, and is gone in the air or upside down', () => { const a = (n: number, up = 1) => shadeUnder(spec('marlowe'), n, up)?.a ?? 0; expect(a(2)).toBeLessThan(a(4)); expect(a(2)).toBeGreaterThan(0); expect(a(0)).toBe(0); expect(a(4, 0.1)).toBe(0); });
});
