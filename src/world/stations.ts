import { LINES, PLATFORM, trackAt, type Line, type Post, type Stop } from './metro';

/**
 * The stations as something to walk through: stairs from the pavement up to a ticket hall, a gate, and the platform.
 * Everything is measured from the middle of the track: `u` metres across, `v` metres along the line. Each side of a
 * station has its own stairs, which run along the street. `g` says which way they come down, and `w` is `v` in that direction.
 */
export type V = [number, number, number];
/** Height of a platform above the track bed, where it begins, where its outer wall stands, and how long a stair and a hall are. */
export const RISE = 1.05, EDGE = 3.45, WALL = 7, RUN = 20, HALL = 9, REST = 1.6, STEPS = 32, /** Height of the roof over halls and stairs. */ COVER = 3.3;
export interface Side { k: 1 | -1; g: 1 | -1; /** Where the hall ends and the stairs begin. */ b: number; u1: number; u2: number; /** Middle of the gate, and of the ticket machine. */ gate: number; machine: number; /** Height of the ground at the foot. */ foot: number }
export interface Halt { line: Line; stop: Stop; x: number; z: number; dx: number; dz: number; rot: number; /** Which end of the platforms is joined, where the line stops: -1, 1 or 0. */ end: number; sides: [Side, Side] }

export const FLIGHT = (RUN - REST) / 2;
const CURB = 0.15;
/** Which way the stairs come down on the left and the right, and where they begin. Chosen so that they block no shop, side street or column. */
const PLAN: Record<string, [1 | -1, number, 1 | -1, number]> = { MONUMENTO: [1, 7, 1, 7], KAMUNING: [1, 7, 1, 7], CUBAO: [-1, 7, -1, 7], ORTIGAS: [1, 7, 1, 7], GUADALUPE: [-1, 7, -1, 7], TAFT: [1, 7, 1, 7], CARRIEDO: [-1, 1.5, 1, 7], 'UN AVENUE': [-1, 7, 1, 7], 'PEDRO GIL': [1, 7, 1, 7], LIBERTAD: [-1, 7, 1, 7], BACLARAN: [-1, 7, -1, 7], 'V. MAPA': [1, 7, 1, 7], 'J. RUIZ': [1, 7, 1, 7], GILMORE: [1, 7, 1, 7], ANONAS: [1, 7, 1, 7], KATIPUNAN: [1, 7, 1, 7], SANTOLAN: [1, 7, 1, 7], MARIKINA: [1, 7, 1, 7], ANTIPOLO: [-1, 7, -1, 7] };
/** Where the stairs stand across the street, and how high the ground is there, on the left and the right. */
const KERB: Record<string, { u: [number, number]; foot: [number, number] }> = { mrt: { u: [12.5, 14.2], foot: [CURB, 0] }, lrt: { u: [8.45, 10.15], foot: [CURB, CURB] }, lrt2: { u: [10.9, 12.6], foot: [CURB, CURB] } };

