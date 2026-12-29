import fs from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MOST, PETS, type Pet } from '../server/pets.mjs';
import { newProfile, profile } from '../src/core/store';
import { Pets } from '../src/game/pets';
import { adopt, call, follower, sendHome, told } from '../src/game/petcare';
import { PetBody, openPets, paintOf, type PetFile } from '../src/render/petBody';
import { Rig } from '../src/render/characters';
import { trace } from '../src/render/limbs';
import { Shade } from '../src/render/shade';
import { furnish } from './rooms';

const raw = fs.readFileSync('src/assets/pets.bin'); let file: PetFile; beforeAll(async () => { file = await openPets(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer); });
const pet = (o: Partial<Pet> = {}): Pet => ({ id: 'pcat01', kind: 'puspin', coat: 3, name: 'Muning', ...o }), home = { wall: 0, accent: 0, open: 'all' } as any;
beforeEach(() => profile.setState({ ...newProfile(), cash: 20000 }, true));

describe('the colours of a pet', () => {
  const mean = (kind: string, coat: number) => { const c = paintOf(file, kind, 0, coat); let s = 0; for (const v of c) s += v; return s / c.length; };
  it('make the black cat black, and the white dog white', () => { expect(mean('puspin', 3)).toBeLessThan(0.03); expect(mean('aspin', 2)).toBeGreaterThan(0.3); });
  it('give the black cat golden eyes', () => { const c = paintOf(file, 'puspin', 0, 3); let n = 0; for (let i = 0; i < c.length; i += 3) if (c[i] > 0.4 && c[i + 1] > 0.25 && c[i + 2] < 0.15) n++; expect(n).toBeGreaterThan(8); });
  it('are there for every coat of every kind, at every distance', () => { for (const [k, K] of Object.entries(PETS)) K.coats.forEach((_, i) => { for (let l = 0; l < 3; l++) { const c = paintOf(file, k, l, i); expect(c.length).toBe(file.head.items[k][l].n * 3); expect(c.every((v) => v >= 0 && v <= 1)).toBe(true); } }); });
});

