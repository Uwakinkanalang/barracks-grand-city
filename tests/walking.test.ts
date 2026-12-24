import { beforeAll, describe, expect, it } from 'vitest';
import { CURB, generateCity, groundHeight } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Walker } from '../src/game/walker';

const city = generateCity(), nav = new Nav(city); let phys: Physics;
beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); phys.world.step(); });
const stroll = (w: Walker, h: number, speed: number, secs: number, each?: (moved: number) => boolean | void) => { let vy = -1.5; for (let t = 0; t < secs; t += STEP) { vy -= 21 * STEP; const m = w.move(Math.sin(h) * speed, vy, Math.cos(h) * speed, STEP, groundHeight(w.x, w.z, w.y + 1)); if (w.grounded) vy = -1.5; phys.world.step(); if (each?.(Math.hypot(m.x, m.z) / STEP)) return; } };

describe('walking', () => {
  it('never jams on an open road, in any direction', () => {
    const w = new Walker(phys); let frames = 0, stuck = 0, low = 0;
    for (const e of city.edges.filter((q) => (q.kind === 'street' || q.kind === 'avenue') && q.id % 3 === 0)) for (const [turn, speed] of [[0.03, 6.9], [Math.PI - 0.05, 4.3], [0.4, 4.3]]) {
      const h = Math.atan2(e.dx, e.dz) + turn, t = e.len / 2; w.place(e.x1 + e.dx * t, groundHeight(e.x1 + e.dx * t, e.z1 + e.dz * t), e.z1 + e.dz * t);
      stroll(w, h, speed, 1.6, (v) => { frames++; low = Math.min(low, w.y); if (v < speed * 0.9 && phys.cast(w.x, w.y + 0.9, w.z, Math.sin(h), 0, Math.cos(h), 1) < 0) stuck++; });
    }
    expect(frames).toBeGreaterThan(8000); expect(low).toBeGreaterThan(-0.001); expect(stuck / frames).toBeLessThan(0.001);
  }, 20000);
  it('steps up onto the sidewalk and back down without slowing', () => {
    const w = new Walker(phys); w.place(-180 - 3, 0, 280); let slow = 0, top = 0; stroll(w, -Math.PI / 2, 4.3, 1.6, (v) => { if (v < 4) slow++; top = Math.max(top, w.y); });
    expect(top).toBeCloseTo(CURB, 2); expect(slow).toBe(0); stroll(w, Math.PI / 2, 4.3, 1.8); expect(w.y).toBeCloseTo(0, 2);
  });
  it('is still stopped by buildings', () => {
    let hits = 0; for (const b of city.buildings.filter((q) => q.solid && q.y < 0.5 && q.h > 3 && q.w > 8).slice(0, 40)) {
      const w = new Walker(phys), x = b.x, z = b.z + b.d / 2 + 1.6; if (nav.inside(x, z, 0.4)) continue; w.place(x, groundHeight(x, z), z); stroll(w, Math.PI, 6.9, 1.2); expect(w.z).toBeGreaterThan(b.z + b.d / 2 + 0.2); hits++;
    } expect(hits).toBeGreaterThan(20);
  });
  it('jumps and lands back on the ground', () => {
    const w = new Walker(phys); w.place(-180, 0, 280); stroll(w, 0, 0, 0.2); let vy = 7.4, top = 0; for (let i = 0; i < 90; i++) { vy -= 21 * STEP; w.move(0, vy, 0, STEP, 0); if (w.grounded) vy = -1.5; top = Math.max(top, w.y); phys.world.step(); }
    expect(top).toBeGreaterThan(1.1); expect(w.grounded).toBe(true); expect(w.y).toBeCloseTo(0, 2);
  });
});
