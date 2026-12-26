import { Rng } from '../core/math';
import { F, type Building, type CityData } from './citymap';

/**
 * A kit of building parts and the rules for putting them together.
 *
 * Every part is made once, for a bay 3.4 m wide and a floor 3.4 m high, with its back against the wall: x runs along the wall,
 * y up from the floor and z out into the street. Buildings share the same parts, stretched to their own bays and in their own colours,
 * so the city gets a lot of variety for the cost of drawing a few dozen shapes.
 */
export const UNIT = 3.4;
/** What a surface is made of: how much it takes the building's colour, roughness, metalness, and how it glows (0 not, 1 a lamp, 2 a window, 3 a coloured tube). */
type Fin = [number, number, number, number];
const PAINT: Fin = [1, 0.8, 0, 0], TRIM: Fin = [0, 0.7, 0, 0], IRON: Fin = [0, 0.45, 0.6, 0], GLASS: Fin = [0, 0.07, 0.6, 2], LAMP: Fin = [0, 0.4, 0, 1], TUBE: Fin = [1, 0.3, 0, 3], LEAF: Fin = [0, 0.95, 0, 0];
type V = [number, number, number];

/** One part as plain numbers, ready to become a mesh. */
export class Part {
  pos: number[] = []; nor: number[] = []; col: number[] = []; fin: number[] = []; idx: number[] = []; lo: V = [9, 9, 9]; hi: V = [-9, -9, -9];
  poly(p: V[], color: string, fin: Fin) {
    const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1, i = this.pos.length / 3, h = parseInt(color.slice(1), 16), lin = (k: number) => { const s = ((h >> k) & 255) / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }, rgb = [lin(16), lin(8), lin(0)];
    for (const q of p) { this.pos.push(...q); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(...rgb); this.fin.push(...fin); for (let k = 0; k < 3; k++) { this.lo[k] = Math.min(this.lo[k], q[k]); this.hi[k] = Math.max(this.hi[k], q[k]); } } for (let k = 1; k < p.length - 1; k++) this.idx.push(i, i + k, i + k + 1); return this;
  }
  /** A block centred on x, standing on y, from z to z + d. The side against the wall is left out unless asked for. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, fin: Fin = TRIM, back = false) {
    const a = x - w / 2, b = x + w / 2, e = y + h, f = z + d; this.poly([[a, y, f], [b, y, f], [b, e, f], [a, e, f]], color, fin); this.poly([[b, y, f], [b, y, z], [b, e, z], [b, e, f]], color, fin); this.poly([[a, y, z], [a, y, f], [a, e, f], [a, e, z]], color, fin); this.poly([[a, e, f], [b, e, f], [b, e, z], [a, e, z]], color, fin); this.poly([[a, y, z], [b, y, z], [b, y, f], [a, y, f]], color, fin); if (back) this.poly([[b, y, z], [a, y, z], [a, e, z], [b, e, z]], color, fin); return this;
  }
  /** An upright round bar or drum. */
  drum(x: number, y: number, z: number, r: number, h: number, color: string, fin: Fin = TRIM, n = 8, r1 = r) { const at = (k: number, q: number, yy: number): V => [x + Math.cos((k / n) * 6.2832) * q, yy, z + Math.sin((k / n) * 6.2832) * q]; for (let k = 0; k < n; k++) this.poly([at(k + 1, r, y), at(k, r, y), at(k, r1, y + h), at(k + 1, r1, y + h)], color, fin); this.poly(Array.from({ length: n }, (_, k) => at(n - k, r1, y + h)), color, fin); return this; }
  /** Leaves and flowers: a rounded lump. */
  bush(x: number, y: number, z: number, r: number, color: string) { const at = (i: number, j: number): V => { const a = (i / 6) * 6.2832, b = (j / 3) * 1.5708; return [x + Math.cos(a) * Math.cos(b) * r, y + Math.sin(b) * r, z + Math.sin(a) * Math.cos(b) * r]; }; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) this.poly(j < 2 ? [at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1)] : [at(i + 1, j), at(i, j), at(i, 3)], color, LEAF); return this; }
}
const part = (f: (p: Part) => void) => { const p = new Part(); f(p); return p; };
const CREAM = '#e6dfcf', STONE = '#d6cebd', DARK = '#2a2d30', WOOD = '#6b4a32', STEEL = '#aeb4b8', PANE = '#22303a', WARM = '#ffd9a0', COOL = '#dfeeff', GREEN = ['#4f7a3c', '#3f6a35', '#6a8d45'], BLOOM = ['#d8486a', '#f0c040', '#e8e4f0', '#e0662f'];
const window = (p: Part, x: number, y: number, z: number, w: number, h: number, frame: string) => { p.box(x, y, z, w, h, 0.03, PANE, GLASS); p.box(x, y - 0.05, z, w + 0.12, 0.06, 0.08, frame); p.box(x, y + h, z, w + 0.12, 0.06, 0.08, frame); for (const s of [-1, 1]) p.box(x + (s * (w + 0.06)) / 2, y, z, 0.06, h, 0.08, frame); p.box(x, y + h * 0.52, z, w, 0.04, 0.06, frame); };

