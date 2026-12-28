import { STREETS, islands, type Pt } from './land';

/**
 * The course of the railway above Aurora Boulevard and Marcos Highway. It follows the middle of the road, except along its
 * stations: there it runs dead straight, as close to the middle as the bends of the road allow.
 */
const HOLD = 29, EASE = 28, STEP = 6;
const road: Pt[] = []; for (const s of STREETS.filter((q) => q.kind === 'boulevard').sort((a, b) => a.pts[0][0] - b.pts[0][0])) for (const p of s.pts) if (!road.length || p[0] > road[road.length - 1][0] + 0.01) road.push(p);
const raw = (x: number) => { let i = 1; while (i < road.length - 1 && road[i][0] < x) i++; const [a, b] = [road[i - 1], road[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
/** The middle of the road, with its corners rounded off. */
const middle = (x: number) => { let z = 0; for (let k = -4; k <= 4; k++) z += raw(x + k * 2); return z / 9; };
interface Straight { x: number; z: number; k: number; /** How far it strays from the middle of the road. */ off: number }
/** The best straight stretch around `x`: a little to either side is as good. */
function straight(x: number): Straight {
  let best: Straight | null = null; for (let c = x - 14; c <= x + 14; c++) { const d = Array.from({ length: 21 }, (_, i) => -HOLD + (i * HOLD) / 10), z = d.map((q) => raw(c + q)), m = z.reduce((a, b) => a + b) / 21, k = d.reduce((a, q, i) => a + q * (z[i] - m), 0) / d.reduce((a, q) => a + q * q, 0), e = z.map((v, i) => v - k * d[i]), lo = Math.min(...e), hi = Math.max(...e), off = (hi - lo) / 2; if (!best || off < best.off) best = { x: c, z: (hi + lo) / 2, k, off }; }
  return best!;
}
/** A track past stations near the given places from west to east. It begins and ends `tail` metres beyond the outer ones. */
export function along(names: [string, number][], tail: number) {
  const S = names.map(([, x]) => straight(x)), pts: Pt[] = [], on = (q: Straight, d: number): Pt => { const n = Math.hypot(1, q.k); return [q.x + d / n, q.z + (d * q.k) / n]; }, ease = (t: number) => t * t * (3 - 2 * t);
  S.forEach((q, i) => {
    pts.push(on(q, i ? -HOLD : -tail)); const next = S[i + 1]; if (!next) { pts.push(on(q, tail)); return; } pts.push(on(q, HOLD));
    const a = on(q, HOLD)[0], b = on(next, -HOLD)[0], n = Math.max(2, Math.round((b - a) / STEP)); for (let j = 1; j < n; j++) { const x = a + ((b - a) * j) / n, l = ease(Math.max(0, 1 - (x - a) / EASE)), r = ease(Math.max(0, 1 - (b - x) / EASE)); pts.push([x, middle(x) * (1 - l - r) + (q.z + (x - q.x) * q.k) * l + (next.z + (x - next.x) * next.k) * r]); }
  });
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const len = at[at.length - 1];
  const stations = names.map(([name], i) => { const q = S[i], j = pts.findIndex((p) => p[0] >= q.x), a = pts[j - 1], b = pts[j]; return { name, s: at[j - 1] + ((at[j] - at[j - 1]) * (q.x - a[0])) / (b[0] - a[0]), ...(i === 0 || i === names.length - 1 ? { end: true } : {}) }; });
  // The columns stand on the strip between the lanes, which leaves every crossing free.
  const cols: Pt[] = []; for (const c of islands()) { const n = Math.max(1, Math.round((c.len - 4) / 28)); let i = 1, d = 0; for (let k = 0; k <= n; k++) { const want = 2 + ((c.len - 4) * k) / n; for (;;) { const l = Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1]); if (d + l >= want || i === c.pts.length - 1) { const t = Math.min(1, (want - d) / l), x = c.pts[i - 1][0] + (c.pts[i][0] - c.pts[i - 1][0]) * t; if (x > pts[0][0] + 1.5 && x < pts[pts.length - 1][0] - 1.5) cols.push([x, c.pts[i - 1][1] + (c.pts[i][1] - c.pts[i - 1][1]) * t]); break; } d += l; i++; } } }
  return { pts, stations, cols, len };
}
