import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { Rig, lookFrom } from '../src/render/characters';
import { CURB, blockX, blockZ, generateCity, groundHeight, surfaceOf } from '../src/world/citymap';
import { Physics, RAPIER } from '../src/game/physics';
import { setup, soles } from './people';

beforeAll(async () => { await setup(); await RAPIER.init(); });
const person = (outfit: string, gender: 0 | 1) => lookFrom({ ...newProfile().look, outfit, gender });
const watch = (rig: Rig, look: ReturnType<typeof person>, shoe: 'boots' | 'sneakers', each: (low: number[]) => void) => { for (let i = 0; i < 200; i++) { rig.update(1 / 60); if (i > 50 && i % 2) each(soles({ x: 0, y: 0, z: 0, heading: 0, rig, look }, shoe)); } };

describe('feet', () => {
  it.each([['idle', 0, false], ['walk', 1.5, false], ['jog', 4.3, false], ['sprint', 6.9, false], ['crouch', 0, true], ['crouch walk', 1.9, true]] as const)('never sink into the ground: %s', (_, speed, crouch) => {
    for (const [outfit, shoe] of [['fatigue', 'boots'], ['street', 'sneakers']] as const) for (const g of [0, 1] as const) { const rig = new Rig(); rig.speed = speed; rig.crouch = crouch; let lo = 9, hi = -9; watch(rig, person(outfit, g), shoe, (l) => { lo = Math.min(lo, ...l); hi = Math.max(hi, Math.min(...l)); }); expect(lo).toBeGreaterThan(-0.004); expect(hi).toBeLessThan(speed > 5 ? 0.14 : speed > 3 ? 0.09 : 0.012); }
  });
  it.each(['handsup', 'arrest', 'phone', 'talk', 'cower'] as const)('stay on the ground while someone is posed: %s', (stance) => { const rig = new Rig(); rig.stance = stance; watch(rig, person('street', 0), 'sneakers', (l) => { expect(Math.min(...l)).toBeGreaterThan(-0.005); expect(Math.min(...l)).toBeLessThan(0.02); }); });
  it('stand with one foot up on a curb without cutting through it', () => { const rig = new Rig(); rig.under = [CURB, 0]; watch(rig, person('street', 0), 'sneakers', ([l, r]) => { expect(l).toBeGreaterThan(CURB - 0.006); expect(l).toBeLessThan(CURB + 0.03); expect(Math.abs(r)).toBeLessThan(0.01); }); });
  it('walk with one foot on the curb without cutting through it', () => { const rig = new Rig(); rig.speed = 1.6; rig.under = [CURB, 0]; watch(rig, person('fatigue', 0), 'boots', ([l, r]) => { expect(l).toBeGreaterThan(CURB - 0.012); expect(r).toBeGreaterThan(-0.006); }); });
});
describe('visible ground', () => {
  it('is solid exactly where it is drawn', () => {
    const city = generateCity(), top = surfaceOf(city.ground), phys = new Physics(city, []); phys.world.step(); let n = 0, off = 0; for (let c = 0; c < 8; c++) for (let r = 0; r < 7; r++) for (let k = 0; k < 40; k++) { const x = blockX(c) + ((k * 37) % 70) - 35 + 0.13, z = blockZ(r) + ((k * 53) % 70) - 35 + 0.17, t = phys.cast(x, 0.6, z, 0, -1, 0, 1); if (t < 0.38) continue; n++; if (Math.abs(0.6 - t - top(x, z)) > 0.012) off++; expect(top(x, z)).toBeGreaterThanOrEqual(groundHeight(x, z)); }
    expect(n).toBeGreaterThan(900); expect(off / n).toBeLessThan(0.02);
  });
});
