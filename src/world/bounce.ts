import * as THREE from 'three';
import { BLOCK_HALF, F, NX, NZ, blockX, blockZ, type CityData } from './citymap';

/** The square of the city the bake covers, and how many samples it has along each side. */
export const GI = { x: 0, z: 0, size: 1020, n: 340 };
const WALL: Record<number, number> = { [F.glass]: 0.3, [F.darkGlass]: 0.18, [F.ribbon]: 0.62, [F.brick]: 0.78, [F.stucco]: 0.9, [F.deco]: 0.9, [F.stone]: 0.82, [F.metal]: 0.6, [F.siding]: 0.88, [F.shop]: 0.5, [F.balcony]: 0.85, [F.garage]: 0.7, [F.plain]: 0.8 };
const GROUND = { asphalt: [0.085, 0.087, 0.092], walk: [0.36, 0.35, 0.33], tile: [0.42, 0.39, 0.34], yard: [0.26, 0.25, 0.23], grass: [0.07, 0.15, 0.04], sand: [0.6, 0.49, 0.33], pool: [0.1, 0.34, 0.4], wood: [0.3, 0.2, 0.12], sea: [0.02, 0.07, 0.09] };

/**
 * First bounce of the light around the city. For every spot on the ground this stores what can be seen from there in each of the four
 * directions: how much of the view is wall rather than sky, and what colour that wall is. A fifth layer holds the colour of the ground and the
 * height of the houses around. The sun is left out, so while playing the shader only has to ask which walls the sun is shining on right now.
 */
export function bakeBounce(city: CityData): Uint8Array {
  const { n, size } = GI, step = size / n, out = new Uint8Array(n * n * 4 * 5), top = new Float32Array(n * n), who = new Int16Array(n * n).fill(-1), X = (x: number) => ((x - GI.x) / size + 0.5) * n, Z = (z: number) => ((z - GI.z) / size + 0.5) * n, col = city.buildings.map((b) => { const c = new THREE.Color(b.tint).multiplyScalar(WALL[b.layer] ?? 0.7); return [c.r, c.g, c.b]; });
  const fill = (x: number, z: number, w: number, d: number, f: (i: number) => void) => { for (let j = Math.max(0, Math.round(Z(z - d / 2))); j < Math.min(n, Math.round(Z(z + d / 2))); j++) for (let i = Math.max(0, Math.round(X(x - w / 2))); i < Math.min(n, Math.round(X(x + w / 2))); i++) f(j * n + i); };
  city.buildings.forEach((b, k) => { if (b.solid && b.w > 3 && b.d > 3) fill(b.x, b.z, b.w, b.d, (i) => { if (b.y + b.h > top[i]) { top[i] = b.y + b.h; who[i] = k; } }); });
  // Ground colours, softened so that a lawn still tints the wall next to it.
  let ground = new Float32Array(n * n * 3); const paint = (c: number[]) => (i: number) => ground.set(c, i * 3); fill(0, 0, size, size, paint(GROUND.grass)); fill(0, 20, 900, 640, paint(GROUND.asphalt)); for (let r = 0; r < NZ; r++) for (let c = 0; c < NX; c++) fill(blockX(c), blockZ(r), BLOCK_HALF * 2, BLOCK_HALF * 2, paint(GROUND.walk)); for (const g of city.ground) if (g.type !== 'walk') fill(g.x, g.z, g.w, g.d, paint(GROUND[g.type])); fill(0, 366, size, 44, paint(GROUND.sand)); fill(0, 460, size, 144, paint(GROUND.sea));
  for (let pass = 0; pass < 2; pass++) for (const s of [1, n]) { const q = new Float32Array(ground.length); for (let i = 0; i < n * n; i++) { const a = Math.max(0, i - s), b = Math.min(n * n - 1, i + s); for (let k = 0; k < 3; k++) q[i * 3 + k] = ground[a * 3 + k] * 0.27 + ground[i * 3 + k] * 0.46 + ground[b * 3 + k] * 0.27; } ground = q; }
  const enc = (v: number) => Math.min(255, Math.round(Math.sqrt(Math.max(0, v)) * 255)), FAN = [-0.98, -0.5, 0, 0.5, 0.98].map((a) => ({ c: Math.cos(a), s: Math.sin(a), w: Math.cos(a) })), all = FAN.reduce((s, f) => s + f.w, 0), DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]], far = Math.floor(48 / step), seen = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = j * n + i, G = (4 * n * n + at) * 4; for (let k = 0; k < 3; k++) out[G + k] = enc(ground[at * 3 + k]); if (who[at] >= 0) continue; seen[at] = 1; let tall = 0, hits = 0;
    for (let d = 0; d < 4; d++) { let r = 0, g = 0, b = 0, cover = 0; const [dx, dz] = DIRS[d]; for (const f of FAN) { const sx = dx * f.c - dz * f.s, sz = dz * f.c + dx * f.s; for (let k = 1; k <= far; k++) { const u = Math.round(i + sx * k), v = Math.round(j + sz * k); if (u < 0 || v < 0 || u >= n || v >= n) break; const o = who[v * n + u]; if (o < 0) continue; const h = top[v * n + u], t = Math.max(1.2, (k - 0.5) * step), e = (h / Math.hypot(h, t)) * f.w, c = col[o]; r += c[0] * e; g += c[1] * e; b += c[2] * e; cover += e; tall += h * f.w; hits += f.w; break; } } const o = (d * n * n + at) * 4; out[o] = enc(r / all); out[o + 1] = enc(g / all); out[o + 2] = enc(b / all); out[o + 3] = Math.min(255, Math.round((cover / all) * 255)); }
    out[G + 3] = hits ? Math.min(255, Math.round((tall / hits / 96) * 255)) : 0;
  }
  // Walls are sampled right at the edge of a building, so carry the values from outside a little way in.
  for (let pass = 0; pass < 3; pass++) { const add: number[] = []; for (let i = n; i < n * n - n; i++) { if (seen[i]) continue; const l = [i - 1, i + 1, i - n, i + n].filter((q) => seen[q] === 1); if (!l.length) continue; add.push(i); for (let d = 0; d < 5; d++) for (let k = 0; k < 4; k++) out[(d * n * n + i) * 4 + k] = Math.round(l.reduce((s, q) => s + out[(d * n * n + q) * 4 + k], 0) / l.length); } for (const i of add) seen[i] = 1; }
  return out;
}
export function bounceTexture(city: CityData): THREE.DataArrayTexture { const t = new THREE.DataArrayTexture(bakeBounce(city) as Uint8Array<ArrayBuffer>, GI.n, GI.n, 5); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; }