/** The kit. `roof` parts stand on top of a building instead of hanging on a wall. */
export const MODULES: Record<string, Part> = {
  // ---------------------------------------------------- around windows
  hood: part((p) => { p.box(0, 2.52, 0, 1.62, 0.16, 0.2, CREAM); p.box(0, 2.68, 0, 1.76, 0.07, 0.28, CREAM); for (const s of [-1, 1]) p.box(s * 0.7, 2.3, 0, 0.14, 0.22, 0.17, CREAM); p.box(0, 2.42, 0, 0.2, 0.28, 0.24, STONE); }),
  pediment: part((p) => { p.box(0, 2.88, 0, 1.7, 0.1, 0.26, STONE); const t: V[] = [[-0.92, 2.98, 0.24], [0.92, 2.98, 0.24], [0, 3.32, 0.24]]; p.poly(t, STONE, TRIM); p.poly([t[1], [0.92, 2.98, 0], [0, 3.32, 0], t[2]], CREAM, TRIM); p.poly([[-0.92, 2.98, 0], t[0], t[2], [0, 3.32, 0]], CREAM, TRIM); for (const s of [-1, 1]) p.box(s * 0.74, 0.5, 0, 0.16, 2.38, 0.1, STONE); p.box(0, 0.4, 0, 1.74, 0.13, 0.24, STONE); }),
  shutters: part((p) => { for (const s of [-1, 1]) { p.box(s * 1.2, 0.82, 0, 0.5, 1.78, 0.05, '#ffffff', PAINT); for (let k = 0; k < 9; k++) p.box(s * 1.2, 0.9 + k * 0.185, 0.045, 0.38, 0.09, 0.035, '#d8d8d8', PAINT); } }),
  flowers: part((p) => { p.box(0, 0.44, 0.02, 1.5, 0.22, 0.27, WOOD); for (let k = 0; k < 7; k++) { const x = -0.62 + k * 0.205; p.bush(x, 0.62, 0.13 + (k % 2) * 0.05, 0.13, GREEN[k % 3]); p.bush(x + 0.05, 0.72, 0.18, 0.055, BLOOM[k % 4]); } }),
  juliet: part((p) => { p.box(0, 0.3, 0, 2, 0.09, 0.3, STONE); p.box(0, 1.28, 0.24, 2, 0.05, 0.05, DARK, IRON); p.box(0, 0.46, 0.24, 2, 0.03, 0.04, DARK, IRON); for (let k = 0; k <= 12; k++) { const x = -0.98 + k * 0.1633; p.poly([[x - 0.013, 0.39, 0.262], [x + 0.013, 0.39, 0.262], [x + 0.013, 1.29, 0.262], [x - 0.013, 1.29, 0.262]], DARK, IRON); } for (const s of [-1, 1]) p.box(s * 0.98, 1.28, 0, 0.04, 0.05, 0.26, DARK, IRON); }),
  cooler: part((p) => { p.box(0.1, 0.5, 0, 0.78, 0.54, 0.36, '#d5d8d6'); p.box(0.1, 0.56, 0.35, 0.62, 0.42, 0.03, '#777d80'); for (let k = 0; k < 5; k++) p.box(0.1, 0.6 + k * 0.08, 0.37, 0.62, 0.02, 0.02, '#c4c8c8'); for (const s of [-1, 1]) p.box(0.1 + s * 0.3, 0.38, 0, 0.05, 0.12, 0.34, DARK, IRON); p.box(-0.34, 0, 0, 0.035, 0.7, 0.04, '#b8bcbc'); }),
  louvre: part((p) => { for (let k = 0; k < 2; k++) { const y = 2.32 + k * 0.3, f: V[] = [[-1.68, y, 0.5], [1.68, y, 0.5], [1.68, y + 0.07, 0.17], [-1.68, y + 0.07, 0.17]]; p.poly(f, STEEL, [0, 0.4, 0.7, 0]); p.poly([f[3], f[2], f[1], f[0]], '#7b8388', [0, 0.4, 0.7, 0]); } }),
  // ---------------------------------------------------- bay windows, stacked: foot, one bay for each floor, cap
  bayfoot: part((p) => { const r: [number, number, number][] = [[2.5, 1.25, 0.72], [2.62, 1.05, 0.5], [2.85, 0.75, 0.22]]; void r; for (let k = 0; k < 4; k++) p.box(0, 2.72 + k * 0.17, 0, 1.3 + k * 0.38, 0.17, 0.2 + k * 0.17, '#ffffff', PAINT); }),
  bay: part((p) => {
    const W = 1.25, D = 0.74, w = 0.62; const face = (a: [number, number], b: [number, number]) => { const q = (y0: number, y1: number, c: string, f: Fin, o = 0): void => { const nx = b[1] - a[1], nz = -(b[0] - a[0]), l = Math.hypot(nx, nz), k = -o / l; p.poly([[a[0] + nx * k, y0, a[1] + nz * k], [b[0] + nx * k, y0, b[1] + nz * k], [b[0] + nx * k, y1, b[1] + nz * k], [a[0] + nx * k, y1, a[1] + nz * k]], c, f); }; q(0, 0.8, '#ffffff', PAINT); q(0.8, 2.75, PANE, GLASS); q(2.75, UNIT, '#ffffff', PAINT); };
    face([-W, 0], [-w, D]); face([-w, D], [w, D]); face([w, D], [W, 0]); for (const [x, z] of [[-w, D], [w, D], [0, D], [-W + 0.03, 0.02], [W - 0.03, 0.02]]) p.box(x, 0.8, z - 0.03, 0.09, 1.95, 0.08, CREAM); for (const y of [0.74, 1.85, 2.72]) { p.box(0, y, D - 0.02, w * 2 + 0.1, 0.07, 0.07, CREAM); for (const s of [-1, 1]) p.poly([[s * w, y, D + 0.05], [s * W, y, 0.05], [s * W, y + 0.07, 0.05], [s * w, y + 0.07, D + 0.05]].slice()[s > 0 ? 'slice' : 'reverse']() as V[], CREAM, TRIM); } p.box(0, 3.24, 0, 1.5, 0.12, D + 0.08, CREAM);
  }),
  baycap: part((p) => { p.box(0, 0, 0, 2.6, 0.12, 0.84, CREAM); p.poly([[-1.28, 0.12, 0.8], [1.28, 0.12, 0.8], [0.7, 0.62, 0.02], [-0.7, 0.62, 0.02]], '#4b5357', TRIM); for (const s of [-1, 1]) p.poly((s > 0 ? [[1.28, 0.12, 0.8], [1.28, 0.12, 0], [0.7, 0.62, 0.02]] : [[-1.28, 0.12, 0], [-1.28, 0.12, 0.8], [-0.7, 0.62, 0.02]]) as V[], '#434a4e', TRIM); }),
  // ---------------------------------------------------- walls and corners
  quoins: part((p) => { for (let k = 0; k < 7; k++) p.box((k % 2 ? 0.46 : 0.62) / 2, k * 0.4857 + 0.02, 0, k % 2 ? 0.46 : 0.62, 0.445, 0.07, CREAM); }),
  pilaster: part((p) => { p.box(0, 0, 0, 0.5, UNIT, 0.14, '#ffffff', PAINT); for (const s of [-1, 0, 1]) p.box(s * 0.14, 0.05, 0.13, 0.07, UNIT - 0.1, 0.03, '#ffffff', PAINT); }),
  capital: part((p) => { p.box(0, 0, 0, 0.58, 0.1, 0.2, CREAM); p.box(0, 0.1, 0, 0.66, 0.26, 0.24, CREAM); p.box(0, 0.36, 0, 0.8, 0.09, 0.32, CREAM); for (const s of [-1, 1]) p.drum(s * 0.3, 0.12, 0.22, 0.075, 0.2, STONE, TRIM, 7); }),
  pipe: part((p) => { p.box(0, 0, 0.03, 0.09, UNIT, 0.09, '#6d7376', IRON); p.box(0, 1.7, 0, 0.17, 0.06, 0.13, '#565c5f', IRON); }),
  dish: part((p) => { p.box(0, 1.5, 0, 0.05, 0.05, 0.2, DARK, IRON); const n = 10, at = (k: number): V => [Math.cos((k / n) * 6.2832) * 0.3, 1.66 + Math.sin((k / n) * 6.2832) * 0.28, 0.3 - Math.sin((k / n) * 6.2832) * 0.1]; for (let k = 0; k < n; k++) { p.poly([at(k), at(k + 1), [0, 1.6, 0.2]], '#e3e4e2', TRIM); p.poly([at(k + 1), at(k), [0, 1.6, 0.2]], '#b9bcbb', TRIM); } }),
  meters: part((p) => { for (let k = 0; k < 3; k++) { p.box(-0.5 + k * 0.5, 0.9, 0, 0.3, 0.42, 0.18, '#9aa1a3', [0, 0.5, 0.4, 0]); p.drum(-0.5 + k * 0.5, 1.12, 0.18, 0.09, 0.07, '#dfe6e8', TRIM, 8); p.box(-0.5 + k * 0.5, 0, 0.05, 0.05, 0.9, 0.05, '#6d7376', IRON); } p.box(0, 1.5, 0.04, 1.4, 0.05, 0.05, '#6d7376', IRON); }),
  ladder: part((p) => { for (const s of [-1, 1]) p.box(s * 0.22, 0, 0.12, 0.045, UNIT, 0.045, '#d0a53a', IRON); for (let k = 0; k < 11; k++) p.box(0, 0.12 + k * 0.309, 0.125, 0.44, 0.03, 0.03, '#d0a53a', IRON); for (const y of [0.4, 2.6]) for (const s of [-1, 1]) p.box(s * 0.22, y, 0, 0.04, 0.04, 0.13, '#d0a53a', IRON); }),
  // ---------------------------------------------------- street level
  doorway: part((p) => { for (const s of [-1, 1]) { p.box(s * 0.92, 0, 0, 0.26, 2.7, 0.22, STONE); p.box(s * 0.92, 0, 0, 0.34, 0.3, 0.27, STONE); } p.box(0, 2.7, 0, 2.3, 0.26, 0.28, STONE); p.box(0, 2.96, 0, 2.5, 0.08, 0.31, CREAM); p.box(0, 0, 0, 1.58, 0.06, 0.24, '#8f8a80'); for (const s of [-1, 1]) { p.box(s * 0.39, 0.06, 0, 0.76, 2.1, 0.1, '#ffffff', PAINT); p.box(s * 0.39, 1.1, 0.08, 0.5, 0.9, 0.05, PANE, GLASS); p.box(s * 0.39, 0.25, 0.09, 0.5, 0.6, 0.03, '#d0d0d0', PAINT); p.box(s * 0.08, 0.95, 0.1, 0.04, 0.32, 0.06, '#caa24a', [0, 0.3, 0.9, 0]); } p.box(0, 2.2, 0.02, 1.54, 0.46, 0.06, PANE, GLASS); }),
  sconce: part((p) => { p.box(0, 2.05, 0, 0.1, 0.34, 0.05, DARK, IRON); p.box(0, 2.36, 0.03, 0.05, 0.05, 0.13, DARK, IRON); p.box(0, 2.08, 0.07, 0.15, 0.26, 0.15, WARM, LAMP); p.box(0, 2.34, 0.05, 0.2, 0.04, 0.19, DARK, IRON); p.box(0, 2.04, 0.05, 0.18, 0.04, 0.18, DARK, IRON); }),
  shopfront: part((p) => { p.box(0, 0, 0, 3.3, 0.42, 0.14, '#ffffff', PAINT); p.box(0, 0.42, 0, 3.34, 0.06, 0.2, STONE); for (const s of [-1, 1]) { p.box(s * 1.62, 0, 0, 0.16, 3.2, 0.2, '#ffffff', PAINT); p.box(s * 1.62, 0, 0, 0.24, 0.5, 0.24, '#e0e0e0', PAINT); p.box(s * 1.62, 3.02, 0, 0.24, 0.2, 0.26, '#e0e0e0', PAINT); } p.box(0, 2.62, 0, 3.1, 0.07, 0.12, DARK); p.box(0, 3.2, 0, 3.4, 0.12, 0.3, CREAM); for (const x of [-1.05, 0, 1.05]) { p.box(x, 3.12, 0.1, 0.12, 0.08, 0.16, DARK, IRON); p.box(x, 3.09, 0.12, 0.09, 0.03, 0.11, WARM, LAMP); } }),
  canopy: part((p) => { p.box(0, 3.05, 0, 4.6, 0.22, 1.9, '#3c4247', IRON); p.box(0, 3.27, 0, 4.7, 0.05, 1.96, STEEL, IRON); p.box(0, 3.08, 1.89, 4.5, 0.1, 0.03, COOL, LAMP); for (const x of [-1.6, -0.55, 0.55, 1.6]) for (const z of [0.5, 1.35]) p.box(x, 3.035, z, 0.16, 0.02, 0.16, WARM, LAMP); for (const s of [-1, 1]) { p.poly([[s * 2, 3.27, 1.7], [s * 2 + 0.03, 3.27, 1.7], [s * 2 + 0.03, 4.5, 0.02], [s * 2, 4.5, 0.02]], STEEL, IRON); p.poly([[s * 2 + 0.03, 3.27, 1.7], [s * 2, 3.27, 1.7], [s * 2, 4.5, 0.02], [s * 2 + 0.03, 4.5, 0.02]], STEEL, IRON); } }),
  roller: part((p) => { p.box(0, 0, 0, 2.9, 2.75, 0.07, '#9ba2a5', [0, 0.45, 0.5, 0]); for (let k = 0; k < 15; k++) p.box(0, 0.06 + k * 0.18, 0.06, 2.86, 0.03, 0.03, '#7e8588', IRON); p.box(0, 2.75, 0, 3.1, 0.4, 0.3, '#7a8184', IRON); for (const s of [-1, 1]) { p.box(s * 1.5, 0, 0, 0.12, 2.75, 0.13, '#5f666a', IRON); p.box(s * 1.62, 0, 0.02, 0.14, 0.95, 0.2, '#e0b020'); } p.box(0, 3.25, 0, 0.3, 0.12, 0.26, DARK, IRON); p.box(0, 3.21, 0.06, 0.24, 0.04, 0.18, WARM, LAMP); }),
  // ---------------------------------------------------- light by night
  tube: part((p) => { const a = 0.045, z = 0.05, f = 0.13, side = (q: V[]) => p.poly(q, '#ffffff', TUBE); side([[-a, 0, f], [a, 0, f], [a, UNIT, f], [-a, UNIT, f]]); side([[a, 0, f], [a, 0, z], [a, UNIT, z], [a, UNIT, f]]); side([[-a, 0, z], [-a, 0, f], [-a, UNIT, f], [-a, UNIT, z]]); }),
  crown: part((p) => { p.box(0, 0, 0.03, UNIT, 0.12, 0.09, '#ffffff', TUBE); p.box(0, 0.12, 0, UNIT, 0.05, 0.2, STEEL, IRON); }),
  // ---------------------------------------------------- roofs and balconies
  dormer: part((p) => { p.box(0, 0, -1.6, 1.5, 1.25, 1.7, '#ffffff', PAINT); window(p, 0, 0.3, 0.1, 0.84, 0.76, CREAM); const y = 1.25, r: V[] = [[-0.92, y, 0.28], [0.92, y, 0.28], [0, y + 0.62, 0.28]]; p.poly(r, '#ffffff', PAINT); p.poly([r[1], [0.92, y, -1.7], [0, y + 0.62, -1.7], r[2]], '#5a5450', TRIM); p.poly([[-0.92, y, -1.7], r[0], r[2], [0, y + 0.62, -1.7]], '#5a5450', TRIM); }),
  skylight: part((p) => { p.box(0, 0, -1, 2.6, 0.35, 2, '#8d9396', TRIM, true); p.poly([[-1.2, 0.35, 0.9], [1.2, 0.35, 0.9], [1.2, 0.85, 0], [-1.2, 0.85, 0]], PANE, GLASS); p.poly([[1.2, 0.35, -0.9], [-1.2, 0.35, -0.9], [-1.2, 0.85, 0], [1.2, 0.85, 0]], PANE, GLASS); for (const s of [-1, 1]) p.poly((s > 0 ? [[1.2, 0.35, 0.9], [1.2, 0.35, -0.9], [1.2, 0.85, 0]] : [[-1.2, 0.35, -0.9], [-1.2, 0.35, 0.9], [-1.2, 0.85, 0]]) as V[], '#8d9396', TRIM); }),
  solar: part((p) => { for (const z of [-1.1, 0.5]) { p.poly([[-1.6, 0.25, z + 0.55], [1.6, 0.25, z + 0.55], [1.6, 0.85, z - 0.45], [-1.6, 0.85, z - 0.45]], '#1b2c4e', [0, 0.12, 0.5, 0]); p.poly([[1.6, 0.25, z + 0.55], [-1.6, 0.25, z + 0.55], [-1.6, 0.85, z - 0.45], [1.6, 0.85, z - 0.45]], '#3a4046', TRIM); for (const x of [-1.07, 0, 1.07]) p.box(x, 0, z - 0.42, 0.05, 0.82, 0.05, STEEL, IRON, true); } }),
  garden: part((p) => { for (const [x, z, w, d] of [[-1.3, 0, 0.7, 3], [1.3, 0, 0.7, 3]]) { p.box(x, 0, z - d / 2, w, 0.5, d, WOOD, TRIM, true); for (let k = 0; k < 5; k++) p.bush(x, 0.46, z - d / 2 + 0.35 + k * 0.58, 0.36, GREEN[k % 3]); } for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) p.box(x, 0, z, 0.1, 2.4, 0.1, WOOD, TRIM, true); for (let k = 0; k < 6; k++) p.box(0, 2.4, -1.35 + k * 0.54, 2, 0.08, 0.07, WOOD, TRIM, true); p.box(0, 2.3, -0.05, 0.03, 0.12, 0.03, DARK, IRON, true); p.box(0, 2.16, -0.1, 0.14, 0.14, 0.14, WARM, LAMP, true); }),
  vents: part((p) => { for (const [x, z, h] of [[-0.8, 0.3, 1.1], [0.1, -0.5, 0.8], [0.9, 0.4, 1.3]]) { p.drum(x, 0, z, 0.16, h, STEEL, [0, 0.4, 0.7, 0]); p.drum(x, h, z, 0.3, 0.3, '#c3c8ca', [0, 0.35, 0.8, 0], 9, 0.12); } p.box(0, 0.25, -1.3, 2.4, 0.5, 0.5, '#a7adb0', [0, 0.4, 0.6, 0], true); }),
  terrace: part((p) => { for (const s of [-1, 1]) { p.box(s * 0.7, 0.42, 0.25, 0.5, 0.06, 0.5, '#8d6c4a'); p.box(s * 0.7 + s * 0.22, 0.48, 0.25, 0.05, 0.45, 0.5, '#8d6c4a', TRIM, true); for (const q of [0.28, 0.68]) p.box(s * 0.7, 0, q, 0.44, 0.42, 0.04, '#6f5236'); } p.drum(0, 0, 0.5, 0.04, 0.66, DARK, IRON, 6); p.drum(0, 0.66, 0.5, 0.3, 0.04, CREAM, TRIM, 10); p.box(1.35, 0, 0.3, 0.32, 0.36, 0.32, '#a8623c', TRIM, true); p.bush(1.35, 0.34, 0.46, 0.34, GREEN[1]); p.box(-1.5, 2.1, 0, 0.12, 0.2, 0.1, WARM, LAMP); }),
};
/** Parts that stand on a roof. */
const ON_ROOF = new Set(['skylight', 'solar', 'garden', 'vents', 'dormer']);

