import * as THREE from 'three';
import type { Sight } from './sight';

interface Patch { at: number; n: number; x: number; y: number; z: number; r: number; h: number }
/** Two stretches this close together (in corners) are drawn as one: starting another costs more than the few triangles between them. */
const BRIDGE = 450, LONG = 12;
/** A mesh that covers the whole map, such as the road paint, drawn only where the camera looks. Its triangles are put in order, tile by tile, so that what is in view is a few stretches of the list. */
export class Tiled {
  private patches: Patch[] = []; /** What to draw: where a stretch starts and how many corners it has, over and over. */ readonly runs: number[] = []; private reach = Infinity; private stale = true;
  constructor(readonly mesh: THREE.Mesh, private size = 120) {
    const g = mesh.geometry, p = g.getAttribute('position'), a = g.index!.array, n = a.length / 3, key = new Float64Array(n), order = new Uint32Array(n);
    for (let t = 0; t < n; t++) { // long pieces come first, so that small ones laid on top of them stay on top
      const [i, j, k] = [a[t * 3], a[t * 3 + 1], a[t * 3 + 2]], xs = [p.getX(i), p.getX(j), p.getX(k)], zs = [p.getZ(i), p.getZ(j), p.getZ(k)], x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), tile = (v: number) => Math.floor(v / this.size) + 512;
      order[t] = t; key[t] = (Math.max(x1 - x0, z1 - z0) > LONG ? 0 : 1048576) + tile((z0 + z1) / 2) * 1024 + tile((x0 + x1) / 2);
    }
    order.sort((s, t) => key[s] - key[t] || s - t); const b = a.slice(); let was = -1, lo = [0, 0, 0], hi = [0, 0, 0];
    const shut = () => { const q = this.patches.at(-1); if (!q) return; q.x = (lo[0] + hi[0]) / 2; q.z = (lo[2] + hi[2]) / 2; q.r = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2; q.y = lo[1]; q.h = hi[1] - lo[1] + 0.05; };
    for (let t = 0; t < n; t++) { const s = order[t]; if (key[s] !== was) { shut(); was = key[s]; this.patches.push({ at: t * 3, n: 0, x: 0, y: 0, z: 0, r: 0, h: 0 }); lo = [Infinity, Infinity, Infinity]; hi = [-Infinity, -Infinity, -Infinity]; } this.patches.at(-1)!.n += 3; for (let c = 0; c < 3; c++) { const v = (b[t * 3 + c] = a[s * 3 + c]), at = [p.getX(v), p.getY(v), p.getZ(v)]; for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], at[q]); hi[q] = Math.max(hi[q], at[q]); } } } shut();
    (a as Uint32Array).set(b as Uint32Array); g.index!.needsUpdate = true; mesh.frustumCulled = false; this.runs.push(0, a.length);
    // The first stretch is drawn the usual way; the others right after it, with everything still set up.
    mesh.onAfterRender = (r) => { const R = this.runs; if (R.length < 4) return; const gl = r.getContext(), wide = a.BYTES_PER_ELEMENT === 4; for (let i = 2; i < R.length; i += 2) { gl.drawElements(gl.TRIANGLES, R[i + 1], wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, R[i] * a.BYTES_PER_ELEMENT); r.info.update(R[i + 1], gl.TRIANGLES, 1); } };
    mesh.onBeforeShadow = () => g.setDrawRange(0, Infinity); mesh.onAfterShadow = () => this.first();
  }
  private first() { this.mesh.geometry.setDrawRange(this.runs[0] || 0, this.runs[1] || 0); }
  /** Beyond this many metres it is not worth drawing. */
  setReach(m: number) { this.reach = m; this.stale = true; }
  cull(cam: { x: number; z: number }, sight: Sight, again: boolean) {
    if (!again && !this.stale) return; this.stale = false; const R = this.runs; R.length = 0;
    for (const q of this.patches) { if (Math.hypot(q.x - cam.x, q.z - cam.z) - q.r > this.reach || !sight.sees(q.x, q.y, q.z, q.r, q.h)) continue; const e = R.length; if (e && q.at - (R[e - 2] + R[e - 1]) <= BRIDGE) R[e - 1] = q.at + q.n - R[e - 2]; else R.push(q.at, q.n); }
    this.mesh.visible = R.length > 0 || this.mesh.castShadow; this.first();
  }
}
