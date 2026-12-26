import * as THREE from 'three';
import { patch } from '../render/shared';
import { unsqueeze } from '../render/squeeze';

/** Kitchen things and food, modelled in Blender: see tools/kitchen.py. */
interface Item { n: number; i: number; w: number; idx: number; p: number; q: number; c: number }
let box: { head: { items: Record<string, Item[]>; scale: Record<string, number> }; body: ArrayBuffer } | null = null; const made = new Map<string, THREE.BufferGeometry>();
export async function loadKitchen(url: string) { box = await unsqueeze(await (await fetch(url)).arrayBuffer()); made.clear(); }
export function shape(name: string): THREE.BufferGeometry | null {
  const old = made.get(name), l = box?.head.items[name]?.[0]; if (old || !l || !box) return old || null; const P = new Int16Array(box.body, l.p, l.n * 4), Q = new Int8Array(box.body, l.q, l.n * 4), C = new Uint8Array(box.body, l.c, l.n * 4), s = box.head.scale[name] / 32767, pos = new Float32Array(l.n * 3), nor = new Float32Array(l.n * 3), rgb = new Float32Array(l.n * 3), rm = new Float32Array(l.n * 2), c = new THREE.Color();
  for (let v = 0; v < l.n; v++) { const ao = 0.2 + (0.84 * Math.max(0, Q[v * 4 + 3])) / 127, r = C[v * 4 + 3] / 255, metal = r > 0.782; for (let k = 0; k < 3; k++) { pos[v * 3 + k] = P[v * 4 + k] * s; nor[v * 3 + k] = Q[v * 4 + k] / 127; } c.setRGB(C[v * 4] / 255, C[v * 4 + 1] / 255, C[v * 4 + 2] / 255, THREE.SRGBColorSpace); const k = ao * (metal ? 1 : 0.88); rgb.set([c.r * k, c.g * k, c.b * k], v * 3); rm.set([Math.max(0.04, metal ? (r - 0.785) / 0.215 : r / 0.78), metal ? 1 : 0], v * 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setAttribute('aRm', new THREE.BufferAttribute(rm, 2)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(box.body, l.idx, l.i) : new Uint32Array(box.body, l.idx, l.i), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); made.set(name, g); return g;
}
/** The lamp inside the fridge: where it is, and how bright. */
export const lamp = { at: { value: new THREE.Vector3() }, on: { value: 0 } };
/** The look of everything in the kitchen. How rough and how metallic comes with the model. */
export const finish = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'ware', uniforms: { uLampAt: lamp.at, uLamp: lamp.on }, vertexPars: 'attribute vec2 aRm; varying vec2 vRm; varying vec3 vWn;', vertexMain: 'vRm=aRm; vWn=mat3(modelMatrix)*normal;', fragPars: 'varying vec2 vRm; varying vec3 vWn; uniform vec3 uLampAt; uniform float uLamp;', fragRough: 'roughnessFactor=vRm.x;', fragMetal: 'metalnessFactor=vRm.y;', fragLight: 'reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.3)); vec3 wd=reflectedLight.directDiffuse; reflectedLight.directDiffuse=wd/(1.+max(0.,max(wd.r,max(wd.g,wd.b))-.2)*1.7);', fragEmissive: 'if(uLamp>.01){ vec3 ld=uLampAt-vWPos; float lq=dot(ld,ld); totalEmissiveRadiance+=diffuseColor.rgb*vec3(.93,.98,1.)*uLamp*(.35+.65*max(0.,dot(normalize(vWn),ld/sqrt(lq+1e-4))))/(1.+lq*3.4)*smoothstep(1.5,.8,sqrt(lq)); }' });
let common: THREE.MeshStandardMaterial | null = null;
export function ware(name: string, mat: THREE.Material = (common ??= finish())): THREE.Mesh | null { const g = shape(name); if (!g) return null; const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true; return m; }

/** A fridge or a stove in a room: where its middle is and which way it faces. `open` is how far the door goes where a wall is in the way. */
export interface Appliance { x: number; z: number; rot: number; open?: number; door?: THREE.Object3D }
/** How far a fridge door swings, how wide it is, and where its hinges are. */
export const OPEN = 1.8, LEAF = 0.72, HINGE = [0.36, 0.27] as const;
/** From a place measured from an appliance, right and ahead as it faces, to a place in the world. */
export const spotOn = (a: { x: number; z: number; rot: number }, u: number, v: number): [number, number] => { const c = Math.cos(a.rot), s = Math.sin(a.rot); return [a.x + u * c + v * s, a.z - u * s + v * c]; };
/** A point on the door, `r` from the hinges, when it is open by `a`. */
export const hinge = (f: Appliance, a: number, r: number) => spotOn(f, HINGE[0] - Math.cos(a) * r, HINGE[1] + Math.sin(a) * r);
