import * as THREE from 'three';
import { BIKE, spot, type Act, type Perch } from '../render/boarding';
import type { CharView, Look, Rig } from '../render/characters';
import { astride, rigOf, seatOf, type VehicleSpec } from '../render/vehicles';
import { groundHeight } from '../world/citymap';
import type { Game } from './game';
import { G_LEDGE } from './physics';
import type { Vehicle } from './vehicle';

/** Someone on their way into or out of a vehicle. */
export interface Berth { act: Act; t: number; side: 1 | -1; off: { x: number; z: number; yaw: number } }
const UP = new THREE.Vector3(0, 1, 0);
/** Someone in, on or half out of a vehicle. They tilt along with it as far as they are part of it. */
export function seatedIn(v: Vehicle, rig: Rig, look: Look, s = rig.place): CharView { const q = v.point(s.x, s.y, s.z), h = v.heading + s.yaw, t = new THREE.Quaternion().setFromAxisAngle(UP, s.yaw).premultiply(v.quat); return { x: q.x, y: q.y, z: q.z, heading: h, rig, look, quat: s.level < 1 ? new THREE.Quaternion().setFromAxisAngle(UP, h).slerp(t, s.level) : t, fit: s.fit }; }
const STILL = { x: 0, z: 0, yaw: 0 };
/** How someone of this height sits in a vehicle right now, or gets in or out of it. */
export function perchIn(v: Vehicle, size: number, was: Perch | null, boarding = true): Perch {
  const car = rigOf(v.spec.id), s = seatOf(v.spec.id), b = boarding ? v.berth : null, p = (was ?? { floor: (x: number, z: number) => { const w = v.point(x + (v.spec.off || 0), 0, z); return Math.max(-0.4, Math.min(0.4, groundHeight(w.x, w.z, w.y + 0.6) - w.y)); } }) as Perch;
  p.shift = v.spec.off || 0; p.car = car; p.seat = car && s ? [s[0], s[1], s[2]] : BIKE.seat; p.size = size; p.fit = car && s ? Math.min(1, (s[3] - s[1]) / (0.86 * size)) : 1; p.act = b ? b.act : null; p.t = b ? b.t : 0; p.side = b ? b.side : 1; p.off = b ? b.off : STILL; p.steer = v.wheel; p.gas = Math.max(0, v.throttle); p.brake = v.brake; const want = !car && Math.abs(v.speed) < 1.4 ? 1 : 0; p.rest = was ? p.rest + (want - p.rest) * 0.14 : want; return p;
}
/** Whether there is room to open a door and stand beside it. */
export function clearSide(g: Game, v: Vehicle, side: 1 | -1) {
  if (v.spec.off && side < 0) return false; /* the sidecar is in the way */ const s = spot(rigOf(v.spec.id), side, v.spec.off), room = (x: number, z: number, r: number) => { const q = v.point(x, 0.3, z), wx = q.x, wz = q.z, y = q.y; if (g.nav.inside(wx, wz, r)) return false; for (const o of g.vehicles) if (o !== v && Math.abs(o.x - wx) < 6 && Math.abs(o.z - wz) < 6 && Math.abs(o.y - y) < 1.6 && o.touch(wx, wz, r)) return false; return true; }; if (!room(s.x, s.z, 0.26) || !room(s.x, s.z + 0.35, 0.22)) return false;
  const a = v.point(side * (v.spec.wid / 2 + 0.15), 1, s.z + 0.3).clone(), b = v.point(side * (v.spec.wid / 2 + 0.95), 1, s.z + 0.3), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return g.phys.cast(a.x, a.y, a.z, dx / l, 0, dz / l, l) < 0 && [0, 0.35].every((o) => { const q = v.point(side * v.spec.wid / 2, 0.3, s.z + o); return g.phys.cast(q.x, q.y, q.z, dx / l, 0, dz / l, 0.95, G_LEDGE) < 0; }); /* no wall, and no bench or bin */
}
/** Where to walk to before getting in. A tricycle is as solid as a car all round, so nobody gets closer than its side: the last step is part of swinging a leg over. */
export function besideOf(s: VehicleSpec, side: 1 | -1) { const q = spot(rigOf(s.id), side, s.off); return s.off ? { ...q, x: Math.max(q.x, s.wid / 2 + 0.33) } : q; }
type P = { x: number; z: number };
/** Does the straight line between two points cross a box of this half width and half length around the middle? */
const crosses = (a: P, b: P, w: number, l: number) => { let t0 = 0, t1 = 1; for (const [p, d, h] of [[a.x, b.x - a.x, w], [a.z, b.z - a.z, l]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= h) return false; continue; } let q = (-h - p) / d, r = (h - p) / d; if (q > r) [q, r] = [r, q]; t0 = Math.max(t0, q); t1 = Math.min(t1, r); } return t0 < t1 - 1e-6; };
/** The next point to walk to on the shortest way around a car, all in the car's own frame. */
export function around(from: P, to: P, w: number, l: number): P & { left: number } {
  const D = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z); if (!crosses(from, to, w, l)) return { ...to, left: D(from, to) }; const m = 0.12, C: P[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({ x: a * (w + m), z: b * (l + m) })), ok = (a: P, b: P) => !crosses(a, b, w, l); let best: (P & { left: number }) | null = null;
  C.forEach((c, i) => { if (!ok(from, c)) return; for (const path of [[c], [c, C[(i + 1) % 4]], [c, C[(i + 3) % 4]]]) { const e = path[path.length - 1]; if (!ok(e, to) || (path[1] && !ok(c, path[1]))) continue; const n = D(from, c) + (path[1] ? D(c, path[1]) : 0) + D(e, to); if (!best || n < best.left) best = { ...c, left: n }; } }); return best ?? { ...to, left: D(from, to) };
}
