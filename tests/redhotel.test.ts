import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MISSIONS } from '../src/game/missions';
import { rateOf, hotelOf, STAYS } from '../src/game/economy';
import { money } from '../src/core/math';
import { BAYS, REDHOTEL as R, generateCity } from '../src/world/citymap';

const city = generateCity(), door = city.pois.find((p) => p.id === 'pahinga')!, front = R.z + R.d / 2, bayX = R.x + R.w / 2 - R.bay / 2;
/** Whether something as wide as `r` and as tall as `h` can stand here. */
const free = (x: number, z: number, r: number, h: number) => !city.buildings.some((b) => b.y < h && b.y + b.h > 0.4 && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) && !city.slots.some((s) => Math.abs(x - s.x) < 1.1 + r && Math.abs(z - s.z) < 2.5 + r) && !city.props.some((p) => ['lamp', 'tree', 'palm', 'planter', 'barrel', 'crate', 'bench', 'pole', 'atm'].includes(p.type) && Math.hypot(p.x - x, p.z - z) < r + 0.3);
const drawn: string[] = [];
beforeAll(() => { const pen: any = new Proxy({}, { get: (o: any, k: string) => (k in o ? o[k] : k === 'measureText' ? (t: string) => ({ width: String(t).length * 20 }) : k === 'fillText' ? (t: string) => { drawn.push(String(t)); } : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k.startsWith('create') ? () => ({ addColorStop: () => {}, data: new Uint8ClampedArray(4) }) : () => {}), set: (o: any, k: string, v) => { o[k] = v; return true; } }); vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }), createElementNS: () => ({ style: {} }) }); });

describe('the red and white hotel', () => {
  it('stands on its own lot, with its door to the boulevard', () => { expect(door.type).toBe('hotel'); expect(door.rot).toBe(0); expect(door.z).toBeGreaterThan(front); expect(door.z - front).toBeLessThan(2); const b = city.buildings.filter((q) => Math.abs(q.x - R.x) < R.w / 2 + 0.1 && Math.abs(q.z - R.z) < R.d / 2 + 0.1); expect(b.length).toBeGreaterThanOrEqual(3); expect(Math.max(...b.map((q) => q.y + q.h))).toBeGreaterThan(17); });
  it('can be reached on foot from the pavement', () => { for (let z = front + 0.8; z < 306; z += 0.5) expect(free(door.x, z, 0.4, 2), `${door.x}, ${z}`).toBe(true); });
  it('can be driven into, and out of at the back', () => { for (let z = 306; z > R.z - R.d / 2 - 4; z -= 0.5) for (const x of [bayX - 2.4, bayX - 0.6]) expect(free(x, z, 1.1, 3), `${x}, ${z}`).toBe(true); expect(city.buildings.some((b) => b.y > 3.5 && Math.abs(bayX - b.x) < b.w / 2 && Math.abs(R.z - b.z) < b.d / 2), 'rooms above the cars').toBe(true); });
  it('has nothing standing in its two driveways', () => { for (const x of [bayX, -116]) expect(city.props.filter((p) => p.y < 2 && Math.abs(p.x - x) < 3.6 && p.z > 300 && p.z < 308.5).map((p) => p.type), `driveway at ${x}`).toEqual([]); });
  it('has room for the cars of its guests', () => { expect(BAYS.length).toBeGreaterThanOrEqual(3); for (const [i, b] of BAYS.entries()) { expect(Math.abs(b.x - bayX)).toBeLessThan(R.bay / 2 - 1); expect(Math.abs(b.z - R.z)).toBeLessThan(R.d / 2 - 1.5); expect(free(b.x, b.z, 0.9, 1.6), `bay ${i}`).toBe(true); for (const q of BAYS.slice(i + 1)) expect(Math.hypot(b.x - q.x, b.z - q.z)).toBeGreaterThan(5.6); } });
  it('leaves the cars around it standing free, and the race where it was', () => { for (const s of city.slots) expect(city.buildings.some((b) => b.y < 2 && Math.abs(s.x - b.x) < b.w / 2 + 1 && Math.abs(s.z - b.z) < b.d / 2 + 2.3 && Math.hypot(s.x - R.x, s.z - R.z) < 50), `${s.x}, ${s.z}`).toBe(false); const lap = MISSIONS.find((m) => m.id === 'lap')!; expect(free(lap.x, lap.z, 0.5, 2)).toBe(true); });
  it('is modelled in full: every part inside its lot, with nothing broken', async () => {
    const { redHotel } = await import('../src/world/redhotel'), g = redHotel(), box = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y1: -1e9 }; let tris = 0; expect(g.children.length).toBeLessThanOrEqual(6);
    for (const m of g.children as any[]) { const p = m.geometry.attributes.position, n = m.geometry.attributes.normal; tris += m.geometry.index.count / 3; for (let i = 0; i < p.count; i++) { for (const v of [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)]) if (!Number.isFinite(v)) throw new Error('broken corner'); box.x0 = Math.min(box.x0, p.getX(i)); box.x1 = Math.max(box.x1, p.getX(i)); box.z0 = Math.min(box.z0, p.getZ(i)); box.z1 = Math.max(box.z1, p.getZ(i)); box.y1 = Math.max(box.y1, p.getY(i)); } }
    expect(box.x0).toBeGreaterThan(-171.5); expect(box.x1).toBeLessThan(-101); expect(box.z0).toBeGreaterThan(236); expect(box.z1).toBeLessThan(307.2); expect(box.y1).toBeGreaterThan(20); expect(tris).toBeGreaterThan(2500); expect(tris).toBeLessThan(16000);
  });
  it('shows its name and what a room really costs', () => { const all = drawn.join(' '); expect(all).toContain('PAHINGA'); expect(all).toContain('DRIVE-IN'); for (const s of STAYS) expect(all).toContain(money(rateOf(hotelOf('pahinga')!, s.hours, false))); expect(all).not.toMatch(/sogo/i); });
});
