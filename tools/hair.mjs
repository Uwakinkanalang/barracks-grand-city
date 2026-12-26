// Hairdressing: grows locks out of the scalp one by one. Each lock is a thin, slightly curved ribbon that tapers to a point.
import { clamp, mix, noise, smooth } from './sdf.mjs';
const { sqrt, abs, max, min, sin, cos, atan2, exp, PI } = Math;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const E = 0.0008, grad = (f, p) => unit([f(p[0] + E, p[1], p[2]) - f(p[0] - E, p[1], p[2]), f(p[0], p[1] + E, p[2]) - f(p[0], p[1] - E, p[2]), f(p[0], p[1], p[2] + E) - f(p[0], p[1], p[2] - E)]);
export const chance = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Points spread evenly over the scalp, inside the hairline. */
export function scalp(skull, hairline, n, rnd, where = () => true) {
  const out = [], C = [0, 1.71, -0.012], N = n * 2.6; for (let i = 0; i < N && out.length < n * 3; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = sqrt(1 - y * y), a = i * 2.399963 + rnd() * 0.25, d = [cos(a) * r, y, sin(a) * r]; let t = 0.05; for (let k = 0; k < 12; k++) { const s = skull(C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t); t -= s * 0.9; } const p = [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t]; const c = p[1] - hairline(p[0], p[2]); if (c > -0.001 && where(p, c)) out.push({ p, n: grad(skull, p), c }); }
  return out;
}
/**
 * Grow one lock. `o.dir` steers it, `o.len` is its length, `o.wide` its width. It never enters `o.solid`.
 * Returns the points of a ribbon: position, normal, the way the hair runs, across (-1 to 1) and along (0 to 1).
 */
export function lock(root, o, out, segs, across) {
  const L = o.len, h = L / segs, pts = []; let p = [root.p[0] - root.n[0] * 0.001, root.p[1] - root.n[1] * 0.001, root.p[2] - root.n[2] * 0.001], d = unit(o.dir(root.p, 0, root)), sub = max(1, Math.ceil(h / 0.007));
  pts.push([p, d, root.n]);
  for (let k = 1; k <= segs; k++) { for (let q = 0; q < sub; q++) { const t = (k - 1 + (q + 1) / sub) / segs, w = o.dir(p, t, root), s = o.bend ?? 0.45; d = unit([d[0] + (w[0] - d[0]) * s, d[1] + (w[1] - d[1]) * s, d[2] + (w[2] - d[2]) * s]); p = [p[0] + (d[0] * h) / sub, p[1] + (d[1] * h) / sub, p[2] + (d[2] * h) / sub]; const lift = o.lift(t, root), s0 = o.solid(p[0], p[1], p[2]) - lift; if (s0 < 0) { const g = grad(o.solid, p); p = [p[0] - g[0] * s0, p[1] - g[1] * s0, p[2] - g[2] * s0]; const i = dot(d, g); if (i < 0) d = unit([d[0] - g[0] * i, d[1] - g[1] * i, d[2] - g[2] * i]); } else if (o.cling) { const g = grad(o.solid, p), c = s0 * o.cling(p); p = [p[0] - g[0] * c, p[1] - g[1] * c, p[2] - g[2] * c]; } } pts.push([p, d, grad(o.solid, p)]); }
  const base = out.pos.length / 3, twist = o.twist || 0; pts.forEach(([q, , n], k) => {
    const t = k / segs, a = pts[max(0, k - 1)][0], b = pts[min(segs, k + 1)][0], T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), up = o.face ? o.face(q, n) : n; let S = unit(cross(T, up)); const N0 = unit(cross(S, T)), tw = twist * (0.3 + t), c = cos(tw), s = sin(tw); S = [S[0] * c + N0[0] * s, S[1] * c + N0[1] * s, S[2] * c + N0[2] * s]; const N = unit(cross(S, T)), w = o.wide * 0.5 * (o.shape ? o.shape(t) : min(1, 0.55 + t * 2) * sqrt(max(0, 1 - t ** 3)));
    for (let j = 0; j < across; j++) { const u = across === 1 ? 0 : (j / (across - 1)) * 2 - 1, r = (1 - u * u) * w * 0.55; out.pos.push(q[0] + S[0] * u * w + N[0] * r, q[1] + S[1] * u * w + N[1] * r, q[2] + S[2] * u * w + N[2] * r); const m = unit([N[0] * 0.55 + n[0] * 0.75 + S[0] * u * 0.55, N[1] * 0.55 + n[1] * 0.75 + S[1] * u * 0.55, N[2] * 0.55 + n[2] * 0.75 + S[2] * u * 0.55]); out.nor.push(...m); out.tan.push(...T); out.u.push(u); out.v.push(t); out.ao.push(clamp(mix(o.dark ?? 0.35, 1, smooth(0, 0.55, t)) * (o.shade ?? 1))); }
  });
  for (let k = 0; k < segs; k++) for (let j = 0; j < across - 1; j++) { const a = base + k * across + j, b = a + 1, c = a + across, e = c + 1; out.idx.push(a, b, c, b, e, c); }
}
export const tuft = () => ({ pos: [], nor: [], tan: [], u: [], v: [], ao: [], idx: [] });

