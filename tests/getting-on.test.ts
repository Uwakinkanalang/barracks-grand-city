import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile, settings } from '../src/core/store';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Lifts } from '../src/game/lifts';
import { Physics } from '../src/game/physics';
import { Player } from '../src/game/player';
import { Rail } from '../src/game/rail';
import { Vehicle } from '../src/game/vehicle';
import { VEHICLES, specOf } from '../src/render/vehicles';
import { generateCity, groundHeight } from '../src/world/citymap';
import { landTriangles } from '../src/world/landMesh';
import { Nav } from '../src/world/nav';
import { setupCars } from './cars';
import { setup } from './people';

const city = generateCity(), nav = new Nav(city), X = 0, Z = 200; let phys: Physics;
beforeAll(async () => { await Promise.all([setup(), setupCars()]); await RAPIER.init(); phys = new Physics(city, landTriangles()); }, 60000);
beforeEach(() => { profile.setState(newProfile(), true); settings.setState({ calm: false }); });
/** Someone on foot near a parked vehicle that belongs to nobody. */
function street(id: string, px: number, pz: number, x = X, z = Z, heading = 0, row: { x: number; z: number; rot: number }[] = []) {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, v = new Vehicle(phys, specOf(id), '#ffffff', x, z, heading), hits = new Set<string>(), others = row.map((o) => new Vehicle(phys, specOf('tricycle'), '#ffffff', o.x, o.z, o.rot));
  const g: any = { mode: 'play', time: 0, god: false, npcs: [], vehicles: [v, ...others], phys, city, fx: quiet(), audio: quiet(), hud: { toast: vi.fn(), hurt() {}, strikes: quiet() }, menus: { panel: vi.fn(), close: vi.fn(), open: '' }, missions: { active: null }, jobs: { now: null }, phone: { hold: 0, lens: null }, tasks: { now: null, start: vi.fn(), cancel: vi.fn() }, police: { units: [] }, wanted: { stars: 0 }, surface: groundHeight, footing: groundHeight, nav, cam: { yaw: 0, pitch: 0, first: false, shake() {}, swap: vi.fn(), pos: new THREE.Vector3() }, onEnter: vi.fn(), onExit: vi.fn(), downed: vi.fn(), stat() {}, crime() {} };
  g.input = { gate: null, device: 'mouse', moveX: 0, moveY: 0, gas: 0, brake: 0, touch: { on: false }, down: () => false, hit: (a: string) => hits.has(a), tap() {} }; g.rail = new Rail(g); const p: Player = (g.player = new Player(g)); g.fight = new Fight(g); g.net = { on: false, me: 'me', here: '', people: new Map(), remotes: new Map(), send: vi.fn(), nameOf: (q: string) => q }; g.company = new Company(g); g.lifts = new Lifts(g);
  const run = (s: number, until?: () => boolean) => { let t = 0; for (; t < s && !until?.(); t += 1 / 60) { p.step(1 / 60); for (const c of g.vehicles) c.preStep(true); phys.world.step(); for (const c of g.vehicles) { c.postStep(); c.interpolate(1); } p.frame(1 / 60, 1); hits.clear(); } return t; };
  run(0.6); const q = v.point(px, 0, pz); p.place(q.x, q.z, 0, groundHeight(q.x, q.z) + 0.02); run(0.1); return { g, p, v, run, press: (a: string) => hits.add(a), clear: () => { for (const c of g.vehicles) c.dispose(); } };
}
describe('getting on or into something parked', () => {
  it.each(VEHICLES.map((v) => v.id))('%s: it takes a moment, from wherever someone stands beside it, and then it drives', (id) => {
    const s = specOf(id), w = s.wid / 2 + 0.7, l = s.len / 2 + 0.6, slow: string[] = []; for (const [px, pz] of [[w, 0], [w, l * 0.8], [w + 0.5, -l * 0.7], [0.4, l], [-0.3, -l], [-w, 0.2]]) {
      const t = street(id, px, pz); t.press('enter'); const took = t.run(9, () => (t.p as any).bound === null && !!t.p.aboard), walk = took; t.run(5, () => t.p.vehicle === t.v); if (walk > 2.6 || t.p.vehicle !== t.v) slow.push(`from ${px.toFixed(1)},${pz.toFixed(1)}: ${walk.toFixed(1)} s, ${t.p.vehicle ? 'on' : 'never on'}`);
      else { t.run(1.5); const x = t.v.x, z = t.v.z; t.g.input.gas = 1; t.run(3); const d = Math.hypot(t.v.x - x, t.v.z - z); if (d < 9) slow.push(`moves only ${d.toFixed(1)} m`); } t.v.dispose();
    } expect(slow).toEqual([]);
  });
  it('a tricycle waiting in a row at the kerb: from the street and from the pavement', () => {
    const T = city.slots.filter((s) => s.pool === 'toda'), slow: string[] = []; let tried = 0; expect(T.length).toBeGreaterThan(20);
    for (let k = 0; k < T.length; k += Math.ceil(T.length / 24)) { const s = T[k], row: typeof T = []; for (const o of T) if (Math.hypot(o.x - s.x, o.z - s.z) < 14 && [s, ...row].every((q) => Math.hypot(o.x - q.x, o.z - q.z) >= 5)) row.push(o); // the game leaves out those closer together
      for (const [px, pz] of [[1.9, 0.3], [-1.9, 0], [-2.2, 1.4], [2.4, -1.6]]) {
        const c = Math.cos(s.rot), n = Math.sin(s.rot), at = { x: s.x + px * c + pz * n, z: s.z - px * n + pz * c }; if (nav.inside(at.x, at.z, 0.35)) continue; const t = street('tricycle', px, pz, s.x, s.z, s.rot, row); if (t.p.nearestCar() !== t.v) { t.clear(); continue; } tried++;
        t.press('enter'); let took = 0; took = t.run(9, () => took++ > 1 && !(t.p as any).bound); t.run(4, () => t.p.vehicle === t.v); if (took > 3.2 || t.p.vehicle !== t.v) slow.push(`slot ${k} from ${px},${pz}: ${took.toFixed(1)} s, ${t.p.vehicle === t.v ? 'on' : 'never on'}`);
        else { t.run(1.2); const x = t.v.x, z = t.v.z; t.g.input.gas = 1; t.g.input.moveX = -0.5; t.run(1); t.g.input.moveX = 0; t.run(2.5); const d = Math.hypot(t.v.x - x, t.v.z - z); if (d < 5) slow.push(`slot ${k} from ${px},${pz}: moves only ${d.toFixed(1)} m`); } t.clear();
      }
    } expect(tried).toBeGreaterThan(40); expect(slow).toEqual([]);
  }, 30000);
});
