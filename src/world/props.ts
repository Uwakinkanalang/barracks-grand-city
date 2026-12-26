import { unsqueeze } from '../render/squeeze';
import * as THREE from 'three';
import type { CityData, Prop, PropType } from './citymap';
import { MeshBuilder, U, patch } from '../render/shared';
import { leafTexture } from '../render/textures';
import { Rng } from '../core/math';
import type { Nav } from './nav';
import type { Sight } from '../render/sight';

type Kind = PropType | 'signal';
const RANGE: Partial<Record<Kind, number>> = { palm: 330, tree: 300, lamp: 260, signal: 230, container: 330, tank: 400, watertower: 600, antenna: 900, hedge: 200, fence: 170, umbrella: 220 };
interface Baked { n: number; i: number; w: number; idx: number; p: number; q: number }
let baked: { head: { pals: Record<string, string[]>; items: Record<string, Baked[]> }; body: ArrayBuffer } | null = null;
/** Fetch the sculpted street furniture. Must finish before the city is built. */
export async function loadProps(url: string) { baked = await unsqueeze(await (await fetch(url)).arrayBuffer()); }
function sculpted(kind: string, level = 0): THREE.BufferGeometry | null {
  const l = baked?.head.items[kind]?.[level]; if (!l || !baked) return null; const P = new Float32Array(baked.body, l.p, l.n * 4), Q = new Int8Array(baked.body, l.q, l.n * 4), pal = baked.head.pals[kind].map((c) => new THREE.Color(c)), pos = new Float32Array(l.n * 3), nor = new Float32Array(l.n * 3), rgb = new Float32Array(l.n * 3);
  for (let v = 0; v < l.n; v++) { const c = pal[P[v * 4 + 3]], ao = 0.22 + (0.82 * Math.max(0, Q[v * 4 + 3])) / 127; for (let k = 0; k < 3; k++) { pos[v * 3 + k] = P[v * 4 + k]; nor[v * 3 + k] = Q[v * 4 + k] / 127; } rgb.set([c.r * ao, c.g * ao, c.b * ao], v * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(baked.body, l.idx, l.i) : new Uint32Array(baked.body, l.idx, l.i), 1)); return g;
}
export const BREAKABLE = new Set<Kind>(['bin', 'hydrant', 'cone', 'barrel', 'crate', 'newsbox', 'table', 'umbrella', 'lounger', 'planter', 'bench']);
export const PROP_COLLIDER: Partial<Record<Kind, [number, number, number]>> = { lamp: [0.14, 3, 0.14], palm: [0.24, 3, 0.24], tree: [0.24, 2, 0.24], container: [1.22, 1.3, 3.05], tank: [2.6, 3.5, 2.6], dumpster: [1.1, 0.7, 0.65], pump: [0.45, 0.9, 0.3], watertower: [2.2, 6, 2.2], signal: [0.14, 3, 0.14] };

