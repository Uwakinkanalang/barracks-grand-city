import type { CityData, RNode } from './citymap';
import { crossing, footways, leaves, meeting, roadGap, type Pt, type Street } from './land';

/** How somebody carries on from the end of a pavement: on which one, from which end of it, and by way of which points. */
export interface Link { way: number; end: 0 | 1; via: Pt[]; /** Set if this crosses the road: the crossing with its lights, and whether that road runs north to south. */ over?: { node: RNode | null; ns: boolean } }
export interface Way { id: number; pts: Pt[]; len: number; w: number; /** On which side of the street, 1 being its right. */ side: 1 | -1; street: Street; links: [Link[], Link[]] }
export interface Near { way: Way; /** The point it comes after. */ i: number; x: number; z: number; d: number }

const CELL = 60;
/** The pavements outside EDSA as a network to walk along. */
export class Footpaths {
  readonly ways: Way[]; private cells = new Map<number, Set<Way>>();
  constructor(city: Pick<CityData, 'nodes'>) {
    this.ways = footways().map((c, id) => ({ id, pts: c.pts, len: c.len, w: c.w, side: c.side, street: c.street, links: [[], []] }));
    const lights = new Map<string, RNode>(), name = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`; for (const n of city.nodes) if (n.light) lights.set(name(n.x, n.z), n);
    const at = new Map<number, { w: Way; e: 0 | 1; p: Pt }[]>(); for (const w of this.ways) for (const e of [0, 1] as const) { const k = e ? w.street.b : w.street.a, l = at.get(k) || []; l.push({ w, e, p: w.pts[e ? w.pts.length - 1 : 0] }); at.set(k, l); }
    for (const [k, l] of at) for (const q of l) {
      const s = q.w.street, out = q.w.links[q.e], [cx, cz] = crossing(k);
      // Around the corner, or straight on where no street comes in on this side.
      const next = l.filter((o) => o.w.street !== s).map((o) => ({ o, d: Math.hypot(o.p[0] - q.p[0], o.p[1] - q.p[1]) })).filter((o) => o.d < 15).sort((a, b) => a.d - b.d).find(({ o }) => [0.25, 0.5, 0.75].every((t) => roadGap(q.p[0] + (o.p[0] - q.p[0]) * t, q.p[1] + (o.p[1] - q.p[1]) * t, false) > -0.6)); if (next) out.push({ way: next.o.w.id, end: next.o.e, via: [] });
      // Over this street, on its zebra crossing.
      const other = l.find((o) => o.w.street === s && o.w.side !== q.w.side); if (!other || meeting(k).length < 3) continue;
      const d = leaves(s, k), along = (p: Pt) => (p[0] - cx) * d[0] + (p[1] - cz) * d[1], go = Math.max(along(q.p), along(other.p), 0) + 0.6, m = s.half + s.walk / 2, foot = (o: typeof q): Pt => { const u = Math.sign((o.p[0] - cx) * -d[1] + (o.p[1] - cz) * d[0]) || 1; return [cx + d[0] * go - d[1] * m * u, cz + d[1] * go + d[0] * m * u]; };
      out.push({ way: other.w.id, end: other.e, via: [foot(q), foot(other)], over: { node: lights.get(name(cx, cz)) || null, ns: s.ns } });
    }
    for (const w of this.ways) w.pts.forEach((p, i) => { const q = w.pts[Math.max(0, i - 1)]; for (let a = Math.floor(Math.min(p[0], q[0]) / CELL); a <= Math.floor(Math.max(p[0], q[0]) / CELL); a++) for (let b = Math.floor(Math.min(p[1], q[1]) / CELL); b <= Math.floor(Math.max(p[1], q[1]) / CELL); b++) { const k = a * 4096 + b, l = this.cells.get(k); if (l) l.add(w); else this.cells.set(k, new Set([w])); } });
  }
  /** The pavements within about `r` metres. */
  near(x: number, z: number, r: number): Way[] { const out = new Set<Way>(); for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) for (const w of this.cells.get(a * 4096 + b) || []) out.add(w); return [...out]; }
  /** The closest spot on any pavement, unless the wider city is far away. */
  closest(x: number, z: number): Near | null {
    let best: Near | null = null; for (const way of this.near(x, z, CELL * 1.5)) for (let i = 1; i < way.pts.length; i++) { const [ax, az] = way.pts[i - 1], [bx, bz] = way.pts[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (!best || d < best.d) best = { way, i: i - 1, x: px, z: pz, d }; } return best;
  }
}
