import { clamp, wrapAngle } from '../core/math';
import { northSouth, type REdge } from '../world/citymap';
import type { Nav } from '../world/nav';
import { steerLimit } from './handling';
import type { Brain, Vehicle } from './vehicle';

export interface Obstacle { x: number; z: number; vx: number; vz: number; hw: number; hl: number; ref: unknown }
export interface DriveWorld { nav: Nav; time: number; obstacles: Obstacle[]; honk(v: Vehicle): void }
interface Pt { x: number; z: number; v: number; stop?: { node: number; alongZ: boolean; /** No lights here: whoever is closer goes first. */ yield?: boolean } }

/** Pure-pursuit steering toward a point, with a speed controller. */
export function steerTo(v: Vehicle, x: number, z: number, speed: number) {
  const a = wrapAngle(Math.atan2(x - v.x, z - v.z) - v.heading), sp = Math.abs(v.speed), d = clamp(Math.hypot(x - v.x, z - v.z), 3, 5.5 + sp * 0.55), sn = Math.abs(a) > Math.PI / 2 ? Math.sign(a) : Math.sin(a), want = Math.atan2(2 * v.spec.base * sn, d), max = steerLimit(v.spec, sp);
  v.steer = clamp(want / max, -1, 1); const e = speed - v.speed; v.hand = false;
  if (e < -1.2 || speed < 0.3) { v.throttle = 0; v.brakeIn = clamp(-e / 4 + (speed < 0.3 ? 0.35 : 0), 0, 1); } else { v.brakeIn = 0; v.throttle = clamp(e / 3.5, 0, 1); }
  return a;
}
/** How hard a driver expects to brake. */ const CALM = 4.2;
/** Speed allowed by whatever is ahead in the vehicle's corridor: slow enough to stop behind it even when it brakes hard, after a moment's thought. */
export function gapSpeed(v: Vehicle, w: DriveWorld, limit: number, pad = 0.35): { speed: number; by: Obstacle | null } {
  const s = Math.sin(v.heading), c = Math.cos(v.heading), range = 7 + Math.max(0, v.speed) * 1.9; let out = limit, by: Obstacle | null = null;
  for (const o of w.obstacles) {
    if (o.ref === v) continue; const dx = o.x - v.x, dz = o.z - v.z, f = dx * s + dz * c; if (f < 0.5 || f > range + 6) continue; const l = dx * c - dz * s + (v.steer * f * f) * -0.004; if (Math.abs(l) > v.spec.wid / 2 + o.hw + pad) continue;
    const gap = f - v.spec.len / 2 - o.hl - 1.7, ov = Math.max(0, o.vx * s + o.vz * c), sp = gap < 0.25 ? 0 : Math.sqrt(3.6 + 2 * CALM * gap + ov * ov) - 1.9; if (sp < out) { out = sp; by = o; }
  }
  return { speed: out, by };
}

