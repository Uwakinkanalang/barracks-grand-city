import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Company } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Npc } from '../src/game/npc';
import { MOVES, SETS, type Move, type Pose } from '../src/render/moves';
import { groundHeight } from '../src/world/citymap';

const X = 2, Z = 200, G = groundHeight(X, Z), DT = 1 / 60;
/** Just enough of the game to fight in: real fighters and real fighting, with the sound and picture switched off. */
function ring(...foes: Npc[]) {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, crimes: string[] = [];
  const p: any = { x: X, y: G, z: Z, heading: 0, speed: 0, vy: 0, hp: 100, alive: true, stance: 'ground', vehicle: null, interior: null, inst: '', acts: 0, weapon: 'blade', rig: { play() {}, clip: null, guard: 0 }, crouch: false, hurt: vi.fn() };
  const g: any = { player: p, npcs: foes, vehicles: [], cam: { yaw: 0, shake() {}, punch() {} }, fx: quiet(), audio: quiet(), slashes: quiet(), hud: { toast() {}, strikes: { number() {}, combo() {}, shout() {} } }, pickups: quiet(), net: { on: false, remotes: new Map() }, nav: { pushOut: (q: any) => q, inside: () => false, clear: () => true }, combat: { melee() {} }, surface: groundHeight, crime: (k: string) => crimes.push(k), stat() {}, freeze() {}, slow() {}, after: (_: number, f: () => void) => f(), city: { pois: [] }, god: false, time: 0 };
  let off = 0; const F = (g.fight = new Fight(g)); g.company = new Company(g); g.crimes = crimes;
  const run = (s: number, each?: (t: number) => void) => { for (let t = 0; t < s; t += DT) { each?.(t); F.update(DT, true, 0, 0); if (F.busy) { p.x += F.vx * DT; p.z += F.vz * DT; } if (F.hang > 0) p.vy = F.vy; else p.vy -= 21 * DT; p.y = Math.max(G, p.y + p.vy * DT); if (p.y <= G) p.vy = Math.max(0, p.vy); off = p.y > G + 0.05 ? off + DT : 0; p.stance = off > 0.13 ? 'air' : 'ground'; /* the real player also counts as grounded for a moment after leaving it */ for (const n of g.npcs) n.update(g, DT); } };
  return { g, p, F, run };
}
const foe = (d = 1.6, kind: 'gang' | 'ped' = 'gang') => { const n = new Npc(kind, X, Z + d); if (kind === 'gang') { n.alerted = true; n.state = 'fight'; } n.hp = 5000; n.heading = Math.PI; return n; };
beforeEach(() => profile.setState(newProfile(), true));

