import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { Rig, lookFrom, treadsOf, type CharView } from '../src/render/characters';
import { setup } from './people';

beforeAll(setup);
const look = lookFrom({ ...newProfile().look, outfit: 'dusk', gender: 0 }), person = (set: (r: Rig) => void, n = 60) => { const rig = new Rig(), c: CharView = { x: 5, y: 0.2, z: -3, heading: 0.7, rig, look }; set(rig); for (let i = 0; i < n; i++) rig.update(1 / 60); return c; };
describe('the shade under someone\'s shoes', () => {
  it('lies on the ground below both feet', () => { const f = treadsOf(person(() => {})); expect(f).toHaveLength(2); for (const s of f) { expect(s.y).toBeCloseTo(0.2, 2); expect(Math.hypot(s.x - 5, s.z + 3)).toBeLessThan(0.35); expect(s.size).toBeGreaterThan(0.85); } expect(Math.hypot(f[0].x - f[1].x, f[0].z - f[1].z)).toBeGreaterThan(0.12); });
  it('shrinks under a lifted foot', () => { const c = person((r) => r.speed = 4.6, 30); let least = 1; for (let i = 0; i < 60; i++) { c.rig.update(1 / 60); const f = treadsOf(c); least = Math.min(least, f[0]?.size ?? 0); } expect(least).toBeLessThan(0.4); });
  it('is absent in the air, in water and in a seat', () => { for (const s of ['air', 'swim', 'sit', 'ride'] as const) expect(treadsOf(person((r) => r.stance = s)), s).toEqual([]); });
});
