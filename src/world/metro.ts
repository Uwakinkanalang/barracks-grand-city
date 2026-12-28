import { along } from './boulevard';

/** The elevated railways: one above EDSA's median, one above Taft Avenue, and one above Aurora Boulevard in the north. Positions depend only on the clock, so every player sees the same trains. */
export interface Post { x: number; z: number; w: number; d: number; h: number; rot?: number }
export interface Stop { name: string; s: number; /** The end of the line: a closed hall in which trains change tracks. */ end?: boolean }
export interface Line { id: 'mrt' | 'lrt' | 'lrt2'; /** What it says on signs and tickets. */ tag: string; pts: [number, number][]; at: number[]; len: number; /** Height of the track bed, and how far the structure reaches below it. */ y: number; deep: number; stations: Stop[]; speed: number; /** Seconds a train takes to the other end and back, and how many trains share the line. */ period: number; trains: number; columns: { x: number; z: number; s: number }[]; color: string; stripe: string }

const WAIT = 13, TURN = 26, ACC = 1.15; /** Metres from the middle of the bed to a track, and from the middle of one car to the next. */ export const TRACK = 1.95, CAR = 15.2; export const PLATFORM = 46;
const arc = (cx: number, cz: number, r: number, a0: number, a1: number): [number, number][] => Array.from({ length: 11 }, (_, k) => { const a = a0 + ((a1 - a0) * k) / 10; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });
const legTime = (d: number, v: number) => (d > (v * v) / ACC ? d / v + v / ACC : 2 * Math.sqrt(d / ACC));
/** How far a train has come, `t` seconds after leaving, on a leg of `d` metres. */
function legAt(t: number, d: number, v: number) { const T = legTime(d, v), up = Math.min(v / ACC, T / 2), m = 0.5 * ACC * up * up; if (t <= 0) return [0, 0]; if (t >= T) return [d, 0]; if (t < up) return [0.5 * ACC * t * t, ACC * t]; if (t > T - up) { const q = T - t; return [d - 0.5 * ACC * q * q, ACC * q]; } return [m + (t - up) * ACC * up, ACC * up]; }

function line(id: Line['id'], pts: [number, number][], stations: Stop[], cols: [number, number][], o: { tag: string; speed: number; trains: number; color: string; stripe: string }): Line {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); let half = TURN; for (let i = 0; i < stations.length - 1; i++) half += legTime(stations[i + 1].s - stations[i].s, o.speed) + (i ? WAIT : 0);
  const l: Line = { id, pts, at, len: at[at.length - 1], y: 10.6, deep: 1.5, stations, period: half * 2, columns: [], ...o };
  l.columns = cols.map(([x, z]) => { let s = 0, b = 1e9; for (let q = 0; q <= l.len; q += 0.5) { const p = trackAt(l, q), d = Math.hypot(p.x - x, p.z - z); if (d < b) { b = d; s = q; } } return { x, z, s }; }); return l;
}
/** The middle of the bed after `s` metres, and which way it runs. */
export function trackAt(l: Line, s: number) { const q = Math.max(0, Math.min(l.len, s)); let i = 1, hi = l.at.length - 1; while (i < hi) { const m = (i + hi) >> 1; if (l.at[m] < q) i = m + 1; else hi = m; } const [x0, z0] = l.pts[i - 1], [x1, z1] = l.pts[i], d = l.at[i] - l.at[i - 1], k = (s - l.at[i - 1]) / d; return { x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, dx: (x1 - x0) / d, dz: (z1 - z0) / d }; }
/** Where train `k` (0 or 1) of a line is, `clock` seconds after any fixed moment. */
export function trainAt(l: Line, k: number, clock: number) { const { s, dir, v } = tripOf(l, k, clock); return { s, dir, v }; }
/** Everything a passenger wants to know about a train. `at` is the station it stands in, with the seconds since it came and until it leaves; `eta` is the time until it stands in the next one. */
export interface Trip { s: number; dir: 1 | -1; v: number; at: Stop | null; since: number; left: number; next: Stop; eta: number }
export function tripOf(l: Line, k: number, clock: number): Trip {
  const half = l.period / 2; let t = (((clock + (k * l.period) / l.trains) % l.period) + l.period) % l.period; const dir = t < half ? 1 : -1; if (dir < 0) t -= half; const S = dir > 0 ? l.stations : [...l.stations].reverse();
  for (let i = 0; i < S.length - 1; i++) { const w = i ? WAIT : TURN, d = Math.abs(S[i + 1].s - S[i].s), T = legTime(d, l.speed), next = S[i + 1]; if (t < w) return { s: S[i].s, dir, v: 0, at: S[i], since: t, left: w - t, next, eta: w - t + T }; t -= w; if (t < T) { const [m, v] = legAt(t, d, l.speed); return { s: S[i].s + m * dir, dir, v, at: null, since: 0, left: 0, next, eta: T - t }; } t -= T; }
  const n = S.length - 1; return { s: S[n].s, dir, v: 0, at: S[n], since: 0, left: TURN, next: S[n - 1], eta: TURN + legTime(Math.abs(S[n].s - S[n - 1].s), l.speed) };
}
/** Seconds until a train in this direction stands in a station. Nothing if one is there now and stays long enough to catch it. */
export function dueIn(l: Line, stop: Stop, dir: 1 | -1, clock: number) { let best = Infinity; for (let k = 0; k < l.trains; k++) { let t = 0; for (let i = 0; i < l.stations.length * 2 + 2 && t < best; i++) { const a = tripOf(l, k, clock + t); if (a.at === stop && a.dir === dir && (t > 0 || a.left > 3)) { best = t; break; } t += a.eta + 0.02; } } return best; }
/** How far the doors are open, from 0 to 1. */
export const doorsOf = (a: Trip) => (a.at ? Math.max(0, Math.min(1, (a.since - 0.7) / 0.9)) * Math.max(0, Math.min(1, (a.left - 0.6) / 0.9)) : 0);
/** How far from the middle of the bed a train runs. Before the last station it crosses over, so it arrives on the track it will leave from. */
export function sideAt(l: Line, s: number, dir: number) { const go = ((dir > 0 ? l.stations[l.stations.length - 1] : l.stations[0]).s - s) * dir, t = Math.max(0, Math.min(1, (PLATFORM / 2 + 6 + 34 - go) / 34)); return dir * TRACK * (1 - 2 * t * t * (3 - 2 * t)); }
/** A place on the rails `s` metres along, for a train running in direction `dir`. */
export function railAt(l: Line, s: number, dir: number) { const a = trackAt(l, s - 4), b = trackAt(l, s + 4), n = Math.hypot(b.x - a.x, b.z - a.z), p = trackAt(l, s), u = sideAt(l, s, dir); return { x: p.x - ((b.z - a.z) / n) * u, z: p.z + ((b.x - a.x) / n) * u }; }
export interface CarSpot { x: number; y: number; z: number; yaw: number }
/** Where car -1, 0 or 1 of a train is. Its nose always points along the line, whichever way it runs. */
export function carAt(l: Line, a: { s: number; dir: number }, c: number): CarSpot { const s = a.s + c * CAR, f = railAt(l, s + 4.6, a.dir), b = railAt(l, s - 4.6, a.dir); return { x: (f.x + b.x) / 2, y: l.y + 0.1, z: (f.z + b.z) / 2, yaw: Math.atan2(f.x - b.x, f.z - b.z) }; }
/** From a place in a car to the city, and back. */
export const fromCar = (c: CarSpot, x: number, z: number) => ({ x: c.x + Math.cos(c.yaw) * x + Math.sin(c.yaw) * z, z: c.z - Math.sin(c.yaw) * x + Math.cos(c.yaw) * z });
export const toCar = (c: CarSpot, x: number, z: number) => { const dx = x - c.x, dz = z - c.z; return { x: Math.cos(c.yaw) * dx - Math.sin(c.yaw) * dz, z: Math.sin(c.yaw) * dx + Math.cos(c.yaw) * dz }; };

