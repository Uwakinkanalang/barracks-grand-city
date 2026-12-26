import { describe, expect, it } from 'vitest';
import { cleanHomes, cleanSave } from '../server/clean.mjs';
import { DISHES, FOODS, ROOM, add, fits, lacking, least, nameOf, packs, stock, swap, take, use } from '../server/pantry.mjs';

describe('groceries', () => {
  it('sells everything a recipe asks for', () => { for (const d of Object.values(DISHES)) for (const k of Object.keys(d.uses)) expect(FOODS[k], k).toBeTruthy(); });
  it('makes a cooked meal worth more than what the store sells ready to eat', () => { const raw = Math.max(...Object.values(FOODS).map((f) => f.hp || 0)); for (const d of Object.values(DISHES)) expect(d.hp).toBeGreaterThan(raw); });
  it('keeps food and dish names apart, and short enough to send while someone carries one', () => { for (const k of Object.keys(DISHES)) { expect(FOODS[k]).toBeUndefined(); expect(k.length).toBeLessThanOrEqual(8); expect(nameOf(k)).toBe(DISHES[k].name); } });
});

describe('a fridge', () => {
  it('gives every pack that is not empty a place of its own', () => { expect(packs({ eggs: 5 })).toEqual(['eggs']); expect(packs({ eggs: 6 })).toEqual(['eggs', 'eggs']); expect(packs({ eggs: 1, adobo: 2 })).toEqual(['eggs', 'adobo', 'adobo']); expect(packs({})).toEqual([]); });
  it('takes no more than fits', () => { const full = { adobo: ROOM - 1 }; expect(fits(full, 'eggs', 20)).toBe(5); expect(fits({ ...full, eggs: 3 }, 'eggs', 20)).toBe(2); expect(fits({ adobo: ROOM }, 'cola', 1)).toBe(0); });
  it('adds and removes without changing the original', () => { const a = { eggs: 5 }, b = add(a, 'eggs', 5), c = take(b, 'eggs', 10); expect(a).toEqual({ eggs: 5 }); expect(b).toEqual({ eggs: 10 }); expect(c).toEqual({}); expect(take({ eggs: 2 }, 'eggs', 9)).toEqual({}); });
});

describe('someone else at the fridge', () => {
  it('hands over what is there and stores what fits', () => { expect(swap({ eggs: 3 }, { eggs: 5 }, { milk: 2 })).toEqual({ fridge: { milk: 2 }, took: { eggs: 3 }, kept: { milk: 2 } }); expect(swap({ adobo: ROOM }, {}, { milk: 3 })).toEqual({ fridge: { adobo: ROOM }, took: {}, kept: {} }); });
  it('makes room first, so a plate can go where the ingredients were', () => { expect(swap({ adobo: ROOM - 1, chicken: 1 }, { chicken: 1 }, { pancit: 1 }).kept).toEqual({ pancit: 1 }); });
  it('changes nothing when all of it is needed and something is gone', () => { const f = { eggs: 1, bread: 5 }; expect(swap(f, { eggs: 2, bread: 2 }, { eggtoast: 1 }, true)).toEqual({ fridge: f, took: {}, kept: {} }); expect(swap(f, { bread: 2 }, {}, true)).toEqual({ fridge: { eggs: 1, bread: 3 }, took: { bread: 2 }, kept: {} }); });
  it('never makes food out of nothing', () => { for (const [t, p] of [[{ eggs: 9 }, { cola: 2 }], [{}, { fish: 9 }], [{ milk: 1, eggs: 2 }, { milk: 5 }]] as [Record<string, number>, Record<string, number>][]) { const f = { eggs: 4, milk: 2 }, r = swap(f, t, p), sum = (s: Record<string, number>, k: string) => s[k] || 0; for (const k of ['eggs', 'milk', 'cola', 'fish']) expect(sum(r.fridge, k)).toBe(sum(f, k) - sum(r.took, k) + sum(r.kept, k)); } });
  it('believes no answer that is larger than the question', () => { expect(least({ eggs: 9, milk: 1 }, { eggs: 2 })).toEqual({ eggs: 2 }); expect(least({}, { eggs: 2 })).toEqual({}); });
});

describe('a recipe', () => {
  it('says what is missing, counting the fridge and the bag together', () => { expect(lacking('tapsilog', {}, {})).toEqual({ beef: 1, ricebag: 1, eggs: 1 }); expect(lacking('tapsilog', { beef: 1 }, { ricebag: 4, eggs: 1 })).toEqual({}); expect(lacking('eggtoast', { eggs: 1 }, { eggs: 1, bread: 1 })).toEqual({ bread: 1 }); });
  it('uses up the fridge before the bag', () => { expect(use('eggtoast', { eggs: 1, bread: 5 }, { eggs: 5 })).toEqual([{ bread: 3 }, { eggs: 4 }]); });
  it('uses nothing when something is missing', () => { expect(use('adobo', { chicken: 2 }, {})).toBeNull(); });
});

describe('what the city keeps', () => {
  it('keeps only real food in believable amounts', () => { expect(stock({ eggs: 7, gold: 4, constructor: 2, bread: -3, milk: 1.6, cola: '9', adobo: NaN })).toEqual({ eggs: 7, milk: 2 }); for (const odd of [null, 4, 'eggs', [1, 2]]) expect(stock(odd)).toEqual({}); });
  it('never keeps more than there is room for', () => { expect(packs(stock({ eggs: 1e9 })).length).toBe(ROOM); expect(packs(stock({ adobo: 9, bangus: 9, cola: 9 })).length).toBe(ROOM); });
  it('keeps the fridge with the home, so visitors see what is in it', () => { expect(cleanHomes({ lodge: { wall: 1, accent: 2, open: 'all', fridge: { eggs: 3, junk: 1 } } }).lodge).toEqual({ wall: 1, accent: 2, open: 'all', fridge: { eggs: 3 } }); expect(cleanHomes({ lodge: { wall: 1, accent: 2, open: 'all' } }).lodge).toEqual({ wall: 1, accent: 2, open: 'all' }); });
  it('keeps the bag with the player', () => { expect(cleanSave({ started: true, bag: { adobo: 2, x: 1 } })!.bag).toEqual({ adobo: 2 }); expect(cleanSave({ started: true })!.bag).toEqual({}); });
});