function halt(line: Line, stop: Stop): Halt {
  const p = trackAt(line, stop.s), W = PLAN[stop.name], K = KERB[line.id], side = (i: 0 | 1): Side => { const b = W[i * 2 + 1]; return { k: i ? 1 : -1, g: W[i * 2] as 1 | -1, b, u1: K.u[0], u2: K.u[1], gate: b - 7, machine: b - 3.4, foot: K.foot[i] }; };
  return { line, stop, x: p.x, z: p.z, dx: p.dx, dz: p.dz, rot: Math.atan2(p.dx, p.dz), end: stop.end ? Math.sign(stop.s - line.len / 2) : 0, sides: [side(0), side(1)] };
}
export const HALTS: Halt[] = LINES.flatMap((l) => l.stations.map((q) => halt(l, q)));
/** Height of a station's floors. */
export const lift = (h: Halt) => h.line.y + RISE;
export const footY = (s: Side) => s.foot;
export const spotAt = (h: Halt, u: number, v: number) => ({ x: h.x - h.dz * u + h.dx * v, z: h.z + h.dx * u + h.dz * v });
export const localAt = (h: Halt, x: number, z: number) => { const dx = x - h.x, dz = z - h.z; return { u: -dx * h.dz + dz * h.dx, v: dx * h.dx + dz * h.dz }; };
export const facing = (h: Halt, u: number, v: number) => Math.atan2(-h.dz * u + h.dx * v, h.dx * u + h.dz * v);
/** Height of a stair at `w`, as a slope through the middle of its steps. */
export function stairY(h: Halt, s: Side, w: number) { const T = lift(h), mid = (T + s.foot) / 2, d = Math.max(0, Math.min(RUN, w - s.b)), half = (T - mid) / STEPS / 2; return d <= 0 ? T : d < FLIGHT ? T - ((T - mid) * d) / FLIGHT - half : d <= FLIGHT + REST ? mid : d >= RUN ? s.foot : mid - ((mid - s.foot) * (d - FLIGHT - REST)) / FLIGHT - half; }
/** How far from the foot a stair is too low to walk under. */
const LOW = 4;

/** What stands on the ground and is walked around: the low end of every stair. */
export const wedges = (): Post[] => HALTS.flatMap((h) => h.sides.map((s) => { const p = spotAt(h, ((s.u1 + s.u2) / 2) * s.k, (s.b + RUN - LOW / 2) * s.g); return { ...p, w: s.u2 - s.u1 + 0.2, d: LOW, h: 2.4, rot: h.rot }; }));
/** The columns under the halls, and the one under the landing of the stairs. */
export const hallPosts = (): Post[] => HALTS.flatMap((h) => h.sides.flatMap((s) => [...[s.b - HALL + 0.5, s.b - 0.4].map((w) => ({ ...spotAt(h, (s.u2 - 0.25) * s.k, w * s.g), w: 0.46, d: 0.46, h: lift(h) - 0.35, rot: h.rot })), { ...spotAt(h, ((s.u1 + s.u2) / 2) * s.k, (s.b + FLIGHT + REST / 2) * s.g), w: 0.5, d: 0.5, h: (lift(h) + s.foot) / 2 - 0.3, rot: h.rot }]));
/** Is something of this height at (x, z) in the way of a stair or a column? */
export function inStairs(x: number, z: number, tall: number, pad = 0.45) {
  return HALTS.some((h) => Math.abs(x - h.x) < 60 && Math.abs(z - h.z) < 60 && h.sides.some((s) => { const q = localAt(h, x, z), u = q.u * s.k, w = q.v * s.g; if (u < s.u1 - pad || u > s.u2 + pad || w < s.b - HALL - pad || w > s.b + RUN + 1.2 + pad) return false; return w > s.b - pad ? stairY(h, s, w - 0.6) - s.foot - 0.4 < tall || w > s.b + RUN - 1 : [s.b - HALL + 0.5, s.b - 0.4].some((c) => Math.hypot(u - s.u2 + 0.25, w - c) < 0.25 + pad + 0.35); }));
}

