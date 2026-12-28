// @ts-nocheck
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { inspect } from '../server/models.mjs';
import { Rig, limbFix, skeleton } from '../src/render/characters';
import { Figure } from '../src/render/avatars';
import { KEYS, NAMES, person } from './glb.mjs';

const open = (b) => new Promise((ok, no) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '', ok, no));
const make = async (o = {}, high = 1.8) => { const b = person(o), { info, why } = inspect(b); if (why) throw new Error(why); return new Figure(await open(b), info.bones, high); };
/** Someone standing at a spot, posed by hand: `turn` bends one of the game's bones, in radians round x, y and z. */
const someone = (o = {}, turn = {}) => { const rig = new Rig(); rig.a.fill(0); for (const [b, l] of Object.entries(turn)) rig.a.set(l, +b * 3); rig.stance = o.stance || 'move'; rig.y = o.up || 0; return { x: 0, y: 0, z: 0, heading: 0, rig, look: { scale: o.scale || 1 }, ...o.at }; };
const wear = (f, c) => { const W = new Float64Array(16 * 12); skeleton(c, W, new Float32Array(66 * 4), 0, limbFix().map(() => null)); f.pose(W, c, 9); return f; };
/** Where the box around one of the model's bones ended up, in the city. */
const at = (f, key) => { const v = f.points(KEYS.indexOf(key)); return v; }, near = (v, x, y, z, d = 0.03) => { expect(v.x, `x of ${JSON.stringify(v)}`).toBeCloseTo(x, d > 0.05 ? 0 : 1); expect(Math.hypot(v.x - x, v.y - y, v.z - z), `${v.x.toFixed(3)} ${v.y.toFixed(3)} ${v.z.toFixed(3)} is not near ${x} ${y} ${z}`).toBeLessThan(d); };

describe('a 3D model that somebody wears', () => {
  let f; beforeAll(async () => { f = await make(); });
  it('stands on the ground, as tall as it was made to be, with its arms down', () => {
    wear(f, someone()); const k = 1.8 / (1.65 - 0.03), floor = 0.03; near(at(f, 'head'), 0, (1.6 - floor) * k, 0); near(at(f, 'footL'), 0.1 * k, 0.05 * k, 0); const h = at(f, 'handL'), a = at(f, 'armL'); expect(h.x, 'the left hand on the left').toBeGreaterThan(0.12); expect(h.x - a.x).toBeLessThan(0.08); expect(a.y - h.y, 'and it hangs').toBeCloseTo(0.52 * k, 1); expect(at(f, 'handR').x).toBeLessThan(-0.12);
  });
  it.each([['unreal', 1, 0], ['blender', 100, 0], ['biped', 0.01, Math.PI], ['mixamo', 1, Math.PI / 2]])('looks the same however it was made: %s, %d times as large, turned by %d', async (n, size, spin) => { const c = someone({ at: { heading: 0.6, x: 40, z: -20 } }, { 4: [-0.8, 0, 0.2], 5: [-0.5, 0, 0], 10: [-0.6, 0, 0], 11: [0.7, 0, 0] }), q = await make({ names: NAMES[n], size, spin }); wear(f, c); wear(q, c); for (const k of KEYS) { const a = at(f, k), b = at(q, k); near(b, a.x, a.y, a.z, 0.012); } });
  it('turns with them, and lifts the arm they lift', () => { wear(f, someone({ at: { heading: Math.PI / 2 } })); expect(at(f, 'handL').z, 'facing east, the left hand points north').toBeLessThan(-0.12); wear(f, someone({}, { 4: [-Math.PI / 2, 0, 0] })); const h = at(f, 'handL'), a = at(f, 'armL'); expect(h.z - a.z, 'straight ahead').toBeGreaterThan(0.45); expect(Math.abs(h.y - a.y)).toBeLessThan(0.08); expect(at(f, 'handR').z).toBeLessThan(0.1); });
  it('keeps its feet on the ground when the knees bend, and flies free of it', () => { const crouch = { 10: [-1.2, 0, 0], 11: [1.5, 0, 0], 12: [-0.3, 0, 0], 13: [-1.2, 0, 0], 14: [1.5, 0, 0], 15: [-0.3, 0, 0] }; const c = someone({ up: -0.33 }, crouch); wear(f, c); const low = Math.min(at(f, 'footL').y, at(f, 'footR').y); expect(low).toBeGreaterThan(-0.02); expect(low).toBeLessThan(0.16); wear(f, someone({ stance: 'soar', at: { y: 20 } })); expect(at(f, 'hips').y).toBeCloseTo(20.95, 1); });
  it('can be a giant or a child', async () => { for (const high of [1.2, 2.6]) { const q = await make({}, high); wear(q, someone()); const box = Math.max(...KEYS.map((k) => at(q, k).y)); expect(box).toBeCloseTo((1.57 / 1.62) * high, 1); expect(at(q, 'footL').y).toBeLessThan(0.1); expect(at(q, 'footL').y).toBeGreaterThan(0); } });
  it('has no head in the way when the player looks out of its eyes', () => { const c = someone(); c.own = true; wear(f, c); const v = f.spread(KEYS.indexOf('head')); expect(v).toBeLessThan(0.01); c.own = false; wear(f, c); expect(f.spread(KEYS.indexOf('head'))).toBeGreaterThan(0.05); });
  it('is drawn with materials the city can light, and never moved by the picture itself', () => { let n = 0; f.root.traverse((o) => { if (!o.isMesh) return; n++; expect(o.material.type).toBe('MeshStandardMaterial'); expect(o.frustumCulled).toBe(false); expect(o.castShadow).toBe(true); expect(o.matrixAutoUpdate).toBe(false); }); expect(n).toBe(1); });
  it('can be worn by two people at once, each in their own pose', () => { const q = f.twin(); wear(f, someone()); wear(q, someone({ at: { x: 5 } })); expect(at(f, 'hips').x).toBeCloseTo(0, 1); expect(at(q, 'hips').x).toBeCloseTo(5, 1); let a, b; f.root.traverse((o) => { if (o.isMesh) a = o; }); q.root.traverse((o) => { if (o.isMesh) b = o; }); expect(a.geometry).toBe(b.geometry); expect(a.skeleton).not.toBe(b.skeleton); });
  it('keeps what hangs on a bone where it belongs', async () => { const b = person({ tweak: (j) => { j.meshes.push({ primitives: [{ attributes: { POSITION: 0 }, indices: 3, material: 0 }] }); j.nodes.push({ name: 'Hat', mesh: 1, translation: [0, 0.3, 0], scale: [0.1, 0.1, 0.1] }); (j.nodes[KEYS.indexOf('head')].children ||= []).push(j.nodes.length - 1); } }), q = new Figure(await open(b), inspect(b).info.bones, 1.8); wear(q, someone()); let hat; q.root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) hat = o; }); const p = new THREE.Vector3().setFromMatrixPosition(hat.matrixWorld), h = at(q, 'head'); expect(p.y - h.y).toBeGreaterThan(0.2); expect(Math.abs(p.x - h.x)).toBeLessThan(0.02); });
});