describe('moves', () => {
  it('are complete: poses in order, blows inside the move, and a way into the next one', () => { for (const m of Object.values(MOVES) as Move[]) { expect(m.keys.length, m.id).toBeGreaterThan(2); m.keys.forEach((k, i) => { if (i) expect(k.t, m.id).toBeGreaterThan(m.keys[i - 1].t); }); expect(m.keys.at(-1)!.t).toBeLessThanOrEqual(m.dur + 1e-6); expect(m.blows.length).toBeGreaterThan(0); for (const b of m.blows) { expect(b.t).toBeGreaterThan(0.04); expect(b.t).toBeLessThan(m.next); } expect(m.next).toBeLessThan(m.dur); } });
  it('keep both feet near the floor when a grounded blow lands, unless it is a kick', () => {
    const foot = (p: Pose, a: 'll' | 'rl', b: 'lk' | 'rk') => { const h = p.h![0], th = h + p[a]![0], sh = th + p[b]![0]; return 0.43 * Math.cos(th) + 0.41 * Math.cos(sh); }; for (const m of Object.values(MOVES)) { if (m.air || m.id === 'f3' || m.id === 'f0') continue; for (const k of m.keys) if (k.t <= m.blows.at(-1)!.t + 0.12 && !(m.rise && k.t > m.blows[0].t)) expect(Math.abs(foot(k.p, 'll', 'lk') - foot(k.p, 'rl', 'rk')), m.id + ' at ' + k.t).toBeLessThan(0.13); } });
  it('exist for every hand-to-hand weapon', () => { for (const s of Object.values(SETS)) for (const id of [...s.light, ...s.air, s.launch, s.slam, s.dash]) expect(MOVES[id], id).toBeTruthy(); });
  it('are short enough to travel online', () => { for (const id of Object.keys(MOVES)) expect(('m:' + id).length).toBeLessThanOrEqual(10); });
});
describe('fighting', () => {
  it('chains four different attacks when the button is pressed in rhythm', () => { const { F, run } = ring(foe()), seen: string[] = []; run(2.2, () => { F.press('light'); if (F.move && seen.at(-1) !== F.move.id) seen.push(F.move.id); }); expect(seen.slice(0, 4)).toEqual(SETS.blade.light); });
  it('starts the chain again after a pause', () => { const { F, run } = ring(foe()); F.press('light'); run(1.6); F.press('light'); run(0.05); expect(F.move?.id).toBe(SETS.blade.light[0]); });
  it('remembers a press made slightly early', () => { const { F, run } = ring(foe()); F.press('light'); run(MOVES[SETS.blade.light[0]].next - 0.1); F.press('light'); run(0.2); expect(F.move?.id).toBe(SETS.blade.light[1]); });
  it('hurts whoever is in front, not whoever is behind', () => { const a = foe(1.6), b = foe(-1.6), { F, run } = ring(a, b); F.press('light'); run(0.5); expect(a.hp).toBeLessThan(5000); expect(b.hp).toBe(5000); });
  it('closes in on a target that is a few steps away, but does not cross the street', () => { const { p, F, run } = ring(foe(4)); F.press('light'); run(0.5); expect(p.z - Z).toBeGreaterThan(1.5); const far = ring(foe(14)); far.F.press('light'); far.run(0.5); expect(far.p.z - Z).toBeLessThan(1.5); });
  it('launches someone and keeps them up with hits in the air, then slams them down', () => {
    const n = foe(), { p, F, run } = ring(n); F.press('heavy'); run(0.55); expect(n.y - G).toBeGreaterThan(1.2); expect(p.y - G).toBeGreaterThan(0.8); let low = 9, hits = 0; const hp = n.hp; run(1.0, () => { if (F.move?.id !== SETS.blade.slam) { F.press('light'); low = Math.min(low, n.y - G); } }); hits = hp - n.hp; expect(hits).toBeGreaterThan(20); expect(low).toBeGreaterThan(0.7); run(1.2); expect(n.y - G).toBeLessThan(0.1); expect(p.y - G).toBeLessThan(0.05); expect(F.busy).toBe(false);
  });
  it('goes straight from the launch into an air attack, however fast the buttons are pressed', () => { const { F, run } = ring(foe()), seen: string[] = []; F.press('heavy'); run(0.05); run(0.6, () => { F.press('light'); if (F.move && seen.at(-1) !== F.move.id) seen.push(F.move.id); }); expect(seen.slice(0, 3)).toEqual([SETS.blade.launch, ...SETS.blade.air.slice(0, 2)]); });
  it('does not hit someone standing below a fight in the air', () => { vi.spyOn(Math, 'random').mockReturnValue(0.5); const a = foe(), b = new Npc('gang', X + 0.3, Z - 1.3), { F, run } = ring(a, b); b.hp = 5000; F.press('heavy'); run(0.45); b.hp = 5000; let before = 5000; run(1.0, () => { if (F.move?.id !== SETS.blade.slam) { F.press('light'); before = b.hp; } }); vi.mocked(Math.random).mockRestore(); expect(a.hp).toBeLessThan(4960); expect(before).toBe(5000); });
  it('counts a combo and forgets it after a while', () => { const { F, run } = ring(foe()); run(1.5, () => F.press('light')); expect(F.combo).toBeGreaterThan(3); run(3.5); expect(F.combo).toBe(0); });
  it('can be dodged out of, and nothing lands during the dodge', () => { const { p, F, run } = ring(foe()); expect(F.dodge(1, 0)).toBe(true); run(0.1); expect(F.safe).toBe(true); const x = p.x; run(0.3); expect(p.x).toBeGreaterThan(x + 0.5); run(0.5); expect(F.safe).toBe(false); });
  it('brings the police when a bystander is hit, but never for a sparring partner', () => { const a = ring(foe(1.6, 'ped')); a.F.press('light'); a.run(0.5); expect(a.g.crimes).toContain('assault'); const s = new Npc('spar', X, Z + 1.6), b = ring(s); b.run(4, () => b.F.press('light')); expect(b.g.crimes).toEqual([]); expect(s.state).not.toBe('dead'); });
  it('has a crowd attack one at a time, but keeps the pressure on', () => { const crew = [foe(1.3), foe(1.4), foe(-1.3)], { g, run } = ring(...crew), at: number[] = []; let now = 0; for (const n of crew) n.alert(g); g.combat.melee = () => at.push(now); run(6, (t) => (now = t)); expect(at.length).toBeGreaterThan(5); const gaps = at.slice(1).map((t, i) => t - at[i]); expect(Math.min(...gaps)).toBeGreaterThan(0.5); });
  it('cannot be used from inside a vehicle, and stops when the player is knocked out', () => { const { p, F, run } = ring(foe()); F.press('light'); run(0.05); expect(F.busy).toBe(true); p.alive = false; F.update(DT, false, 0, 0); expect(F.busy).toBe(false); });
});
describe('the sparring yard', () => {
  it('has clear ground under the mat and every partner', async () => { const { generateCity } = await import('../src/world/citymap'), { Nav } = await import('../src/world/nav'), { MAT, SPOTS } = await import('../src/game/yard'); const city = generateCity(), nav = new Nav(city), q = city.pois.find((p) => p.type === 'hq')!; for (const [x, z] of [...SPOTS, [MAT.r, 0], [-MAT.r, 0], [0, MAT.r], [0, -MAT.r]]) expect(nav.inside(q.x + MAT.x + x, q.z + MAT.z + z, 0.5), x + ',' + z).toBe(false); });
});
describe('the blade', () => { it('belongs to every player, old and new', async () => { const { mergeProfile } = await import('../src/core/store'); expect(newProfile().weapons.blade).toBeTruthy(); const { blade: _b, ...old } = newProfile().weapons; expect(mergeProfile({ ...newProfile(), weapons: old }).weapons.blade).toBeTruthy(); }); });