/** Follows lanes, obeys signals, keeps its distance and picks random turns. */
export class TrafficBrain implements Brain {
  private pts: Pt[] = []; private i = 0; private edge: REdge; private dir: 1 | -1; private lane: number; stuck = 0; panic = 0; private mood = 0.86 + Math.random() * 0.24; private blocked = 0;
  constructor(private w: DriveWorld, edge: REdge, dir: 1 | -1, lane: number, t: number) { this.edge = edge; this.dir = dir; this.lane = lane; this.pushLane(t); }
  /** Someone who carries on along the road the vehicle is on. */
  static join(w: DriveWorld, v: Vehicle) { const n = w.nav.nearestEdge(v.x, v.z, (e) => e.traffic), dir = Math.sin(v.heading) * n.edge.dx + Math.cos(v.heading) * n.edge.dz > 0 ? 1 : -1; return new TrafficBrain(w, n.edge, dir as 1, 0, (dir > 0 ? n.t : n.edge.len - n.t) + 6); }
  static lanePoint(e: REdge, dir: 1 | -1, lane: number, t: number) { const o = e.lanes[Math.min(lane, e.lanes.length - 1)], dx = e.dx * dir, dz = e.dz * dir, x0 = dir > 0 ? e.x1 : e.x2, z0 = dir > 0 ? e.z1 : e.z2; return { x: x0 + dx * t - dz * o, z: z0 + dz * t + dx * o, heading: Math.atan2(dx, dz) }; }
  private pushLane(from: number) {
    const e = this.edge, { nodes, edges } = this.w.nav.city, end = nodes[this.dir > 0 ? e.b : e.a], start = nodes[this.dir > 0 ? e.a : e.b], v = e.speed * this.mood, L = (t: number) => TrafficBrain.lanePoint(e, this.dir, this.lane, t), stopT = e.len - end.r - 7.8;
    for (let t = Math.max(from, start.r + 1); t < stopT - 6; t += 12) this.pts.push({ ...L(t), v }); if (end.light ? stopT > from : end.edges.length > 2) this.pts.push({ ...L(Math.max(stopT, 0.5)), v: end.light ? v : Math.min(v, 7.5), stop: { node: end.id, alongZ: northSouth(e), ...(end.light ? {} : { yield: true }) } });
    const out = end.edges.map((k) => edges[k]).filter((q) => q.id !== e.id && q.traffic); const hd = [e.dx * this.dir, e.dz * this.dir];
    const opts = out.map((q) => { const d = (q.a === end.id ? 1 : -1) as 1 | -1, dot = q.dx * d * hd[0] + q.dz * d * hd[1], cr = hd[0] * q.dz * d - hd[1] * q.dx * d; return { q, d, dot, cr, w: (dot > 0.7 ? 3 : cr > 0 ? 1.4 : 0.8) * (dot < -0.25 ? 0.03 : 1) }; }); /* nobody likes a hairpin */
    if (!opts.length) { this.dir = -this.dir as 1 | -1; this.lane = 0; return; } let r = Math.random() * opts.reduce((a, o) => a + o.w, 0), o = opts[0]; for (const k of opts) { if ((r -= k.w) <= 0) { o = k; break; } }
    const a = L(e.len - Math.min(end.r + 1, e.len * 0.4)), lane = o.dot > 0.7 ? Math.min(this.lane, o.q.lanes.length - 1) : o.cr > 0 ? o.q.lanes.length - 1 : 0, b = TrafficBrain.lanePoint(o.q, o.d, lane, Math.min(end.r + 1, o.q.len * 0.4)), turn = o.dot < 0.7, tv = turn ? 6.4 - (e.s === undefined ? 0 : 1.1) - Math.max(0, -o.dot) * 2.4 : v; this.pts.push({ x: a.x, z: a.z, v: tv });
    const ta = Math.abs(hd[0] * o.q.dz - hd[1] * o.q.dx); if (ta > 0.3) { const bx = o.q.dx * o.d, bz = o.q.dz * o.d, den = hd[0] * bz - hd[1] * bx, k = ((b.x - a.x) * bz - (b.z - a.z) * bx) / den, cx = a.x + hd[0] * k, cz = a.z + hd[1] * k; for (const u of [0.25, 0.5, 0.75]) this.pts.push({ x: (1 - u) ** 2 * a.x + 2 * u * (1 - u) * cx + u * u * b.x, z: (1 - u) ** 2 * a.z + 2 * u * (1 - u) * cz + u * u * b.z, v: tv }); }
    this.pts.push({ x: b.x, z: b.z, v: tv }); this.edge = o.q; this.dir = o.d; this.lane = lane; this.nextFrom = Math.min(end.r + 1, o.q.len * 0.4) + 6;
  }
  private nextFrom = 0; /** Seconds spent giving way. After a while somebody has to go. */ private waited = 0;
  /** Is somebody from another street in this crossing, or about to get there first? */
  private taken(v: Vehicle, node: number) { const n = this.w.nav.city.nodes[node], mine = Math.hypot(v.x - n.x, v.z - n.z), fx = Math.sin(v.heading), fz = Math.cos(v.heading); for (const o of this.w.obstacles) { if (o.ref === v || o.hl < 0.6) continue; const x = o.x - n.x, z = o.z - n.z, d = Math.hypot(x, z), sp = Math.hypot(o.vx, o.vz); if (d > n.r + 15 || sp < 0.6 || Math.abs(o.vx * fz - o.vz * fx) < sp * 0.5) continue; if (d < n.r + 1 || ((x * o.vx + z * o.vz) < 0 && d < mine - 0.5)) return true; } return false; }
  drive(v: Vehicle, dt: number) {
    while (this.pts.length - this.i < 10) this.pushLane(this.nextFrom); if (this.i > 30) { this.pts.splice(0, this.i); this.i = 0; }
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading); while (this.i < this.pts.length - 3) { const p = this.pts[this.i], n = this.pts[this.i + 1], dx = n.x - p.x, dz = n.z - p.z; if ((v.x - p.x) * dx + (v.z - p.z) * dz > 0 || (Math.hypot(p.x - v.x, p.z - v.z) < 2.5)) this.i++; else break; }
    this.panic = Math.max(0, this.panic - dt); const look = 4.5 + Math.max(0, v.speed) * 0.5; let j = this.i, T = this.pts[j]; while (j < this.pts.length - 1 && Math.hypot(T.x - v.x, T.z - v.z) < look) T = this.pts[++j];
    let lim = 40, d = 0, px = v.x, pz = v.z; for (let k = this.i; k < this.pts.length && d < 45; k++) { const p = this.pts[k]; d += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; lim = Math.min(lim, Math.sqrt(p.v * p.v + 2 * 3.4 * Math.max(0, d - 3)));
      if (p.stop?.yield && !this.panic && d < 16 && (p.x - v.x) * fx + (p.z - v.z) * fz > -0.5) { if (this.waited < 6 && this.taken(v, p.stop.node)) { lim = Math.min(lim, d < 1.4 ? 0 : Math.sqrt(2 * 3.8 * Math.max(0, d - 1.2))); if (v.speed < 1) this.waited += dt; } } else if (p.stop && !p.stop.yield && !this.panic && (p.x - v.x) * fx + (p.z - v.z) * fz > -0.5) { const s = this.w.nav.signal(this.w.nav.city.nodes[p.stop.node], p.stop.alongZ, this.w.time); if (s === 'red' || (s === 'yellow' && d > v.speed * 0.9)) lim = Math.min(lim, d < 1.4 ? 0 : Math.sqrt(2 * 3.8 * Math.max(0, d - 1.2))); } }
    if (this.panic) lim = Math.min(lim * 1.5, 24); const g = gapSpeed(v, this.w, lim); if (g.by && g.speed < 1 && v.speed < 1) { this.blocked += dt; this.stuck += dt; if (this.blocked > 2.5) { this.blocked = -3 - Math.random() * 5; this.w.honk(v); } } else { this.stuck = Math.max(0, this.stuck - dt * 3); if (v.speed > 2) this.blocked = 0; if (v.speed > 4) this.waited = 0; }
    steerTo(v, T.x, T.z, this.stuck > 9 && this.stuck < 11.5 ? 3 : g.speed);
  }
}

