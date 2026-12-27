import { describe, expect, it } from 'vitest';
import { ACC_NAMES, OUTFITS, accessorize, dress, lookFrom, owns, starter, wearing } from '../src/render/characters';
import { PARTS } from '../src/render/people';
import { newProfile } from '../src/core/store';
// @ts-ignore: plain JavaScript, shared with the server
import { cleanLook } from '../server/clean.mjs';

const base = newProfile().look, worn = (look: ReturnType<typeof dress>) => lookFrom({ ...base, ...look }).parts.map((p) => PARTS[p]), find = (id: string) => OUTFITS.find((o) => o.id === id)!;
const dark = (hex: string) => Math.max(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

describe('outfits', () => {
  it('After Dark is a black T-shirt with olive cargo pants and a watch', () => { const o = find('dusk'); expect(worn(dress(base, 'dusk'))).toEqual(expect.arrayContaining(['tee', 'forearms', 'cargo', 'watch'])); expect(worn(dress(base, 'dusk'))).not.toContain('pants'); expect(dark(o.top)).toBeLessThan(45); const [r, g, b] = [1, 3, 5].map((i) => parseInt(o.pants.slice(i, i + 2), 16)); expect(g).toBeGreaterThanOrEqual(r); expect(g).toBeGreaterThan(b + 20); });
  it('Velvet Midnight is a matching zip top and shorts with white shades', () => { const o = find('velvet'); expect(worn(dress(base, 'velvet'))).toEqual(expect.arrayContaining(['ziptop', 'minis', 'thighs', 'specs'])); expect(o.pants).toBe(o.top); });
  it('the Soldier Uniform is camouflage from collar to boots, with a helmet and a plate carrier', () => {
    const o = find('soldier'), on = dress(base, 'soldier'), p = worn(on); expect(p).toEqual(expect.arrayContaining(['longtop', 'cargo', 'boots', 'pads', 'helmet', 'plates'])); expect(p.filter((n) => n.startsWith('hair'))).not.toContain('hair5'); expect([o.print, o.weave]).toEqual([4, 5]); expect(wearing(on.accessory)).toEqual(['Combat helmet', 'Plate carrier']); expect(owns({ outfits: [] }, o)).toBe(true);
    const calm = { ...base, ...on, accessory: accessorize(accessorize(on.accessory, ACC_NAMES.indexOf('Combat helmet')), ACC_NAMES.indexOf('Plate carrier')) }; expect(worn(calm)).not.toContain('helmet'); expect(worn(calm)).not.toContain('plates'); expect(wearing(dress({ ...base, ...on }, 'street').accessory)).toEqual([]);
  });
  it('wears one thing on the head at a time, and no hair sticks through it', () => {
    const cap = accessorize(0, ACC_NAMES.indexOf('Field cap')), helmet = accessorize(cap, ACC_NAMES.indexOf('Combat helmet')); expect(wearing(helmet)).toEqual(['Combat helmet']); expect(wearing(dress({ ...base, accessory: cap }, 'soldier').accessory)).not.toContain('Field cap');
    for (const hair of [4, 5, 6]) expect(lookFrom({ ...base, hair, accessory: helmet }).parts.map((q) => PARTS[q])).toContain('hair2');
  });
  it('starts everybody in a random outfit that is free and no costume', () => {
    const seen = new Map<string, number>(); for (let i = 0; i < 4000; i++) { const s = starter(base); seen.set(s.outfit, (seen.get(s.outfit) || 0) + 1); expect(s.accessory).toBe(find(s.outfit).with || 0); }
    const free = OUTFITS.filter((o) => !o.price && !o.costume).map((o) => o.id); expect([...seen.keys()].sort()).toEqual([...free].sort()); expect(free.length).toBeGreaterThanOrEqual(8); for (const n of seen.values()) expect(n).toBeGreaterThan((4000 / free.length) * 0.7);
    expect(starter({ ...base, accessory: 4 }, () => 0).accessory).toBe(0); expect(starter(base, () => 0).outfit).toBe(free[0]); expect(starter(base, () => 0.99999).outfit).toBe(free.at(-1)); expect(new Set(OUTFITS.map((o) => o.id)).size).toBe(OUTFITS.length);
  });
  it('both are free for everyone, also for players who started long ago', () => { for (const id of ['dusk', 'velvet']) expect(owns({ outfits: ['fatigue', 'street'] }, find(id))).toBe(true); expect(owns({ outfits: ['fatigue'] }, find('suit'))).toBe(false); expect(owns({ outfits: ['suit'] }, find('suit'))).toBe(true); });
  it('takes its own accessories off again with the outfit, and keeps yours', () => { const mine = { ...base, accessory: 4 }, on = { ...mine, ...dress(mine, 'velvet') }, off = { ...on, ...dress(on, 'street') }; expect(wearing(on.accessory)).toEqual(['Backpack', 'White shades']); expect(wearing(off.accessory)).toEqual(['Backpack']); });
  it('never puts two pairs of glasses on one face', () => { const a = accessorize(0, ACC_NAMES.indexOf('Shades')), b = accessorize(a, ACC_NAMES.indexOf('White shades')); expect(wearing(b)).toEqual(['White shades']); expect(wearing(accessorize(b, ACC_NAMES.indexOf('Shades')))).toEqual(['Shades']); expect(wearing(accessorize(b, ACC_NAMES.indexOf('White shades')))).toEqual([]); const shaded = { ...base, accessory: a }; expect(wearing(dress(shaded, 'velvet').accessory)).toEqual(['White shades']); });
  it('every accessory reaches the other players', () => { const all = (1 << ACC_NAMES.length) - 1; expect(cleanLook({ ...base, accessory: all }).accessory).toBe(all); expect(cleanLook({ ...base, accessory: 1 << ACC_NAMES.length }).accessory).toBeLessThanOrEqual(all); });
  it.each(OUTFITS.map((o) => [o.id] as const))('%s covers the whole body for everyone', (id) => { for (const gender of [0, 1] as const) { const p = worn({ ...dress(base, id) }); expect(p.filter((n) => ['tee', 'longtop', 'tank', 'jacket', 'ziptop', 'blazer', 'cloak', 'coat'].includes(n)).length, 'one top').toBe(1); expect(p.filter((n) => ['pants', 'cargo', 'shorts', 'minis', 'pleats', 'hakama'].includes(n)).length, 'one pair of trousers').toBe(1); expect(lookFrom({ ...base, ...dress(base, id), gender }).parts.map((q) => PARTS[q])).toContain(gender ? 'headf' : 'head'); } });
});