const E = 425, N = 380, R = 80, S = 292, Q = Math.PI / 2, west = S + E - 125 /* 592: from the south end to the bend */, bend = arc(0, 0, R, 0, Q).reduce((a, p, i, l) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), north = 2 * (E - R);
export const MRT = line('mrt', [[-E, S], ...arc(-E + R, -N + R, R, Math.PI, Math.PI * 1.5), ...arc(E - R, -N + R, R, -Q, 0), [E, S]],
  [{ name: 'MONUMENTO', s: 27, end: true }, { name: 'KAMUNING', s: S + 133 }, { name: 'CUBAO', s: west + bend + 169 }, { name: 'ORTIGAS', s: west + bend + 521 }, { name: 'GUADALUPE', s: west + bend * 2 + north + 167 }, { name: 'TAFT', s: 2 * (west + bend) + north - 27, end: true }],
  [...[-1, 1].flatMap((k): [number, number][] => [[k * E, 287], ...[245, 203, 161, 119, 77, 22, -7, -49, -91, -133, -175, -217, -259].map((z): [number, number] => [k * E, z]), ...[0, 0.4, 0.8].map((q): [number, number] => [k * (E - R + Math.cos(q * Q) * R), -N + R - Math.sin(q * Q) * R])]), ...[-308, -264, -220, -176, -132, -88, -44 + 11, 44 - 11, 88, 132, 176, 220, 264, 308].map((x): [number, number] => [x, -N])], { tag: 'MRT', speed: 17, trains: 6, color: '#e9ebe8', stripe: '#1f5fae' });
export const LRT = line('lrt', [[-352, 135], [352, 135]], [{ name: 'CARRIEDO', s: 32, end: true }, { name: 'UN AVENUE', s: 217 }, { name: 'PEDRO GIL', s: 397 }, { name: 'LIBERTAD', s: 577 }, { name: 'BACLARAN', s: 672, end: true }], Array.from({ length: 24 }, (_, k): [number, number] => [-345 + k * 30, 135]), { tag: 'LRT-1', speed: 14, trains: 4, color: '#f1ead2', stripe: '#c7352c' });
const north2 = along([['V. MAPA', -842], ['J. RUIZ', -568], ['GILMORE', -336], ['ANONAS', -66], ['KATIPUNAN', 341], ['SANTOLAN', 487], ['MARIKINA', 850], ['ANTIPOLO', 1074]], 27);
export const LRT2 = line('lrt2', north2.pts, north2.stations, north2.cols, { tag: 'LRT-2', speed: 17, trains: 7, color: '#eceef4', stripe: '#5a4590' });
export const LINES = [MRT, LRT, LRT2];
/** Everything of the railways that stands on the ground. Taft's stands on both kerbs, so the lanes stay free. */
export const railPosts = (): Post[] => [...[MRT, LRT2].flatMap((l) => l.columns.map((c) => { const p = trackAt(l, c.s); return { x: c.x, z: c.z, w: 1.4, d: 1.4, h: 8.4, rot: Math.atan2(p.dx, p.dz) }; })), ...LRT.columns.flatMap((c) => [-1, 1].map((k) => ({ x: c.x, z: c.z + k * 8.75, w: 0.9, d: 0.9, h: 8.4 })))];
