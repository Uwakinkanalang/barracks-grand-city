// Tailoring: cuts an open garment out of clay, drapes it over the body as real cloth, then gives it hems with thickness.
import { clamp, compact, keep, mesh, smooth } from './sdf.mjs';
const { sqrt, abs, max, min, floor } = Math;

/** Sample a shape on a grid once, so that thousands of cloth points can ask how far away it is. */
export function field(f, lo, hi, cell) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 2), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz); let p = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[p++] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const out = new Float64Array(4);
  /** Distance, then the direction away from the shape. */
  return (x, y, z) => {
    const u = clamp((x - lo[0]) / cell, 0, nx - 1.001), v = clamp((y - lo[1]) / cell, 0, ny - 1.001), w = clamp((z - lo[2]) / cell, 0, nz - 1.001), i = floor(u), j = floor(v), k = floor(w), a = u - i, b = v - j, c = w - k, o = i + nx * (j + ny * k), e = nx, g = nx * ny;
    const d0 = D[o], d1 = D[o + 1], d2 = D[o + e], d3 = D[o + e + 1], d4 = D[o + g], d5 = D[o + g + 1], d6 = D[o + g + e], d7 = D[o + g + e + 1];
    const x00 = d0 + (d1 - d0) * a, x10 = d2 + (d3 - d2) * a, x01 = d4 + (d5 - d4) * a, x11 = d6 + (d7 - d6) * a, y0 = x00 + (x10 - x00) * b, y1 = x01 + (x11 - x01) * b;
    out[0] = y0 + (y1 - y0) * c; let gx = ((d1 - d0) * (1 - b) + (d3 - d2) * b) * (1 - c) + ((d5 - d4) * (1 - b) + (d7 - d6) * b) * c, gy = (x10 - x00) * (1 - c) + (x11 - x01) * c, gz = y1 - y0; const l = sqrt(gx * gx + gy * gy + gz * gz) || 1; out[1] = gx / l; out[2] = gy / l; out[3] = gz / l; return out;
  };
}
const key = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
/** Every edge once, with the corners facing it across each triangle, and which edges are open. */
export function edges(idx) {
  const m = new Map(); for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = idx[i + k], b = idx[i + ((k + 1) % 3)], c = idx[i + ((k + 2) % 3)], q = key(a, b), e = m.get(q); if (e) e.d = c; else m.set(q, { a, b, c, d: -1 }); }
  return [...m.values()];
}
export function normals(m) {
  const { pos: P, idx: I } = m, N = new Float32Array(P.length); for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const v of [a, b, c]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; } }
  for (let i = 0; i < N.length; i += 3) { const l = sqrt(N[i] ** 2 + N[i + 1] ** 2 + N[i + 2] ** 2) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N;
}
/** The largest connected piece; stray crumbs left by cutting are dropped. */
function whole(m) { const n = m.pos.length / 3, up = new Int32Array(n).map((_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < m.idx.length; i += 3) { up[find(m.idx[i])] = find(m.idx[i + 1]); up[find(m.idx[i + 1])] = find(m.idx[i + 2]); } const c = new Map(); for (const v of m.idx) c.set(find(v), (c.get(find(v)) || 0) + 1); let best = -1, top = 0; for (const [k, v] of c) if (v > top) { top = v; best = k; } const idx = []; for (let i = 0; i < m.idx.length; i += 3) if (find(m.idx[i]) === best) idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); return compact({ ...m, idx: new Uint32Array(idx) }); }
/** Open edges as rings of points, in the order the cloth runs. */
export function rims(idx) { const next = new Map(), seen = new Set(); for (const e of edges(idx)) if (e.d < 0) next.set(e.a, e.b); const out = []; for (const s of next.keys()) { if (seen.has(s)) continue; const r = []; let v = s; while (v !== undefined && !seen.has(v)) { seen.add(v); r.push(v); v = next.get(v); } if (r.length > 5) out.push(r); } return out; }

