import { beforeAll, describe, expect, it } from 'vitest';
// @ts-ignore: plain JavaScript, shared with the server
import { cleanState } from '../server/clean.mjs';
import { newProfile } from '../src/core/store';
import { Rig, crown, limbFix, lookFrom, skeleton, type Stance } from '../src/render/characters';
import { setup } from './people';

beforeAll(setup);
const on = [1, 0, 2, 0.5, 1.4, 'move', 'fists', 0, 0, '', 3, 1, 2], car = ['marlowe', '#888888', 0, 0, 0, 1, 12, 0, 1, 0, 0, 0.1];
describe('the name above a head', () => {
  it.each(['move', 'lounge', 'ride', 'recline', 'phone', 'cower'] as Stance[])('floats just above it: %s', (stance) => { const rig = new Rig(), look = lookFrom(newProfile().look), W = new Float64Array(192), D = new Float32Array(192), y = stance === 'lounge' ? 0.57 : stance === 'recline' ? 0.51 : stance === 'ride' ? 0.8 : 0; rig.stance = stance; rig.seat = y; for (let i = 0; i < 200; i++) rig.update(1 / 60); skeleton({ x: 0, y, z: 0, heading: 0, rig, look }, W, D, 0, limbFix()); const head = W[3 * 12 + 7], gap = crown(rig, y, look.scale) - head; expect(gap).toBeGreaterThan(0.33); expect(gap).toBeLessThan(0.8); });
});
describe('health seen by others', () => {
  it('travels with where someone is, on foot and in a car', () => { expect(cleanState([...on, null, 64])!.slice(13)).toEqual([null, 64]); const v = cleanState([...on, car, 31.4])!; expect(v[13][0]).toBe('marlowe'); expect(v[14]).toBe(31); });
  it('cannot be nonsense', () => { expect(cleanState([...on, null, 900])![14]).toBe(100); expect(cleanState([...on, null, -5])![14]).toBe(0); expect(cleanState([...on, null, 'x'])!.length).toBe(13); });
  it('is simply missing for someone still on an older page', () => { expect(cleanState(on)!.length).toBe(13); expect(cleanState([...on, car])!.length).toBe(14); });
});
