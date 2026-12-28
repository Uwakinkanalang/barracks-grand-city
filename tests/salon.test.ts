import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Fitting } from '../src/game/fitting';
import { Interact } from '../src/game/interact';
import { CUT, DYE, Salon } from '../src/game/salon';
import { ADS } from '../src/game/adverts';
import { HAIR_COLORS, HAIR_NAMES } from '../src/render/characters';
import { LEGEND, poiMark } from '../src/ui/marks';
import { generateCity } from '../src/world/citymap';
import { outside } from '../src/world/land';
import { railPosts } from '../src/world/metro';
import { hallPosts } from '../src/world/stations';
// @ts-ignore: plain JavaScript, shared with the server
import { isPublic } from '../server/tv.mjs';
import { clear, furnish, walkable } from './rooms';

const city = generateCity(), shops = city.pois.filter((p) => p.type === 'salon');
const piers = [...railPosts(), ...hallPosts()];
beforeEach(() => { profile.setState({ ...newProfile(), cash: 1000 }, true); });
describe('barber shops and salons', () => {
  it('are in the old city and all over the wider one, each with a sign', () => { expect(shops.filter((p) => !outside(p.x, p.z)).length).toBeGreaterThanOrEqual(2); expect(shops.filter((p) => outside(p.x, p.z)).length).toBeGreaterThanOrEqual(8); for (const q of shops) expect(city.signs.some((s) => Math.hypot(s.x - q.x, s.z - q.z) < 4), q.name).toBe(true); });
  it('can all be entered: no front says barber without a door', () => { const fronts = city.signs.filter((s) => /BARBER|GUPIT|SALON/.test(s.text)); expect(fronts.length).toBe(shops.length); for (const s of fronts) expect(shops.some((q) => Math.hypot(s.x - q.x, s.z - q.z) < 4), s.text + s.x).toBe(true); expect(new Set(city.pois.map((p) => p.id)).size).toBe(city.pois.length); });
  it('do not have a pillar of the railway in front of the door', () => { for (const q of shops) for (const d of [1, 2, 3, 4]) expect(piers.some((p) => Math.hypot(p.x - q.x - Math.sin(q.rot) * d, p.z - q.z - Math.cos(q.rot) * d) < 1.4), q.id).toBe(false); });
  it('have a symbol of their own on the map, and are explained there', () => { const m = poiMark(shops[0], false)!; expect(m.mark).toBe('scissors'); expect(LEGEND.some((l) => l.marks.some((q) => q.mark === 'scissors'))).toBe(true); });
  it('show adverts, and anyone can put something on the screen', () => { expect(ADS.salon!.length).toBeGreaterThan(2); expect(isPublic('salon')).toBe(true); });
});
describe('the room', () => {
  let w: Awaited<ReturnType<typeof furnish>>; beforeAll(async () => { w = await furnish(['salon']); });
  it('has barber chairs that can be walked up to, with room to look at yourself', () => {
    const R = w.rooms.salon, l = walkable(w.phys, R), chairs = R.seats!.filter((s) => s.cut); expect(chairs.length).toBeGreaterThanOrEqual(4); expect(l.length).toBeGreaterThan(1500);
    for (const s of chairs) { expect(l.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 1)).toBe(true); expect(R.fits(s.x, s.z)).toBe(true); for (let k = -10; k <= 10; k++) { const a = s.h + k * 0.23, d = w.phys.cast(s.x, 1.3, s.z, Math.sin(a), 0, Math.cos(a), 1.3); expect(d < 0 || d > 0.95, `${k}`).toBe(true); } }
  });
  it('keeps the barber out of the way of the door and the furniture', () => { const R = w.rooms.salon; expect(clear(w.phys, R.clerk!.x, R.clerk!.z)).toBe(true); expect(Math.hypot(R.clerk!.x - R.door.x, R.clerk!.z - R.door.z)).toBeGreaterThan(2); });
  it('lets the barber stand behind every chair, on either side', () => { const R = w.rooms.salon; for (const s of R.seats!.filter((q) => q.cut)) for (const k of [-1, 1]) { const q = Salon.behind(s, k * 2.45); expect(clear(w.phys, q.x, q.z, 0.24), `${s.x - R.x} ${k}`).toBe(true); } });
});
function chair() {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, seen: any[] = [], c = new THREE.PerspectiveCamera(60, 16 / 9), seat = { x: 3780, z: -2.3, h: Math.PI, base: 0, top: 0.56, cut: true }, g: any = { mode: 'menu', time: 0, audio: quiet(), hud: quiet(), fx: quiet(), city, npcs: [], phys: { cast: () => -1 }, cam: { cam: c, pos: new THREE.Vector3(), yaw: 0, first: false, swap() {} }, menus: { open: 'panel', close: vi.fn(), panel: vi.fn() }, net: { remotes: new Map() }, tasks: { now: null, start: vi.fn() }, rooms: { salon: { kind: 'salon', x: 3780, z: 0, seats: [seat], clerk: { x: 3780, z: -0.8, h: 0 }, tv: null } } };
  g.player = { x: seat.x, y: 0.1, z: seat.z, pos: new THREE.Vector3(seat.x, 0.1, seat.z), interior: 'salon', inst: 'salon', look: { scale: 1 }, pin: { x: seat.x, z: seat.z, h: Math.PI, stance: 'lounge' }, rig: { y: -0.4, stance: 'lounge' }, heading: Math.PI, alive: true, refreshLook: () => seen.push({ ...profile.getState().look, ...g.fitting.trying }) }; g.fitting = new Fitting(g); g.salon = new Salon(g); return { g, seat, seen, last: () => seen.at(-1), rows: () => g.salon.panel().rows() as any[] };
}
describe('getting a haircut', () => {
  beforeEach(() => { vi.stubGlobal('document', { body: { classList: { add() {}, remove() {} } }, querySelector: () => null }); vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); });
  it('offers every cut and every colour, and marks what someone has now', () => { const s = chair(), rows = s.rows(); for (const n of HAIR_NAMES) expect(rows.some((r) => r.label === n), n).toBe(true); expect(rows.filter((r) => r.swatch).length).toBe(HAIR_COLORS.length); expect(rows.filter((r) => r.on).length).toBe(2); expect(new Set(rows.map((r) => r.label)).size).toBe(rows.length); });
  it('shows it first, without a hat in the way, and only then sells it', () => {
    const s = chair(); profile.setState((q) => ({ look: { ...q.look, hair: 1, accessory: 1 | 16 } })); s.g.fitting.begin(); expect(s.last().accessory).toBe(16); const r = s.rows().find((q) => q.label === 'Afro'); s.g.fitting.show(r.look); expect(s.last()).toMatchObject({ hair: 5, accessory: 16 }); expect(profile.getState().look.hair).toBe(1);
    r.act(); expect(profile.getState().look).toMatchObject({ hair: 5, accessory: 1 | 16 }); expect(profile.getState().cash).toBe(1000 - CUT); const c = s.rows().find((q) => q.swatch === HAIR_COLORS[6]); c.act(); expect(profile.getState().look.hairColor).toBe(HAIR_COLORS[6]); expect(profile.getState().cash).toBe(1000 - CUT - DYE); s.g.fitting.end(); expect(s.last().accessory).toBe(1 | 16);
  });
  it('costs nothing to keep what you have, and does not happen without money', () => { const s = chair(), have = s.rows().find((r) => r.on); have.act?.(); expect(profile.getState().cash).toBe(1000); profile.setState({ cash: 3, bank: 0 }); expect(typeof s.rows().find((r) => r.label === 'Mohawk').act()).toBe('string'); expect(profile.getState().look.hair).toBe(newProfile().look.hair); expect(profile.getState().cash).toBe(3); });
  it('looks at the head from the front and goes round it with a drag, while the chair stays where it is', () => {
    const s = chair(), c = s.g.cam.cam as THREE.PerspectiveCamera; s.g.fitting.begin(); for (let i = 0; i < 120; i++) s.g.fitting.aim(1 / 60); expect(s.g.player.heading).toBe(Math.PI); expect(c.position.z).toBeLessThan(s.seat.z - 0.7); expect(Math.abs(c.position.x - s.seat.x)).toBeLessThan(0.3); expect(c.position.y).toBeGreaterThan(1); expect(c.position.y).toBeLessThan(1.7);
    s.g.fitting.turn(140); for (let i = 0; i < 120; i++) s.g.fitting.aim(1 / 60); expect(s.g.player.heading).toBe(Math.PI); expect(Math.abs(c.position.x - s.seat.x)).toBeGreaterThan(0.6); s.g.fitting.turn(9999); for (let i = 0; i < 120; i++) s.g.fitting.aim(1 / 60); expect(c.position.z).toBeGreaterThan(s.seat.z);
  });
  it('brings the barber over, who works on the side the camera is not on and goes back afterwards', () => {
    const s = chair(), b: any = { name: 'clerk-salon', gone: false, x: 3780, z: -0.8, heading: 0, state: 'idle', rig: { speed: 0, stance: 'move' } }; s.g.npcs = [b]; s.g.fitting.begin(); const run = (n: number) => { for (let i = 0; i < n; i++) { s.g.fitting.aim(1 / 60); s.g.salon.update(1 / 60); } };
    run(240); expect(b.state).toBe('barber'); expect(Math.hypot(b.x - s.seat.x, b.z - s.seat.z)).toBeLessThan(0.95); expect(b.z).toBeGreaterThan(s.seat.z); expect(b.rig.stance).toBe('work'); for (const px of [200, -400]) { s.g.fitting.turn(px); run(240); const c = s.g.cam.cam.position; expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeGreaterThan(1); }
    s.g.player.pin = null; s.g.menus.open = ''; run(400); expect(b.state).toBe('idle'); expect(Math.hypot(b.x - 3780, b.z + 0.8)).toBeLessThan(0.1);
  });
  it('is no longer free at home: the wardrobe sends you to the nearest barber', () => { const s = chair(); s.g.player.x = 0; s.g.player.z = 0; s.g.returnTo = { x: 40, z: 20, h: 0 }; const rows = new Interact(s.g).wardrobe().rows(); expect(rows.some((r) => /^Hair: /.test(r.label) || r.label === 'Hair color')).toBe(false); const r = rows.find((q) => /barber/i.test(q.label + q.note))!; r.act!(); expect(shops.some((q) => q.x === s.g.waypoint.x && q.z === s.g.waypoint.z)).toBe(true); });
});
