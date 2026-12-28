import type { CityData, REdge, RNode } from './citymap';
import { clamp } from '../core/math';
import { Footpaths } from './footpaths';
import { standing } from './plaza';
import { wedges } from './stations';

/** The walls of a building: its middle, half its width and depth, and which way it is turned. */
interface Walls { x: number; z: number; hx: number; hz: number; c: number; s: number }
/** Road routing, traffic-signal timing and fast building queries. */
export class Nav {
  private cells = new Map<number, Walls[]>();
  private static CELL = 30;
  /** The roads near each spot, in squares of `ROAD` metres. */
  private roads = new Map<number, REdge[]>(); private static ROAD = 60;
  /** The pavements outside EDSA. */ readonly paths: Footpaths;
  constructor(readonly city: CityData) {
    this.paths = new Footpaths(city);
    const R = Nav.ROAD; for (const e of city.edges) for (let i = Math.floor(Math.min(e.x1, e.x2) / R); i <= Math.floor(Math.max(e.x1, e.x2) / R); i++) for (let j = Math.floor(Math.min(e.z1, e.z2) / R); j <= Math.floor(Math.max(e.z1, e.z2) / R); j++) { const k = i * 4096 + j, a = this.roads.get(k); if (a) a.push(e); else this.roads.set(k, [e]); }
    const add = (b: { x: number; z: number; w: number; d: number }, rot: number) => {
      const C = Nav.CELL, c = Math.cos(rot), s = Math.sin(rot), o: Walls = { x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, c, s }, rx = Math.abs(c) * o.hx + Math.abs(s) * o.hz + 2, rz = Math.abs(s) * o.hx + Math.abs(c) * o.hz + 2;
      for (let i = Math.floor((b.x - rx) / C); i <= Math.floor((b.x + rx) / C); i++) for (let j = Math.floor((b.z - rz) / C); j <= Math.floor((b.z + rz) / C); j++) { const k = i * 4096 + j, a = this.cells.get(k); if (a) a.push(o); else this.cells.set(k, [o]); }
    };
    for (const b of city.buildings) if (b.solid && b.y <= 3) add(b, 0); for (const h of city.houses) if (h.y <= 3 && h.kind !== 'court') add(h, h.rot); for (const w of wedges()) add(w, w.rot!); for (const b of standing()) add(b, 0);
  }
  private near(x: number, z: number): Walls[] {
    return this.cells.get(Math.floor(x / Nav.CELL) * 4096 + Math.floor(z / Nav.CELL)) || [];
  }
  /** Push a circle out of any building. Mutates and returns p. */
  pushOut<T extends { x: number; z: number }>(p: T, r: number): T {
    for (const b of this.near(p.x, p.z)) {
      const hx = b.hx + r, hz = b.hz + r, dx = p.x - b.x, dz = p.z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c; if (Math.abs(u) >= hx || Math.abs(v) >= hz) continue;
      // Out by the shortest way, unless that only leads into the house next door.
      const ways = ([[Math.sign(u || 1) * hx, v, hx - Math.abs(u)], [u, Math.sign(v || 1) * hz, hz - Math.abs(v)], [-Math.sign(u || 1) * hx, v, hx + Math.abs(u)], [u, -Math.sign(v || 1) * hz, hz + Math.abs(v)]] as const).map(([a, e, far]) => ({ x: b.x + a * b.c + e * b.s, z: b.z - a * b.s + e * b.c, far })).sort((a, e) => a.far - e.far), q = ways.find((w) => !this.inside(w.x, w.z, r - 0.01)) || ways[0]; p.x = q.x; p.z = q.z;
    }
    return p;
  }
  inside(x: number, z: number, r = 0) {
    return this.near(x, z).some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hx + r && Math.abs(dx * b.s + dz * b.c) < b.hz + r; });
  }
  /** True when no building stands between two points at eye level. */
  clear(ax: number, az: number, bx: number, bz: number, pad = 0): boolean {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), steps = Math.ceil(len / (Nav.CELL * 0.45));
    const seen = new Set<Walls>();
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      for (const b of this.near(ax + dx * t, az + dz * t)) {
        if (seen.has(b)) continue;
        seen.add(b);
        let t0 = 0, t1 = 1;
        const ox = ax - b.x, oz = az - b.z;
        for (const [o, d, h] of [[ox * b.c - oz * b.s, dx * b.c - dz * b.s, b.hx + pad], [ox * b.s + oz * b.c, dx * b.s + dz * b.c, b.hz + pad]]) {
          if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) { t0 = 2; break; } continue; }
          const a = (-h - o) / d, e = (h - o) / d;
          t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
        }
        if (t0 <= t1) return false;
      }
    }
    return true;
  }
  nearestEdge(x: number, z: number, filter?: (e: REdge) => boolean) {
    let best = this.city.edges[0], bd = Infinity, bt = 0; const R = Nav.ROAD, I = Math.floor(x / R), J = Math.floor(z / R);
    // Look in ever wider squares, until nothing further out can be closer.
    for (let ring = 0; ring < 60 && bd > (ring - 1) * R; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : ring * 2 || 1) for (const e of this.roads.get((I + i) * 4096 + J + j) || []) {
      if (filter && !filter(e)) continue;
      const t = clamp((x - e.x1) * e.dx + (z - e.z1) * e.dz, 0, e.len), d = Math.hypot(x - e.x1 - e.dx * t, z - e.z1 - e.dz * t);
      if (d < bd) { bd = d; best = e; bt = t; }
    }
    return { edge: best, t: bt, dist: bd, x: best.x1 + best.dx * bt, z: best.z1 + best.dz * bt };
  }
  /** The roads within about `r` metres. */
  around(x: number, z: number, r: number): REdge[] { const R = Nav.ROAD, out = new Set<REdge>(); for (let i = Math.floor((x - r) / R); i <= Math.floor((x + r) / R); i++) for (let j = Math.floor((z - r) / R); j <= Math.floor((z + r) / R); j++) for (const e of this.roads.get(i * 4096 + j) || []) out.add(e); return [...out]; }
  /** Freeways have a barrier down the middle, so routes run along the right-hand carriageway. */
  private keepRight(p: { x: number; z: number }[], freeway: boolean[]) {
    const dir = (i: number) => { const a = p[i], b = p[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
    return p.map((q, i) => {
      const on = [i - 1, i].filter((k) => freeway[k] && p[k + 1] && Math.hypot(p[k + 1].x - p[k].x, p[k + 1].z - p[k].z) > 0.5).map(dir); if (!on.length) return q;
      const x = on.reduce((a, d) => a + d.x, 0), z = on.reduce((a, d) => a + d.z, 0), l = Math.hypot(x, z) || 1; return { x: q.x - (z / l) * 7, z: q.z + (x / l) * 7 };
    });
  }
  private yard(x: number, z: number) { return this.city.yards.find((y) => x > y.w && x < y.e && z > y.n && z < y.s); }
  /** A* over the road graph, leaving and entering fenced yards by their gate. Returns points from the start to the exact destination. */
  route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
    const A = this.yard(ax, az), B = this.yard(bx, bz);
    if (A !== B && A) return [{ x: ax, z: az }, { x: A.gate, z: A.s - 5 }, ...this.route(A.gate, A.s + 3, bx, bz)];
    if (A !== B && B) return [...this.route(ax, az, B.gate, B.s + 3), { x: B.gate, z: B.s - 5 }, { x: bx, z: bz }];
    if (A) return [{ x: ax, z: az }, { x: bx, z: bz }];
    const { nodes, edges } = this.city, s = this.nearestEdge(ax, az), g = this.nearestEdge(bx, bz);
    const end = g.dist < 3 ? [{ x: bx, z: bz }] : [{ x: g.x, z: g.z }, { x: bx, z: bz }];
    if (s.edge === g.edge) return this.keepRight([{ x: s.x, z: s.z }, ...end], [s.edge.kind === 'freeway']);
    const cost = new Map<number, number>(), from = new Map<number, number>(), open: [number, number][] = [], shut = new Set<number>(); // the open crossings as a heap, the most promising first
    const push = (n: number, f: number) => { let i = open.push([f, n]) - 1; while (i) { const p = (i - 1) >> 1; if (open[p][0] <= f) break; open[i] = open[p]; i = p; } open[i] = [f, n]; }, pop = () => { const top = open[0], last = open.pop()!; if (open.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[c][0] >= last[0]) break; open[i] = open[c]; i = c; } open[i] = last; } return top[1]; };
    const h = (n: RNode) => Math.hypot(n.x - g.x, n.z - g.z);
    cost.set(s.edge.a, s.t); cost.set(s.edge.b, s.edge.len - s.t); for (const n of [s.edge.a, s.edge.b]) push(n, cost.get(n)! + h(nodes[n]));
    let goal = -1, goalCost = Infinity;
    while (open.length) {
      const n = pop(), c = cost.get(n)!; if (shut.has(n)) continue; shut.add(n);
      if (c >= goalCost) break;
      if (n === g.edge.a && c + g.t < goalCost) { goal = n; goalCost = c + g.t; }
      if (n === g.edge.b && c + g.edge.len - g.t < goalCost) { goal = n; goalCost = c + g.edge.len - g.t; }
      for (const ei of nodes[n].edges) {
        const e = edges[ei], m = e.a === n ? e.b : e.a, nc = c + e.len;
        if (nc < (cost.get(m) ?? Infinity)) { cost.set(m, nc); from.set(m, n); shut.delete(m); push(m, nc + h(nodes[m])); }
      }
    }
    const ids: number[] = [];
    for (let n: number | undefined = goal; n !== undefined && n >= 0; n = from.get(n)) ids.unshift(n);
    const link = (a: number, b: number) => nodes[a].edges.some((e) => edges[e].kind === 'freeway' && (edges[e].a === b || edges[e].b === b));
    return this.keepRight([{ x: s.x, z: s.z }, ...ids.map((n) => ({ x: nodes[n].x, z: nodes[n].z })), ...end], [s.edge.kind === 'freeway', ...ids.slice(1).map((n, i) => link(ids[i], n)), g.edge.kind === 'freeway']);
  }
  /** Signal state for traffic moving along the given axis. */
  signal(node: RNode, alongZ: boolean, time: number): 'green' | 'yellow' | 'red' {
    if (!node.light) return 'green';
    const t = (time + node.phase) % 26, local = alongZ ? t : (t + 13) % 26;
    return local < 9.5 ? 'green' : local < 12 ? 'yellow' : 'red';
  }
}