/** Which way each haircut grows. Sizes in metres; `solid` is what the hair rests on. */
export function styles({ skull, body, hairline }) {
  const wob = (p, f, s) => [noise(p[0] * f + s, p[1] * f, p[2] * f) - 0.5, noise(p[0] * f, p[1] * f + s, p[2] * f) - 0.5, noise(p[0] * f, p[1] * f, p[2] * f + s) - 0.5], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], flat = (d, n) => add(d, n, -dot(d, n));
  /** Pulled back over the skull towards a point. */
  const pulled = (T) => (p) => unit([T[0] - p[0], T[1] - p[1], T[2] - p[2]]);
  return {
    // A textured crop: tapered sides, a messy top and a fringe that falls towards the brows.
    hair1: { roots: 2300, seed: 11, each: (r, rnd) => { const top = smooth(1.735, 1.785, r.p[1]), front = smooth(0.0, 0.07, r.p[2]) * smooth(1.735, 1.76, r.p[1]), swirl = [r.p[0] * 5, 0, r.p[2] + 0.055], len = mix(mix(0.008, 0.021, smooth(0, 0.07, r.c)), 0.048 + 0.012 * front, top) * mix(0.75, 1.2, rnd()), w = wob(r.p, 42, 3), side = w[0] * 1.7 + (rnd() - 0.5) * 0.5; if (top < 0.1 && rnd() < 0.12) return null;
      return { len, wide: mix(0.0042, 0.0066, top) * mix(0.75, 1.3, rnd()), bend: 0.4, solid: skull, lift: (t) => mix(0.002, 0.0125 + 0.006 * front, top) * sin(min(1, t * 1.6) * PI * 0.5) * mix(0.6, 1.25, w[1] + 0.5), twist: (rnd() - 0.5) * 1.3, dark: 0.3, dir: (p, t) => { const o = flat(unit(swirl), r.n), up = mix(0.55, 0.95, top) * (1 - t); return [o[0] * 0.75 + side * top * 0.8 + r.n[0] * up, r.n[1] * up - mix(1, 0.1, top) - t * mix(0.4, 0.75, top), o[2] * mix(0.25, 1, top) + r.n[2] * up + w[2] * top + 0.35 * front]; } }; } },
    // A close buzz cut: thousands of short hairs over a shaded scalp.
    hair2: { roots: 2500, seed: 17, each: (r, rnd) => { const w = wob(r.p, 70, 5), edge = smooth(0, 0.02, r.c); return { len: mix(0.0045, 0.0085, edge) * mix(0.8, 1.2, rnd()), wide: 0.0031 * mix(0.8, 1.2, rnd()), bend: 0.5, solid: skull, lift: (t) => 0.0006 + 0.0022 * t * edge, twist: (rnd() - 0.5) * 0.8, dark: 0.6, dir: (p, t) => { const o = flat(unit([r.p[0] * 5, 0, r.p[2] + 0.055]), r.n); return [o[0] + r.n[0] * 0.5 + w[0] * 0.8, o[1] - 0.45 + r.n[1] * 0.5, o[2] + r.n[2] * 0.5 + w[2] * 0.8]; } }; } },
    // Long, loosely waved, parted near the middle, falling over the shoulders.
    hair3: { roots: 900, seed: 5, each: (r, rnd) => { const part = r.p[0] - 0.008, sd = part < 0 ? -1 : 1, ph = noise(r.p[0] * 26, r.p[1] * 14, r.p[2] * 26) * 13 + rnd() * 0.9, back = smooth(0.03, -0.05, r.p[2]), face = smooth(0.035, 0.075, r.p[2]) * smooth(1.725, 1.75, r.p[1]), len = mix(0.36, 0.33, rnd()) * mix(1, 0.62, face * (rnd() < 0.45 ? 1 : 0)) + (r.p[1] - 1.75) * 0.7, amp = mix(0.32, 0.6, rnd());
      const over = r.p[2] > 0.012 ? 1 : -1, deep = rnd.fix; return { len, wide: mix(0.0105, 0.0165, rnd()), bend: 0.2, solid: body, cling: (p) => 0.55 * smooth(1.585, 1.655, p[1]), lift: (t) => 0.003 + (0.004 + 0.011 * deep) * smooth(0, 0.14, t) + 0.004 * smooth(0.4, 0.8, t), twist: (rnd() - 0.5) * 1.1, dark: 0.32, shape: (t) => min(1, 0.5 + t * 4) * (1 - smooth(0.55, 1, t) * 0.78), dir: (p, t) => { const f = smooth(0.04, 0.2, t), wave = smooth(0.18, 0.5, t) * amp, s = t * 15 + ph, low = smooth(1.62, 1.5, p[1]); return [sd * mix(1.0, 0.03, f) * mix(1, -0.5, low * f) + sin(s) * wave * 0.6, mix(0.25, -1, f), mix(-0.25, mix(0.02, -0.16, back), f) + over * low * 0.42 - face * 0.28 * smooth(0.05, 0.3, t) * smooth(0.6, 0.3, t) + cos(s * 0.9 + 1) * wave * 0.5]; } }; } },
    // Swept up into a knot on top.
    hair4: { roots: 620, seed: 8, each: (r, rnd) => { const T = [0, 1.812, -0.05], far = sqrt((r.p[0] - T[0]) ** 2 + (r.p[1] - T[1]) ** 2 + (r.p[2] - T[2]) ** 2); return { len: far * 1.12, wide: 0.0115, bend: 0.5, solid: skull, lift: (t) => 0.003 + 0.0055 * sin(t * PI * 0.8) + rnd.fix * 0.002, twist: (rnd() - 0.5) * 0.5, dark: 0.55, shape: (t) => min(1, 0.16 + t * 3.4) * (1 - t * 0.45), dir: pulled(T) }; },
      more: (out, segs, across, rnd, k) => { const C = [0, 1.831, -0.056]; for (let i = 0; i < 95 * k; i++) { const a = rnd() * PI * 2, b = rnd() * 0.9 - 0.25, R = 0.034, q = { p: [C[0] + cos(a) * cos(b) * R, C[1] + sin(b) * R * 0.82, C[2] + sin(a) * cos(b) * R], n: [cos(a) * cos(b), sin(b), sin(a) * cos(b)] }, ball = (x, y, z) => sqrt((x - C[0]) ** 2 + ((y - C[1]) / 0.85) ** 2 + (z - C[2]) ** 2) - 0.031, way = 0.5 + rnd() * 0.4; lock(q, { len: 0.085, wide: 0.012, bend: 0.6, solid: ball, lift: () => 0.003 + 0.007 * rnd.fix, twist: (rnd() - 0.5) * 0.7, dark: 0.55, dir: (p) => { const x = p[0] - C[0], z = p[2] - C[2], l = sqrt(x * x + z * z) || 1; return [-z / l, (way - 0.5) * 1.6 - 0.2, x / l]; } }, out, segs, across); } } },
    // Tight curls standing out all around.
    hair5: { roots: 1050, seed: 21, each: (r, rnd) => { const ph = rnd() * 6.28, tall = mix(0.03, 0.05, smooth(0, 0.05, r.c)) * mix(0.85, 1.15, rnd()), a = unit(cross(r.n, [0.3, 1, 0.2])), b = cross(r.n, a), turns = 3.2; return { len: tall * 2.3, wide: 0.0085, bend: 0.9, solid: skull, lift: () => 0.001, face: (p, n) => unit([p[0], p[1] - 1.73, p[2] + 0.02]), dark: 0.18, shape: (t) => 1 - t * 0.35, dir: (p, t) => { const s = ph + t * turns * 6.28, k = 0.95; return [r.n[0] * 0.5 + (a[0] * cos(s) + b[0] * sin(s)) * k, r.n[1] * 0.5 + (a[1] * cos(s) + b[1] * sin(s)) * k, r.n[2] * 0.5 + (a[2] * cos(s) + b[2] * sin(s)) * k]; } }; } },
    // Shaved sides and a tall crest.
    hair6: { roots: 1500, seed: 31, where: (p) => abs(p[0]) < 0.021 && p[1] > 1.69, each: (r, rnd) => { const front = smooth(0, 0.08, r.p[2]), w = wob(r.p, 60, 9); return { len: mix(0.05, 0.07, front) * mix(0.8, 1.15, rnd()), wide: 0.0095, bend: 0.3, solid: skull, lift: (t) => t * 0.02, face: () => [r.p[0] < 0 ? -1 : 1, 0.15, 0.1], twist: (rnd() - 0.5) * 0.7, dark: 0.35, dir: (p, t) => [r.n[0] * 0.5 - r.p[0] * 16 + w[0] * 0.7, r.n[1] + 0.3 - t * 0.35, r.n[2] - 0.15 + front * 0.25 - t * 0.7 + w[2] * 0.6] }; } },
  };
}
/** The whole head of hair at one level of detail. */
export function grow(style, env, share, segs, across, widen = 1) {
  const rnd = chance(style.seed), out = tuft(), R = scalp(env.skull, env.hairline, style.roots, rnd, style.where); let n = 0;
  for (const r of R) { rnd.fix = rnd(); const o = style.each(r, rnd), skip = (n++ * 0.618034) % 1 > share; if (!o || skip) continue; o.wide *= widen; lock(r, o, out, segs, across); }
  style.more?.(out, segs, across, rnd, share); return finish(out);
}
export const finish = (o) => ({ pos: new Float32Array(o.pos), nor: new Float32Array(o.nor), tan: new Float32Array(o.tan), u: new Float32Array(o.u), v: new Float32Array(o.v), ao: new Float32Array(o.ao), idx: new Uint32Array(o.idx) });

