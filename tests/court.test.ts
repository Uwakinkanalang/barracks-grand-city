import { beforeAll, describe, expect, it } from 'vitest';
import { COURT, FENCE, HOOPS, SPOTS } from '../server/hoops.mjs';
import { COURT_Y, courtFence, generateCity, groundHeight, surfaceOf } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { Physics, RAPIER } from '../src/game/physics';
import { Walker } from '../src/game/walker';

const city = generateCity(), nav = new Nav(city), surface = surfaceOf(city.ground); let phys: Physics;
beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); phys.world.step(); });
/** Walk in a straight line for a while and say where that ends, measured from the middle of the court. */
const walk = (x: number, z: number, dx: number, dz: number, s = 3) => { const w = new Walker(phys); w.place(COURT.x + x, COURT_Y + 0.02, COURT.z + z); w.x = COURT.x + x; w.y = COURT_Y + 0.02; w.z = COURT.z + z; for (let i = 0; i < s * 60; i++) { const m = w.move(dx * 4, -2, dz * 4, 1 / 60, groundHeight(w.x, w.z), false); w.x += m.x; w.y += m.y; w.z += m.z; phys.world.step(); } return { x: w.x - COURT.x, z: w.z - COURT.z }; };
describe('the basketball court', () => {
  it('can be found on the map, with its sign just outside a gate', () => { const q = city.pois.find((p) => p.type === 'court')!; expect(q).toBeTruthy(); expect(Math.abs(q.z - COURT.z)).toBeGreaterThan(FENCE.z); expect(Math.hypot(q.x - COURT.x, q.z - COURT.z)).toBeLessThan(18); });
  it('is level, and nothing stands on it', () => { for (let x = -FENCE.x; x <= FENCE.x; x += 1) for (let z = -FENCE.z; z <= FENCE.z; z += 1) { expect(surface(COURT.x + x, COURT.z + z)).toBeCloseTo(COURT_Y, 5); expect(nav.inside(COURT.x + x, COURT.z + z, 0.3)).toBe(false); } for (const p of [...city.props, ...city.tags, ...city.slots]) expect(Math.abs(p.x - COURT.x) < FENCE.x + 0.5 && Math.abs(p.z - COURT.z) < FENCE.z + 0.5, JSON.stringify(p)).toBe(false); });
  it('lets people in through its gates and nowhere else', () => { expect(walk(-17, 5, 1, 0).x).toBeGreaterThan(-9); expect(walk(0, 11, 0, -1).z).toBeLessThan(4); expect(walk(-17, -3, 1, 0).x).toBeLessThan(-FENCE.x); expect(walk(7, 11, 0, -1).z).toBeGreaterThan(FENCE.z); expect(walk(7, 0, 0, -1).z).toBeGreaterThan(-FENCE.z); });
  it('has a fence all the way round apart from the gates', () => { const total = courtFence().reduce((a, f) => a + Math.hypot(f.x2 - f.x1, f.z2 - f.z1), 0); expect(total).toBeGreaterThan(4 * (FENCE.x + FENCE.z) - 8); });
  it('keeps the hoop posts solid', () => { expect(walk(COURT.half - 2, 0, 1, 0).x).toBeLessThan(COURT.half + 0.4); });
  it('has room to stand at every ball', () => { for (const [x, z] of SPOTS) expect(Math.abs(walk(x, z, 0, 0, 0.5).x - x)).toBeLessThan(0.05); expect(HOOPS).toHaveLength(2); });
});