/** Cut the open garment out of its uncut shape, with clean edges exactly on the hem line. */
export function cutout(o, cell) {
  let m = whole(keep(mesh(o.f, o.lo, o.hi, cell), (x, y, z) => o.cut(x, y, z) < cell * 0.3)); const e0 = 0.002;
  // Triangles that hang on by one side make a ragged edge: trim them.
  for (let r = 0; r < 6; r++) { const open = new Set(); for (const e of edges(m.idx)) if (e.d < 0) open.add(key(e.a, e.b)); const idx = []; for (let i = 0; i < m.idx.length; i += 3) { const [p, q, t] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]]; if (open.has(key(p, q)) + open.has(key(q, t)) + open.has(key(t, p)) < 2) idx.push(p, q, t); } if (idx.length === m.idx.length) break; m = whole({ ...m, idx: new Uint32Array(idx) }); }
  const P = m.pos;
  for (let r = 0; r < 8; r++) for (const ring of rims(m.idx)) { for (const v of ring) { const i = v * 3, [x, y, z] = [P[i], P[i + 1], P[i + 2]], c = o.cut(x, y, z), gx = (o.cut(x + e0, y, z) - c) / e0, gy = (o.cut(x, y + e0, z) - c) / e0, gz = (o.cut(x, y, z + e0) - c) / e0, q = gx * gx + gy * gy + gz * gz || 1; P[i] -= (gx * c) / q; P[i + 1] -= (gy * c) / q; P[i + 2] -= (gz * c) / q; const d = o.f(P[i], P[i + 1], P[i + 2]), nx = (o.f(P[i] + e0, P[i + 1], P[i + 2]) - d) / e0, ny = (o.f(P[i], P[i + 1] + e0, P[i + 2]) - d) / e0, nz = (o.f(P[i], P[i + 1], P[i + 2] + e0) - d) / e0; P[i] -= nx * d; P[i + 1] -= ny * d; P[i + 2] -= nz * d; } const old = ring.map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), L = ring.length; if (r < 7) ring.forEach((v, k) => { const a = old[(k + L - 1) % L], b = old[(k + 1) % L]; for (let c = 0; c < 3; c++) P[v * 3 + c] = old[k][c] * 0.4 + (a[c] + b[c]) * 0.3; }); }
  const n = P.length / 3, E = edges(m.idx), near = Array.from({ length: n }, () => []); for (const e of E) { near[e.a].push(e.b); near[e.b].push(e.a); }
  // Even out the cloth next to the edge, which the trimming squeezed.
  const rim = new Set(rims(m.idx).flat()); for (let r = 0; r < 5; r++) { const old = P.slice(); for (let v = 0; v < n; v++) { if (rim.has(v) || !near[v].some((w) => rim.has(w) || near[w].some((q) => rim.has(q)))) continue; for (let c = 0; c < 3; c++) { let q = 0; for (const w of near[v]) q += old[w * 3 + c]; P[v * 3 + c] += (q / near[v].length - old[v * 3 + c]) * 0.5; } } }
  // How far each point is from a hem, along the cloth.
  const hem = new Float32Array(n).fill(1), Q = [...rim]; for (const v of Q) hem[v] = 0; for (let h = 0; h < Q.length; h++) { const v = Q[h]; if (hem[v] > 0.07) continue; for (const w of near[v]) { const d = hem[v] + sqrt((P[v * 3] - P[w * 3]) ** 2 + (P[v * 3 + 1] - P[w * 3 + 1]) ** 2 + (P[v * 3 + 2] - P[w * 3 + 2]) ** 2) * 0.94; if (d < hem[w] - 1e-5) { hem[w] = d; Q.push(w); } } }
  return { ...m, E, near, hem, n };
}
/** Let the cloth fall. `from` is a rougher version that has already settled: the finer one starts in the same folds. */
function settle(m, o, steps, from) {
  const { pos: P, E, hem, n } = m, free = new Float32Array(n), home = P.slice(); for (let v = 0; v < n; v++) free[v] = 1 - clamp(o.pin(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], hem[v]));
  if (from) { const c = from.reach, cells = new Map(), id = (x, y, z) => floor(x / c) * 73856093 ^ floor(y / c) * 19349663 ^ floor(z / c) * 83492791; for (let v = 0; v < from.n; v++) { const k = id(from.home[v * 3], from.home[v * 3 + 1], from.home[v * 3 + 2]); (cells.get(k) || cells.set(k, []).get(k)).push(v); }
    for (let v = 0; v < n; v++) { const i = v * 3, x = P[i], y = P[i + 1], z = P[i + 2]; let W = 0, a = 0, b = 0, e = 0; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) for (const w of cells.get(id(x + p * c, y + q * c, z + r * c)) || []) { const j = w * 3, d = sqrt((from.home[j] - x) ** 2 + (from.home[j + 1] - y) ** 2 + (from.home[j + 2] - z) ** 2) / c; if (d >= 1) continue; const k = (1 - d * d) ** 3; W += k; a += k * (from.pos[j] - from.home[j]); b += k * (from.pos[j + 1] - from.home[j + 1]); e += k * (from.pos[j + 2] - from.home[j + 2]); } if (W) { P[i] += a / W; P[i + 1] += b / W; P[i + 2] += e / W; } } }
  const L = []; const link = (a, b, k) => { const i = a * 3, j = b * 3, dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], l = sqrt(dx * dx + dy * dy + dz * dz); if (from) return L.push([a, b, l * 1.004, k]); const x = (P[i] + P[j]) / 2, y = (P[i + 1] + P[j + 1]) / 2, z = (P[i + 2] + P[j + 2]) / 2, [ax, ay] = o.along(x, y, z), t = (dx * ax + dy * ay) ** 2 / (l * l || 1), sewn = max(hem[a], hem[b]) < 0.022, [round, long] = sewn ? [0.985, 1] : o.slack(x, y, z); /* stitching keeps a hem flat */ L.push([a, b, l * sqrt(round * round * (1 - t) + long * long * t), k]); };
  for (const e of E) { link(e.a, e.b, 1); if (e.d >= 0) link(e.c, e.d, o.stiff ?? 0.14); }
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = L.length - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } // no direction is favoured
  const A = new Uint32Array(L.length), B = new Uint32Array(L.length), R = new Float32Array(L.length), K = new Float32Array(L.length); L.forEach((l, i) => { A[i] = l[0]; B[i] = l[1]; R[i] = l[2]; K[i] = l[3]; });
  const V = new Float32Array(n * 3), O = new Float32Array(n * 3), G = (o.weight ?? 3) / 3600, gap = o.gap ?? 0.004, roam = o.roam ?? 0.024, rounds = o.rounds ?? 14;
  if (!from) for (let v = 0; v < n * 3; v++) P[v] += (rnd() - 0.5) * 0.003 * free[floor(v / 3)];
  for (let t = 0; t < steps; t++) {
    O.set(P); const grow = from ? 1 : smooth(0, 0.45, t / steps), damp = t > steps * 0.8 ? 0.8 : 0.965; // cloth is let out little by little, so folds form instead of tangles
    for (let v = 0; v < n; v++) { if (!free[v]) continue; const i = v * 3, [gx, gy] = o.along(P[i], P[i + 1], P[i + 2]); P[i] += V[i] * damp + gx * G * free[v]; P[i + 1] += V[i + 1] * damp + gy * G * free[v]; P[i + 2] += V[i + 2] * damp; }
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < A.length; i++) { const a = A[i] * 3, b = B[i] * 3, wa = free[A[i]], wb = free[B[i]], w = wa + wb; if (!w) continue; const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, q = ((l - R[i] * (0.94 + 0.06 * grow)) / l / w) * K[i]; P[a] += dx * q * wa; P[a + 1] += dy * q * wa; P[a + 2] += dz * q * wa; P[b] -= dx * q * wb; P[b + 1] -= dy * q * wb; P[b + 2] -= dz * q * wb; }
      if (r % 3 === 2 || r === rounds - 1) for (let v = 0; v < n; v++) { const i = v * 3, d = o.body(P[i], P[i + 1], P[i + 2]), c = gap - d[0]; if (c > 0) { P[i] += d[1] * c; P[i + 1] += d[2] * c; P[i + 2] += d[3] * c; for (let k = 0; k < 3; k++) P[i + k] += (O[i + k] - P[i + k]) * 0.1; } if (free[v] < 1) { const h = 1 - free[v]; for (let k = 0; k < 3; k++) P[i + k] += (home[i + k] - P[i + k]) * h; }
        // Threads hardly stretch: no point strays further from the pattern than a fold is deep.
        const x = P[i] - home[i], y = P[i + 1] - home[i + 1], z = P[i + 2] - home[i + 2], l = sqrt(x * x + y * y + z * z), far = roam * (hem[v] < 0.03 ? 0.5 + hem[v] * 16 : 1); if (l > far) { const q = far / l; P[i] = home[i] + x * q; P[i + 1] = home[i + 1] + y * q; P[i + 2] = home[i + 2] + z * q; } }
    }
    for (let i = 0; i < P.length; i++) V[i] = clamp(P[i] - O[i], -0.012, 0.012);
  }
  m.home = home; return m;
}
/**
 * Cut and drape a garment. `f` is the uncut shape and `cut` is negative where cloth is kept and zero along the hems.
 * `slack(x,y,z)` gives how much longer the cloth is than the shape: [around, along]. `pin(x,y,z)` is 1 where it is held fast.
 */