const any = () => new Proxy({}, { get: () => () => {} }) as any;
/** Open ground, a player and whoever else is there. */
function yard(o: any = {}) {
  const p: any = { x: 0, y: 0, z: 0, heading: 0, speed: 0, alive: true, stance: 'ground', vehicle: null, aboard: null, ride: null, guest: null, aloft: false, blazing: false, interior: null, inst: '', pin: null, cheat: { fly: false }, busy: false, ...o };
  const g: any = { player: p, mode: 'play', time: 0, preset: { fine: 1, shadow: 0 }, cam: { first: false, cam: new THREE.PerspectiveCamera() }, rail: { ride: null }, admin: { unseen: false }, net: { on: false, me: 'me', remotes: new Map(), people: new Map(), nameOf: () => 'Kai' }, rooms: {}, phys: { cast: (_x: number, y: number, _z: number, _a: number, b: number) => (b < 0 ? y : -1) }, surface: () => 0, audio: { pet: vi.fn(), whistle: vi.fn(), ui: vi.fn() }, hud: { toast: vi.fn(), strikes: { heart: vi.fn() } }, menus: { open: '', panel: vi.fn(function (this: any, q: any) { g.menus.open = 'panel'; g.shown = q; }), close: vi.fn(() => { g.menus.open = ''; }) }, fitting: { on: false, front: 0, spin: 0 }, tasks: { now: null, start: vi.fn() } };
  g.pets = new Pets(g); const run = (s: number, each?: () => void) => { for (let i = 0; i < s * 30; i++) { each?.(); g.time += 1 / 30; g.pets.update(1 / 30); } }; return { g, p, run, pets: g.pets as Pets };
}
const own = (...l: Pet[]) => profile.setState({ pets: l });
describe('pets in the game', () => {
  it('come along with their owner, and wait while no animal could keep up', () => { own(pet({ with: true })); const w = yard(); w.run(1); const c = w.pets.mine!; expect(c.size).toBe(1); w.run(6, () => { w.p.z += 3 / 30; w.p.speed = 3; }); expect(Math.hypot(c.x - w.p.x, c.z - w.p.z)).toBeLessThan(2.6); w.p.vehicle = {}; w.run(1); expect(c.size).toBe(0); w.p.vehicle = null; w.p.x += 300; w.run(1); expect(w.pets.mine!.size).toBe(1); expect(Math.hypot(c.x - w.p.x, c.z - w.p.z)).toBeLessThan(2.6); });
  it('do not mind a jump, but let a flying hero go', () => { own(pet({ with: true })); const w = yard(); w.run(1); w.p.stance = 'air'; w.p.y = 1.1; w.run(0.8); expect(w.pets.mine!.size).toBe(1); expect(w.pets.mine!.y).toBeLessThan(0.05); w.p.aloft = true; w.p.y = 30; w.run(1); expect(w.pets.mine!.size).toBe(0); });
  it('are gone when their owner sends them home or gives them away', () => { own(pet({ with: true })); const w = yard(); w.run(1); sendHome('pcat01'); w.run(0.1); expect(w.pets.mine).toBeNull(); call('pcat01'); w.run(0.1); expect(w.pets.mine!.pet.id).toBe('pcat01'); });
  it('of other players walk with them, seen from the same place and close by', () => {
    const w = yard(), r: any = { id: 'kai', x: 8, y: 0, z: 0, heading: 0, inst: '', car: null, tie: '', rail: null, rig: { speed: 0, stance: 'move' } }; w.g.net.on = true; w.g.net.remotes.set('kai', r); w.g.net.people.set('kai', { id: 'kai', name: 'Kai', homes: {}, pets: [pet({ id: 'pdog01', kind: 'aspin', coat: 0, with: true }), pet({ id: 'pdog02', kind: 'husky', coat: 0 })] });
    w.run(1); expect(w.pets.all().map((c) => c.pet.id)).toEqual(['pdog01']); r.inst = 'gym'; w.run(0.2); expect(w.pets.all()).toEqual([]); r.inst = ''; r.x = 400; w.run(0.2); expect(w.pets.all()).toEqual([]); r.x = 8; w.run(1); r.car = {}; w.run(1); expect(w.pets.all().every((c) => c.size === 0)).toBe(true); w.g.net.remotes.clear(); w.run(0.1); expect(w.pets.all()).toEqual([]);
  });
  it('hear a whistle: go home, or come', () => { const w = yard(); w.pets.whistle(); expect(w.g.hud.toast.mock.calls[0][0]).toMatch(/pet shop/i); own(pet()); w.pets.whistle(); expect(follower()?.id).toBe('pcat01'); w.pets.whistle(); expect(follower()).toBeNull(); own(pet(), pet({ id: 'pdog01', name: 'Choco' })); w.pets.whistle(); const q = w.g.shown; expect(q.rows().map((r: any) => r.label)).toEqual(['Muning', 'Choco']); q.rows()[1].act(); expect(follower()?.name).toBe('Choco'); });
  it('can be petted by whoever stands in front of them', () => {
    own(pet({ with: true })); const w = yard(); w.run(8); const c = w.pets.mine!, l: any[] = [], add = (k: string, t: string, act: () => void) => l.push({ k, t, act }), face = (a: number) => { w.p.heading = Math.atan2(c.x - w.p.x, c.z - w.p.z) + a; l.length = 0; w.pets.prompts(add as any, (k) => l.some((q) => q.k === k)); };
    face(0); expect(l.map((q) => q.t)).toEqual(['Pet Muning']); l[0].act(); expect(w.g.hud.strikes.heart).toHaveBeenCalled(); expect(w.g.audio.pet).toHaveBeenCalledWith('meow', 1, c.x, c.z); expect(c.glad).toBeGreaterThan(0.5); face(Math.PI); expect(l).toEqual([]); w.p.speed = 4; face(0); expect(l).toEqual([]);
  });
});
describe('at home', () => {
  let rooms: any; beforeAll(async () => { ({ rooms } = await furnish(['studio', 'pets'])); });
  const inside = (owner = 'me') => { const w = yard({ interior: 'studio', inst: `home:lodge:${owner}`, x: rooms.studio.door.x, z: rooms.studio.door.z - 0.7 }); w.g.rooms = rooms; return w; };
  it('pets walk about, and a visitor sees the same ones', () => { own(pet({ home: 'lodge' }), pet({ id: 'pdog01', kind: 'aspin', coat: 0, home: 'loft' })); profile.setState({ homes: { lodge: home, loft: home } }); const w = inside(); w.run(1); expect(w.pets.all().map((c) => c.pet.id)).toEqual(['pcat01']); const at = w.pets.all()[0]; expect(rooms.studio.fits(at.x, at.z)).toBe(true); const list = told(); profile.setState({ pets: [], homes: {} }); const v = inside('ann'); v.g.net.people.set('ann', { id: 'ann', name: 'Ann', homes: { lodge: home }, pets: list }); v.run(1); const b = v.pets.all()[0]; expect(b.pet.id).toBe('pcat01'); expect(Math.hypot(b.x - at.x, b.z - at.z)).toBeLessThan(0.6); });
  it('a whistle that sends one home names the home as it is written', () => { own(pet({ home: 'tondo1', with: true })); profile.setState({ homes: { tondo1: home } }); const w = yard(); w.pets.whistle(); expect(w.g.hud.toast.mock.calls.at(-1)[0]).toMatch(/: at home in Aling Cora's Bedspace$/); });
  it('one that is called gets up from where it was, and walks back in when it is sent home', () => { own(pet({ home: 'lodge' })); profile.setState({ homes: { lodge: home } }); const w = inside(); w.run(1); const d = w.pets.all()[0], x = d.x, z = d.z; w.pets.whistle(); w.run(1 / 30); expect(w.pets.mine!.size).toBeGreaterThan(0.9); expect(Math.hypot(w.pets.mine!.x - x, w.pets.mine!.z - z)).toBeLessThan(0.3); expect(w.pets.all().length).toBe(1); w.run(4); const m = w.pets.mine!, a = { x: m.x, z: m.z }; w.pets.whistle(); w.run(1 / 30); const n = w.pets.all()[0]; expect(Math.hypot(n.x - a.x, n.z - a.z)).toBeLessThan(0.45); });
  it('a pet without a house of its own lives in the first one its owner has, for everybody', () => { own(pet()); profile.setState({ homes: { loft: home } }); expect(told()[0].home).toBe('loft'); });
  it('the shop shows its animals, and a pen leads to those that are in it', () => {
    const w = yard({ interior: 'pets', inst: 'pets' }); w.g.rooms = rooms; const R = rooms.pets, pen = R.pens[1]; w.p.x = pen.x + pen.w / 2 + 0.5; w.p.z = pen.z; w.run(1); expect(w.pets.all().length).toBe(R.pens.reduce((n: number, q: any) => n + q.pets.length, 0)); const l: any[] = []; w.pets.prompts(((k: string, t: string, act: () => void) => l.push({ k, t, act })) as any, () => false); expect(l[0].t).toMatch(/puspin/i); l[0].act(); expect(w.g.shown.rows().filter((r: any) => r.price).map((r: any) => r.label).sort()).toEqual(['Persian', 'Puspin']);
  });
});
describe('adopting', () => {
  const row = (g: any, t: RegExp) => g.shown.rows().find((r: any) => t.test(r.label));
  it('goes from a kind to a colour to a name, and the animal comes along', () => { const w = yard(); w.g.menus.panel(w.pets.shop()); expect(w.g.shown.rows().length).toBe(Object.keys(PETS).length); row(w.g, /^Puspin$/).act(); expect(w.g.shown.fit).toBe(true); row(w.g, /^Black$/).act(); expect(row(w.g, /^Black$/).on).toBe(true); w.g.fitting.on = true; w.run(0.1); expect(w.pets.all().map((c) => [c.pet.kind, c.pet.coat])).toEqual([['puspin', 3]]); const was = row(w.g, /^Name/).label; row(w.g, /^Name/).act(); expect(row(w.g, /^Name/).label).not.toBe(was); const name = row(w.g, /^Name/).label.replace('Name: ', ''); row(w.g, /^Adopt/).act(); expect(follower()).toMatchObject({ kind: 'puspin', coat: 3, name }); expect(profile.getState().cash).toBe(20000 - PETS.puspin.price); expect(w.g.menus.close).toHaveBeenCalled(); });
  it('takes the money that it costs, and no more animals than somebody can look after', () => { const w = yard(); profile.setState({ cash: 5 }); w.g.menus.panel(w.pets.coats('husky')); expect(row(w.g, /^Adopt/).act()).toMatch(/money/i); expect(profile.getState().pets).toEqual([]); profile.setState({ cash: 1e6 }); for (let i = 0; i < MOST; i++) adopt('rabbit', 0, ''); w.g.menus.panel(w.pets.shop()); expect(w.g.shown.rows().every((r: any) => r.off)).toBe(true); });
  it('leaves nobody behind when the list is closed', () => { const w = yard(); w.g.menus.panel(w.pets.coats('husky')); w.g.fitting.on = true; w.run(0.1); expect(w.pets.all().length).toBe(1); w.g.menus.close(); w.g.fitting.on = false; w.run(0.1); expect(w.pets.all()).toEqual([]); });
});
describe('the hand that pets', () => {
  const hand = (up: number, off: number, side = 0) => { const r = new Rig(); r.stance = 'pet'; r.pat = { up, off, side }; r.snap = true; const l: number[][] = []; for (let i = 0; i < 150; i++) { r.update(1 / 60); if (i > 60) { const h = trace(r.a).hands[1], y = 0.95 + r.y; l.push([h[0], h[1] + y, h[2]]); } } const m = [0, 1, 2].map((k) => l.reduce((s, q) => s + q[k], 0) / l.length); return { m, l, low: r.y }; };
  it.each([['a rabbit', 0.22], ['a cat', 0.32], ['a big dog', 0.62], ['a carabao', 0.95]])('lies on the back of %s', (_, up) => { const { m, l } = hand(up as number, 0.72); expect(m[1]).toBeGreaterThan((up as number) + 0.01); expect(m[1]).toBeLessThan((up as number) + 0.16); expect(m[2]).toBeGreaterThan(0.48); expect(m[2]).toBeLessThan(0.78); expect(Math.max(...l.map((q) => q[2])) - Math.min(...l.map((q) => q[2]))).toBeGreaterThan(0.05); });
  it('never flicks away, at any height, wherever the animal is', () => { for (const up of [0.22, 0.32, 0.45, 0.62, 0.75, 0.95]) for (const side of [-0.2, 0, 0.2]) { const { l } = hand(up, 0.72, side); let most = 0; for (let i = 1; i < l.length; i++) most = Math.max(most, Math.hypot(...l[i].map((v, k) => v - l[i - 1][k]))); expect(most, `${up} ${side}`).toBeLessThan(0.03); } });
  it('needs no crouching for a tall animal', () => { expect(hand(0.95, 0.72).low).toBeGreaterThan(hand(0.3, 0.72).low + 0.25); });
  it('keeps the animal where it is, whoever pets it', () => { own(pet({ with: true })); const w = yard(); w.run(8); const c = w.pets.mine!, x = c.x, z = c.z, a = Math.atan2(c.x, c.z), r: any = { id: 'kai', x: c.x + Math.sin(a) * 0.8, y: 0, z: c.z + Math.cos(a) * 0.8, heading: a + Math.PI, inst: '', car: null, tie: '', rail: null, rig: new Rig() }; r.rig.stance = 'pet'; w.g.net.on = true; w.g.net.remotes.set('kai', r); w.run(0.2); expect(c.glad).toBeGreaterThan(0.5); w.run(1.5, () => { w.p.x += 1 / 30; w.p.z -= 1 / 30; }); expect(Math.hypot(c.x - x, c.z - z)).toBeLessThan(0.02); });
  it('goes to the animal that is there, and the player steps up to it', () => { own(pet({ with: true })); const w = yard(); w.run(8); const c = w.pets.mine!, l: any[] = []; w.p.heading = Math.atan2(c.x - w.p.x, c.z - w.p.z); w.pets.prompts(((_: string, __: string, act: () => void) => l.push(act)) as any, () => false); l[0](); const pin = w.g.tasks.start.mock.calls[0][0].pin, d = Math.hypot(pin.x - c.x, pin.z - c.z); expect(d).toBeGreaterThan(0.6); expect(d).toBeLessThan(0.95); w.p.x = pin.x; w.p.z = pin.z; w.p.heading = pin.h; w.p.rig = new Rig(); w.p.rig.stance = 'pet'; w.run(0.1); expect(w.p.rig.pat.off).toBeCloseTo(Math.hypot(w.pets.mine!.x - pin.x, w.pets.mine!.z - pin.z), 0); expect(w.p.rig.pat.up).toBeGreaterThan(0.1); });
});
describe('drawing pets', () => {
  it('puts a soft shadow under each, as wide as the animal', () => { const s = new Shade(4), M = new THREE.Matrix4(); s.begin(); s.under(3, 0.1, 5, 0, 0.2, 0.5, 0.5); s.end(); expect(s.mesh.count).toBe(1); s.mesh.getMatrixAt(0, M); const e = M.elements; expect([e[0], e[10], e[12], e[14]].map((v) => +v.toFixed(3))).toEqual([0.2, 0.5, 3, 5]); expect(e[13]).toBeGreaterThan(0.1); });
  it('shows those in sight, the closest in full detail, and lets go of the ones that left', () => {
    own(pet({ with: true })); const w = yard(); w.run(1); const B = new PetBody(file), eye = new THREE.Vector3(0, 1.6, 3), draw = (l: any[], seen = true) => B.draw(l, eye, () => seen, 1, true, 1 / 30), c = w.pets.mine!; draw([c]); expect(c.rig).toBeTruthy(); const root = c.rig!.root, on = () => root.children.filter((m) => (m as THREE.SkinnedMesh).isSkinnedMesh && m.visible).length; expect(root.parent).toBe(B.group); expect(on()).toBe(1); expect(root.position.x).toBeCloseTo(c.x); draw([c], false); expect(root.visible).toBe(false); draw([]); expect(B.group.children.length).toBe(0);
  });
  it('keeps to a number that a weak computer can draw', () => { const B = new PetBody(file), l = Array.from({ length: 30 }, (_, i) => { const w = yard(); own(pet({ with: true })); w.run(0.5); const c = w.pets.mine!; c.x = i; return c; }); B.draw(l, new THREE.Vector3(), () => true, 0.4, false, 1 / 30); const n = B.group.children.filter((q) => q.visible).length; expect(n).toBeLessThanOrEqual(8); expect(n).toBeGreaterThan(3); });
});
