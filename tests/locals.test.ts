import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Calls, HORNS, chirp, voiceOf, type Call } from '../src/core/locals';
import { HAIR_COLORS, SKINS, randomLook } from '../src/render/characters';
import { PARTS } from '../src/render/people';
import { VEHICLES } from '../src/render/vehicleSpecs';

const specOf = (id: string) => VEHICLES.find((v) => v.id === id)!, C = new THREE.Color(), is = (pal: Float32Array, i: number, hex: string) => { C.set(hex); return Math.hypot(pal[i * 4] - C.r, pal[i * 4 + 1] - C.g, pal[i * 4 + 2] - C.b) < 0.002; };
describe('people on the street', () => {
  const L = Array.from({ length: 3000 }, () => randomLook()), share = (f: (p: Float32Array) => boolean) => L.filter((l) => f(l.pal)).length / L.length;
  it('mostly have brown skin, from light to dark', () => { expect(share((p) => [1, 2, 3, 4].some((k) => is(p, 0, SKINS[k])))).toBeGreaterThan(0.9); for (const k of [1, 2, 3, 4]) expect(share((p) => is(p, 0, SKINS[k]))).toBeGreaterThan(0.05); });
  it('mostly have black or very dark hair, some of them grey, a few of them dyed', () => { expect(share((p) => is(p, 1, HAIR_COLORS[0]) || is(p, 1, HAIR_COLORS[1]))).toBeGreaterThan(0.75); expect(share((p) => is(p, 1, HAIR_COLORS[5]))).toBeGreaterThan(0.03); });
  it('dress for the heat: many in shorts, some in a sando, hardly any jackets', () => { const wear = (n: string) => L.filter((l) => l.parts.includes(PARTS.indexOf(n as 'tee'))).length / L.length; expect(wear('shorts')).toBeGreaterThan(0.33); expect(wear('tank')).toBeGreaterThan(0.12); expect(wear('jacket') + wear('ziptop')).toBeLessThan(0.1); /* really 0.07 */ expect(wear('tee')).toBeGreaterThan(0.45); });
});
describe('how vehicles sound', () => {
  it('gives jeepneys a diesel, and tricycles and motorbikes engines of their own', () => { expect(['jeepney', 'tricycle', 'wasp', 'marlowe'].map((id) => voiceOf(specOf(id)))).toEqual(['diesel', 'putt', 'moto', 'car']); });
  it('plays a tune on the horn of a jeepney for as long as it is held, and one plain note in a car', () => { const notes = (id: string) => { const s = new Set<number>(); for (let t = 0; t < 1.6; t += 0.02) s.add(chirp(voiceOf(specOf(id)), t)); s.delete(0); return s.size; }; expect(notes('jeepney')).toBeGreaterThan(3); expect(notes('marlowe')).toBe(1); expect(chirp('car', 9)).toBeGreaterThan(0); expect(HORNS.diesel.length).toBeGreaterThan(3); });
});
describe('sounds of the neighbourhood', () => {
  const day = (hour: number, secs = 600, inside = false) => { const c = new Calls(), n: Record<Call, number> = { rooster: 0, dog: 0, bell: 0 }; for (let t = 0; t < secs; t += 0.1) { const q = c.update(0.1, hour, inside); if (q) { n[q.kind]++; expect(Math.hypot(q.x, q.z)).toBeGreaterThan(10); expect(Math.hypot(q.x, q.z)).toBeLessThan(50); } } return n; };
  it('wakes the city with roosters', () => { expect(day(5.5).rooster).toBeGreaterThan(8); expect(day(14).rooster).toBe(0); expect(day(22).rooster).toBe(0); });
  it('sends the ice cream cart around in the afternoon, and lets dogs bark at night', () => { expect(day(14.5).bell).toBeGreaterThan(3); expect(day(14.5).dog).toBe(0); expect(day(23).bell).toBe(0); expect(day(23).dog).toBeGreaterThan(3); });
  it('leaves room for quiet, and stays outside', () => { for (const h of [5.5, 14.5, 23]) { const n = day(h); expect(n.rooster + n.dog + n.bell).toBeLessThan(45); } expect(day(5.5, 600, true)).toEqual({ rooster: 0, dog: 0, bell: 0 }); });
});
