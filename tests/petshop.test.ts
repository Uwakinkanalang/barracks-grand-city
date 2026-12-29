import { beforeAll, describe, expect, it } from 'vitest';
import { PETS } from '../server/pets.mjs';
// @ts-ignore: plain JavaScript, shared with the server
import { isPublic } from '../server/tv.mjs';
import { ADS } from '../src/game/adverts';
import { findPlace } from '../src/game/commands';
import { Den, SIZE } from '../src/game/petwalk';
import { LEGEND, poiMark } from '../src/ui/marks';
import { generateCity } from '../src/world/citymap';
import { penFloor } from '../src/world/petshop';
import { outside } from '../src/world/land';
import { railPosts } from '../src/world/metro';
import { hallPosts } from '../src/world/stations';
import { clear, furnish, walkable } from './rooms';

const city = generateCity(), shops = city.pois.filter((p) => p.type === 'pets'), piers = [...railPosts(), ...hallPosts()];
describe('pet shops', () => {
  it('are in the old city and in the wider one, each with a sign and room before the door', () => { expect(shops.filter((p) => !outside(p.x, p.z)).length).toBeGreaterThanOrEqual(1); expect(shops.filter((p) => outside(p.x, p.z)).length).toBeGreaterThanOrEqual(6); for (const q of shops) { expect(city.signs.some((s) => /ALAGA/.test(s.text) && Math.hypot(s.x - q.x, s.z - q.z) < 4), q.name).toBe(true); for (const d of [1, 2, 3]) expect(piers.some((p) => Math.hypot(p.x - q.x - Math.sin(q.rot) * d, p.z - q.z - Math.cos(q.rot) * d) < 1.4), q.id).toBe(false); } });
  it('did not move anything that was there before', () => { const at = (id: string) => city.pois.find((p) => p.id === id)!; expect([at('hair10'), at('tondo1'), at('salon0')].every(Boolean)).toBe(true); expect(new Set(city.pois.map((p) => p.id)).size).toBe(city.pois.length); });
  it('have a symbol of their own that the map explains, and can be found by admins', () => { const m = poiMark(shops[0], false)!; expect(m.mark).toBe('bone'); expect(LEGEND.some((l) => /pet/i.test(l.text) && l.marks.some((q) => q.mark === 'bone'))).toBe(true); for (const w of ['pets', 'pet shop', 'petshop']) expect(findPlace(city.pois, w, { x: 0, z: 0 })!.type, w).toBe('pets'); });
  it('show adverts, and anyone can put something on the screen', () => { expect(ADS.pets!.length).toBeGreaterThan(2); expect(isPublic('pets')).toBe(true); });
});
describe('the shop inside', () => {
  let w: Awaited<ReturnType<typeof furnish>>; beforeAll(async () => { w = await furnish(['pets']); });
  it('shows every kind of animal, a black cat too', () => { const l = w.rooms.pets.pens!.flatMap((p) => p.pets); expect(new Set(l.map(([k]) => k)).size).toBe(Object.keys(PETS).length); expect(l.some(([k, c]) => k === 'puspin' && PETS.puspin.coats[c].name === 'Black')).toBe(true); for (const [k, c] of l) expect(PETS[k].coats[c], k + c).toBeTruthy(); });
  it('lets you walk up to every pen and to the counter, but not into a pen', () => { const R = w.rooms.pets, l = walkable(w.phys, R); expect(l.length).toBeGreaterThan(1500); for (const p of R.pens!) { expect(l.some((q) => Math.abs(q.x - p.x) < p.w / 2 && Math.abs(q.z - p.z) < p.d / 2)).toBe(false); expect(l.some((q) => Math.hypot(Math.max(0, Math.abs(q.x - p.x) - p.w / 2), Math.max(0, Math.abs(q.z - p.z) - p.d / 2)) < 0.6)).toBe(true); } expect(l.some((q) => Math.hypot(q.x - R.counter.x, q.z - R.counter.z) < 0.6)).toBe(true); });
  it('leaves room for whoever works there', () => { const R = w.rooms.pets; expect(clear(w.phys, R.clerk!.x, R.clerk!.z)).toBe(true); expect(clear(w.phys, R.door.x, R.door.z - 0.7)).toBe(true); });
  it('keeps the animals inside their fences and off each other', () => { for (const pen of w.rooms.pets.pens!) { const den = new Den(penFloor(pen), pen.pets.map(([kind, coat], i) => ({ id: `pen${i}x`, kind, coat, name: kind }))); let far = 0; for (let t = 900; t < 1100; t += 1 / 20) { den.update(1 / 20, t); for (const p of den.pets) { const r = SIZE[p.pet.kind] * 0.16; expect(Math.abs(p.x - pen.x)).toBeLessThan(pen.w / 2 - r); expect(Math.abs(p.z - pen.z)).toBeLessThan(pen.d / 2 - r); far = Math.max(far, Math.hypot(p.x - pen.x, p.z - pen.z)); } } expect(far).toBeGreaterThan(0.2); } });
});