export function drape(o) {
  const big = o.fold ?? 0.0155, rough = settle(cutout(o, big), o, o.steps ?? 150); rough.reach = big * 1.7; const m = settle(cutout(o, o.cell), o, 22, rough), { pos: P, near, hem, n } = m;
  for (let r = 0; r < (o.iron ?? 3); r++) for (const k of [0.5, -0.52]) { const old = P.slice(); for (let v = 0; v < n; v++) { if (hem[v] === 0) continue; const i = v * 3; let x = 0, y = 0, z = 0; for (const w of near[v]) { x += old[w * 3]; y += old[w * 3 + 1]; z += old[w * 3 + 2]; } const c = near[v].length; P[i] += (x / c - old[i]) * k; P[i + 1] += (y / c - old[i + 1]) * k; P[i + 2] += (z / c - old[i + 2]) * k; } }
  for (const ring of rims(m.idx)) for (let r = 0; r < 3; r++) { const old = ring.map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), L = ring.length; ring.forEach((v, k) => { for (let c = 0; c < 3; c++) P[v * 3 + c] = old[k][c] * 0.4 + (old[(k + L - 1) % L][c] + old[(k + 1) % L][c]) * 0.3; }); }
  return finish(m, o);
}
/** Raise the hems of a settled garment, shade its folds, and give it an edge with thickness. */
export function finish(m, o) {
  const { pos: P, near, hem, n } = m; m.nor = normals(m);
  if (o.raise) { const H = m.home; for (let v = 0; v < n; v++) { const i = v * 3, h = o.raise(H[i], H[i + 1], H[i + 2], hem[v]); P[i] += m.nor[i] * h; P[i + 1] += m.nor[i + 1] * h; P[i + 2] += m.nor[i + 2] * h; } m.nor = normals(m); }
  // Folds are darker inside: how far each point lies below its surroundings, near and a little further off.
  let H = new Float32Array(n); for (let v = 0; v < n; v++) { const i = v * 3; let x = 0, y = 0, z = 0; for (const w of near[v]) { x += P[w * 3]; y += P[w * 3 + 1]; z += P[w * 3 + 2]; } const c = near[v].length || 1; H[v] = hem[v] < 0.004 ? 0 : (x / c - P[i]) * m.nor[i] + (y / c - P[i + 1]) * m.nor[i + 1] + (z / c - P[i + 2]) * m.nor[i + 2]; }
  const blur = (a, k) => { for (let r = 0; r < k; r++) { const b = a.slice(); for (let v = 0; v < n; v++) { let q = b[v]; for (const w of near[v]) q += b[w]; a[v] = q / (near[v].length + 1); } } return a; }; const fine = blur(H.slice(), 2), broad = blur(H, 9), s2 = o.cell * o.cell; m.fold = new Float32Array(n); for (let v = 0; v < n; v++) m.fold[v] = clamp(1 - max(0, fine[v] / s2) * 0.010 - max(0, broad[v] / s2) * 0.030, 0.35, 1);
  return hemmed(m, o.thick ?? 0.0035);
}
/** Turn every open edge under, so cloth has a thickness and nobody can look through a sleeve at nothing. */
function hemmed(m, thick) {
  const { pos: P, nor: N } = m, n = P.length / 3, pos = [], nor = [], fold = [], hem = [], idx = [...m.idx], opp = new Map(); for (const e of edges(m.idx)) if (e.d < 0) { const q = opp.get(e.a) || []; q.push(e); opp.set(e.a, q); }
  for (const ring of rims(m.idx)) { const L = ring.length, base = n + pos.length / 3, S = 3; ring.forEach((v, k) => { const i = v * 3, a = ring[(k + L - S) % L] * 3, b = ring[(k + S) % L] * 3, tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2]; let ox = ty * N[i + 2] - tz * N[i + 1], oy = tz * N[i] - tx * N[i + 2], oz = tx * N[i + 1] - ty * N[i]; const l = sqrt(ox * ox + oy * oy + oz * oz) || 1; ox /= l; oy /= l; oz /= l; // out of the garment, past the hem
      const put = (out, under, nx, ny, nz, f, h) => { pos.push(P[i] + ox * out - N[i] * under, P[i + 1] + oy * out - N[i + 1] * under, P[i + 2] + oz * out - N[i + 2] * under); const q = sqrt(nx * nx + ny * ny + nz * nz) || 1; nor.push(nx / q, ny / q, nz / q); fold.push(f); hem.push(h); };
      put(thick * 0.45, thick * 0.4, ox * 1.4 + N[i] * 0.4, oy * 1.4 + N[i + 1] * 0.4, oz * 1.4 + N[i + 2] * 0.4, 0.8, 0); put(0, thick, ox - N[i], oy - N[i + 1], oz - N[i + 2], 0.45, 0); put(-0.012, thick * 1.1, -N[i], -N[i + 1], -N[i + 2], 0.1, 0.012); });
    for (let k = 0; k < L; k++) { const q = (k + 1) % L, rows = [(j) => ring[j], (j) => base + j * 3, (j) => base + j * 3 + 1, (j) => base + j * 3 + 2]; for (let r = 0; r < 3; r++) { const a = rows[r](k), b = rows[r](q), c = rows[r + 1](k), d = rows[r + 1](q); idx.push(b, a, c, b, c, d); } } }
  const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }; return { pos: cat(P, pos), nor: cat(N, nor), fold: cat(m.fold, fold), hem: cat(m.hem, hem), idx: new Uint32Array(idx) };
}
