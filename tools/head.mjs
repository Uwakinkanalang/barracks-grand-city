// What tools/heads.py made of Google GNM's heads, for tools/people.mjs.
import fs from 'node:fs';
import { smin } from './sdf.mjs';
const { sqrt, abs, floor, max, min } = Math, known = new Map();
/** One head, 0 masculine and 1 feminine: a mesh with its place on the baked skin, and the edges of the lids. Points that belong to the inside of an eye or a nostril have hem 0. */
export function gnm(dir, k) {
  if (!dir) throw new Error('The heads are made in steps, see the top of tools/faces.py'); const id = dir + k; if (known.has(id)) return known.get(id);
  const J = JSON.parse(fs.readFileSync(dir + '/heads.json', 'utf8')), raw = fs.readFileSync(dir + '/heads.f32'), F = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), n = J.n, at = k * n * 7, inner = new Set(J.inner);
  // A point that lies on two places of the flat skin becomes two points.
  const ids = new Map(), from = [], uv = [], corner = J.quads.map((v, i) => { const key = v + ':' + J.uv[i * 2] + ':' + J.uv[i * 2 + 1]; if (!ids.has(key)) { ids.set(key, from.length); from.push(v); uv.push(J.uv[i * 2], J.uv[i * 2 + 1]); } return ids.get(key); });
  const take = (off, w) => { const o = new Float32Array(from.length * w); from.forEach((v, i) => { for (let c = 0; c < w; c++) o[i * w + c] = F[at + off + v * w + c]; }); return o; }, idx = new Uint32Array((corner.length / 4) * 6), pos = take(0, 3), P = (c) => pos.subarray(c * 3, c * 3 + 3), far = (a, b) => (P(a)[0] - P(b)[0]) ** 2 + (P(a)[1] - P(b)[1]) ** 2 + (P(a)[2] - P(b)[2]) ** 2;
  for (let q = 0; q < corner.length / 4; q++) { const [a, b, c, d] = corner.slice(q * 4, q * 4 + 4); idx.set(far(a, c) <= far(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d], q * 6); } // the shorter way across
  const out = { mesh: { pos, nor: take(n * 3, 3), ao: take(n * 6, 1), idx, c: new Float32Array(uv), hem: Float32Array.from(from, (v) => (inner.has(v) ? 0 : 1)) }, rims: J.rims[k] }; known.set(id, out); return out;
}
/** How far something is from the skin of a head, measured from the nearest points of it. Negative inside. */
export function closest(head) {
  const { pos, nor } = head.mesh, CELL = 0.007, cells = new Map(), key = (x, y, z) => floor(x / CELL) * 73856093 ^ floor(y / CELL) * 19349663 ^ floor(z / CELL) * 83492791; for (let v = 0; v < pos.length / 3; v++) { const k = key(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); cells.has(k) ? cells.get(k).push(v) : cells.set(k, [v]); }
  return (x, y, z) => { let w = 0, s = 0, near = 1; for (let r = 1; r <= 5 && !w; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) for (const v of cells.get(key(x + a * CELL, y + b * CELL, z + c * CELL)) || []) { const i = v * 3, dx = x - pos[i], dy = y - pos[i + 1], dz = z - pos[i + 2], d = dx * dx + dy * dy + dz * dz, f = 1 / (d + 1e-7) ** 3; near = Math.min(near, d); s += (dx * nor[i] + dy * nor[i + 1] + dz * nor[i + 2]) * f; w += f; } return w ? s / w : 0.035; };
}
/** How far something is in front of the face, measured from the skin straight behind it. For the brows. */
export function ahead(head) {
  const { pos, idx } = head.mesh, G = 0.0005, W = 140, H = 200, Y = 1.65, Z = new Float32Array(W * H).fill(-1); for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const i = idx[t + k] * 3; return [pos[i] / G, (pos[i + 1] - Y) / G, pos[i + 2]]; }), D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (abs(D) < 1e-6 || min(a[2], b[2], c[2]) < 0.02) continue;
    for (let j = max(0, floor(min(a[1], b[1], c[1]))); j <= min(H - 1, max(a[1], b[1], c[1])); j++) for (let i = max(0, floor(min(a[0], b[0], c[0]))); i <= min(W - 1, max(a[0], b[0], c[0])); i++) { const u = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / D, v = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / D; if (u < -0.001 || v < -0.001 || u + v > 1.002) continue; const z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v; if (z > Z[j * W + i]) Z[j * W + i] = z; } }
  return (x, y, z) => { const u = max(0, min(W - 1.001, abs(x) / G)), v = max(0, min(H - 1.001, (y - Y) / G)), i = floor(u), j = floor(v), s = u - i, t = v - j, k = j * W + i; return (z - ((Z[k] * (1 - s) + Z[k + 1] * s) * (1 - t) + (Z[k + W] * (1 - s) + Z[k + W + 1] * s) * t)) * 0.8; };
}
/** Both eyeballs: a ball with the clear dome of the cornea in front. */
export const FINE_EYE = (E) => (x, y, z) => { const a = abs(x) - E[0], b = y - E[1], c = z - E[2]; return smin(sqrt(a * a + b * b + c * c) - 0.0142, sqrt(a * a + (b + 0.0006) ** 2 + (c - 0.0072) ** 2) - 0.0079, 0.0012); }; // it looks a hair below straight ahead, as eyes at rest do
