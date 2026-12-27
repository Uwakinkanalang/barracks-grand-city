import fs from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { mergeProfile, newProfile, type Appearance } from '../src/core/store';
import { H, W, across, down } from '../src/render/facemap';
import { BODY, FACES, FaceLayers, SLIDERS, compose, loadFaces, plain, shapely } from '../src/render/faces';
import { shift } from '../src/render/faces';
import { lookFrom } from '../src/render/characters';
import { setup } from './people';
// @ts-ignore: plain JavaScript, used by the server
import { cleanLook } from '../server/clean.mjs';

const base = newProfile().look, zero = () => [0, ...SLIDERS.map(() => 0)], only = (name: (typeof SLIDERS)[number], v: number) => { const f = zero(); f[1 + SLIDERS.indexOf(name)] = v; return f; };
beforeAll(async () => { await setup(); const b = fs.readFileSync(new URL('../src/assets/faces.bin', import.meta.url)), real = globalThis.fetch; globalThis.fetch = (async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })) as never; await loadFaces('faces'); globalThis.fetch = real; });
/** How far a spot on the head moves, in millimetres. */
const moved = (face: number[], x: number, y: number, z: number, gender = 0) : [number, number, number] => { const { map } = compose(face, gender), k = (Math.round(down(y)) * W + Math.round(across(x, z))) * 4; return [0, 1, 2].map((c) => THREE.DataUtils.fromHalfFloat(map[k + c]) * 1000) as never; };
const NOSE = [0.018, 1.6395, 0.099] as const, CHIN = [0, 1.562, 0.077] as const, JAW = [0.06, 1.61, 0.01] as const, EAR = [0.0835, 1.677, -0.017] as const;

