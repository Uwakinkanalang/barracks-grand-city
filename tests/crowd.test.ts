import { describe, expect, it } from 'vitest';
import { Npc } from '../src/game/npc';
import { BLOCK_HALF, blockX, blockZ, generateCity, groundHeight } from '../src/world/citymap';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city);
/** A car standing somewhere, as far as people on foot are concerned. */
const car = (x: number, z: number, heading: number, len = 4.4, wid = 1.9): any => ({ x, z, y: 0, heading, speed: 0, vx: 0, vz: 0, spec: { len, wid }, touch(px: number, pz: number, r: number) { const dx = px - x, dz = pz - z, s = Math.sin(heading), c = Math.cos(heading), f = dx * s + dz * c, l = dx * c - dz * s; return Math.abs(f) < len / 2 + r && Math.abs(l) < wid / 2 + r ? { f, l } : null; } });
function street(cars: any[] = []) { const g: any = { nav, city, vehicles: cars, npcs: [], player: { x: 0, y: 0, z: 400, alive: true, interior: null }, drive: { time: 0 }, surface: (x: number, z: number) => groundHeight(x, z), seats: { near: () => null }, inPark: () => false, props: { batches: new Map() }, streets: {} }; g.run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 1 / 30) { g.drive.time += 1 / 30; for (const n of g.npcs) n.update(g, 1 / 30); each?.(); } }; return g; }
/** Someone on the pavement at the south side of a block, on their way to a corner of it. */
function walker(g: any, off: number, t = 0.3) { const n: any = new Npc('ped', 0, 0); n.off = off; n.turn = 1; Object.defineProperty(n, 'turn', { value: 1, writable: true }); n.onBlock(3, 3, 0, t); g.npcs.push(n); return n; }

describe('people on the pavement with a car in their way', () => {
  for (const [name, h, len] of [['across the whole pavement', Math.PI / 2, 4.4], ['along it', 0, 4.4], ['at an angle', 0.7, 4.4], ['a jeepney', 0.4, 7]] as const) it(`walk around it: ${name}`, () => {
    let late = 0; for (const off of [1.4, 2.1, 2.9]) for (const to of [0, 1, 2, 3]) {
      const g = street(), n = walker(g, off, 0.2); n.onBlock(3, 3, to, 0.2); const l = Math.hypot(n.tx - n.x, n.tz - n.z), ux = (n.tx - n.x) / l, uz = (n.tz - n.z) / l, mid = BLOCK_HALF - 2; let cx = n.x + ux * 10, cz = n.z + uz * 10; if (Math.abs(ux) > 0.5) cz = blockZ(3) + Math.sign(cz - blockZ(3)) * mid; else cx = blockX(3) + Math.sign(cx - blockX(3)) * mid;
      g.vehicles.push(car(cx, cz, Math.atan2(ux, uz) + h, len)); const x = n.x, z = n.z; g.run(26); if ((n.x - x) * ux + (n.z - z) * uz < 15 && n.tx === n.tx && Math.hypot(n.x - x, n.z - z) < 15) late++;
    } expect(late).toBe(0);
  });
  it('do not walk through it', () => { const g = street(), n = walker(g, 2, 0.2), l = Math.hypot(n.tx - n.x, n.tz - n.z), c = car(n.x + ((n.tx - n.x) / l) * 8, n.z + ((n.tz - n.z) / l) * 8, 0.5); g.vehicles.push(c); let in_ = 0; g.run(15, () => { if (c.touch(n.x, n.z, 0.1)) in_++; }); expect(in_).toBe(0); });
  it('turn back where there is no way past', () => { const g = street(), n = walker(g, 2, 0.4), l = Math.hypot(n.tx - n.x, n.tz - n.z), ux = (n.tx - n.x) / l, uz = (n.tz - n.z) / l, x = n.x, z = n.z; for (let i = -4; i <= 6; i++) g.vehicles.push(car(n.x + ux * 7 + uz * i * 1.9, n.z + uz * 7 - ux * i * 1.9, Math.atan2(ux, uz), 5, 2)); let still = 0, most = 0, far = 0, px = x, pz = z; g.run(60, () => { const d = Math.hypot(n.x - x, n.z - z); far = Math.max(far, d); still = d < 20 && Math.hypot(n.x - px, n.z - pz) < 0.004 ? still + 1 / 30 : 0; px = n.x; pz = n.z; most = Math.max(most, still); }); expect(far, 'they get away, whatever they do afterwards').toBeGreaterThan(20); expect(most, 'without standing about first').toBeLessThan(8); });
  it('do not stand inside one another', () => { const g = street([car(1e4, 1e4, 0)]), l = [0, 1, 2, 3].map((i) => { const n = walker(g, 2, 0.2); n.x += i * 0.05; (n as any).pace = 1.4; return n; }); g.run(8); let close = 0; for (const a of l) for (const b of l) if (a.id < b.id && Math.hypot(a.x - b.x, a.z - b.z) < 0.4) close++; expect(close).toBe(0); });
});
