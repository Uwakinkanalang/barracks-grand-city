// Digital clay: signed-distance shapes, a surface-nets mesher, ambient occlusion, level-of-detail and packing.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { unsqueeze } from '../src/render/squeeze.ts';
const { sqrt, abs, max, min, floor } = Math;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Ellipsoid. */
export const el = (x, y, z, cx, cy, cz, rx, ry, rz) => { x = (x - cx) / rx; y = (y - cy) / ry; z = (z - cz) / rz; const k = sqrt(x * x + y * y + z * z), a = x / rx, b = y / ry, c = z / rz, q = sqrt(a * a + b * b + c * c); return q < 1e-9 ? -min(rx, ry, rz) : (k * (k - 1)) / q; };
/** Capsule whose radius changes from one end to the other. */
export const rc = (x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) => { const dx = bx - ax, dy = by - ay, dz = bz - az, t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)), ex = x - ax - dx * t, ey = y - ay - dy * t, ez = z - az - dz * t; return sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * t); };
/** Rounded box, half sizes. */
export const box = (x, y, z, cx, cy, cz, hx, hy, hz, r = 0) => { const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r, c = abs(z - cz) - hz + r, u = max(a, 0), v = max(b, 0), w = max(c, 0); return sqrt(u * u + v * v + w * w) + min(max(a, b, c), 0) - r; };
const H = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export const noise = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h); return mix(mix(mix(H(i, j, k), H(i + 1, j, k), u), mix(H(i, j + 1, k), H(i + 1, j + 1, k), u), v), mix(mix(H(i, j, k + 1), H(i + 1, j, k + 1), u), mix(H(i, j + 1, k + 1), H(i + 1, j + 1, k + 1), u), v), w); };

/** Mesh the zero surface of f inside a box. Vertices are pulled exactly onto the surface and get true gradient normals. */
export function mesh(f, lo, hi, cell, eps = cell * 0.3) {
  lo = lo.map((v) => v - cell * 2); hi = hi.map((v) => v + cell * 2); // a surface within a cell of the edge would otherwise be left open
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, S = new Float32Array(nx * ny * nz).fill(1e3), B = 6, at = (i, j, k) => i + nx * (j + ny * k), rad = B * cell * 0.87;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (k + B / 2) * cell), far = abs(c) > rad * 1.9 + 0.02;
    for (let c2 = k; c2 < min(k + B, nz); c2++) for (let b = j; b < min(j + B, ny); b++) for (let a = i; a < min(i + B, nx); a++) S[at(a, b, c2)] = far ? c : f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c2 * cell);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; const v = []; for (let c = 0; c < 8; c++) { const s = S[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v.push(s); if (s < 0) m |= 1 << c; } if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0; for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) { if (c & b) continue; const d = c | b; if (((m >> c) & 1) === ((m >> d) & 1)) continue; const t = v[c] / (v[c] - v[d]); x += (c & 1) + (b === 1 ? t : 0); y += ((c >> 1) & 1) + (b === 2 ? t : 0); z += (c >> 2) + (b === 4 ? t : 0); q++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / q) * cell, lo[1] + (j + y / q) * cell, lo[2] + (k + z / q) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = S[at(i, j, k)] < 0;
    if (s !== S[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== S[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== S[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const P = new Float32Array(pos), N = new Float32Array(pos.length), g = [0, 0, 0], grad = (x, y, z, e) => { g[0] = f(x + e, y, z) - f(x - e, y, z); g[1] = f(x, y + e, z) - f(x, y - e, z); g[2] = f(x, y, z + e) - f(x, y, z - e); const l = sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2) || 1; g[0] /= l; g[1] /= l; g[2] /= l; return l / (2 * e); };
  for (let i = 0; i < P.length; i += 3) {
    for (let r = 0; r < 3; r++) { const s = grad(P[i], P[i + 1], P[i + 2], eps), d = clamp(f(P[i], P[i + 1], P[i + 2]) / max(s, 0.3), -cell * 0.6, cell * 0.6); P[i] -= g[0] * d; P[i + 1] -= g[1] * d; P[i + 2] -= g[2] * d; }
    grad(P[i], P[i + 1], P[i + 2], eps); N.set(g, i);
  }
  return { pos: P, nor: N, idx: new Uint32Array(idx) };
}
/** Keep only triangles whose three corners pass the test. */
export function keep(m, test) { const idx = []; for (let i = 0; i < m.idx.length; i += 3) { let ok = true; for (let k = 0; k < 3; k++) { const v = m.idx[i + k] * 3; if (!test(m.pos[v], m.pos[v + 1], m.pos[v + 2])) { ok = false; break; } } if (ok) idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); } return compact({ ...m, idx: new Uint32Array(idx) }); }
export function compact(m) {
  const map = new Int32Array(m.pos.length / 3).fill(-1), from = [], idx = new Uint32Array(m.idx.length); m.idx.forEach((v, i) => { if (map[v] < 0) { map[v] = from.length; from.push(v); } idx[i] = map[v]; });
  const o = { idx }; for (const k of Object.keys(m)) if (k !== 'idx' && m[k]?.length !== undefined) { const w = m[k].length / (m.pos.length / 3), a = new m[k].constructor(from.length * w); from.forEach((v, i) => { for (let c = 0; c < w; c++) a[i * w + c] = m[k][v * w + c]; }); o[k] = a; } else if (k !== 'idx') o[k] = m[k];
  return o;
}
export function join(...ms) { const o = {}; let n = 0; const keys = Object.keys(ms[0]).filter((k) => k !== 'idx'); for (const k of keys) { const a = new ms[0][k].constructor(ms.reduce((s, m) => s + m[k].length, 0)); let p = 0; for (const m of ms) { a.set(m[k], p); p += m[k].length; } o[k] = a; } const idx = []; for (const m of ms) { for (const i of m.idx) idx.push(i + n); n += m.pos.length / 3; } o.idx = new Uint32Array(idx); return o; }
export function mirror(m) { const pos = m.pos.slice(), nor = m.nor.slice(), idx = m.idx.slice(); for (let i = 0; i < pos.length; i += 3) { pos[i] *= -1; nor[i] *= -1; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } return { ...m, pos, nor, idx }; }
/** Soft contact shading measured from the clay itself. */
export function occlusion(m, f, reach = 0.09, steps = 5) { const o = new Float32Array(m.pos.length / 3); for (let v = 0; v < o.length; v++) { const i = v * 3; let s = 0, w = 1, tot = 0; for (let k = 1; k <= steps; k++) { const h = (reach * k) / steps; s += w * max(0, h - f(m.pos[i] + m.nor[i] * h, m.pos[i + 1] + m.nor[i + 1] * h, m.pos[i + 2] + m.nor[i + 2] * h)) / h; tot += w; w *= 0.8; } o[v] = clamp(1 - (s / tot) * 1.05); } return o; }
/** Reduce triangles while protecting shape and shading. */
export async function simplify(m, tris, error = 0.01, lockBorder = true, shading = 0.35) {
  await MeshoptSimplifier.ready; const target = min(m.idx.length, floor(tris) * 3); if (m.idx.length <= target) return m;
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nor, 3, [shading, shading, shading], null, target, error, lockBorder ? ['LockBorder'] : []); return compact({ ...m, idx: new Uint32Array(idx) });
}
/** Write named chunks into one file: header length, JSON header, then 4-byte aligned data. */
export function pack(entries, extra = {}) {
  const head = { ...extra, items: {} }, bufs = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), p = off; bufs.push(b); off += b.length; const pad = (4 - (off % 4)) % 4; if (pad) { bufs.push(Buffer.alloc(pad)); off += pad; } return p; };
  for (const [name, lods] of Object.entries(entries)) head.items[name] = lods.map((l) => { const o = { n: l.count, i: l.idx.length }; const small = l.count < 65536; o.w = small ? 2 : 4; o.idx = put(small ? new Uint16Array(l.idx) : new Uint32Array(l.idx)); for (const [k, a] of Object.entries(l.attrs)) o[k] = put(a); return o; });
  let json = Buffer.from(JSON.stringify(head)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(json.length); return Buffer.concat([len, json, ...bufs]);
}

