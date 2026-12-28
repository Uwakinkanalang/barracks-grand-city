import * as THREE from 'three';
import type { Hold, Mould } from '../world/mould';

/**
 * Compact geometry for the houses of the wider city. Corners are whole numbers of half centimetres, counted from the middle of a tile; colours and
 * directions are bytes. That takes 24 bytes a corner where the plain way takes 52, and everything shares one list of triangles.
 */
export const GRAIN = 0.005;
/** Heights are counted from here, so that a tower of 240 m still fits. */
const LIFT = 80, MOST = 16384;
let order: THREE.BufferAttribute | null = null;
const triangles = () => { if (order) return order; const a = new Uint16Array(MOST * 6); for (let q = 0, v = 0; q < MOST; q++, v += 4) a.set([v, v + 1, v + 2, v, v + 2, v + 3], q * 6); return (order = new THREE.BufferAttribute(a, 1)); };
const bytes = new Map<string, readonly [number, number, number]>(), C = new THREE.Color();
const rgb = (c: string) => { let v = bytes.get(c); if (!v) { C.set(c); bytes.set(c, (v = [Math.round(C.r * 255), Math.round(C.g * 255), Math.round(C.b * 255)])); } return v; };
/** A part of a picture: left, bottom, right, top. */
export type Cut = readonly [number, number, number, number];
const WHOLE: Cut = [0, 0, 1, 1];
interface BoxLook { layer?: number; seed?: number; /** How brightly it shines after dark, 0 to 1. */ glow?: number; cut?: Cut; /** Only its front wears `cut`; the rest wears this. */ rest?: Cut; noTop?: boolean; bottom?: boolean; noBack?: boolean; /** What it does to whoever touches it. Nothing, if left out. */ hold?: Hold }
/** Whatever a house can be drawn with: something that draws, or something that only remembers what is solid. */
export type Pen = Pick<Tight, 'frame' | 'quad' | 'side' | 'flat' | 'box' | 'block' | 'skin'> | Mould;

