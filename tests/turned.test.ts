import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { RAPIER, Physics } from '../src/game/physics';
import { Sight } from '../src/render/sight';
import { spot } from '../src/world/barrio';
import { solids } from '../src/world/blocks';
import { generateCity } from '../src/world/citymap';
import { landTriangles } from '../src/world/landMesh';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city), list = city.houses.filter((h) => h.y < 1 && h.kind !== 'court'), some = list.filter((_, i) => i % 97 === 0); let phys: Physics;
beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, landTriangles()); phys.world.step(); });

describe('houses that stand at an angle', () => {
  it('are part of the city', () => { expect(list.length).toBeGreaterThan(6000); expect(some.some((h) => Math.abs(Math.sin(h.rot * 2)) > 0.05)).toBe(true); });
  it('push people out through the nearest wall', () => {
    for (const h of some) { const [x, z] = spot(h, 0, h.d / 2 - 0.5), p = nav.pushOut({ x, z }, 0.4); expect(nav.inside(x, z)).toBe(true); const [ex, ez] = spot(h, 0, h.d / 2 + 0.4); if (!nav.inside(ex, ez, 0.4)) expect(Math.hypot(p.x - ex, p.z - ez)).toBeLessThan(0.02); }
  });
  it('stand in the way of a look through them, not of one along the street', () => { for (const h of some) { const a = spot(h, 0, h.d / 2 + 0.3), b = spot(h, 0, -h.d / 2 - 0.3); expect(nav.clear(...a, ...b)).toBe(false); const c = spot(h, -h.w / 2, h.d / 2 + 0.25), e = spot(h, h.w / 2, h.d / 2 + 0.25); if (!Array.from({ length: 41 }, (_, k) => k / 40).some((t) => nav.inside(c[0] + (e[0] - c[0]) * t, c[1] + (e[1] - c[1]) * t, 0.02))) expect(nav.clear(...c, ...e)).toBe(true); } });
  it('are walls to walk and drive into', () => { for (const h of some) { const [x, z] = spot(h, 0, h.d / 2 + 0.3), d = phys.cast(x, 1.2, z, -Math.sin(h.rot), 0, -Math.cos(h.rot), 2); expect(d).toBeCloseTo(0.3, 2); } });
  it('leave a covered court open, all but its posts', () => { const c = city.houses.find((h) => h.kind === 'court')!; expect(nav.inside(c.x, c.z)).toBe(false); expect(phys.cast(c.x, 1, c.z, Math.sin(c.rot), 0, Math.cos(c.rot), c.d / 2 - 0.5)).toBe(-1); expect(phys.cast(...(([x, z]) => [x, 1, z] as const)(spot(c, c.w / 2 - 2, 0.16 * c.d)), Math.cos(c.rot), 0, -Math.sin(c.rot), 3)).toBeCloseTo(1.4, 1); });
  it('hide what is behind them', () => {
    const one = { x: 0, z: -20, w: 14, d: 6, top: 9, rot: 0.6 }, s = new Sight([one]), cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 500); cam.position.set(0, 2, 0); cam.lookAt(0, 2, -50); cam.updateMatrixWorld(); s.look(cam);
    expect(s.sees(0, 0, -40, 1, 3)).toBe(false); expect(s.sees(14, 0, -40, 1, 3)).toBe(true); expect(s.sees(0, 0, -12, 1, 3)).toBe(true);
    // Exactly as wide as the turned box looks from here: nothing beside it may go missing.
    for (let k = -40; k <= 40; k++) { const a = k * 0.02, D = 60, x = Math.sin(a) * D, z = -Math.cos(a) * D; let hit = false; for (let t = 5; t < 40; t += 0.05) { const px = Math.sin(a) * t, pz = -Math.cos(a) * t - one.z, u = px * Math.cos(one.rot) - pz * Math.sin(one.rot), v = px * Math.sin(one.rot) + pz * Math.cos(one.rot); if (Math.abs(u) < one.w / 2 && Math.abs(v) < one.d / 2) hit = true; } if (!hit) expect(s.hidden(x, 0, z, 0.2, 2), String(k)).toBe(false); }
  });
  it('are quick to look through', () => { const s = new Sight(solids(city)), cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1500); cam.position.set(-700, 6, -600); cam.lookAt(-650, 5, -560); cam.updateMatrixWorld(); s.look(cam); const t = performance.now(); for (let k = 0; k < 50; k++) { cam.rotation.y += 0.1; cam.updateMatrixWorld(); s.look(cam); } expect((performance.now() - t) / 50).toBeLessThan(1.6); });
});