describe('the shape of a face', () => {
  it('every slider moves the part it is named after, and the other way when it goes down', () => {
    const [w] = moved(only('noseWidth', 100), ...NOSE), [n] = moved(only('noseWidth', -100), ...NOSE); expect(w).toBeGreaterThan(1.2); expect(n).toBeCloseTo(-w, 1);
    expect(moved(only('chinLength', 100), ...CHIN)[1]).toBeLessThan(-3); expect(moved(only('jawWidth', 100), ...JAW)[0]).toBeGreaterThan(4); expect(moved(only('earsOut', 100), ...EAR)[0]).toBeGreaterThan(2.5);
  });
  it('and leaves the rest of the face alone', () => { for (const spot of [CHIN, JAW, EAR]) for (const v of moved(only('noseWidth', 100), ...(spot as readonly [number, number, number]))) expect(Math.abs(v)).toBeLessThan(0.3); for (const v of moved(only('jawWidth', 100), 0.0315, 1.686, 0.087)) expect(Math.abs(v)).toBeLessThan(0.8); });
  it('is still at the collar, on top and at the back, so that clothes, hats and hair fit', () => { for (const g of [0, 1] as const) for (let p = 0; p <= FACES; p++) for (const v of [100, -100]) { const f = [p, ...SLIDERS.map(() => v)], { map } = compose(f, g); for (let i = 0; i < W; i++) for (const j of [0, 1, H - 1]) for (let c = 0; c < 3; c++) expect(Math.abs(THREE.DataUtils.fromHalfFloat(map[(j * W + i) * 4 + c]))).toBeLessThan(2e-4); for (let j = 0; j < H; j++) for (let c = 0; c < 3; c++) expect(Math.abs(THREE.DataUtils.fromHalfFloat(map[(j * W + W - 1) * 4 + c]))).toBeLessThan(2e-4); } });
  it('there are nine ready-made faces for each body, and no two are alike', () => { const all: number[][] = []; for (const g of [0, 1] as const) for (let p = 1; p <= FACES; p++) all.push([[0, 1.643, 0.119], CHIN, JAW, [0.046, 1.655, 0.06], [0.0232, 1.6085, 0.079]].flatMap(([x, y, z]) => moved([p, ...zero().slice(1)], x, y, z, g) as number[])); for (const [i, a] of all.entries()) for (const b of all.slice(0, i)) expect(Math.hypot(...a.map((v, k) => v - b[k]))).toBeGreaterThan(1.5); });
  it('nothing moves so far that it could look broken', () => { for (const g of [0, 1] as const) for (let p = 0; p <= FACES; p++) { const { map, eye } = compose([p, ...zero().slice(1)], g); let far = 0; for (let k = 0; k < map.length; k += 4) far = Math.max(far, Math.hypot(...[0, 1, 2].map((c) => THREE.DataUtils.fromHalfFloat(map[k + c])))); expect(far).toBeLessThan(0.025); expect(Math.hypot(...eye)).toBeLessThan(0.009); } });
  it('an eye moves as a whole, together with its lids', () => { const f = only('eyeSpace', 100), { eye } = compose(f, 0), lid = moved(f, 0.0315, 1.686, 0.087); expect(eye[0] * 1000).toBeGreaterThan(1.5); expect(Math.abs(lid[0] - eye[0] * 1000)).toBeLessThan(1.5); });
});
describe('who gets a map', () => {
  const look = (x: Partial<Appearance>) => lookFrom({ ...base, ...x });
  it('nobody who kept the usual face', () => { const F = new FaceLayers(3); F.begin(); expect(F.of(look({}))).toBeNull(); expect(F.of(look({ face: zero() }))).toBeNull(); expect(plain(zero())).toBe(true); });
  it('two people with the same face share one, and it is kept for the next picture', () => { const F = new FaceLayers(3); F.begin(); const a = F.of(look({ face: only('cheeks', 40) }))!, b = F.of(look({ face: only('cheeks', 40), skin: '#553626' }))!; expect(b.layer).toBe(a.layer); F.begin(); expect(F.of(look({ face: only('cheeks', 40) }))!.layer).toBe(a.layer); });
  it('the oldest makes room, but never for someone in the same picture', () => { const F = new FaceLayers(2); F.begin(); const a = F.of(look({ face: only('cheeks', 1) }))!, b = F.of(look({ face: only('cheeks', 2) }))!; expect(F.of(look({ face: only('cheeks', 3) }))).toBeNull(); F.begin(); expect(F.of(look({ face: only('cheeks', 2) }))!.layer).toBe(b.layer); expect(F.of(look({ face: only('cheeks', 3) }))!.layer).toBe(a.layer); });
  it('masculine and feminine heads have faces of their own', () => { const F = new FaceLayers(4); F.begin(); const f = [3, ...zero().slice(1)]; expect(F.of(look({ face: f, gender: 0 }))!.layer).not.toBe(F.of(look({ face: f, gender: 1 }))!.layer); });
  it('a costume that has not arrived yet does not change the face', () => { const l = look({ face: only('cheeks', 40), outfit: 'clouds' }); expect(l.spare?.face).toEqual(l.face); });
});
describe('the body', () => {
  it('height and weight change size and build, within limits that still fit through a door', () => { const at = (name: (typeof BODY)[number], v: number) => lookFrom({ ...base, body: BODY.map((n) => (n === name ? v : 0)) }); expect(at('height', 100).scale).toBeGreaterThan(1.05); expect(at('height', 100).scale).toBeLessThan(1.09); expect(at('height', -100).scale).toBeLessThan(0.95); expect(at('weight', 100).bulk).toBeGreaterThan(0.9); expect(at('weight', -100).bulk).toBeLessThan(-0.7); expect(at('shoulders', 50).build[1]).toBeCloseTo(0.5); });
  it('someone who touched nothing looks as before', () => { const l = lookFrom(base); expect(l.scale).toBe(1); expect(l.bulk).toBe(0); expect(l.build).toEqual([0, 0, 0, 0]); });
  it('the eyes have the colour that was picked', () => { const c = new THREE.Color('#5a7f9c'), l = lookFrom({ ...base, eyes: '#5a7f9c' }); expect([...l.pal.slice(16, 19)].map((v) => +v.toFixed(4))).toEqual([c.r, c.g, c.b].map((v) => +v.toFixed(4))); });
});
describe('saving and sending it', () => {
  it('the server keeps a face, a body and the eyes', () => { const l = { ...base, face: [4, ...SLIDERS.map((_, i) => i * 3 - 40)], body: [10, -20, 30, -40, 50, -60], eyes: '#5a7f9c' }; expect(cleanLook(l)).toEqual(l); expect(cleanLook(cleanLook(l))).toEqual(l); });
  it('and nothing a player could not have made here', () => {
    const l = cleanLook({ ...base, face: [77, 9999, -9999, NaN, 'x', 0.6, ...Array(500).fill(9)], body: [1e9, null, {}], eyes: 'url(x)' }); expect(l.face.length).toBe(1 + SLIDERS.length); expect(l.face.slice(0, 6)).toEqual([FACES, 100, -100, 0, 0, 1]); expect(l.body).toEqual([100, 0, 0, 0, 0, 0]); expect('eyes' in l).toBe(false);
    for (const face of [undefined, null, 'abc', {}, [], zero()]) expect('face' in cleanLook({ ...base, face })).toBe(false); expect('body' in cleanLook({ ...base, body: [0, 0, 0] })).toBe(false);
  });
  it('characters from before this keep the look they had', () => { expect(cleanLook(base)).toEqual(base); expect(mergeProfile({ look: base }).look).toEqual(base); expect(lookFrom(mergeProfile({ look: base }).look).face).toBeUndefined(); });
  it('a damaged save on this device cannot break the picture', () => { const l = lookFrom({ ...base, face: ['x', NaN, 1e9] as never, body: 'abc' as never, eyes: 5 as never }); expect(l.scale).toBe(1); expect(l.face!.length).toBe(1 + SLIDERS.length); expect(l.face!.every((v) => Number.isInteger(v) && Math.abs(v) <= 100)).toBe(true); expect(l.pal.every(Number.isFinite)).toBe(true); });
});
describe('a face by chance', () => {
  it('is always one that sliders could make, and rarely the same twice', () => { const seen = new Set<string>(); for (let i = 0; i < 200; i++) { const { face, body } = shapely(); expect(cleanLook({ ...base, face, body })).toEqual({ ...base, face, body }); expect(face[0]).toBeGreaterThan(0); expect(Math.max(...face.slice(1).map(Math.abs))).toBeLessThanOrEqual(60); seen.add(face.join()); } expect(seen.size).toBeGreaterThan(195); });
});

describe('finding a spot on a changed face', () => {
  it('gives the same as the map the graphics card uses', () => { const f = shapely().face; for (const g of [0, 1]) for (const p of [[0, 1.607, 0.1], [-0.05, 1.59, 0.045], [0.034, 1.7, 0.088]] as const) { const a = moved(f, p[0], p[1], p[2], g), b = shift(f, g, p[0], p[1], p[2]).map((v) => v * 1000); expect(Math.sign(p[0] || 1) * a[0]).toBeCloseTo(b[0], 0); expect(a[1]).toBeCloseTo(b[1], 0); expect(a[2]).toBeCloseTo(b[2], 0); } });
  it('stays put on the usual face', () => { expect(shift(undefined, 0, 0, 1.6, 0.1)).toEqual([0, 0, 0]); });
});
