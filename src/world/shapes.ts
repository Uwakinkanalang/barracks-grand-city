import { MeshBuilder } from '../render/shared';
import type { Mould } from './mould';

export type V = [number, number, number];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
/** A quad facing `n`, whichever way round its corners are given. */
export function face(m: MeshBuilder, a: V, b: V, c: V, d: V, n: V, color: string) { const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], k = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; if (k >= 0) m.quad(a, b, c, d, n, UV, color); else m.quad(d, c, b, a, n, UV, color); }
export interface Tile { solid: MeshBuilder; lit: MeshBuilder }
/** Static shapes are gathered in tiles, so the ones outside the picture are skipped. `lit` holds windows and lamps that glow after dark. */
export class Tiles { /** What is solid of all this. */ mould?: Mould; constructor(private size = 150) {} private map = new Map<string, Tile>(); at(x: number, z: number) { const k = Math.floor(x / this.size) + ',' + Math.floor(z / this.size); let t = this.map.get(k); if (!t) { this.map.set(k, (t = { solid: new MeshBuilder(), lit: new MeshBuilder() })); t.solid.mould = t.lit.mould = this.mould; } return t; } list() { return [...this.map.values()]; } }
