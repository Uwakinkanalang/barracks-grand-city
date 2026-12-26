import fs from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanHomes, cleanState } from '../server/clean.mjs';
import { DISHES, FOODS, ROOM, packs } from '../server/pantry.mjs';
import { newProfile, profile } from '../src/core/store';
import { STANCES } from '../src/net/net';
import { bagOf, carried, cook, eat, fetch as out, fridgeOf, needs, pack, serve, served, split, stow, unpack } from '../src/game/food';
import { LEAF, OPEN, hinge } from '../src/world/ware';
import { PAN, STIR } from '../src/render/chores';
import { Rig } from '../src/render/characters';
import { BUILD, trace } from '../src/render/limbs';
import { unsqueeze } from '../src/render/squeeze';
import type { Room, RoomKind } from '../src/world/interiors';
import { HOMES, furnish } from './rooms';

let rooms: Record<RoomKind, Room>; beforeAll(async () => { rooms = (await furnish(HOMES)).rooms; }, 60000);
const own = (fridge = {}, bag = {}) => profile.setState({ ...newProfile(), homes: { lodge: { wall: 0, accent: 0, open: 'ask', fridge } }, bag }, true);

describe('every home has a kitchen that works', () => {
  it.each(HOMES)('the %s has a fridge and a stove, each with a place to stand in front of it', (k) => { const R = rooms[k]; for (const id of ['fridge', 'stove'] as const) { const t = R[id]!, s = R.spots![id]; expect(t, id).toBeTruthy(); expect(s, id).toBeTruthy(); const d = Math.hypot(t.x - s.x, t.z - s.z); expect(d).toBeGreaterThan(0.55); expect(d).toBeLessThan(1); expect(Math.sin(s.h) * (t.x - s.x) + Math.cos(s.h) * (t.z - s.z)).toBeGreaterThan(0.5); } });
  it.each(HOMES)('the fridge door in the %s swings open without going through anything', (k) => {
    const R = rooms[k], f = R.fridge!, bad: string[] = []; for (let a = 0.2; a <= (f.open ?? OPEN) + 1e-6; a += 0.1) for (let r = 0.1; r <= LEAF; r += 0.05) { const [x, z] = hinge(f, a, r); if (!R.fits(x, z)) bad.push(`wall at ${a.toFixed(1)}`); for (const s of R.solids) { if (Math.hypot(s.x - f.x, s.z - f.z) < 0.05) continue; const c = Math.cos(s.rot), n = Math.sin(s.rot), u = (x - s.x) * c - (z - s.z) * n, v = (x - s.x) * n + (z - s.z) * c; if (Math.abs(u) < s.w / 2 && Math.abs(v) < s.d / 2) bad.push(`${(s.x - R.x).toFixed(1)},${s.z.toFixed(1)} at ${a.toFixed(1)}`); } }
    expect([...new Set(bad)]).toEqual([]); const s = R.spots!.fridge; for (let r = 0; r <= LEAF; r += 0.05) { const [x, z] = hinge(f, f.open ?? OPEN, r); expect(Math.hypot(x - s.x, z - s.z)).toBeGreaterThan(0.26); }
  });
  it('has a model for everything that can be bought, cooked or fried', async () => { const b = fs.readFileSync(new URL('../src/assets/kitchen.bin', import.meta.url)), { head } = await unsqueeze<{ items: Record<string, unknown> }>(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); for (const k of [...Object.keys(FOODS), ...Object.keys(DISHES), ...Object.values(DISHES).map((d) => d.pan), 'fridge', 'fridgedoor', 'hob', 'pan', 'pot', 'spatula']) expect(head.items[k], k).toBeTruthy(); });
});