export interface Placed { kind: string; building: number; x: number; y: number; z: number; rot: number; sx: number; sy: number; tint: string; seed: number; roof?: boolean }
interface Escape { side: number; u: number; w: number }
/** Where a brick building has its fire escape: side 0 faces +z and side 1 faces -z. */
export function fireEscape(b: Building): Escape | null { return b.layer === F.brick && b.h > 10 && b.w > 11 ? { side: b.front === undefined ? 1 - (Math.floor(b.seed * 10) % 2) : 1 - b.front, u: (b.seed * 37 - Math.floor(b.seed * 37) > 0.5 ? -1 : 1) * b.w * 0.22, w: 3.7 } : null; }

const DOORS = ['#7a2a2a', '#23485a', '#2f5a40', '#3a3f47', '#8a5a2c', '#5a3a66'], NEON = ['#ff3d9a', '#25e0ff', '#ffb040', '#7dff9a', '#a86aff', '#ff5a3a'], SHUTTER = ['#3f6f63', '#2f5675', '#8a4a3a', '#5a6a3c', '#6a4f7a', '#d8d2c4'];
/** Put every building together from the kit. The same city always comes out the same. */
export function assemble(city: CityData): Placed[] {
  const out: Placed[] = [], cells = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / 40) * 4096 + Math.floor(z / 40);
  city.buildings.forEach((b, i) => { for (let x = Math.floor((b.x - b.w / 2 - 3) / 40); x <= Math.floor((b.x + b.w / 2 + 3) / 40); x++) for (let z = Math.floor((b.z - b.d / 2 - 3) / 40); z <= Math.floor((b.z + b.d / 2 + 3) / 40); z++) { const k = x * 4096 + z, a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]); } });
  const taken = (i: number, x: number, y: number, z: number) => (cells.get(key(x, z)) || []).some((j) => { const b = city.buildings[j]; return j !== i && b.solid && Math.abs(x - b.x) < b.w / 2 + 0.05 && Math.abs(z - b.z) < b.d / 2 + 0.05 && y > b.y - 0.1 && y < b.y + b.h; });
  city.buildings.forEach((b, i) => {
    if (!b.solid || b.layer === F.plain || b.w < 4 || b.h < 2.6) return; const rng = new Rng(Math.floor(b.seed * 1e6) + i * 7), split = b.ground !== b.layer && b.h > 5.4 && b.y < 2, gh = split ? 4.2 : 0, floors = Math.max(1, Math.round((b.h - gh) / UNIT)), fh = (b.h - gh) / floors, y0 = b.y + gh, top = b.y + b.h, grounded = b.y < 2, esc = fireEscape(b), shop = grounded && b.ground === F.shop;
    const signs = city.signs.filter((s) => Math.abs(s.x - b.x) < b.w / 2 + 2 && Math.abs(s.z - b.z) < b.d / 2 + 2), len = (f: number) => (f < 2 ? b.w : b.d), rotOf = [0, Math.PI, Math.PI / 2, -Math.PI / 2];
    /** Hang a part on face f (0 +z, 1 -z, 2 +x, 3 -x), `u` metres along it. Refused where something else already is. */
    const hang = (kind: string, f: number, u: number, y: number, sx = 1, sy = 1, tint = b.tint, proud = 0) => {
      const m = MODULES[kind], r = rotOf[f], c = Math.cos(r), s = Math.sin(r), off = (f < 2 ? b.d : b.w) / 2 + proud - 0.01, x = b.x + (f < 2 ? 0 : (f === 2 ? 1 : -1) * off) + u * c, z = b.z + (f < 2 ? (f ? -1 : 1) * off : 0) - u * s, lo = y + m.lo[1] * sy, hi = y + m.hi[1] * sy; if (hi > top + 2.2) return false;
      for (const k of [m.lo[0] * sx, 0, m.hi[0] * sx]) for (const v of [0.12, m.hi[2] + 0.35]) for (const q of [lo + 0.1, (lo + hi) / 2, hi - 0.1]) if (taken(i, x + k * c + v * s, q, z - k * s + v * c)) return false;
      const hw = ((m.hi[0] - m.lo[0]) / 2) * sx, mid = ((m.hi[0] + m.lo[0]) / 2) * sx, cx = x + mid * c + (m.hi[2] / 2) * s, cz = z - mid * s + (m.hi[2] / 2) * c, ex = Math.abs(hw * c) + Math.abs((m.hi[2] / 2) * s), ez = Math.abs(hw * s) + Math.abs((m.hi[2] / 2) * c);
      for (const g of signs) if (hi > g.y - g.h / 2 - 0.1 && lo < g.y + g.h / 2 + 0.1 && Math.abs(cx - g.x) < ex + (g.w / 2) * Math.abs(Math.cos(g.rot)) + 0.15 && Math.abs(cz - g.z) < ez + (g.w / 2) * Math.abs(Math.sin(g.rot)) + 0.15) return false;
      if (esc && esc.side === f && hi > y0 && Math.abs((f ? -u : u) - esc.u) < esc.w / 2 + hw + 0.1) return false; out.push({ kind, building: i, x, y, z, rot: r, sx, sy, tint, seed: rng.next() }); return true;
    };
    const cols = (f: number) => Math.max(1, Math.round(len(f) / UNIT)), at = (f: number, k: number) => (k + 0.5 - cols(f) / 2) * (len(f) / cols(f)), wide = (f: number) => len(f) / cols(f) / UNIT, faces = [0, 1, 2, 3], low = Math.min(floors, 9);
    const every = (kind: string, pick: (f: number, k: number, floor: number) => boolean, tint?: string, from = split ? 0 : 1) => { for (const f of faces) for (let q = from; q < low; q++) for (let k = 0; k < cols(f); k++) if (pick(f, k, q)) hang(kind, f, at(f, k), y0 + q * fh, Math.min(1.05, wide(f)), fh / UNIT, tint); };
    const stack = (f: number, k: number, from: number, to: number, tint: string) => { const u = at(f, k), n0 = out.length; let ok = to > from; for (let q = from; q < to && ok; q++) ok = hang('bay', f, u, y0 + q * fh, 1, fh / UNIT, tint); if (!ok) { out.length = n0; return; } hang('bayfoot', f, u, y0 + from * fh - UNIT, 1, 1, tint); hang('baycap', f, u, y0 + to * fh); };
    const lamps = (f: number, u: number, gap: number) => { for (const s of [-1, 1]) hang('sconce', f, u + s * gap, b.y); }, accent = rng.pick(SHUTTER), door = rng.pick(DOORS), style = rng.next();

    // Street level: a way in, then shopfronts or a base.
    if (grounded && b.ground !== F.garage) {
      if (b.layer === F.metal) { for (const f of [0, 1]) for (let k = 1; k < cols(f) - 1; k += 3) hang('roller', f, at(f, k), b.y); hang('ladder', 2, b.d * 0.3, b.y, 1, Math.min(1, b.h / UNIT)); if (b.h > 6.9) hang('ladder', 2, b.d * 0.3, b.y + UNIT); hang('meters', 3, b.d * 0.2, b.y); }
      else if (b.h > 26) { for (const f of faces) hang('canopy', f, at(f, Math.floor(cols(f) / 2)), b.y); }
      else if (b.layer === F.siding) lamps(0, 0, 1.45);
      else for (const f of [0, 1]) { const own = city.pois.find((q) => q.type !== 'atm' && Math.abs(q.x - b.x) < b.w / 2 - 1.2 && Math.abs(q.z - (b.z + ((f ? -1 : 1) * b.d) / 2)) < 4), u = own ? (f ? -1 : 1) * (own.x - b.x) : at(f, Math.floor(cols(f) * (0.2 + style * 0.6))); if (shop) for (let k = 0; k < cols(f); k++) if (Math.abs(at(f, k) - u) > 2.6) hang('shopfront', f, at(f, k), b.y, wide(f), 1, accent); if (hang('doorway', f, u, b.y, 1, 1, door)) lamps(f, u, 1.35); if (rng.chance(0.5)) hang('meters', f + 2, b.d * 0.25, b.y); }
    }
    // Upper floors: each style has its own habits, and each building picks from them.
    switch (b.layer) {
      case F.brick: { const step = rng.int(2, 3); if (style < 0.36) { for (const f of [0, 1]) for (let k = rng.int(0, 1); k < cols(f); k += step) stack(f, k, split ? 0 : 1, Math.max(1, low - 1), shade(b.tint, 0.9)); } else if (style < 0.7) every('hood', () => true); else every('shutters', () => true, accent); every('flowers', (_f, _k, q) => q < 4 && rng.chance(0.2)); every('cooler', () => rng.chance(0.07)); if (rng.chance(0.45)) corner('quoins'); for (const f of [0, 1]) if (rng.chance(0.5)) pipe(f); break; }
      case F.stone: every('pediment', (_f, _k, q) => (style < 0.5 ? q % 2 === 0 : q < 2)); every('juliet', (_f, _k, q) => q === (split ? 0 : 1)); if (style > 0.35) corner('pilaster', shade(b.tint, 1.12)); else corner('quoins'); break;
      case F.stucco: if (style < 0.4) every('shutters', () => true, accent); else if (style < 0.7) for (const f of [0, 1]) for (let k = 0; k < cols(f); k += 2) stack(f, k, split ? 0 : 1, Math.max(1, low - 1), shade(b.tint, 1.05)); every('juliet', (_f, k) => style >= 0.7 && k % 2 === 0); every('flowers', (_f, _k, q) => q < 4 && rng.chance(0.28)); every('cooler', () => rng.chance(0.06)); break;
      case F.deco: { const c = rng.pick(NEON); for (const f of [0, 1]) for (const e of [-1, 1]) for (let q = 0; q < low; q++) hang('tube', f, e * (len(f) / 2 - 0.85), y0 + q * fh, 1, fh / UNIT, c); rim(c, 0.4, 0.44); break; }
      case F.glass: case F.darkGlass: if (b.h > 14 && style < 0.75) { const c = rng.pick(['#cfe6ff', '#ffe2b0', ...NEON.slice(0, 3)]); rim(c, 0.95, 0.26); if (style < 0.4) for (const f of faces) for (const e of [-1, 1]) for (let q = 0; q < Math.min(floors, 26); q++) hang('tube', f, e * (len(f) / 2 - 0.2), y0 + q * fh, 1, fh / UNIT, c, 0.2); } break;
      case F.ribbon: every('louvre', (f) => (style < 0.5 ? f < 2 : f > 1)); if (b.h > 26 && style > 0.4) rim(rng.pick(['#ffe2b0', '#cfe6ff']), 0.5, 0.02); break;
      case F.balcony: for (const s of [0, 1]) { const n = Math.floor(b.w / 7); for (let q = split ? 1 : 0; q < low; q++) for (let k = 0; k < n; k++) if (y0 + q * fh > 3 && rng.chance(0.55)) hang('terrace', s, (k + 0.5 - n / 2) * (b.w / n), y0 + q * fh + 0.16); } break;
      case F.siding: if (b.ground !== F.garage) every('flowers', (f, k, q) => (q > 0 || f > 1 || Math.abs(at(f, k)) > 1.4) && rng.chance(0.45), undefined, 0); break;
    }
    if (floors < 8 && floors + gh > 1 && b.layer !== F.metal && b.layer !== F.glass && b.layer !== F.darkGlass && rng.chance(0.3)) hang('dish', rng.int(0, 1), rng.range(-0.4, 0.4) * b.w, y0 + (floors - 1) * fh);
    // Roofs.
    const put = (kind: string, x: number, y: number, z: number, rot = 0, tint = b.tint) => { if (!taken(i, x, y + 0.4, z)) out.push({ kind, building: i, x, y, z, rot, sx: 1, sy: 1, tint, seed: rng.next(), roof: true }); };
    if (b.roof === 'gable') { if (b.layer === F.siding && b.ground !== F.garage && Math.min(b.w, b.d) > 7) { const along = b.w >= b.d, D = (along ? b.d : b.w) / 2, rh = Math.min(b.w, b.d) * 0.27, L = (along ? b.w : b.d) / 2, n = L > 5 ? 2 : 1; for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const u = n === 1 ? 0 : (k - 0.5) * L, v = s * D * 0.62; put('dormer', b.x + (along ? u : v), top + rh * 0.3, b.z + (along ? v : u), along ? (s > 0 ? 0 : Math.PI) : (s * Math.PI) / 2); } } }
    else if (b.w > 9 && b.d > 9 && b.h < 60) { const kinds = b.layer === F.metal ? ['vents', 'skylight', 'solar'] : b.layer === F.brick || b.layer === F.stucco ? ['garden', 'vents', 'skylight'] : ['solar', 'vents', 'garden']; const n = rng.int(1, 3); for (let k = 0; k < n; k++) { const sx = k % 2 ? -1 : 1, sz = k > 1 ? -1 : 1; put(rng.pick(kinds), b.x - sx * b.w * 0.27, top + 0.02, b.z - sz * b.d * 0.05 - sz * b.d * 0.24, rng.int(0, 1) * Math.PI); } }
    function shade(c: string, k: number) { const h = parseInt(c.slice(1), 16), f = (s: number) => Math.max(0, Math.min(255, Math.round(((h >> s) & 255) * k))); return '#' + ((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0'); }
    function corner(kind: string, tint = b.tint) { for (const f of faces) for (const e of [-1, 1]) for (let q = 0; q < low; q++) { const u = kind === 'quoins' ? e * (len(f) / 2) : e * (len(f) / 2 - 0.36); if (kind === 'quoins') hang('quoins', f, e < 0 ? u : u - 0.62, y0 + q * fh, 1, fh / UNIT, tint); else { hang(kind, f, u, y0 + q * fh, 1, fh / UNIT, tint); if (q === low - 1 && low === floors) hang('capital', f, u, top - 1.45); } } }
    function pipe(f: number) { for (let q = 0; q < low; q++) hang('pipe', f, len(f) / 2 - 0.62, y0 + q * fh, 1, fh / UNIT); }
    function rim(c: string, drop: number, proud: number) { for (const f of faces) for (let k = 0; k < cols(f); k++) hang('crown', f, at(f, k), top - drop, wide(f), 1, c, proud); }
  });
  for (const p of out) if (ON_ROOF.has(p.kind)) p.roof = true; return out;
}
