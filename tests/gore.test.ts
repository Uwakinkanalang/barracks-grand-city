import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from '../src/core/store';
import { Gore } from '../src/game/gore';
import { Npc } from '../src/game/npc';
import { Fx, Spots } from '../src/render/fx';

beforeEach(() => settings.setState({ blood: true }));
function scene(cast: any = () => null) {
  const p: any = { x: 0, y: 0, z: 0, alive: true, hp: 100, speed: 0, vehicle: null, interior: null, rig: { blood: 0 } }, fx = new Fx(), g: any = { time: 0, player: p, npcs: [] as Npc[], net: { remotes: new Map() }, undead: { has: () => false }, fx, phys: { face: cast }, preset: { fine: 1 }, surface: () => 0 };
  const G = (g.gore = new Gore(g)); g.run = (s: number) => { for (let t = 0; t < s; t += 1 / 30) { g.time += 1 / 30; G.update(1 / 30); fx.update(1 / 30); } }; return { g, p, fx, G };
}
const man = (g: any, x = 3, z = 0, kind: any = 'ped') => { const n = new Npc(kind, x, z); n.y = 0; g.npcs.push(n); return n; };

describe('blood', () => {
  it('flies when someone is hit, lands on the ground, and dries up in the end', () => { const { g, fx, G } = scene(); G.wound(0, 1.3, 0, 1, 0, 9, 0); expect((fx as any).ps.length).toBeGreaterThan(6); expect(fx.spots.count).toBeGreaterThan(0); g.run(60); expect(fx.spots.count).toBe(0); expect((fx as any).ps.length).toBe(0); });
  it('marks a wall close behind whoever is shot, and only a close one', () => { const wall = vi.fn(() => ({ t: 1.2, nx: -1, ny: 0, nz: 0 })), { fx, G } = scene(wall); const put = vi.spyOn(fx.spots, 'put'); G.wound(0, 1.3, 0, 1, 0, 10, 0); const l = put.mock.calls.filter((c) => c[5] === -1); expect(l).toHaveLength(1); expect(l[0][0]).toBeCloseTo(1.2, 1); expect(wall.mock.calls[0].at(-1)).toBeLessThan(3.5); });
  it('can be switched off, and then nobody bleeds', () => { settings.setState({ blood: false }); const { g, p, fx, G } = scene(), n = man(g); G.wound(0, 1.3, 0, 1, 0, 9, 0); n.hp = 5; p.hp = 5; g.run(3); n.state = 'dead'; g.run(3); expect(fx.spots.count).toBe(0); expect(n.rig.blood).toBe(0); expect(p.rig.blood).toBe(0); });
  it('shows on people and players as they are hurt, and goes as they heal', () => { const { g, p, G } = scene(), n = man(g), r: any = { x: 1, y: 0, z: 1, hp: 100, inst: '', rig: { blood: 0 } }; g.net.remotes.set('p2', r); g.run(1); expect([n.rig.blood, p.rig.blood, r.rig.blood]).toEqual([0, 0, 0]); n.hp *= 0.3; p.hp = 30; r.hp = 30; g.run(2); for (const q of [n.rig, p.rig, r.rig]) { expect(q.blood).toBeGreaterThan(0.4); expect(q.blood).toBeLessThanOrEqual(1); } p.hp = r.hp = 100; g.run(12); expect(p.rig.blood).toBeLessThan(0.02); expect(r.rig.blood).toBeLessThan(0.02); void G; });
  it('knows what a strong one can take', () => { const { g } = scene(), b = man(g, 3, 0, 'boss'); g.run(1); b.hp -= 50; g.run(2); expect(b.rig.blood).toBeLessThan(0.1); });
  it('spreads once under someone who is down for good', () => { const { g, fx } = scene(), n = man(g), put = vi.spyOn(fx.spots, 'put'); g.run(0.5); n.hp = 0; n.state = 'dead'; g.run(0.2); expect(put).not.toHaveBeenCalled(); g.run(6); const big = put.mock.calls.filter((c) => (c[3] as number) > 0.6); expect(big).toHaveLength(1); expect(Math.hypot(big[0][0] - n.x, big[0][2] - n.z)).toBeLessThan(1.4); });
  it('is already on a zombie', () => { const { g } = scene(), n = man(g); g.undead.has = () => true; g.run(2); expect(n.rig.blood).toBeGreaterThan(0.25); });
  it('never piles up without end', () => { const { fx, G } = scene(); for (let i = 0; i < 400; i++) G.wound(i % 9, 1.3, 0, 1, 0, 12, 0); expect(fx.spots.count).toBeLessThanOrEqual(Spots.MAX); expect((fx as any).ps.length).toBeLessThanOrEqual(700); });
  it('is lighter work on a weak device', () => { const a = scene(), b = scene(); b.g.preset.fine = 0.4; a.G.wound(0, 1, 0, 1, 0, 12, 0); b.G.wound(0, 1, 0, 1, 0, 12, 0); expect((b.fx as any).ps.length).toBeLessThan((a.fx as any).ps.length * 0.7); });
});
describe('a bullet in a wall', () => { it('leaves a hole facing out of it', () => { const { fx, G } = scene(() => ({ t: 5, nx: 0, ny: 0, nz: 1 })), put = vi.spyOn(fx.spots, 'put'); G.chip(0, 1.4, 5, 0, 0, -1, -5 + 5); expect(put.mock.calls[0].slice(4, 8)).toEqual([1, 0, 0, 1]); }); });
