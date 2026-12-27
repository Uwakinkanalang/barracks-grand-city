import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { H, W, across, down } from './facemap';

/** What can be shaped on a face, from -100 to 100 each. The order is the one in src/assets/faces.bin, and saved characters rely on it: only ever add at the end. */
export const SLIDERS = ['eyeSize', 'eyeWidth', 'eyeSpace', 'eyeHeight', 'eyeTilt', 'eyeDepth', 'browHeight', 'browRidge', 'noseWidth', 'noseLength', 'noseBridge', 'noseTip', 'noseTurn', 'mouthWidth', 'upperLip', 'lowerLip', 'mouthHeight', 'mouthCorners', 'jawWidth', 'chinWidth', 'chinLength', 'chinForward', 'cheekbones', 'cheeks', 'forehead', 'earSize', 'earsOut'] as const;
export const BODY = ['height', 'weight', 'muscle', 'shoulders', 'waist', 'hips'] as const;
export type Slider = (typeof SLIDERS)[number]; export type Build = (typeof BODY)[number];
/** Ready-made faces for each body, made with Google GNM. Number 0 is the face everyone had before there was a choice. */
export const FACES = 9;
export const EYE_COLORS = ['#3b2a1c', '#4a3020', '#5c3d22', '#7a6a4c', '#6a7a4a', '#4f8a6c', '#5a7f9c', '#8a9aa6'];

const whole = (v: unknown, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v))) : 0);
/** A face or a body as it came from a save, with anything odd put right. Undefined when nothing was changed. */
export const faceOf = (l: unknown) => { if (!Array.isArray(l)) return undefined; const f = [whole(l[0], 0, FACES), ...SLIDERS.map((_, i) => whole(l[i + 1], -100, 100))]; return plain(f) ? undefined : f; };
export const buildOf = (l: unknown) => (Array.isArray(l) ? BODY.map((_, i) => whole(l[i], -100, 100)) : BODY.map(() => 0));
export const plain = (l: number[]) => !l.some(Boolean);

interface Book { w: number; h: number; wide: number; presets: number; sliders: string[]; most: number[]; eye: number[][]; data: Int8Array }
let book: Book | null = null;
export async function loadFaces(url: string) {
  if (book) return; const r = await fetch(url); if (!r.ok) throw new Error('The faces did not arrive: ' + r.status); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(4, true), q = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))) as Book;
  if (q.w !== W || q.h !== H || q.presets !== FACES || q.sliders.join() !== SLIDERS.join()) throw new Error('These faces belong to another version of the game'); await MeshoptDecoder.ready; const out = new Uint8Array(W * H * q.wide); MeshoptDecoder.decodeGltfBuffer(out, W * H, q.wide, new Uint8Array(b, 8 + n), 'ATTRIBUTES'); book = { ...q, data: new Int8Array(out.buffer) };
}
export const facesReady = () => !!book;
const sum = new Float32Array(W * H * 3);
/** Add up a ready-made face and its sliders: how far every spot on the head moves, in metres, and how far the eye does. */
export function compose(face: number[], gender: number, map: Uint16Array<ArrayBuffer> = new Uint16Array(W * H * 4)) {
  if (!book) throw new Error('The faces are not loaded'); const { data, wide, most, eye } = book, at = [0, 0, 0]; sum.fill(0);
  const lay = (k: number, by: number) => { const s = (most[k] / 127) * by; for (let i = 0, o = 0, q = k * 3; o < sum.length; i++, o += 3, q += wide) { sum[o] += data[q] * s; sum[o + 1] += data[q + 1] * s; sum[o + 2] += data[q + 2] * s; } for (let c = 0; c < 3; c++) at[c] += eye[k][c] * by; };
  if (face[0]) lay(gender * FACES + face[0] - 1, 1); for (let i = 0; i < SLIDERS.length; i++) if (face[i + 1]) lay(FACES * 2 + i, face[i + 1] / 100);
  for (let i = 0, o = 0; o < sum.length; i += 4, o += 3) for (let c = 0; c < 3; c++) map[i + c] = THREE.DataUtils.toHalfFloat(sum[o + c]); return { map, eye: at as [number, number, number] };
}

/** How far one spot of the head moves on this face, in metres. */
export function shift(face: number[] | undefined, gender: number, x: number, y: number, z: number): [number, number, number] {
  const m: [number, number, number] = [0, 0, 0]; if (!face || !book) return m; const { data, wide, most } = book, at = (Math.min(H - 1, Math.max(0, Math.round(down(y)))) * W + Math.round(across(x, z))) * wide, lay = (k: number, by: number) => { for (let c = 0; c < 3; c++) m[c] += (data[at + k * 3 + c] * most[k] * by) / 127; };
  if (face[0]) lay(gender * FACES + face[0] - 1, 1); SLIDERS.forEach((_, i) => { if (face[i + 1]) lay(FACES * 2 + i, face[i + 1] / 100); }); if (x < 0) m[0] = -m[0]; return m;
}

export interface Shaped { gender: number; face?: number[]; faceKey?: string }
interface Slot { layer: number; eye: [number, number, number]; at: number }
/** The faces of the people in view, one layer each. The graphics card moves every head by its layer. */
export class FaceLayers {
  readonly tex: THREE.DataArrayTexture; private data: Uint16Array<ArrayBuffer>; private slots = new Map<string, Slot>(); private now = 0;
  constructor(private room = 24) { this.data = new Uint16Array(W * H * 4 * room); this.tex = new THREE.DataArrayTexture(this.data, W, H, room); this.tex.type = THREE.HalfFloatType; this.tex.format = THREE.RGBAFormat; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true; }
  begin() { this.now++; }
  /** Where to find someone's face, or null for the usual one. */
  of(l: Shaped): Slot | null {
    if (!l.face || !book) return null; const key = l.faceKey || `${l.gender}:${l.face.join()}`; let s = this.slots.get(key);
    if (!s) {
      let layer = this.slots.size; if (layer >= this.room) { let old = '', when = this.now; for (const [k, q] of this.slots) if (q.at < when) { when = q.at; old = k; } if (!old) return null; layer = this.slots.get(old)!.layer; this.slots.delete(old); }
      const { eye } = compose(l.face, l.gender, this.data.subarray(layer * W * H * 4, (layer + 1) * W * H * 4)); this.slots.set(key, (s = { layer, eye, at: this.now })); this.tex.addLayerUpdate(layer); this.tex.needsUpdate = true;
    }
    s.at = this.now; return s;
  }
}

/** A face and a body by chance. Most people are not extreme in anything. */
export function shapely(roll = Math.random) {
  const some = (most: number, often = 1) => { const v = (roll() + roll() + roll() - 1.5) / 1.5; return roll() < often ? Math.round(v * most) || 0 : 0; };
  return { face: [1 + Math.floor(roll() * FACES), ...SLIDERS.map(() => some(45, 0.55))], body: BODY.map((n) => some(n === 'weight' ? 80 : 60)) };
}
