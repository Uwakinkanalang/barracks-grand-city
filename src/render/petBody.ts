import * as THREE from 'three';
import { PETS } from '../../server/pets.mjs';
import url from '../assets/pets.bin?url';
import type { Critter } from '../game/petwalk';
import { PetRig, type Shape } from './petRig';
import { patch } from './shared';
import { unsqueeze } from './squeeze';

interface Level { n: number; i: number; w: number; idx: number; p: number; q: number; c: number; b: number; h: number }
export interface PetFile { head: { items: Record<string, Level[]>; info: Record<string, Shape> }; body: ArrayBuffer }
/** Colours in the lists are as the eye sees them; light is worked out in plain amounts. */
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), of = (...c: number[]) => c.map((v) => v / 255);
/** What is not fur, by the numbers tools/pets.mjs writes: eyes, noses, skin, horns, combs and beaks. */
const FIXED: (number[] | null)[] = [null, null, of(14, 12, 12), null, of(214, 138, 130), of(255, 255, 255), of(70, 62, 56), of(196, 34, 30), of(214, 170, 84)], WET = [0, 1, 1, 0.75, 0.3, 1, 0.45, 0.3, 0.4];
export const openPets = (b: ArrayBuffer): Promise<PetFile> => unsqueeze<PetFile['head']>(b);
/** The colour of every point of one kind of animal, in one of its coats. */
export function paintOf(f: PetFile, kind: string, level: number, coat: number) {
  const l = f.head.items[kind][level], K = PETS[kind].coats[coat] || PETS[kind].coats[0], p = new Int16Array(f.body, l.p, l.n * 4), c = new Uint8Array(f.body, l.c, l.n * 4), out = new Float32Array(l.n * 3), [main, light, mark, second, iris, nose] = [K.main, K.light, K.mark, K.second, K.iris, K.nose].map(rgb);
  for (let v = 0; v < l.n; v++) { const s = p[v * 4 + 3], solid = s === 1 ? iris : s === 3 ? nose : FIXED[s], shade = c[v * 4] / 255, a = c[v * 4 + 1] / 255, b = c[v * 4 + 2] / 255, d = c[v * 4 + 3] / 255; for (let k = 0; k < 3; k++) { let u = solid ? solid[k] : main[k]; if (!solid) { u += (light[k] - u) * a; u += (mark[k] - u) * b; u += (second[k] - u) * d; u *= shade; } out[v * 3 + k] = linear(Math.min(1, Math.max(0, u))); } } return out;
}
let shared: PetFile | null = null, asked = false;
/** The models arrive the first time a pet is around, so that nobody waits for them before playing. */
export async function loadPets() { if (shared || asked) return; asked = true; try { const r = await fetch(url); if (!r.ok) throw new Error('The pets did not arrive: ' + r.status); shared = await openPets(await r.arrayBuffer()); } catch (e) { console.warn(e); setTimeout(() => (asked = false), 8000); } }

/** How far away the finer shapes are drawn, and how far a pet can be seen at all. */
const NEAR = 5, MID = 18, FAR = 70;
interface Worn { rig: PetRig; bones: THREE.Skeleton; levels: THREE.SkinnedMesh[] }
/** Draws every pet around. */
export class PetBody {
  readonly group = new THREE.Group(); private worn = new Map<Critter, Worn>(); private shapes = new Map<string, THREE.BufferGeometry>(); private coats = new Map<string, THREE.BufferGeometry>();
  private fur = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), { key: 'pet', vertexPars: 'attribute float aWet; varying float vWet;', vertexMain: 'vWet=aWet;', fragPars: 'varying float vWet;', fragRough: 'roughnessFactor=mix(roughnessFactor,.18,vWet);' });
  constructor(private own: PetFile | null = null) {}
  private get file() { return this.own || shared; }
  private shape(kind: string, i: number) {
    const id = kind + i, was = this.shapes.get(id); if (was) return was; const { head, body } = this.file!, l = head.items[kind][i], p = new Int16Array(body, l.p, l.n * 4), q = new Int8Array(body, l.q, l.n * 4), pos = new Float32Array(l.n * 3), nor = new Float32Array(l.n * 3), wet = new Float32Array(l.n), g = new THREE.BufferGeometry();
    for (let v = 0; v < l.n; v++) { for (let k = 0; k < 3; k++) { pos[v * 3 + k] = p[v * 4 + k] / 30000; nor[v * 3 + k] = q[v * 4 + k] / 127; } wet[v] = WET[p[v * 4 + 3]] || 0; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aWet', new THREE.BufferAttribute(wet, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(body, l.b, l.n * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(body, l.h, l.n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i), 1)); this.shapes.set(id, g); return g;
  }
  /** The same shape in one of its coats: only the colours are its own. */
  private coat(kind: string, i: number, coat: number) { const id = `${kind}${i}:${coat}`, was = this.coats.get(id); if (was) return was; const s = this.shape(kind, i), g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(s.attributes)) g.setAttribute(k, a); g.setIndex(s.index); g.setAttribute('color', new THREE.BufferAttribute(paintOf(this.file!, kind, i, coat), 3)); this.coats.set(id, g); return g; }
  private wear(c: Critter): Worn {
    const S = this.file!.head.info[c.pet.kind], rig = (c.rig = new PetRig(c.pet.kind, S)), bones = new THREE.Skeleton(rig.bones, S.J.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z))), levels = [0, 1, 2].map((i) => { const m = new THREE.SkinnedMesh(this.coat(c.pet.kind, i, c.pet.coat), this.fur); m.bind(bones, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; rig.root.add(m); return m; });
    const w = { rig, bones, levels }; this.worn.set(c, w); this.group.add(rig.root); return w;
  }
  private drop(c: Critter, w: Worn) { this.group.remove(w.rig.root); w.bones.dispose(); if (c.rig === w.rig) c.rig = null; this.worn.delete(c); }
  /** `seen` says whether the camera looks that way, `fine` how much detail this computer can take. */
  draw(list: Critter[], eye: THREE.Vector3, seen: (x: number, z: number, r: number, m: number) => boolean, fine: number, shadows: boolean, dt: number) {
    if (list.length && !this.file) void loadPets(); for (const [c, w] of this.worn) if (!list.includes(c)) this.drop(c, w); if (!this.file) return;
    const far = FAR * (fine < 0.7 ? 0.6 : 1), show = list.map((c) => ({ c, d: Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) })).filter(({ c, d }) => c.size > 0.01 && d < far && seen(c.x, c.z, 1.5, far)).sort((a, b) => a.d - b.d).slice(0, fine < 0.7 ? 8 : 16), on = new Set<Critter>();
    for (const { c, d } of show) { const w = this.worn.get(c) || this.wear(c), at = d < NEAR * fine * (0.6 + c.long * 0.5) + 0.8 ? 0 : d < MID * (0.5 + c.long * 0.6) * (0.4 + 0.6 * fine) ? 1 : 2; on.add(c); w.rig.root.visible = true; w.rig.root.position.set(c.x, c.y, c.z); w.rig.root.rotation.y = c.h; w.rig.root.scale.setScalar(Math.max(0.02, c.size)); w.levels.forEach((m, i) => { m.visible = i === at; m.castShadow = shadows; }); c.pose(dt); }
    for (const [c, w] of this.worn) if (!on.has(c)) w.rig.root.visible = false;
  }
}
