import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { newProfile, profile } from '../src/core/store';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Npc } from '../src/game/npc';
import { Physics } from '../src/game/physics';
import { Player } from '../src/game/player';
import { generateCity, groundHeight } from '../src/world/citymap';

const city = generateCity(); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); }, 30000);
beforeEach(() => profile.setState({ ...newProfile(), weapons: { fists: { mag: 0, ammo: 0 }, bat: { mag: 0, ammo: 0 }, pistol: { mag: 12, ammo: 60 } } } as any, true));
const X = 0, Z = 200, G = groundHeight(X, Z), any = () => new Proxy({}, { get: () => () => {} }) as any;
/** The real player, the real fighting, and open sky. */
function sky(weapon: 'fists' | 'bat' | 'pistol', high: number, ...npcs: Npc[]) {
  const keys = new Set<string>(), taps = new Set<string>(), shots: any[] = [], hits: Npc[] = [];
  const g: any = { mode: 'play', god: false, phys, time: 0, npcs, vehicles: [], input: { moveX: 0, moveY: 0, device: 'mouse', down: (a: string) => keys.has(a) || taps.has(a), hit: (a: string) => taps.has(a) }, cam: { yaw: 0, pitch: 0, first: false, pos: { x: X, y: G + high + 2, z: Z - 4 }, shake() {}, punch() {} }, rail: { ride: null, drop() {} }, phone: { hold: 0 }, tasks: { cancel() {} }, audio: any(), fx: any(), slashes: any(), pickups: any(), hud: { toast() {}, hurt() {}, hitmark() {}, strikes: any() }, net: { on: false, remotes: new Map() }, nav: { inside: () => false, clear: () => true, pushOut: (q: any) => q }, combat: { hitscan: () => null, melee() {}, fire: (...a: any[]) => shots.push(a) }, surface: groundHeight, crime() {}, stat() {}, freeze() {}, slow() {}, after: (_: number, f: () => void) => f(), wanted: { stars: 0 }, city: { pois: [] } };
  const p: any = (g.player = new Player(g)); g.fight = new Fight(g); g.company = new Company(g); p.walk = { x: X, y: G, z: Z, grounded: false, place(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; }, park() {}, under: () => -Infinity, fly(vx: number, vy: number, vz: number, dt: number, floor: (x: number, z: number) => number) { const o = [this.x, this.y, this.z]; this.x += vx * dt; this.z += vz * dt; this.y = Math.max(floor(this.x, this.z), this.y + vy * dt); return { x: this.x - o[0], y: this.y - o[1], z: this.z - o[2] }; } };
  profile.setState({ weapon } as any); p.place(X, Z, 0); p.y = p.walk.y = G + high; p.cheat.fly = true; for (const n of npcs) { const was = n.strike.bind(n); n.strike = ((...a: Parameters<Npc['strike']>) => { hits.push(n); was(...a); }) as Npc['strike']; }
  const run = (s: number, each?: () => void) => { for (let i = 0; i < s * 60; i++) { each?.(); p.step(1 / 60); p.pos.set(p.x, p.y, p.z); p.arms(1 / 60, true); taps.clear(); g.time += 1 / 60; } }; run(0.1); return { g, p, keys, taps, shots, hits, run };
}
const man = (y: number, z = 1.6, kind: 'ped' | 'gang' = 'ped') => { const n = new Npc(kind, X, Z + z); n.y = G + y; n.hp = 5000; return n; };

describe('while flying', () => {
  it('guns fire, and are aimed where the camera looks', () => { const s = sky('pistol', 20); expect(s.p.stance).toBe('air'); s.g.cam.yaw = 1; s.keys.add('aim'); s.run(0.5); expect(s.p.aiming).toBe(true); expect(s.p.heading).toBeCloseTo(1, 1); s.taps.add('fire'); s.run(0.05); expect(s.shots).toHaveLength(1); expect(s.shots[0][3]).toBeGreaterThan(G + 20); });
  it('shoots as straight at full speed as at a jog', () => { const s = sky('pistol', 20); s.g.input.moveY = 1; s.keys.add('sprint'); s.run(1); expect(s.p.speed).toBeGreaterThan(30); s.taps.add('fire'); s.run(0.05); const fast = s.shots[0][8]; const t = sky('pistol', 20); t.taps.add('fire'); t.run(0.05); expect(fast / t.shots[0][8]).toBeLessThan(2); });
  it('is not possible for someone who only jumped', () => { const s = sky('pistol', 20); s.p.cheat.fly = false; s.p.stance = 'air'; s.taps.add('fire'); s.p.arms(1 / 60, true); expect(s.shots).toHaveLength(0); });
  it.each(['fists', 'bat'] as const)('hits with %s whoever is in front, again and again', (w) => { const n = man(20), s = sky(w, 20, n); const ids = new Set<string>(); s.run(2, () => { n.y = s.p.y; n.x = s.p.x; n.z = s.p.z + 1.4; s.taps.add('fire'); if (s.g.fight.move) ids.add(s.g.fight.move.id); }); expect(s.hits.length).toBeGreaterThan(3); expect(ids.size).toBeGreaterThan(2); expect(s.p.y).toBeGreaterThan(G + 17); });
  it('swoops at an enemy below, and stays in the air afterwards', () => { const n = man(0, 3, 'gang'); n.alerted = true; n.state = 'fight'; const s = sky('fists', 3.5, n); s.taps.add('fire'); s.run(0.5); expect(s.hits).toContain(n); expect(s.p.y).toBeGreaterThan(G - 0.1); s.keys.add('jump'); s.run(1); expect(s.p.y).toBeGreaterThan(G + 5); });
  it('hits hard with the other button, without falling out of the sky', () => { const n = man(20, 1.5), s = sky('fists', 20, n); s.taps.add('aim'); s.run(0.6); expect(s.hits).toContain(n); expect(s.p.y).toBeGreaterThan(G + 17); expect(s.g.fight.diving).toBeFalsy(); });
  it('goes down with C instead of dodging', () => { const s = sky('fists', 20); s.taps.add('fire'); s.run(0.8); s.keys.add('crouch'); s.taps.add('crouch'); s.run(0.6); expect(s.g.fight.dodging).toBe(false); expect(s.p.y).toBeLessThan(G + 17); });
});