describe('hands at work', () => {
  const pose = (f: (r: Rig) => void, secs = 1.5) => { const r = new Rig(); f(r); r.snap = true; for (let i = 0; i < secs * 60; i++) r.update(1 / 60); const t = trace(r.a), up = 0.95 + r.y; return { r, left: [t.hands[0][0], t.hands[0][1] + up, t.hands[0][2]], right: [t.hands[1][0], t.hands[1][1] + up, t.hands[1][2]], up }; };
  it('one holds the handle of the pan while the other stirs over it', () => { const p = pose((r) => { r.stance = 'cook'; }); expect(Math.hypot(p.left[0] - PAN.x, p.left[1] - PAN.y - 0.07, p.left[2] - PAN.z + 0.3)).toBeLessThan(0.13); expect(p.right[1]).toBeGreaterThan(PAN.y + 0.12); expect(Math.hypot(p.right[0] - PAN.x, p.right[2] - PAN.z)).toBeLessThan(STIR + 0.26); });
  it('carries a plate level in front of the body, standing, walking and sitting', () => { for (const f of [(r: Rig) => { r.dish = 'adobo'; }, (r: Rig) => { r.dish = 'adobo'; r.speed = 2.6; }, (r: Rig) => { r.dish = 'adobo'; r.stance = 'lounge'; }]) { const p = pose(f), over = p.left[1] - p.up; expect(p.left[2]).toBeGreaterThan(0.2); expect(over).toBeGreaterThan(0.02); expect(over).toBeLessThan(0.36); } });
  it('takes the other hand from the plate to the mouth and back while eating', () => { const r = new Rig(); r.dish = 'adobo'; r.eating = true; r.snap = true; let hi = -9, lo = 9; for (let i = 0; i < 300; i++) { r.update(1 / 60); if (i < 40) continue; const y = trace(r.a).hands[1][1]; hi = Math.max(hi, y); lo = Math.min(lo, y); } const mouth = BUILD.spine + BUILD.chest + BUILD.neck; expect(hi).toBeGreaterThan(mouth - 0.14); expect(lo).toBeLessThan(mouth - 0.25); });
  it('puts weapons away', () => { const r = new Rig(); r.weapon = 'rifle'; r.dish = 'adobo'; return import('../src/render/characters').then(({ showsWeapon }) => { expect(showsWeapon(r)).toBe(false); r.dish = ''; expect(showsWeapon(r)).toBe(true); r.stance = 'cook'; expect(showsWeapon(r)).toBe(false); r.stance = 'reach'; expect(showsWeapon(r)).toBe(false); }); });
});

describe('food at home', () => {
  beforeEach(() => own());
  it('moves a pack at a time between the bag and the fridge', () => { own({}, { eggs: 7 }); expect(stow('lodge', 'eggs')).toBe(7); expect(fridgeOf('lodge')).toEqual({ eggs: 7 }); expect(bagOf()).toEqual({}); expect(out('lodge', 'eggs')).toBe(5); expect(fridgeOf('lodge')).toEqual({ eggs: 2 }); expect(bagOf()).toEqual({ eggs: 5 }); });
  it('leaves in the bag what the fridge has no room for', () => { own({ adobo: ROOM - 1 }, { eggs: 9 }); expect(stow('lodge', 'eggs')).toBe(5); expect(bagOf()).toEqual({ eggs: 4 }); expect(stow('lodge', 'eggs')).toBe(0); });
  it('takes nothing out when the bag is full', () => { own({ cola: 1 }, { adobo: ROOM }); expect(out('lodge', 'cola')).toBe(0); expect(fridgeOf('lodge')).toEqual({ cola: 1 }); });
  it('puts nothing in someone else\'s fridge', () => { own({}, { eggs: 5 }); expect(stow('spire', 'eggs')).toBe(0); expect(bagOf()).toEqual({ eggs: 5 }); expect(profile.getState().homes.spire).toBeUndefined(); });
  it('adds a pack from the store only if it fits', () => { own({}, { adobo: ROOM - 1 }); expect(pack('eggs')).toBe(true); expect(pack('eggs')).toBe(false); expect(bagOf().eggs).toBe(5); });
  it('cooks one plate, and a second one for the fridge when it was done well', () => { own({ chicken: 2, ricebag: 5 }); expect(cook('lodge', 'adobo', 0.4)).toEqual({ plates: 1, spare: '' }); expect(fridgeOf('lodge')).toEqual({ chicken: 1, ricebag: 4 }); expect(cook('lodge', 'adobo', 0.9)).toEqual({ plates: 2, spare: 'fridge' }); expect(fridgeOf('lodge')).toEqual({ ricebag: 3, adobo: 1 }); });
  it('puts the second plate in the bag when the fridge is full, and does not lose count when both are', () => { own({ adobo: ROOM }, { chicken: 2, ricebag: 5 }); expect(cook('lodge', 'adobo', 1)).toEqual({ plates: 2, spare: 'bag' }); expect(bagOf()).toEqual({ chicken: 1, ricebag: 4, adobo: 1 }); own({ bangus: ROOM - 1, cola: 1 }, { cola: ROOM - 2, chicken: 2, ricebag: 2 }); expect(cook('lodge', 'adobo', 1)).toEqual({ plates: 1, spare: '' }); });
  it('cooks nothing when something is missing', () => { own({ chicken: 2 }); expect(cook('lodge', 'adobo', 1)).toEqual({ plates: 0, spare: '' }); expect(fridgeOf('lodge')).toEqual({ chicken: 2 }); });
  it('eats one portion of what can be eaten as it is', () => { own({ apples: 4, eggs: 5 }, { cola: 1 }); expect(eat('apples', 'lodge')).toMatchObject({ hp: FOODS.apples.hp }); expect(fridgeOf('lodge').apples).toBe(3); expect(eat('cola')).toMatchObject({ pep: 100 }); expect(bagOf()).toEqual({}); expect(eat('eggs', 'lodge')).toBeNull(); expect(eat('cola')).toBeNull(); expect(fridgeOf('lodge').eggs).toBe(5); });
});