/** Every floor, slope and wall of the railways, as triangles for the feet. */
export function walkMesh() {
  const pos: number[] = [], idx: number[] = [], quad = (a: V, b: V, c: V, d: V) => { const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const l of LINES) { // the track bed with its low walls
    const cut = [...new Set([0, ...l.at, l.len])].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 0.3), at = (s: number, u: number, y: number): V => { const a = trackAt(l, Math.max(0, s - 0.3)), b = trackAt(l, Math.min(l.len, s + 0.3)), p = trackAt(l, s), dx = a.dx + b.dx, dz = a.dz + b.dz, n = Math.hypot(dx, dz); return [p.x - (dz / n) * u, l.y + y, p.z + (dx / n) * u]; };
    for (let i = 1; i < cut.length; i++) { const [a, b] = [cut[i - 1], cut[i]]; quad(at(a, -3.95, 0), at(b, -3.95, 0), at(b, 3.95, 0), at(a, 3.95, 0)); for (const k of [-1, 1]) quad(at(a, k * 4.05, 0), at(b, k * 4.05, 0), at(b, k * 4.05, 0.95), at(a, k * 4.05, 0.95)); }
  }
  for (const h of HALTS) {
    const Y = h.line.y, L = PLATFORM / 2, T = RISE, P = (u: number, y: number, v: number): V => { const p = spotAt(h, u, v); return [p.x, Y + y, p.z]; };
    const flat = (u0: number, u1: number, v0: number, v1: number, y: number) => quad(P(u0, y, v0), P(u1, y, v0), P(u1, y, v1), P(u0, y, v1)), wall = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number) => { if (Math.hypot(u1 - u0, v1 - v0) > 0.02) quad(P(u0, y0, v0), P(u1, y0, v1), P(u1, y1, v1), P(u0, y1, v0)); };
    for (const s of h.sides) {
      const k = s.k, A = s.b - HALL, g = s.g, m = (w: number) => w * g, [lo, hi] = [m(A), m(s.b)].sort((a, b) => a - b), [g0, g1] = [m(s.gate - 0.9), m(s.gate + 0.9)].sort((a, b) => a - b), far = h.end > 0 ? L + 4 : L, near = h.end < 0 ? -L - 4 : -L;
      flat(k * EDGE, k * WALL, near, far, T); wall(k * EDGE, near, k * EDGE, far, 0, T);
      wall(k * WALL, near, k * WALL, lo, 0, T + 1.3); wall(k * WALL, hi, k * WALL, far, 0, T + 1.3); wall(k * WALL, lo, k * WALL, g0, 0, T + 2.5); wall(k * WALL, g1, k * WALL, hi, 0, T + 2.5); wall(k * WALL, g0, k * WALL, g1, T + 2.45, T + COVER);
      if (h.end >= 0) wall(k * EDGE, -L, k * WALL, -L, T, T + 1.3); if (h.end <= 0) wall(k * EDGE, L, k * WALL, L, T, T + 1.3);
      flat(k * WALL, k * s.u2, lo, hi, T); flat(k * WALL, k * (s.u2 + 0.3), lo, hi, T + COVER); wall(k * s.u2, lo, k * s.u2, hi, T - 0.35, T + 1.3); wall(k * WALL, m(A), k * s.u2, m(A), T - 0.35, T + 1.3); wall(k * WALL, m(s.b), k * s.u1, m(s.b), T - 0.35, T + 1.3);
      { const u0 = WALL, u1 = WALL + 0.66, a = m(s.machine - 0.5), b = m(s.machine + 0.5); for (const v of [a, b]) wall(k * u0, v, k * u1, v, T, T + 1.9); wall(k * u1, a, k * u1, b, T, T + 1.9); }
      // The stairs: two slopes with a landing between them, walls on both sides, and the low end closed.
      const e = s.b + RUN, cuts = [s.b, s.b + 0.02, s.b + FLIGHT, s.b + FLIGHT + 0.02, s.b + FLIGHT + REST, s.b + FLIGHT + REST + 0.02, e], y = (w: number) => stairY(h, s, w) - Y;
      for (let i = 1; i < cuts.length; i++) { const [a, b] = [cuts[i - 1], cuts[i]], ya = y(a), yb = i === cuts.length - 1 ? s.foot - Y - 0.09 : y(b); for (const up of [0, COVER]) quad(P(k * s.u1, ya + up, m(a)), P(k * s.u2, ya + up, m(a)), P(k * s.u2, yb + up, m(b)), P(k * s.u1, yb + up, m(b))); for (const u of [s.u1, s.u2]) quad(P(k * u, ya - 0.3, m(a)), P(k * u, yb - 0.3, m(b)), P(k * u, yb + 1.3, m(b)), P(k * u, ya + 1.3, m(a))); }
      for (const u of [s.u1, s.u2]) quad(P(k * u, -Y, m(e - LOW)), P(k * u, -Y, m(e)), P(k * u, s.foot - Y, m(e)), P(k * u, y(e - LOW), m(e - LOW))); wall(k * s.u1, m(e - LOW), k * s.u2, m(e - LOW), -Y, y(e - LOW) - 0.05);
    }
    const roof = Array.from({ length: 9 }, (_, i): [number, number] => { const a = -1 + i / 4; return [a * 8.1, 5.3 + 1.7 * (1 - a * a)]; }); for (let i = 1; i < 9; i++) quad(P(roof[i - 1][0], roof[i - 1][1], -L - 0.8), P(roof[i - 1][0], roof[i - 1][1], L + 0.8), P(roof[i][0], roof[i][1], L + 0.8), P(roof[i][0], roof[i][1], -L - 0.8));
    if (h.end) { const e = h.end, a = e * (L + 0.25), b = e * (L + 4); flat(-WALL, WALL, a, b, T); wall(-WALL, b, WALL, b, 0, T + 1.3); wall(-EDGE, a, EDGE, a, 0, T + 1.1); }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