/** Eyebrows and lashes, hair by hair. `skin` is the face, `k` widens the eyes and thins the brows for the feminine face. */
export function brows(skin, eye, k) {
  const rnd = chance(77 + k), out = tuft(), put = (x, y) => { let z = 0.12; for (let i = 0; i < 40; i++) { const s = skin(x, y, z); if (s < 0.0002) break; z -= s * 0.7; } return [x, y, z]; };
  for (const sd of [-1, 1]) {
    const many = k ? 170 : 240; for (let i = 0; i < many; i++) { const t = (i + rnd()) / many, a = 0.0125 + t * 0.0405, arch = 1.6985 + 0.0068 * sin(min(1, t * 1.15) * 2.25) - 0.0035 * smooth(0.72, 1, t) + (k ? 0.0022 : 0), th = mix(k ? 0.0034 : 0.0052, 0.0012, smooth(0.35, 1, t)) * smooth(-0.1, 0.12, t), y = arch + (rnd() - 0.5) * 2 * th * 0.8, p = put(sd * a, y), n = grad(skin, p), up = mix(1.25, -0.25, smooth(0, 0.4, t)) - (y - arch) * 180 * (t > 0.25 ? 1 : 0);
      lock({ p, n }, { len: mix(0.0075, 0.0058, t) * mix(0.8, 1.2, rnd()), wide: 0.00052, bend: 0.5, solid: skin, lift: (q) => 0.0004 + 0.0007 * sin(q * PI), dark: 0.75, dir: () => [sd * 1, up, -0.25] }, out, 3, 2); }
    const open = k ? 0.0043 : 0.0036; for (let i = 0; i < 46; i++) { const u = (i + 0.5) / 46, ex = mix(-0.0128, 0.0146, u), q = clamp(1 - (ex / 0.0148) ** 2), up = open * q ** 0.62 + 0.0003 + ex * 0.06, y = eye[1] + up + 0.0003, z = eye[2] + sqrt(max(0, 0.0141 ** 2 - ex * ex - up * up)); const n = unit([sd * ex, up, 0.012]); lock({ p: [sd * (eye[0] + ex), y, z], n }, { len: (k ? 0.0075 : 0.005) * mix(0.75, 1.1, rnd()) * mix(0.75, 1.1, u), wide: k ? 0.0008 : 0.00062, bend: 0.35, solid: () => 1, lift: () => 0, dark: 1, face: () => [0, 1, 0.2], dir: (p, t) => [sd * ex * 42, -0.18 + t * 1.5, 1] }, out, 3, 2); }
  }
  return finish(out);
}