export class Tight {
  quads = 0; private P: Int16Array; private N: Int8Array; private C: Uint8Array; private T: Uint16Array; private L: Uint8Array; private x0 = 0; private z0 = 0; private fx = 0; private fz = 0; private c = 1; private s = 0;
  /** `wall` wears the facade pictures, `trim` the shared sheet of details. */
  constructor(readonly kind: 'wall' | 'trim', room = 2048) { this.P = new Int16Array(room * 16); this.N = new Int8Array(room * 16); this.C = new Uint8Array(room * 16); this.T = new Uint16Array(room * 8); this.L = new Uint8Array(kind === 'wall' ? room * 16 : 0); }
  clear() { this.quads = 0; }
  /** The middle of the tile. */
  origin(x: number, z: number) { this.x0 = x; this.z0 = z; }
  /** What follows is measured from here: `u` to its right, `v` out of its front. */
  frame(x: number, z: number, rot: number) { this.fx = x - this.x0; this.fz = z - this.z0; this.c = Math.cos(rot); this.s = Math.sin(rot); }
  private grow() { const more = <A extends Int16Array | Int8Array | Uint8Array | Uint16Array>(a: A): A => { const b = new (a.constructor as new (n: number) => A)(a.length * 2); b.set(a); return b; }; this.P = more(this.P); this.N = more(this.N); this.C = more(this.C); this.T = more(this.T); this.L = more(this.L); }
  private corner(i: number, u: number, y: number, v: number, tu: number, tv: number) { const p = i * 4, P = this.P; P[p] = Math.round((this.fx + u * this.c + v * this.s) / GRAIN); P[p + 1] = Math.round((y - LIFT) / GRAIN); P[p + 2] = Math.round((this.fz - u * this.s + v * this.c) / GRAIN); const t = i * 2; if (this.kind === 'wall') { this.T[t] = THREE.DataUtils.toHalfFloat(tu); this.T[t + 1] = THREE.DataUtils.toHalfFloat(tv); } else { this.T[t] = Math.round(tu * 65535); this.T[t + 1] = Math.round(tv * 65535); } }
  /** Four corners, counter-clockwise as seen from outside, and the way out. The picture runs from `a` to `c`. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], n: readonly number[], color: string, cut: Cut = WHOLE, layer = 0, seed = 0, glow = 0) {
    if (this.quads >= MOST) return; if ((this.quads + 1) * 16 > this.P.length) this.grow(); const i = this.quads * 4, [r, g, e] = rgb(color), l = 127 / (Math.hypot(n[0], n[1], n[2]) || 1), nx = Math.round((n[0] * this.c + n[2] * this.s) * l), ny = Math.round(n[1] * l), nz = Math.round((-n[0] * this.s + n[2] * this.c) * l);
    this.corner(i, a[0], a[1], a[2], cut[0], cut[1]); this.corner(i + 1, b[0], b[1], b[2], cut[2], cut[1]); this.corner(i + 2, c[0], c[1], c[2], cut[2], cut[3]); this.corner(i + 3, d[0], d[1], d[2], cut[0], cut[3]);
    for (let k = i * 4; k < i * 4 + 16; k += 4) { this.N[k] = nx; this.N[k + 1] = ny; this.N[k + 2] = nz; this.C[k] = r; this.C[k + 1] = g; this.C[k + 2] = e; this.C[k + 3] = 255 - Math.round(glow * 255); if (this.kind === 'wall') { this.L[k] = layer; this.L[k + 1] = Math.round(seed * 255); } } this.quads++;
  }
  /** One side of a box: 0 front, 1 right, 2 back, 3 left. */
  side(k: number, u: number, y: number, v: number, w: number, h: number, d: number, color: string, cut?: Cut, layer = 0, seed = 0, glow = 0) {
    const nu = k === 1 ? 1 : k === 3 ? -1 : 0, nv = k === 0 ? 1 : k === 2 ? -1 : 0, half = k % 2 ? d / 2 : w / 2, out = k % 2 ? w / 2 : d / 2, q = (t: number, yy: number) => [u + nu * out + nv * half * t, yy, v + nv * out - nu * half * t]; this.quad(q(-1, y), q(1, y), q(1, y + h), q(-1, y + h), [nu, 0, nv], color, cut, layer, seed, glow);
  }
  /** A level piece, looking up or down. */
  flat(u: number, y: number, v: number, w: number, d: number, color: string, cut?: Cut, layer = 0, up = 1, glow = 0) { const a = w / 2, b = (d / 2) * up; this.quad([u - a, y, v + b], [u + a, y, v + b], [u + a, y, v - b], [u - a, y, v - b], [0, up, 0], color, cut, layer, 0, glow); }
  box(u: number, y: number, v: number, w: number, h: number, d: number, color: string, o: BoxLook = {}) {
    for (let k = 0; k < 4; k++) if (!(o.noBack && k === 2)) this.side(k, u, y, v, w, h, d, color, k ? o.rest ?? o.cut : o.cut, o.layer, o.seed, k ? 0 : o.glow); if (!o.noTop) this.flat(u, y + h, v, w, d, color, o.rest ?? o.cut, o.layer); if (o.bottom) this.flat(u, y, v, w, d, color, o.rest ?? o.cut, o.layer, -1);
  }
  /** Solid, but not drawn. */
  block(..._: Parameters<Mould['block']>) {} skin(..._: Parameters<Mould['skin']>) {}
  /** For tests: where a corner ended up in the world, and which way its face looks. */
  point(i: number) { return [this.P[i * 4] * GRAIN + this.x0, this.P[i * 4 + 1] * GRAIN + LIFT, this.P[i * 4 + 2] * GRAIN + this.z0]; }
  normal(i: number) { return [this.N[i * 4] / 127, this.N[i * 4 + 1] / 127, this.N[i * 4 + 2] / 127]; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), v = this.quads * 4; g.setIndex(triangles()); g.setDrawRange(0, this.quads * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, v * 4), 4)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, v * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, v * 4), 4, true));
    if (this.kind === 'wall') { g.setAttribute('aFuv', new THREE.Float16BufferAttribute(this.T.slice(0, v * 2), 2)); g.setAttribute('aLs', new THREE.BufferAttribute(this.L.slice(0, v * 4), 4)); } else g.setAttribute('uv', new THREE.BufferAttribute(this.T.slice(0, v * 2), 2, true));
    let r = 0, lo = 1e9, hi = -1e9; for (let i = 0; i < v * 4; i += 4) { r = Math.max(r, this.P[i] ** 2 + this.P[i + 2] ** 2); lo = Math.min(lo, this.P[i + 1]); hi = Math.max(hi, this.P[i + 1]); } g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (lo + hi) / 2, 0), Math.hypot(Math.sqrt(r), (hi - lo) / 2)); return g;
  }
  /** Put geometry made here in its place in the world. */
  static place(m: THREE.Object3D, x: number, z: number) { m.position.set(x, LIFT, z); m.scale.setScalar(GRAIN); m.matrixAutoUpdate = false; m.updateMatrix(); m.matrixWorldNeedsUpdate = true; }
  /** Free a piece without taking the shared triangles along. */
  static drop(g: THREE.BufferGeometry) { g.setIndex(null); g.dispose(); }
}