function cyl(m: MeshBuilder, x: number, y: number, z: number, r0: number, r1: number, h: number, color: string, seg = 8, cap = true, lean: [number, number] = [0, 0]) {
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832, p = (t: number, r: number, yy: number, k: number) => [x + Math.sin(t) * r + lean[0] * k, y + yy, z + Math.cos(t) * r + lean[1] * k], mid = (a + b) / 2;
    m.quad(p(a, r0, 0, 0), p(b, r0, 0, 0), p(b, r1, h, 1), p(a, r1, h, 1), [Math.sin(mid), (r0 - r1) / h, Math.cos(mid)], [0, 0, 1, 0, 1, 1, 0, 1], color);
    if (cap) m.quad(p(a, r1, h, 1), p(b, r1, h, 1), [x + lean[0], y + h, z + lean[1]], [x + lean[0], y + h, z + lean[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], color);
  }
}
/** Leaves carry UVs into the leaf atlas; everything else points at an opaque texel. */
function geometry(kind: Kind, far = false): { solid?: MeshBuilder; leaf?: MeshBuilder } {
  const m = new MeshBuilder(), l = new MeshBuilder(), rng = new Rng(kind.length * 31 + 7);
  switch (kind) {
    case 'lamp': cyl(m, 0, 0, 0, 0.17, 0.14, 0.7, '#3f444a', 6); cyl(m, 0, 0.7, 0, 0.09, 0.06, 6.5, '#4a5057', 6); m.box(0, 7.1, 1.15, 0.1, 0.1, 2.5, '#4a5057'); m.box(0, 6.98, 2.35, 0.32, 0.12, 0.8, '#e9e4d2', { bottom: true }); break;
    case 'signal': cyl(m, 0, 0, 0, 0.15, 0.1, 6, '#3c4046', 6); m.box(0, 5.8, 2.7, 0.12, 0.12, 5.4, '#3c4046'); for (const z of [2.2, 5]) { m.box(0, 5, z, 0.32, 1.15, 0.4, '#1d1f22', { bottom: true }); } m.box(0.18, 2.6, 0, 0.3, 1, 0.34, '#1d1f22'); break;
    case 'palm': {
      // Slim curved trunk with leaf-scar rings and a flared foot, topped by arching fronds folded along the rib and a skirt of dry ones.
      const bend = 0.8, N = far ? 4 : 15, H = 7.7, at = (t: number) => bend * t * t, rad = (t: number) => 0.125 + 0.05 * (1 - t) + 0.13 * Math.exp(-t * 16); for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N, r = rad((a + b) / 2), c = new THREE.Color('#8f7f68').multiplyScalar(rng.range(0.78, 1.02)); cyl(m, at(a), a * H, 0, r * 0.97, r * 1.05, H / N, '#' + c.getHexString(), far ? 5 : 10, k === N - 1, [at(b) - at(a), 0]); }
      cyl(m, bend, H - 0.35, 0, 0.17, 0.24, 0.5, '#7b6a45', 9, true); for (let k = 0; k < 5; k++) { const a = k * 1.257; cyl(m, bend + Math.cos(a) * 0.2, H - 0.42, Math.sin(a) * 0.2, 0.1, 0.08, 0.2, '#6d5a2c', 6, true); }
      const frond = (a: number, up: number, L: number, w0: number, tint: THREE.Color, curl: number) => { const ca = Math.cos(a), sa = Math.sin(a), S = far ? 3 : 6; let px = bend, py = H + 0.05, pz = 0; for (let q = 0; q < S; q++) { const e = up - Math.pow((q + 0.5) / S, 1.25) * curl, nx = px + ca * Math.cos(e) * (L / S), nz = pz + sa * Math.cos(e) * (L / S), ny = py + Math.sin(e) * (L / S), u0 = 0.5 + q / (2 * S), u1 = 0.5 + (q + 1) / (2 * S), W = w0, dip = 0.42; for (const side of [-1, 1]) { const ox = -sa * W * side, oz = ca * W * side, dy = -W * dip, n = new THREE.Vector3(-Math.sin(e) * ca - sa * side * 0.42, Math.cos(e), -Math.sin(e) * sa + ca * side * 0.42).normalize().toArray(), v = side < 0 ? 0 : 1; l.quad([px + ox, py + dy, pz + oz], [nx + ox, ny + dy, nz + oz], [nx, ny, nz], [px, py, pz], n, [u0, v, u1, v, u1, 0.5, u0, 0.5], tint); } px = nx; py = ny; pz = nz; } };
      for (let k = 0; k < 19; k += far ? 1.5 : 1) { const t = k / 19, g = 0.72 + 0.4 * (1 - t) + rng.range(-0.06, 0.06); frond(k * 2.4 + rng.range(-0.15, 0.15), 1.25 - t * 1.25, rng.range(2.5, 3.1), 0.5, new THREE.Color(g * 0.96, g, g * 0.86), 1.15 + 0.5 * t); }
      if (!far) for (let k = 0; k < 7; k++) frond(k * 0.9 + 0.3, -0.75, rng.range(1.2, 1.6), 0.34, new THREE.Color(1.15, 0.82, 0.55), 0.7);
      break; }
    case 'tree': {
      // A leaning trunk that forks into limbs, each limb carrying clumps of leaf cards lit as one soft crown.
      const bark = ['#5b4838', '#66523f', '#4f3f32'], clumps: [number, number, number, number][] = [[0.1, 5.7, 0, 1.25]]; let py = 0, px = 0; for (let k = 0; k < 4; k++) { const nx = Math.sin(k * 1.3) * 0.07; cyl(m, px, py, 0, 0.27 - k * 0.032, 0.238 - k * 0.032, 0.72, bark[k % 3], 9, false, [nx, 0]); px += nx; py += 0.72; } cyl(m, 0, 0, 0, 0.42, 0.25, 0.22, bark[0], 9, false);
      for (let k = 0; k < 6; k++) { const a = k * 1.047 + rng.range(-0.25, 0.25), r = rng.range(1.15, 1.6), h = rng.range(1, 1.9), ca = Math.cos(a), sa = Math.sin(a); cyl(m, px, 2.5 + (k % 3) * 0.16, 0, 0.115, 0.07, h * 0.6, bark[k % 3], 6, false, [ca * r * 0.55, sa * r * 0.55]); cyl(m, px + ca * r * 0.55, 2.5 + (k % 3) * 0.16 + h * 0.6, sa * r * 0.55, 0.07, 0.03, h * 0.55, bark[k % 3], 5, false, [ca * r * 0.4, sa * r * 0.4]); clumps.push([px + ca * r, 3.5 + h * 0.75, sa * r, rng.range(0.85, 1.15)]); }
      const mid = [0, 4.5, 0]; for (const [cx, cy, cz, R] of clumps) for (let k = 0; k < (far ? 4 : 13); k++) { const a = rng.next() * 6.283, v = rng.range(-0.55, 1), r = Math.sqrt(1 - v * v), d = R * rng.range(0.45, 0.95), c = [cx + Math.cos(a) * r * d, cy + v * d * 0.78, cz + Math.sin(a) * r * d], t = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.5, 0.5), rng.range(-1, 1)).normalize(), n = new THREE.Vector3(c[0] - mid[0], (c[1] - mid[1]) * 1.25 + 0.5, c[2] - mid[2]).normalize(), b = n.clone().cross(t).normalize(), s = rng.range(0.55, 0.85) * (far ? 1.7 : 1), P = (u: number, w: number) => [c[0] + (t.x * u + b.x * w) * s, c[1] + (t.y * u + b.y * w) * s, c[2] + (t.z * u + b.z * w) * s], deep = Math.min(1, Math.hypot(c[0], (c[1] - 4.5) * 1.2, c[2]) / 2.4), g = 0.42 + 0.5 * deep + 0.16 * n.y, tint = new THREE.Color(g * rng.range(0.92, 1.08), g, g * rng.range(0.8, 1)); l.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), n.toArray(), [0, 0, 0.5, 0, 0.5, 1, 0, 1], tint); }
      break; }
    case 'bush': for (let k = 0; k < 9; k++) { const a = rng.next() * 6.283, s = 0.65; l.quad([Math.cos(a) * s + 0.1, 0, Math.sin(a) * s], [-Math.cos(a) * s, 0, -Math.sin(a) * s], [-Math.cos(a) * s, 1.15, -Math.sin(a) * s], [Math.cos(a) * s, 1.15, Math.sin(a) * s], [Math.sin(a) * 0.4, 0.9, Math.cos(a) * 0.4], [0, 0, 0.5, 0, 0.5, 1, 0, 1]); } break;
    case 'hedge': m.box(0, 0, 0, 0.9, 1.35, 1, '#4d6a35'); break;
    case 'fence': m.box(0, 0.15, 0, 0.06, 1.35, 1, '#9b8b74'); m.box(0, 1.5, 0, 0.14, 0.08, 1, '#8a7a64'); break;
    case 'barrier': m.box(0, 0, 0, 0.5, 0.9, 1, '#c4c1b8'); break;
    case 'bench': for (let k = 0; k < 3; k++) m.box(0, 0.44, -0.16 + k * 0.16, 1.7, 0.05, 0.13, '#8a5f3c', { bottom: true }); for (let k = 0; k < 2; k++) m.box(0, 0.62 + k * 0.17, -0.27, 1.7, 0.13, 0.05, '#8a5f3c'); for (const x of [-0.7, 0.7]) m.box(x, 0, -0.05, 0.07, 0.45, 0.42, '#33373b'); break;
    case 'bin': cyl(m, 0, 0, 0, 0.27, 0.31, 0.88, '#38503f', 9); cyl(m, 0, 0.88, 0, 0.33, 0.2, 0.14, '#26332b', 9); break;
    case 'hydrant': cyl(m, 0, 0, 0, 0.16, 0.14, 0.62, '#c8372c', 8); cyl(m, 0, 0.62, 0, 0.17, 0.05, 0.16, '#e0c04a', 8); m.box(0, 0.4, 0, 0.5, 0.13, 0.13, '#e0c04a'); break;
    case 'cone': m.box(0, 0, 0, 0.42, 0.04, 0.42, '#e8622a'); cyl(m, 0, 0.04, 0, 0.16, 0.09, 0.32, '#e8622a', 8); cyl(m, 0, 0.36, 0, 0.09, 0.03, 0.3, '#f2f2ee', 8); break;
    case 'dumpster': m.box(0, 0.12, 0, 2.2, 1.15, 1.3, '#2f5e4c'); m.box(0, 1.27, 0.02, 2.24, 0.09, 1.36, '#1f2a26'); break;
    case 'container': m.box(0, 0, 0, 2.44, 2.6, 6.1, '#ffffff'); for (let k = 0; k < 14; k++) for (const s of [-1, 1]) m.box(s * 1.23, 0.15, -2.8 + k * 0.43, 0.07, 2.3, 0.2, '#d2d2d2'); for (const s of [-0.4, 0.4]) m.box(s, 0.1, 3.07, 0.06, 2.4, 0.06, '#dddddd'); break;
    case 'tank': cyl(m, 0, 0, 0, 2.6, 2.6, 6.4, '#c9ccc8', 18); cyl(m, 0, 6.4, 0, 2.6, 0.6, 0.8, '#b6bab6', 18); m.box(2.7, 0, 0, 0.12, 6.6, 0.6, '#7a7f80'); break;
    case 'pump': m.box(0, 0, 0, 1.5, 0.16, 0.9, '#c9c6bd'); m.box(0, 0.16, 0, 0.85, 1.6, 0.5, '#e9ecea'); m.box(0, 1.15, 0, 0.87, 0.42, 0.52, '#20262c'); m.box(0, 1.6, 0, 0.87, 0.17, 0.52, '#2ca06b'); break;
    case 'barrel': cyl(m, 0, 0, 0, 0.3, 0.3, 0.9, '#b5472e', 10); cyl(m, 0, 0.3, 0, 0.32, 0.32, 0.05, '#8e3522', 10); break;
    case 'crate': m.box(0, 0, 0, 1, 1, 1, '#a07a4a'); for (const y of [0, 0.88]) m.box(0, y, 0, 1.06, 0.13, 1.06, '#7e5e37', { bottom: true }); break;
    case 'umbrella': cyl(m, 0, 0, 0, 0.035, 0.035, 2.3, '#e8e8e2', 5); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, b = ((k + 1) / 8) * 6.283, p = (t: number) => [Math.sin(t) * 1.45, 2.02, Math.cos(t) * 1.45], c = [0, 2.5, 0], col = k % 2 ? '#ffffff' : '#f6f0e2'; m.quad(p(a), p(b), c, c, [Math.sin(a), 1, Math.cos(a)], [0, 0, 1, 0, 1, 1, 0, 1], col); m.quad(p(b), p(a), c, c, [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], '#a8a8a0'); } break;
    case 'table': cyl(m, 0, 0, 0, 0.05, 0.05, 0.72, '#55595c', 6); cyl(m, 0, 0.72, 0, 0.5, 0.5, 0.04, '#dcd7ca', 12); for (const s of [-1, 1]) { m.box(s * 0.85, 0.42, 0, 0.4, 0.05, 0.4, '#8d6c4a', { bottom: true }); m.box(s * 1.04, 0.42, 0, 0.05, 0.45, 0.4, '#8d6c4a'); m.box(s * 0.85, 0, 0, 0.3, 0.42, 0.3, '#4a4d50'); } break;
    case 'lounger': m.box(0, 0.25, 0, 0.62, 0.08, 1.5, '#ffffff', { bottom: true }); m.quad([-0.31, 0.33, -0.7], [0.31, 0.33, -0.7], [0.31, 0.85, -1.2], [-0.31, 0.85, -1.2], [0, 0.7, 0.7], [0, 0, 1, 0, 1, 1, 0, 1], '#ffffff'); m.box(0, 0, 0, 0.5, 0.25, 1.2, '#8d6c4a'); break;
    case 'antenna': cyl(m, 0, 0, 0, 0.25, 0.05, 13, '#aeb4b8', 5); m.box(0, 5, 0, 1.5, 0.08, 0.08, '#aeb4b8'); m.box(0, 7, 0, 1, 0.08, 0.08, '#aeb4b8'); m.box(0, 13, 0, 0.35, 0.35, 0.35, '#ff3322'); break;
    case 'watertower': for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]]) m.box(x, 0, z, 0.26, 9, 0.26, '#6b5a48'); m.box(0, 4.5, 0, 3.6, 0.16, 0.16, '#6b5a48'); m.box(0, 4.5, 0, 0.16, 0.16, 3.6, '#6b5a48'); cyl(m, 0, 9, 0, 2.7, 2.7, 4.6, '#7c6448', 14); cyl(m, 0, 13.6, 0, 2.9, 0.1, 1.7, '#4b4a48', 14); break;
    case 'newsbox': m.box(0, 0.25, 0, 0.5, 0.9, 0.45, '#ffffff'); m.box(0, 0.62, 0.235, 0.4, 0.36, 0.02, '#2b3035'); m.box(0, 0, 0, 0.14, 0.26, 0.14, '#33373b'); break;
    case 'planter': m.box(0, 0, 0, 1.8, 0.6, 1.8, '#b9b3a6'); for (let k = 0; k < 6; k++) { const a = k * 1.05; l.quad([Math.cos(a) * 0.8, 0.5, Math.sin(a) * 0.8], [-Math.cos(a) * 0.8, 0.5, -Math.sin(a) * 0.8], [-Math.cos(a) * 0.8, 1.6, -Math.sin(a) * 0.8], [Math.cos(a) * 0.8, 1.6, Math.sin(a) * 0.8], [0.2, 0.9, 0.2], [0, 0, 0.5, 0, 0.5, 1, 0, 1]); } break;
  }
  return { solid: m.empty ? undefined : m, leaf: l.empty ? undefined : l };
}