/** Write to a side file, flush it to disk, then swap it in, so a crash can never leave a half-written model file. */
export function save(url, data) { const path = fileURLToPath(url), side = path + '.new', h = fs.openSync(side, 'w'); try { fs.writeSync(h, data, 0, data.length); fs.fsyncSync(h); } finally { fs.closeSync(h); } for (let go = 0; ; go++) try { return fs.renameSync(side, path); } catch (e) { if (go > 40 || e.code !== 'EPERM' && e.code !== 'EBUSY') throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } /* a running game may be reading it: wait a moment */ }

/** Renumber the corners in the order the triangles use them, which squeezes better and draws faster. */
export async function tidy(l) { await MeshoptEncoder.ready; const idx = new Uint32Array(l.idx), [map, count] = MeshoptEncoder.reorderMesh(idx, true, true), attrs = {}; for (const [k, a] of Object.entries(l.attrs)) { const w = a.length / l.count, o = new a.constructor(count * w); for (let v = 0; v < l.count; v++) if (map[v] < count) for (let c = 0; c < w; c++) o[map[v] * w + c] = a[v * w + c]; attrs[k] = o; } return { count, idx, attrs }; }
/** Shrink a packed file for the trip over the internet, without losing a single bit. `unsqueeze` in the game opens it again. */
export async function squeeze(plain) {
  await MeshoptEncoder.ready; const n = plain.readUInt32LE(0), head = JSON.parse(plain.toString('utf8', 4, 4 + n)), body = plain.subarray(4 + n), all = []; for (const lods of Object.values(head.items)) for (const l of lods) for (const [k, to] of Object.entries(l)) if (!['n', 'i', 'w'].includes(k)) all.push({ l, k, to }); all.sort((a, b) => a.to - b.to);
  const streams = [], data = []; all.forEach(({ l, k, to }, q) => { const end = all[q + 1]?.to ?? body.length, tri = k === 'idx', count = tri ? l.i : l.n, stride = tri ? l.w : Math.floor((end - to) / count) & ~3, kind = tri ? 'TRIANGLES' : 'ATTRIBUTES', out = Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(body.subarray(to, to + count * stride)), count, stride, kind)); streams.push({ to, count, stride, kind, size: out.length }); data.push(out); });
  const json = Buffer.from(JSON.stringify({ head, size: body.length, streams })), lead = Buffer.alloc(8); lead.write('GCZ1', 0, 'latin1'); lead.writeUInt32LE(json.length, 4); return Buffer.concat([lead, json, ...data]);
}
/** Read a file back into its chunks. */
export async function unpack(url) { const b = fs.readFileSync(url), { head, body } = await unsqueeze(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), out = {}, kind = (name) => (name.startsWith('gun-') ? { p: Float32Array, q: Int8Array } : { p: Int16Array, q: Int8Array, m: Int8Array, s: Uint8Array, t: Int8Array, c: Int16Array }); for (const [name, lods] of Object.entries(head.items)) out[name] = lods.map((l) => ({ count: l.n, idx: new Uint32Array(l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i)), attrs: Object.fromEntries(Object.entries(kind(name)).filter(([k]) => l[k] !== undefined).map(([k, T]) => [k, new T(body, l[k], l.n * (k === 'c' ? 2 : 4))])) })); return out; }
