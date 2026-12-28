import { beforeAll, describe, expect, it } from 'vitest';
import { RAPIER, Physics } from '../src/game/physics';
import { generateCity, CURB } from '../src/world/citymap';
import { WALLS, WALL_H, walks } from '../src/world/land';
import { landTriangles } from '../src/world/landMesh';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, landTriangles()); phys.world.step(); });

describe('the solid city', () => {
  it('is a handful of shapes, however many houses it has, because each one costs time in every step', () => { expect(phys.world.colliders.len()).toBeLessThan(40); });
  it('still stops people and cars where it did', () => {
    for (const b of city.buildings.filter((q) => q.y === 0 || q.y < 0.3).slice(0, 80)) { const d = phys.cast(b.x, b.y + b.h + 5, b.z, 0, -1, 0, 60); expect(d).toBeGreaterThan(-1); expect(d).toBeLessThan(5.01); }
    for (const w of walks().slice(0, 400)) expect(3 - phys.cast(w.x, 3, w.z, 0, -1, 0, 9)).toBeCloseTo(CURB, 2);
    for (const w of WALLS.slice(0, 60)) expect(5 - phys.cast(w.x, 5, w.z, 0, -1, 0, 9)).toBeCloseTo(WALL_H, 2);
  });
  it('is solid all the way through', () => { const b = city.buildings.find((q) => q.w > 20 && q.y < 0.3)!; expect(phys.cast(b.x, b.y + b.h / 2, b.z, 1, 0, 0, 5)).toBe(0); });
});
