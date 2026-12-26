import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Fitting, facing } from '../src/game/fitting';
import { Interact } from '../src/game/interact';
import { OUTFITS } from '../src/render/characters';
import type { RoomKind } from '../src/world/interiors';
import { furnish, walkable } from './rooms';

beforeEach(() => { profile.setState(newProfile(), true); vi.stubGlobal('document', { body: { classList: { add() {}, remove() {} } }, querySelector: () => null }); vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); });
function shop() {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, seen: any[] = [], cam = new THREE.PerspectiveCamera(60, 16 / 9), g: any = { mode: 'menu', audio: quiet(), hud: quiet(), stat: vi.fn(), phys: { cast: () => -1 }, cam: { cam, pos: new THREE.Vector3(), yaw: 0, first: false, swap() {} }, menus: { open: 'panel' } }; g.player = { x: 0, y: 0, z: 0, pos: new THREE.Vector3(), heading: 0, alive: true, refreshLook: () => seen.push({ ...profile.getState().look, ...g.fitting.trying }) }; g.fitting = new Fitting(g); const I = new Interact(g); return { g, I, seen, last: () => seen.at(-1), rows: (p: any) => p.rows() as any[] };
}
describe('trying clothes on', () => {
  const dear = OUTFITS.find((o) => o.price > 0)!;
  it('shows an outfit on the player before it is bought, and only there', () => { const s = shop(), P = s.I.clothes(), r = s.rows(P).find((q) => q.label === dear.name); expect(P.fit).toBe(true); s.g.fitting.begin(); s.g.fitting.show(r.look); expect(s.last().outfit).toBe(dear.id); expect(profile.getState().look.outfit).not.toBe(dear.id); expect(profile.getState().outfits).not.toContain(dear.id); s.g.fitting.end(); expect(s.last().outfit).toBe(newProfile().look.outfit); });
  it('buys it only when asked to, and then it is worn for good', () => { const s = shop(); profile.setState({ cash: 99999 }); const r = s.rows(s.I.clothes()).find((q) => q.label === dear.name); expect(r.buy).toBe(`Buy for ${r.price}`); r.act(); expect(profile.getState().outfits).toContain(dear.id); expect(profile.getState().look.outfit).toBe(dear.id); const again = s.rows(s.I.clothes()).find((q) => q.label === dear.name); expect(again.look).toBeUndefined(); expect(again.on).toBe(true); });
  it('says so when there is not enough money, and leaves everything as it was', () => { const s = shop(); profile.setState({ cash: 0, bank: 0 }); const r = s.rows(s.I.clothes()).find((q) => q.label === dear.name); expect(typeof r.act()).toBe('string'); expect(profile.getState().look.outfit).toBe(newProfile().look.outfit); });
  it('needs no trying on in the wardrobe: what is picked is worn at once, with the player in view', () => { const s = shop(), P = s.I.wardrobe(); expect(P.fit).toBe(true); expect(s.rows(P).every((r) => !r.look)).toBe(true); });
  it('turns with a drag, and faces the way it did before afterwards', () => { const s = shop(); s.g.player.heading = 1.2; s.g.fitting.begin(); for (let i = 0; i < 90; i++) s.g.fitting.aim(1 / 60); const h = s.g.player.heading; s.g.fitting.turn(100); for (let i = 0; i < 90; i++) s.g.fitting.aim(1 / 60); expect(Math.abs(s.g.player.heading - h)).toBeGreaterThan(0.5); s.g.fitting.end(); expect(s.g.player.heading).toBeCloseTo(1.2, 5); });
  it('leaves nothing behind when the panel goes away by itself', () => { const s = shop(); s.g.fitting.begin(); s.g.fitting.show({ outfit: dear.id }); s.g.menus.open = ''; s.g.fitting.aim(1 / 60); expect(s.g.fitting.on).toBe(false); expect(s.g.fitting.trying).toBeNull(); });
});
describe('the view of the player while choosing', () => {
  let world: Awaited<ReturnType<typeof furnish>>; const AT: [RoomKind, string][] = [['clothes', 'counter'], ['hq', 'closet'], ['studio', 'closet'], ['loft', 'closet'], ['house', 'closet'], ['pent', 'closet']]; beforeAll(async () => { world = await furnish(AT.map((q) => q[0])); });
  it.each(AT)('has room for a camera wherever they can stand to choose: %s', (k, spot) => { const R = world.rooms[k] as any, q = R.spots?.[spot] || R[spot], l = walkable(world.phys, R).filter((p) => Math.hypot(p.x - q.x, p.z - q.z) < 1.15); expect(l.length).toBeGreaterThan(20); expect(Math.min(...l.map((p) => facing(world.phys, p.x, 0, p.z, 0).free))).toBeGreaterThan(2); });
});