describe('food in a home with guests', () => {
  const own = (fridge: Record<string, number>, bag: Record<string, number>, more = {}) => profile.setState({ ...newProfile(), homes: { lodge: { wall: 0, accent: 0, open: 'all', fridge, ...more } }, bag });
  it('hands a guest what is there and keeps what they bring', () => { own({ eggs: 3 }, { cola: 1 }); expect(serve('lodge', { eggs: 2 }, { milk: 3 })).toEqual({ took: { eggs: 2 }, kept: { milk: 3 } }); expect(fridgeOf('lodge')).toEqual({ eggs: 1, milk: 3 }); expect(bagOf()).toEqual({ cola: 1 }); });
  it('hands out nothing when the owner keeps the kitchen to themselves, or has no such home', () => { own({ eggs: 3 }, {}, { keep: true }); expect(serve('lodge', { eggs: 1 }, { milk: 1 })).toEqual({ took: {}, kept: {} }); expect(serve('spire', { eggs: 1 }, {})).toEqual({ took: {}, kept: {} }); expect(fridgeOf('lodge')).toEqual({ eggs: 3 }); });
  it('knows what a guest takes from the fridge and what from their own bag', () => { expect(split('tapsilog', { beef: 1, eggs: 4 }, { ricebag: 2, eggs: 2 })).toEqual({ fridge: { beef: 1, eggs: 1 }, bag: { ricebag: 1 } }); expect(split('eggtoast', { eggs: 1, bread: 2 }, { eggs: 1 })).toEqual({ fridge: { eggs: 1, bread: 2 }, bag: { eggs: 1 } }); expect(split('adobo', { chicken: 1 }, {})).toBeNull(); });
  it('takes several portions out of the bag, or none', () => { own({}, { eggs: 5 }); expect(unpack({ eggs: 3 })).toBe(true); expect(bagOf()).toEqual({ eggs: 2 }); expect(unpack({ eggs: 1, milk: 1 })).toBe(false); expect(bagOf()).toEqual({ eggs: 2 }); });
});

describe('recipes in words', () => {
  it('names what goes in the way people say it', () => { expect(needs('adobo')).toBe('Uses chicken and rice'); expect(needs('bangus')).toBe('Uses milkfish, rice and vegetables'); for (const k of Object.keys(DISHES)) { expect(needs(k)).toMatch(/^Uses /); expect(needs(k)).not.toMatch(/undefined|1 /); } });
  it('says what to buy, and where', () => { expect(needs('adobo', ['chicken'])).toBe('You need chicken. Suki 24 sells it'); expect(needs('adobo', ['chicken', 'ricebag'])).toBe('You need chicken and rice. Suki 24 sells both'); });
});

describe('what other players see', () => {
  it('sends the plate in a word that the server lets through whole', () => { for (const k of Object.keys(DISHES)) { const s = cleanState([1, 0, 1, 0, 0, 'cook', carried(k), 0, 0, 'home:lodge:abc', 0, 1, 1]); expect(served(s![6]), k).toBe(k); expect(s![5]).toBe('cook'); } });
  it('takes nothing else for food', () => { for (const w of ['fists', 'd:', 'd:eggs', 'd:toString', 'rifle', '']) expect(served(w)).toBe(''); });
  it('knows both kitchen poses', () => { for (const s of ['reach', 'cook'] as const) expect(STANCES.has(s)).toBe(true); });
  it('tells visitors what is in the fridge, but never more than fits', () => { const h = cleanHomes({ lodge: { wall: 0, accent: 0, open: 'all', fridge: { eggs: 5, gold: 9, adobo: 99 } } }); expect(h.lodge.fridge!.eggs).toBe(5); expect(h.lodge.fridge).not.toHaveProperty('gold'); expect(packs(h.lodge.fridge!).length).toBeLessThanOrEqual(ROOM); });
});