/** Metres within which a prop uses its full-detail version. */
const NEAR: Partial<Record<Kind, number>> = { tree: 38, palm: 38, signal: 34, lamp: 30, bin: 16, hydrant: 16, newsbox: 18 };
interface Batch { kind: Kind; items: Prop[]; mats: Float32Array; cols: Float32Array | null; meshes: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; /** Drawn only into the shadows, so a tree beside or behind the camera still shades the street. */ shade: THREE.InstancedMesh[]; /** How wide and how tall one is. */ r: number; h: number; dirty: boolean; live: Int32Array }
interface Flying { b: Batch; i: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; t: number }

/** Instanced props. Only what the camera can see is uploaded, one draw call per kind. */
export class Props {
  readonly group = new THREE.Group();
  readonly batches = new Map<Kind, Batch>();
  readonly signals: { x: number; y: number; z: number; node: number; alongZ: boolean; dx: number; dz: number }[] = [];
  private flying: Flying[] = [];
  private stale = true; private castR = 100;
  private grid = new Map<number, { b: Batch; i: number }[]>();
  onBreak: (kind: string, x: number, y: number, z: number) => void = () => {};
  constructor(city: CityData, private rangeScale = 1) {
    const all: Prop[] = [...city.props];
    for (const n of city.nodes) if (n.light) for (const ei of n.edges) {
      const e = city.edges[ei], s = e.a === n.id ? 1 : -1, dx = -e.dx * s, dz = -e.dz * s, half = e.kind === 'freeway' ? 12.6 : 8.7, back = n.r + 0.8;
      // Poles stand on the far right corner, facing traffic that enters from edge e.
      const x = n.x + dx * back - dz * half, z = n.z + dz * back + dx * half;
      all.push({ type: 'signal' as PropType, x, y: n.r === 8 ? 0.15 : 0, z, rot: Math.atan2(dz, -dx), s: 1 });
      this.signals.push({ x, y: 0, z, node: n.id, alongZ: Math.abs(dz) > 0.5, dx, dz });
    }
    // Old brick blocks keep water tanks on the roof, towers carry masts.
    for (const b of city.buildings) if (b.solid && b.roof === 'parapet' && b.y + b.h > 12) { if (b.layer === 3 && b.seed > 0.45) all.push({ type: 'watertower', x: b.x - b.w * 0.22, y: b.y + b.h, z: b.z - b.d * 0.2, rot: b.seed * 6, s: 0.42 }); else if (b.y + b.h > 48 && b.seed > 0.5) all.push({ type: 'antenna', x: b.x + b.w * 0.2, y: b.y + b.h, z: b.z - b.d * 0.2, rot: 0, s: 0.8 }); }
    const by = new Map<Kind, Prop[]>(); for (const p of all) { const a = by.get(p.type); if (a) a.push(p); else by.set(p.type, [p]); }
    const solidMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), { key: 'prop' });
    const leafMat = patch(new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85 }), { key: 'leaf', vertexMain: `
#ifdef USE_INSTANCING
float sw=sin(uTimeV*1.3+instanceMatrix[3].x*.4+position.y*.6)*.02*max(0.0,position.y-1.5); transformed.x+=sw; transformed.z+=sw*.6;
#endif`, vertexPars: 'uniform float uTimeV;', uniforms: { uTimeV: U.time }, fragEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.10*uDay;' });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    for (const [kind, items] of by) {
      const mats = new Float32Array(items.length * 16), tint = items.some((p) => p.c), cols = tint ? new Float32Array(items.length * 3) : null;
      items.forEach((p, i) => { M.compose(new THREE.Vector3(p.x, p.y, p.z), Q.setFromAxisAngle(up, p.rot), new THREE.Vector3(p.s, p.s, p.len ?? p.s)); M.toArray(mats, i * 16); if (cols) { C.set(p.c || '#fff'); C.toArray(cols, i * 3); } });
      const batch: Batch = { kind, items, mats, cols, meshes: [], far: [], shade: [], r: 0.5, h: 1, dirty: true, live: new Int32Array(items.length) };
      for (const far of [false, true]) { const art = sculpted(kind, far ? 1 : 0), thin = !!art || kind === 'tree' || kind === 'palm'; if (far && !thin) break; const g = geometry(kind, far); for (const [mb, mat] of [[art || g.solid?.geometry(), solidMat], [art ? undefined : g.leaf?.geometry(), leafMat]] as const) if (mb) {
        const im = new THREE.InstancedMesh(mb, mat, items.length); im.frustumCulled = false; im.receiveShadow = true; im.count = 0; if (!far) { mb.computeBoundingBox(); const q = mb.boundingBox!; batch.r = Math.max(batch.r, Math.hypot(Math.max(-q.min.x, q.max.x), Math.max(-q.min.z, q.max.z))); batch.h = Math.max(batch.h, q.max.y); }
        if (cols) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
        (far ? batch.far : batch.meshes).push(im); this.group.add(im);
      } }
      if (kind !== 'cone') for (const m of batch.far.length ? batch.far : batch.meshes) { const s = new THREE.InstancedMesh(m.geometry, m.material, items.length); s.frustumCulled = false; s.castShadow = true; s.count = 0; s.name = 'shade-' + kind; s.onBeforeShadow = () => { s.count = s.userData.n; }; s.onAfterShadow = () => { s.count = 0; }; batch.shade.push(s); this.group.add(s); }
      this.batches.set(kind, batch);
      if (BREAKABLE.has(kind)) items.forEach((p, i) => { const k = Math.floor(p.x / 10) * 8192 + Math.floor(p.z / 10), a = this.grid.get(k); if (a) a.push({ b: batch, i }); else this.grid.set(k, [{ b: batch, i }]); });
    }
  }
  /** `shadow` is how far shadows are drawn. */
  setRange(s: number, shadow = 60) { this.rangeScale = s; this.castR = shadow * 1.7; this.stale = true; }
  private refresh(b: Batch, cam: THREE.Vector3, sight: Sight, vx: number, vz: number) {
    const r = (RANGE[b.kind] ?? 130) * this.rangeScale, r2 = r * r, near = NEAR[b.kind] ?? 26, n2 = b.far.length ? near * near : Infinity, c2 = this.castR * this.castR, cast = b.shade.length > 0 && this.castR > 0; let n = 0, f = 0, c = 0;
    for (let i = 0; i < b.items.length; i++) {
      const dx = b.mats[i * 16 + 12] - cam.x, dz = b.mats[i * 16 + 14] - cam.z, d2 = dx * dx + dz * dz; if (d2 > r2) continue;
      const p = b.items[i], y = b.mats[i * 16 + 13]; if (cast && d2 < c2 && (d2 < 2000 || dx * vx + dz * vz > -12)) { for (const m of b.shade) (m.instanceMatrix.array as Float32Array).set(b.mats.subarray(i * 16, i * 16 + 16), c * 16); c++; }
      if (!sight.sees(cam.x + dx, y, cam.z + dz, Math.max(b.r * p.s, (p.len ?? 0) / 2), b.h * p.s)) continue; const close = d2 < n2, at = close ? n++ : f++;
      for (const m of close ? b.meshes : b.far) { (m.instanceMatrix.array as Float32Array).set(b.mats.subarray(i * 16, i * 16 + 16), at * 16); if (b.cols) (m.instanceColor!.array as Float32Array).set(b.cols.subarray(i * 3, i * 3 + 3), at * 3); }
    }
    for (const [list, count] of [[b.meshes, n], [b.far, f]] as const) for (const m of list) { m.count = count; m.visible = count > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, count * 16); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    for (const m of b.shade) { m.userData.n = c; m.visible = c > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true; } b.dirty = false;
  }
  /** Choose what to draw. `again` when the view has changed since the last time. */
  cull(cam: THREE.PerspectiveCamera, sight: Sight, again: boolean) { const e = cam.matrixWorld.elements, h = Math.hypot(e[8], e[10]) || 1; for (const b of this.batches.values()) if (again || this.stale || b.dirty) this.refresh(b, cam.position, sight, -e[8] / h, -e[10] / h); this.stale = false; }
  /** Knock over street furniture touched by a moving vehicle. */
  smash(x: number, z: number, r: number, vx: number, vz: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of this.grid.get((Math.floor(x / 10) + i) * 8192 + Math.floor(z / 10) + j) || []) {
      if (o.b.live[o.i]) continue;
      const px = o.b.mats[o.i * 16 + 12], pz = o.b.mats[o.i * 16 + 14]; if (Math.hypot(px - x, pz - z) > r) continue;
      o.b.live[o.i] = 1; const sp = Math.hypot(vx, vz), py = o.b.mats[o.i * 16 + 13];
      this.flying.push({ b: o.b, i: o.i, p: new THREE.Vector3(px, py, pz), v: new THREE.Vector3(vx * 0.9 + (Math.random() - 0.5) * 3, 2 + sp * 0.22, vz * 0.9 + (Math.random() - 0.5) * 3), r: new THREE.Euler(0, o.b.items[o.i].rot, 0), w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12), t: 0 });
      this.onBreak(o.b.kind, px, py, pz);
    }
  }
  update(dt: number, cam: THREE.Vector3, nav: Nav, height: (x: number, z: number, y?: number) => number) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1);
    for (let k = this.flying.length - 1; k >= 0; k--) {
      const f = this.flying[k]; f.t += dt;
      if (f.t < 5) {
        f.v.y -= 14 * dt; f.p.addScaledVector(f.v, dt); const g = height(f.p.x, f.p.z, f.p.y) + 0.12;
        if (f.p.y < g) { f.p.y = g; f.v.y = Math.abs(f.v.y) > 1.5 ? -f.v.y * 0.35 : 0; f.v.x *= 0.75; f.v.z *= 0.75; f.w.multiplyScalar(0.7); }
        nav.pushOut(f.p, 0.3); f.r.x += f.w.x * dt; f.r.y += f.w.y * dt; f.r.z += f.w.z * dt; const s = f.b.items[f.i].s; M.compose(f.p, Q.setFromEuler(f.r), S.set(s, s, s));
      } else if (f.t > 45 && Math.hypot(f.p.x - cam.x, f.p.z - cam.z) > 90) { // restored once nobody is looking
        const p = f.b.items[f.i]; M.compose(new THREE.Vector3(p.x, p.y, p.z), Q.setFromEuler(new THREE.Euler(0, p.rot, 0)), S.set(p.s, p.s, p.s)); f.b.live[f.i] = 0; this.flying.splice(k, 1);
      } else continue;
      M.toArray(f.b.mats, f.i * 16); f.b.dirty = true;
    }
  }
}
