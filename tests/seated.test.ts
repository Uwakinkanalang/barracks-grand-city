import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { Physics } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { Walker } from '../src/game/walker';
import { VEHICLES } from '../src/render/vehicles';
import { generateCity } from '../src/world/citymap';
import { setupCars } from './cars';

const city = generateCity();
beforeAll(async () => { await setupCars(); await RAPIER.init(); }, 60000);
/** A car appears right where somebody stands, and they are in it at once, as with /car. */
function appear(id: string, moving = 0) {
  const phys = new Physics({ ...city, ground: [], buildings: [], props: [] } as any, []), x = 120, z = -388, w = new Walker(phys); w.place(x, 0.02, z); phys.world.step();
  const v = new Vehicle(phys, VEHICLES.find((q) => q.id === id)!, '#aa2222', x, z, 0); v.driver = 'player'; if (moving) v.setSpeed(moving); let low = 9, tilt = 1, fast = 0;
  for (let i = 0; i < 90; i++) { w.park(v.x, v.y, v.z); v.preStep(false); phys.world.step(); v.postStep(); low = Math.min(low, v.y); tilt = Math.min(tilt, v.up); fast = Math.max(fast, Math.abs(v.vy)); } return { v, w, low, tilt, fast };
}
describe('sitting down in a car', () => {
  it('never moves the car: whoever sits in it leaves the street without dragging it along', () => { expect(VEHICLES.length).toBeGreaterThan(8); for (const { id, kind } of VEHICLES) { if (kind === 'moto') continue; const r = appear(id); expect(r.fast, `${id} jumps`).toBeLessThan(2); expect(r.low, `${id} sinks`).toBeGreaterThan(-0.12); expect(r.tilt, `${id} leans`).toBeGreaterThan(0.97); } });
  it('nor a car that is already rolling', () => { const r = appear('taxi', 12); expect(r.fast).toBeLessThan(2); expect(r.tilt).toBeGreaterThan(0.97); });
});
