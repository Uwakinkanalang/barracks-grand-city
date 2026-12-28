import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Interact } from '../src/game/interact';
import { generateCity, groundHeight } from '../src/world/citymap';

const city = generateCity(); beforeEach(() => { profile.setState(newProfile(), true); });
/** What the game offers to someone this far above the ground in front of a door. */
function offers(id: string, up: number) {
  const q = city.pois.find((p) => p.id === id)!, no = () => undefined, y = groundHeight(q.x, q.z) + up, g: any = { mode: 'play', city, time: 100, npcs: [{ kind: 'ped', state: 'walk', x: q.x + 0.5, y: y - up, z: q.z }], tasks: { now: null }, rail: { ride: null, prompts: no }, jobs: { now: null, prompts: no }, hoops: { prompts: no }, missions: { at: () => null, active: null }, wanted: { stars: 0 }, life: { door: () => false, seatPrompt: no }, company: { linked: null, prompts: no }, tv: { near: '' }, input: { hit: () => false }, vehicles: [], lifts: { offer: no }, hotel: { door: () => false } };
  g.player = { x: q.x, y, z: q.z, alive: true, busy: false, guest: null, interior: null, vehicle: null, carry: null, speed: 0, nearestCar: () => null }; const I = new Interact(g); I.update(); return I.prompts.map((p) => p.text).join(' ');
}
describe('what is offered at a door', () => {
  it('is there for whoever stands in front of it', () => { expect(offers('diner', 0.02)).toMatch(/Enter/); expect(offers('store0', 0.6)).toMatch(/Enter/); });
  it('but not for someone on the roof above it, or flying past', () => { for (const up of [3.2, 7, 40]) { expect(offers('diner', up)).toBe(''); expect(offers('store0', up)).toBe(''); } });
});
