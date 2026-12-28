import { beforeAll, describe, expect, it } from 'vitest';
import { Footholds } from '../src/game/footholds';
import { G_CAR, G_STATIC, Physics, RAPIER } from '../src/game/physics';
import { besideOf, clearSide } from '../src/game/seating';
import { Seats, streetSeats } from '../src/game/seats';
import { Vehicle } from '../src/game/vehicle';
import { specOf } from '../src/render/vehicles';
import { Walker } from '../src/game/walker';
import { generateCity, groundHeight, type Prop } from '../src/world/citymap';
import { SOLID_THINGS } from '../src/world/clutter';
import { landTriangles } from '../src/world/landMesh';
import { setupCars } from './cars';

const city = generateCity(), DT = 1 / 60, gone = new Set<string>(); let phys: Physics, holds: Footholds;
const nth = new Map<Prop, number>(), seen: Record<string, number> = {}; for (const p of city.props) nth.set(p, (seen[p.type] = (seen[p.type] ?? -1) + 1));
beforeAll(async () => { await setupCars(); await RAPIER.init(); phys = new Physics(city, landTriangles()); holds = new Footholds(phys, { lumps: [], houses: [], placed: [], props: city.props, broken: (k, i) => gone.has(k + i) }); phys.world.step(); }, 60000);
const kinds = Object.keys(SOLID_THINGS) as Prop['type'][];
/** One of each kind with nothing else close to it. */
const alone = (k: Prop['type']) => city.props.find((p) => p.type === k && !city.props.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 2.6))!;
const walk = (p: Prop, a: number, from = 2.4, s = 1.4) => { const x = p.x - Math.sin(a) * from, z = p.z - Math.cos(a) * from; holds.settle(x, z); const w = new Walker(phys); w.place(x, groundHeight(x, z, 1) + 0.02, z); phys.world.step(); let near = 9; for (let t = 0; t < s; t += DT) { holds.update(w.x, w.z); w.move(Math.sin(a) * 3.4, w.grounded ? -1.5 : -6, Math.cos(a) * 3.4, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); near = Math.min(near, Math.hypot(w.x - p.x, w.z - p.z)); } return { w, near, past: (w.x - p.x) * Math.sin(a) + (w.z - p.z) * Math.cos(a) }; };

describe('small things in the streets', () => {
  it('are solid: benches, tables, planters, bins and the rest', () => { for (const k of ['bench', 'table', 'planter', 'bin', 'hydrant', 'crate', 'barrel', 'newsbox', 'monobloc', 'drum'] as const) expect(kinds, k).toContain(k); });
  it('stop whoever walks into them, from any side', () => { for (const k of kinds) { if (k === 'umbrella' || k === 'lounger') continue; const p = alone(k); if (!p) continue; for (const a of [0, 1.57, 3.14, 4.71]) { const r = walk(p, p.rot + a); expect(r.near, `${k} from ${a}`).toBeGreaterThan(0.27); } } });
  it('can be jumped onto', () => { for (const k of ['bench', 'planter', 'crate'] as const) { const p = alone(k), top = SOLID_THINGS[k]![0][4] * p.s; holds.settle(p.x, p.z); const w = new Walker(phys); w.place(p.x + Math.sin(p.rot) * 0.05, p.y + top + 1, p.z + Math.cos(p.rot) * 0.05); phys.world.step(); for (let i = 0; i < 80; i++) { w.move(0, w.grounded ? -1.5 : -5, 0, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } expect(w.y, k).toBeCloseTo(p.y + top, 1); } });
  it('are no longer in the way once a car has knocked them over, until they stand again', () => { const p = alone('bin'), id = 'bin' + nth.get(p); expect(walk(p, 0).past).toBeLessThan(0); gone.add(id); expect(walk(p, 0).past).toBeGreaterThan(0.8); gone.delete(id); expect(walk(p, 0).past).toBeLessThan(0); });
  it('do not stop cars, shots or cameras, as before', () => { const p = alone('planter'); holds.settle(p.x, p.z); phys.world.step(); expect(phys.cast(p.x - 3, 0.4, p.z, 1, 0, 0, 2.6, G_STATIC | G_CAR)).toBe(-1); const g = new Vehicle(phys, specOf('marlowe'), '#fff', p.x, p.z, 0), own = g.body.collider(0).collisionGroups(); let hit = 0; phys.world.intersectionsWithShape({ x: p.x, y: p.y + 0.4, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Cuboid(0.4, 0.2, 0.4), () => { hit++; return true; }, undefined, own, undefined, g.body); expect(hit).toBe(0); });
  it('beside a car door send people in through the other side', () => {
    const p = alone('bin'), spec = specOf('marlowe'), side = spec.wid / 2 + 0.5; for (const s of [1, -1] as const) { const v = new Vehicle(phys, spec, '#fff', p.x - s * side, p.z - besideOf(spec, s).z - 0.1, 0), g = { nav: { inside: () => false }, vehicles: [v], phys } as never; holds.settle(v.x, v.z); phys.world.step(); expect(clearSide(g, v, s), 'at the bin').toBe(false); expect(clearSide(g, v, -s as 1), 'the other side').toBe(true); v.dispose(); }
  });
  it('never stand on a door, a cash point or any other address', () => { const bad: string[] = []; for (const q of city.pois) for (const p of city.props) { const l = SOLID_THINGS[p.type]; if (!l || Math.hypot(p.x - q.x, p.z - q.z) > 2) continue; const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = q.x - p.x, dz = q.z - p.z, u = dx * c - dz * s, v = dx * s + dz * c; if (l.some(([x, , z, w, , d]) => Math.abs(u - x * p.s) < (w / 2) * p.s + 0.3 && Math.abs(v - z * p.s) < (d / 2) * p.s + 0.3)) bad.push(`${q.id} at a ${p.type}`); } expect(bad).toEqual([]); });
  it('can still be sat on, with room to get up again', () => {
    const seats = new Seats(city.props, phys, { people: () => [], broken: () => false, ground: groundHeight, blocked: () => false }), all = streetSeats(city.props), bad: string[] = []; for (const k of ['bench', 'table', 'monobloc', 'lounger']) for (const s of all.filter((q) => q.prop!.kind === k).filter((_, i) => i % 7 === 0).slice(0, 9)) { holds.settle(s.x, s.z); phys.world.step(); const q = seats.exit(s); if (!q) { bad.push(`no way up from a ${k}`); continue; } const w = new Walker(phys); w.place(q.x, groundHeight(q.x, q.z, 1) + 0.02, q.z); phys.world.step(); let far = 0; for (let a = 0; a < 6.28 && far < 0.6; a += 0.785) { w.place(q.x, groundHeight(q.x, q.z, 1) + 0.02, q.z); phys.world.step(); for (let i = 0; i < 20; i++) { w.move(Math.sin(a) * 3, -1.5, Math.cos(a) * 3, DT, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } far = Math.max(far, Math.hypot(w.x - q.x, w.z - q.z)); } if (far < 0.6) bad.push(`stuck beside a ${k} at ${s.x | 0},${s.z | 0}`); } expect(bad).toEqual([]);
  });
});