/** Chases a moving target: straight at it when visible, along the road network otherwise. */
export class ChaseBrain implements Brain {
  private route: { x: number; z: number }[] = []; private ri = 0; private t = 0; private jam = 0; private back = 0; skill = 1; hold = 0;
  constructor(private w: DriveWorld, public target: () => { x: number; z: number; vx: number; vz: number; stop: number }) {}
  drive(v: Vehicle, dt: number) {
    const T = this.target(), dist = Math.hypot(T.x - v.x, T.z - v.z); this.t -= dt;
    if (this.back > 0) { this.back -= dt; v.throttle = -1; v.brakeIn = 0; v.hand = false; return; }
    if (Math.abs(v.speed) < 1.2 && v.throttle > 0.3) { if ((this.jam += dt) > 1.1) { this.jam = 0; this.back = 1.2; v.steer = -v.steer || 0.8; return; } } else this.jam = 0;
    if (dist < T.stop) { v.throttle = 0; v.brakeIn = 1; this.hold += dt; return; } this.hold = 0; let tx: number, tz: number, turn = 99;
    if (dist < 85 && this.w.nav.clear(v.x, v.z, T.x, T.z, 1.3)) { const lead = clamp(dist / 28, 0, 1.1); tx = T.x + T.vx * lead; tz = T.z + T.vz * lead; this.route.length = 0; }
    else {
      if (this.t <= 0 || !this.route.length) { this.t = 1.6 + Math.random() * 0.5; this.route = this.w.nav.route(v.x, v.z, T.x, T.z); this.ri = Math.min(1, this.route.length - 1); }
      while (this.ri < this.route.length - 1 && Math.hypot(this.route[this.ri].x - v.x, this.route[this.ri].z - v.z) < 7 + Math.max(0, v.speed) * 0.28) this.ri++;
      const p = this.route[this.ri], n = this.route[this.ri + 1]; tx = p.x; tz = p.z; if (n) { const a = Math.abs(wrapAngle(Math.atan2(n.x - p.x, n.z - p.z) - Math.atan2(p.x - v.x, p.z - v.z))); if (a > 0.5) turn = Math.sqrt(11 * 11 + 2 * 9 * Math.max(0, Math.hypot(p.x - v.x, p.z - v.z) - 6)); }
    }
    const a = Math.abs(wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.heading)), lim = Math.min(turn, a > 1.5 ? 6 : 46 * this.skill - a * 26, 10 + dist * 0.75 + Math.hypot(T.vx, T.vz)); steerTo(v, tx, tz, Math.max(5, lim)); if (a > 0.85 && v.speed > 11) v.hand = true;
  }
}

