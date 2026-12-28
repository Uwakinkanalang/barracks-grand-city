import { rand } from '../core/math';
import { groundHeight, isWater, type REdge } from '../world/citymap';
import { onDeck, onPavement, outside } from '../world/land';
import type { Nav } from '../world/nav';
import { TrafficBrain } from './drivers';

/** A road near (x, z). Long ones come up more often, so that every metre of road is as likely. */
function road(nav: Nav, x: number, z: number, far: number, ok: (e: REdge) => boolean) { const l = nav.around(x, z, far).filter((e) => e.traffic && ok(e)); let n = l.reduce((a, e) => a + e.len, 0) * Math.random(); return l.find((e) => (n -= e.len) <= 0) || null; }
export interface Lane { edge: REdge; dir: 1 | -1; lane: number; /** Metres along the road in that direction. */ t: number; x: number; z: number; heading: number }
/** A place in the traffic between `min` and `max` metres from (x, z), clear of the crossings. Nothing if a few tries find none. */
export function laneSpot(nav: Nav, x: number, z: number, min: number, max: number): Lane | null {
  for (let k = 0; k < 8; k++) { const e = road(nav, x, z, max, () => true); if (!e) return null; const dir = Math.random() < 0.5 ? 1 : -1, N = nav.city.nodes, r = (n: number) => (N[n].r > 1 ? N[n].r + 4 : 2), a = r(dir > 0 ? e.a : e.b), b = e.len - r(dir > 0 ? e.b : e.a) - (N[dir > 0 ? e.b : e.a].r > 1 ? 5 : 0); if (b <= a) continue; const lane = Math.floor(Math.random() * e.lanes.length), t = rand(a, b), q = TrafficBrain.lanePoint(e, dir, lane, t), d = Math.hypot(q.x - x, q.z - z); if (d > min && d < max) return { edge: e, dir, lane, t, ...q }; }
  return null;
}
/** A place in the traffic from where a car will soon come past (x, z): on the same street if possible, and driving this way. */
export function passing(nav: Nav, x: number, z: number, min: number, max: number): Lane | null {
  const here = nav.nearestEdge(x, z).edge.name; let best: Lane | null = null, most = -9;
  for (let k = 0; k < 9; k++) { const q = laneSpot(nav, x, z, min, max); if (!q) continue; const dx = x - q.x, dz = z - q.z, score = (Math.sin(q.heading) * dx + Math.cos(q.heading) * dz) / Math.hypot(dx, dz) + (q.edge.name === here ? 0.9 : 0) + Math.random() * 0.3; if (score > most) { most = score; best = q; } }
  return best;
}
/** A spot on a pavement between `min` and `max` metres from (x, z). With `detour`, the way there by road is at most that many times as long as the straight line. */
export function kerbSpot(nav: Nav, x: number, z: number, min: number, max: number, detour = 0): { x: number; z: number; edge: REdge } | null {
  for (let k = 0; k < 60; k++) {
    const e = road(nav, x, z, max, (q) => q.kind !== 'freeway'); if (!e) return null; const N = nav.city.nodes, a = N[e.a].r > 1 ? N[e.a].r + 6 : 1, b = e.len - (N[e.b].r > 1 ? N[e.b].r + 6 : 1); if (b <= a) continue;
    const t = rand(a, b), s = Math.random() < 0.5 ? 1 : -1, o = e.half + 1.3, px = e.x1 + e.dx * t - e.dz * s * o, pz = e.z1 + e.dz * t + e.dx * s * o, d = Math.hypot(px - x, pz - z); if (d < min || d > max || nav.inside(px, pz, 0.6) || isWater(px, pz) || (outside(px, pz) ? onDeck(px, pz) || !onPavement(px, pz) : groundHeight(px, pz) < 0.1)) continue;
    if (detour) { const r = nav.route(x, z, px, pz); let l = 0; for (let i = 1; i < r.length; i++) l += Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z); if (l > d * detour) continue; }
    return { x: px, z: pz, edge: e };
  }
  return null;
}