/** The gates: nobody walks through them, the ticket does it. */
export const gates = () => HALTS.flatMap((h) => h.sides.map((s) => ({ ...spotAt(h, WALL * s.k, s.gate * s.g), y: lift(h) + 1.25, hx: 0.12, hy: 1.25, hz: 0.95, rot: h.rot })));

export interface Board { text: string; x: number; y: number; z: number; rot: number; w: number; h: number; color: string; small?: boolean }
/** Names on the halls, over the foot of the stairs with where the trains go, and along the platforms. */
export function stationBoards(): Board[] {
  const out: Board[] = []; for (const h of HALTS) { const l = h.line, T = lift(h), S = l.stations, id = l.tag, put = (text: string, u: number, y: number, v: number, nu: number, nv: number, w: number, ht: number, small = false) => out.push({ text, ...spotAt(h, u, v), y, rot: facing(h, nu, nv), w, h: ht, color: l.stripe, small });
    for (const s of h.sides) { const k = s.k, m = (w: number) => w * s.g, to = (h.end ? S.find((q) => q.end && q !== h.stop)! : k > 0 ? S[S.length - 1] : S[0]).name;
      put(h.stop.name, k * (s.u2 + 0.14), T + 0.36, m(s.b - HALL / 2), k, 0, 7.4, 1.25); put(h.stop.name, k * 7.14, l.y + 1.62, m(s.b - HALL - 6), k, 0, 9, 1.25);
      put(`${id} ${h.stop.name}`, k * ((s.u1 + s.u2) / 2), s.foot + 4.02, m(s.b + RUN - 1.36), 0, s.g, 2.3, 0.42, true); put(`TO ${to}`, k * ((s.u1 + s.u2) / 2), s.foot + 3.58, m(s.b + RUN - 1.36), 0, s.g, 2.3, 0.36, true);
      for (const v of [-13, 13]) put(h.stop.name, k * 6.86, T + 1.62, v, -k, 0, 3.4, 0.5, true); put('TICKETS', k * (WALL + 0.12), T + 2.18, m(s.machine), k, 0, 1.5, 0.36, true); }
  } return out;
}
/** Where the map marks a station: at the foot of the stairs on one side. */
export const stationSpots = () => HALTS.map((h) => { const s = h.sides[0], words = h.stop.name.split(' ').map((q) => (q.length < 3 ? q : q[0] + q.slice(1).toLowerCase())).join(' '); return { id: `${h.line.id}:${h.stop.name}`, name: `${h.line.tag} ${words}`, ...spotAt(h, ((s.u1 + s.u2) / 2) * s.k, (s.b + RUN + 0.7) * s.g), rot: facing(h, 0, s.g) }; });
