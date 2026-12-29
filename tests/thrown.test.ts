import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { newProfile, profile } from '../src/core/store';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Physics } from '../src/game/physics';
import { Player } from '../src/game/player';
import { generateCity, groundHeight } from '../src/world/citymap';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); }, 30000); beforeEach(() => profile.setState({ ...newProfile() } as any, true));
const X = 0, Z = 200, G = groundHeight(X, Z), any = () => new Proxy({}, { get: () => () => {} }) as any;
/** The real player on an endless flat field, and how far a blow carries them. */
function throwBy(m: { w: string; push: number; lift: number }) {
  const g: any = { mode: 'play', god: false, phys, time: 0, npcs: [], vehicles: [], input: { moveX: 0, moveY: 0, device: 'mouse', down: () => false, hit: () => false }, cam: { yaw: 0, pitch: 0, first: false, pos: { x: X, y: G + 2, z: Z - 4 }, shake() {}, punch() {} }, rail: { ride: null, drop() {} }, phone: { hold: 0 }, tasks: { cancel() {} }, audio: any(), fx: any(), slashes: any(), pickups: any(), hud: { toast() {}, hurt() {}, hitmark() {}, strikes: any() }, net: { on: false, remotes: new Map() }, nav: { inside: () => false, clear: () => true, pushOut: (q: any) => q }, surface: () => G, crime() {}, stat() {}, freeze() {}, slow() {}, after() {}, wanted: { stars: 0 }, city: { pois: [] } };
  const p: any = (g.player = new Player(g)); g.fight = new Fight(g); g.company = new Company(g);
  p.walk = { x: X, y: G, z: Z, grounded: true, place(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; }, park() {}, under: () => G, move(vx: number, vy: number, vz: number, dt: number) { const y = Math.max(G, this.y + vy * dt); this.grounded = y <= G + 0.001; return { x: vx * dt, y: y - this.y, z: vz * dt }; } };
  p.place(X, Z, 0); p.y = p.walk.y = G; const run = (s: number) => { let up = 0, down = true; for (let i = 0; i < s * 60; i++) { p.step(1 / 60); if (p.y > G + 0.3) { up += 1 / 60; if (p.stance !== 'down') down = false; } } return { up, down }; };
  run(0.2); p.struck({ d: 5, x: 0, z: 1, stun: 0.8, ...m }, 0, 0); const air = run(1.6), far = p.z - Z; run(3); return { ...air, far, stopped: Math.hypot(p.vx, p.vz) < 0.2, stance: p.stance, sail: p.z - Z };
}

describe('somebody caught by the storm of a hero with wings', () => {
  it('flies far, tumbling all the way, then gets up again', () => { const r = throwBy({ w: 'gust', push: 34, lift: 10.3 }); expect(r.far).toBeGreaterThan(28); expect(r.sail).toBeLessThan(55); expect(r.up).toBeGreaterThan(0.7); expect(r.down, 'never on their feet in mid-air').toBe(true); expect(r.stopped).toBe(true); expect(r.stance).toBe('ground'); });
  it('goes less far from the edge of it', () => { const far = throwBy({ w: 'gust', push: 16, lift: 5 }).sail; expect(far).toBeGreaterThan(8); expect(far).toBeLessThan(20); });
  it('while a heavy punch throws nobody further than before', () => { expect(throwBy({ w: 'fists', push: 9, lift: 5 }).sail).toBeLessThan(3.5); });
});