/** Runs a list of checkpoints at a target pace. */
export class RaceBrain implements Brain {
  i = 0; lap = 0; done = false; private jam = 0; private back = 0;
  constructor(private w: DriveWorld, public line: { x: number; z: number }[], private pace: number) {}
  get progress() { return this.i; }
  drive(v: Vehicle, dt: number) {
    if (this.done) { v.throttle = 0; v.brakeIn = 0.6; return; } if (this.back > 0) { this.back -= dt; v.throttle = -1; v.brakeIn = 0; return; }
    if (Math.abs(v.speed) < 1.5) { if ((this.jam += dt) > 1.6) { this.jam = 0; this.back = 1.1; v.steer = v.steer > 0 ? -1 : 1; return; } } else this.jam = 0;
    let p = this.line[this.i]; while (Math.hypot(p.x - v.x, p.z - v.z) < 9 + Math.max(0, v.speed) * 0.3) { if (this.i >= this.line.length - 1) { this.done = true; return; } p = this.line[++this.i]; }
    const n = this.line[this.i + 1]; let lim = 60; if (n) { const a = Math.abs(wrapAngle(Math.atan2(n.x - p.x, n.z - p.z) - Math.atan2(p.x - v.x, p.z - v.z))); if (a > 0.35) lim = Math.sqrt((a > 1 ? 12 : 19) ** 2 + 2 * 9.5 * Math.max(0, Math.hypot(p.x - v.x, p.z - v.z) - 7)); }
    const h = Math.abs(wrapAngle(Math.atan2(p.x - v.x, p.z - v.z) - v.heading)); lim = Math.min(lim, 38 * this.pace, h > 1 ? 9 : 60); steerTo(v, p.x, p.z, gapSpeed(v, this.w, lim, 0).speed);
  }
}
