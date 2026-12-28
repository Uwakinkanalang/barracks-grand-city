import { Rng } from '../core/math';
import type { Slot } from './citymap';
import { STREETS, beside, corners, crossing, meeting, onDeck } from './land';

/** How far from the middle of the street each kind is parked, for every kind of street wide enough for it. */
const PLACE: Record<string, Partial<Record<Slot['pool'], number>>> = { road: { side: 4.52, toda: 4.72, motor: 5.05 }, boulevard: { toda: 9.4, motor: 9.55 }, avenue: { motor: 7.56 } };
const LONG: Partial<Record<Slot['pool'], number>> = { side: 6.1, toda: 2.75, motor: 2.8 };
/** Parked cars and motorbikes along the streets outside EDSA, and tricycles in a row near the corners, waiting for passengers. */
export function kerbside(): Slot[] {
  const out: Slot[] = [], rng = new Rng(1521); for (const s of STREETS) { const P = PLACE[s.kind]; if (!P) continue; for (const side of s.sides) {
    const [a, b] = corners(s, side), mid = beside(s, side * (P.side ?? P.motor)!, a + 8, b + 8); if (mid.len < 12) continue;
    const put = (pool: Slot['pool'], t: number) => { const c = beside(s, side * P[pool]!, a + 8, b + 8); let d = t, i = 1; if (t > c.len) return; while (i < c.pts.length - 1) { const l = Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1]); if (d <= l) break; d -= l; i++; } const [p, q] = [c.pts[i - 1], c.pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, x = p[0] + dx * d, z = p[1] + dz * d;
      // Not in the inside of a sharp bend, where it would narrow the road, and not on a bridge.
      for (const o of [c.pts[i - 2], c.pts[i + 1]]) if (o) { const r = o === c.pts[i + 1] ? q : p, u = r === q ? [o[0] - q[0], o[1] - q[1]] : [p[0] - o[0], p[1] - o[1]], m = Math.hypot(u[0], u[1]), near = Math.hypot(r[0] - x, r[1] - z); if (near < 9 && Math.abs(u[0] * dz - u[1] * dx) / m > 0.16) return; } if ([s.a, s.b].some((k) => { const all = meeting(k), [cx, cz] = crossing(k); return all.length > 2 && Math.hypot(cx - x, cz - z) < Math.max(...all.map((o) => o.half)) + 7; }) || [-4, 0, 4].some((k) => onDeck(x + dx * k, z + dz * k))) return;
      out.push({ x, z, rot: side > 0 ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz), pool }); };
    let t = 1.5, last = -1; const kinds = Object.keys(P) as Slot['pool'][]; while (t < mid.len - 3) {
      const corner = t < 13 && P.toda && last < 0; last = 0; let pool: Slot['pool'] = 'motor', n = 1; if (corner && rng.chance(0.42)) { pool = 'toda'; n = rng.int(3, 5); } else if (rng.chance(s.kind === 'road' ? 0.52 : 0.2)) { pool = P.side && rng.chance(0.72) ? 'side' : 'motor'; n = pool === 'motor' ? rng.int(1, 3) : 1; } else { t += rng.range(6, 12); continue; } if (!kinds.includes(pool)) continue;
      const L = LONG[pool]!; for (let k = 0; k < n && t + L < mid.len - 1; k++) { t += L / 2; put(pool, t); t += L / 2; } t += rng.range(1.5, 7);
    }
  } } return out;
}
