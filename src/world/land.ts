import { smooth } from '../core/math';

/**
 * The wider city outside EDSA: winding streets, the Pasig and its bridges. A plain grid of crossings is bent by a few slow waves,
 * so every street curves, no two of them ever cross by accident, and every player's game works out exactly the same city.
 */
export type Pt = [number, number];
/** How far the land goes: to both sides, to the north, and to the bay. */
export const LAND = { x: 1186, north: -1142, coast: 345 };
export const XS = [-1133, -1015, -897, -779, -661, -543, -425, -286, -154, 0, 154, 286, 425, 543, 661, 779, 897, 1015, 1133], ZS = [-1088, -970, -852, -734, -616, -498, -380, -238, -112, 45, 182, 315];
/** Where outer streets meet EDSA. */
export const EDSA = { x: 425, z: -380, r: 80, half: 12, walk: 4 };

/** How far a point is moved. Nothing moves on EDSA or inside it. */
export function warp(x: number, z: number): Pt {
  const k = smooth(0, 150, Math.hypot(Math.max(0, Math.abs(x) - EDSA.x), Math.max(0, EDSA.z - z))); if (!k) return [0, 0];
  return [k * (17 * Math.sin(z / 71 + 0.6) + 11 * Math.sin(z / 37 + x / 190 + 2.1)), k * (18 * Math.sin(x / 79 + 1.9) + 10 * Math.sin(x / 41 - z / 170 + 0.4))];
}
export const bend = (x: number, z: number): Pt => { const [a, b] = warp(x, z); return [x + a, z + b]; };
/** The shore follows the coast road. */
export const coastShift = (x: number) => (Math.abs(x) <= EDSA.x ? 0 : warp(x, 315)[1]);

const cut = (l: Pt[], step: number): Pt[] => { const out: Pt[] = [l[0]]; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return out; };

/* ---------- The Pasig, and the Marikina river that joins it ---------- */
export interface River { pts: Pt[]; half: number }
/** How deep the bed lies, and how wide the sloping banks are. */
export const BED = 3.4, BANK = 7;
const elbow: Pt[] = Array.from({ length: 9 }, (_, k): Pt => { const a = (k / 8) * (Math.PI / 2); return [-542 - Math.sin(a) * 60, -615 - Math.cos(a) * 60]; });
export const RIVERS: River[] = [{ half: 25, pts: cut([[1330, -675], ...elbow, [-602, 470]], 13).map(([x, z]) => bend(x, Math.min(z, 315)).map((v, i) => (i && z > 315 ? v + z - 315 : v)) as Pt) }, { half: 16, pts: cut([[720, -1290], [720, -675]], 13).map(([x, z]) => bend(x, z)) }];
const CELL = 50, key = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
/** Things that lie along a line, found quickly by place. */
class Lines<T> {
  private m = new Map<number, T[]>();
  add(o: T, x1: number, z1: number, x2: number, z2: number, r: number) { for (let i = Math.floor((Math.min(x1, x2) - r) / CELL); i <= Math.floor((Math.max(x1, x2) + r) / CELL); i++) for (let j = Math.floor((Math.min(z1, z2) - r) / CELL); j <= Math.floor((Math.max(z1, z2) + r) / CELL); j++) { const k = (i + 512) * 1024 + j + 512, l = this.m.get(k); if (l) l.push(o); else this.m.set(k, [o]); } }
  near(x: number, z: number): readonly T[] { return this.m.get(key(x, z)) || NONE; }
}
const NONE: never[] = [];
interface Seg { x: number; z: number; dx: number; dz: number; len: number; r: number }
const seg = (a: Pt, b: Pt, r: number): Seg => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; return { x: a[0], z: a[1], dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, r }; };
const away = (s: Seg, x: number, z: number) => { const t = Math.max(0, Math.min(s.len, (x - s.x) * s.dx + (z - s.z) * s.dz)); const a = x - s.x - s.dx * t, b = z - s.z - s.dz * t; return Math.sqrt(a * a + b * b); };
const wet = new Lines<Seg>(); for (const r of RIVERS) for (let i = 1; i < r.pts.length; i++) wet.add(seg(r.pts[i - 1], r.pts[i], r.half), ...r.pts[i - 1], ...r.pts[i], r.half + 14);
/** Metres from the edge of the river towards its middle; below zero on land. */
export function riverDepth(x: number, z: number) { let d = -99; for (const s of wet.near(x, z)) d = Math.max(d, s.r - away(s, x, z)); return d; }

/* ---------- Streets ---------- */
export type StreetKind = 'boulevard' | 'avenue' | 'road' | 'edsa';
export interface Street { name: string; kind: StreetKind; /** Runs north to south, more or less. */ ns: boolean; pts: Pt[]; /** The crossings at its ends, as numbers in the grid. */ a: number; b: number; half: number; walk: number; bridge: boolean; /** Which sides have a pavement and houses: 1 is to the right of the way it runs. */ sides: (1 | -1)[] }
const SIZE = { boulevard: [10, 4], avenue: [8, 4], road: [5.5, 2.2], edsa: [EDSA.half, EDSA.walk] } as const;
const COLS: Record<number, string> = { [-1133]: 'Zabarte Road', [-1015]: 'Quirino Highway', [-897]: 'Commonwealth Ave', [-779]: 'Mindanao Ave', [-661]: 'Juan Luna St', [-543]: 'Rizal Ave Extension', [-425]: 'Tandang Sora Ave', [-286]: 'Kamias Road', [-154]: 'E. Rodriguez Ave', 0: 'Quezon Ave', 154: 'Ortigas Ave', 286: 'Pioneer St', 425: 'Kalayaan Extension', 543: 'C-5 Road', 661: 'Dr. A. Santos Ave', 779: 'Aguirre Ave', 897: 'Alabang–Zapote Road', 1015: 'Daang Hari', 1133: 'Molino Blvd' };
const ROWS: Record<number, [string, string]> = { [-1088]: ['Regalado Ave', 'Felix Ave'], [-970]: ['Batasan Road', 'Sumulong Highway'], [-852]: ['Aurora Blvd', 'Marcos Highway'], [-734]: ['Katipunan Ave', 'Riverbanks Ave'], [-616]: ['Visayas Ave', 'J.P. Rizal St'], [-498]: ['North Ave', 'Lawton Ave'], [-380]: ['Congressional Ave', 'Bayani Road'], [-238]: ['Roosevelt Ave', 'McKinley Road'], [-112]: ['Del Monte Ave', 'Sucat Road'], 45: ['C-3 Road', 'NAIA Road'], 182: ['Samson Road', 'Quirino Ave'], 315: ['R-10 Road', 'Coastal Road'] };
/** The wide ones, and the crossings of the river that have a bridge. */
const WIDE_X = [-897, -543, 0, 543, 897], WIDE_Z = [45, 315], BRIDGES_X = [-425, -286, 0, 286, 543, 897], BRIDGES_Z = [-498, -112, 45, 315], GRAND = -852;
/** Streets left out, so that some blocks are bigger than others. */
const GONE = new Set(['x-1015:-1088', 'x-779:-970', 'x-1133:-238', 'z-238:-1015', 'x-661:-734', 'z-970:-897', 'x661:-498', 'z-238:543', 'x1015:-380', 'z-734:897', 'x779:182', 'z-1088:154', 'x154:-970', 'z-616:-154', 'x-154:-1088', 'z182:-897', 'x-779:45', 'z-112:897', 'x1133:-852', 'z-498:661', 'x1015:45', 'z182:1015', 'x-286:-970', 'x425:-1088']);
export const at = (i: number, j: number) => j * XS.length + i;
export const crossing = (k: number): Pt => bend(XS[k % XS.length], ZS[Math.floor(k / XS.length)]);
function lay(): Street[] {
  const out: Street[] = [], add = (i: number, j: number, ns: boolean) => {
    const x = XS[i], z = ZS[j], x2 = ns ? x : XS[i + 1], z2 = ns ? ZS[j + 1] : z, mid = [(x + x2) / 2, (z + z2) / 2], pts = cut([[x, z], [x2, z2]], 24).map(([a, b]) => bend(a, b)); if (GONE.has((ns ? 'x' + x : 'z' + z) + ':' + (ns ? z : x))) return;
    const bridge = pts.some((p) => riverDepth(...p) > 0); if (bridge && !(ns ? BRIDGES_X.includes(x) : x > 0 ? z === GRAND || z === -970 : z === GRAND || BRIDGES_Z.includes(z))) return;
    const kind: StreetKind = !ns && z === GRAND ? 'boulevard' : (ns ? WIDE_X.includes(x) : WIDE_Z.includes(z)) ? 'avenue' : 'road', [half, walk] = SIZE[kind];
    out.push({ name: ns ? COLS[x] : ROWS[z][mid[0] < 0 ? 0 : 1], kind, ns, pts, a: at(i, j), b: ns ? at(i, j + 1) : at(i + 1, j), half, walk, bridge, sides: [1, -1] });
  };
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length - 1; j++) if (Math.abs(XS[i]) > EDSA.x || (ZS[j + 1] <= EDSA.z && !(Math.abs(XS[i]) === EDSA.x && ZS[j + 1] === EDSA.z))) add(i, j, true);
  for (let j = 0; j < ZS.length; j++) for (let i = 0; i < XS.length - 1; i++) { const out = Math.abs(XS[i] + XS[i + 1]) / 2 > EDSA.x; if (ZS[j] < EDSA.z || (out && !(ZS[j] === EDSA.z && Math.min(Math.abs(XS[i]), Math.abs(XS[i + 1])) === EDSA.x))) add(i, j, false); }
  return out;
}
export const STREETS: Street[] = lay();
/** EDSA itself, crossing by crossing, from the bay in the west around to the bay in the east. The city outside lies to its left. */
export const RING: { x: number; z: number; /** Its place in the grid, where a street meets it. */ k?: number }[] = (() => {
  const { x: X, z: Z, r: R } = EDSA, near = (x: number, z: number) => at(XS.indexOf(x), ZS.indexOf(z)), side = [315, 182, 45, -112, -238], arc = (k: number, o: 1 | -1) => { const a = (k / 5) * (Math.PI / 2); return { x: o * (X - R + Math.cos(a) * R), z: Z + R - Math.sin(a) * R }; };
  return [...side.map((z) => ({ x: -X, z, k: near(-X, z) })), ...[0, 1, 2, 3, 4, 5].map((k) => arc(k, -1)), ...[-286, -154, 0, 154, 286].map((x) => ({ x, z: Z, k: near(x, Z) })), ...[5, 4, 3, 2, 1, 0].map((k) => arc(k, 1)), ...side.reverse().map((z) => ({ x: X, z, k: near(X, z) }))];
})();
/** Its outer edge, as streets with houses on one side. */
export const RIM: Street[] = (() => { const out: Street[] = []; let from = 0; RING.forEach((p, i) => { if (!i || p.k === undefined) return; out.push({ name: 'EDSA', kind: 'edsa', ns: Math.abs(RING[from].z - p.z) > Math.abs(RING[from].x - p.x), pts: RING.slice(from, i + 1).map((q): Pt => [q.x, q.z]), a: RING[from].k!, b: p.k, half: EDSA.half, walk: EDSA.walk, bridge: false, sides: [-1] }); from = i; }); return out; })();
const met = new Map<number, Street[]>(); for (const s of [...STREETS, ...RIM]) for (const k of [s.a, s.b]) met.set(k, [...(met.get(k) || []), s]);
/** The streets that meet at a crossing. */
export const meeting = (k: number): readonly Street[] => met.get(k) || NONE;
/** Which way a street leaves one of its ends. */
export function leaves(s: Street, k: number): Pt { const [a, b] = s.a === k ? [s.pts[0], s.pts[1]] : [s.pts.at(-1)!, s.pts.at(-2)!], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }

/** How much of one side of a street, from each end, belongs to the crossing. */
export function corners(s: Street, side: 1 | -1): [number, number] {
  return [s.a, s.b].map((k, end) => { const d = leaves(s, k), o = end ? -side : side; let r = 0; for (const q of meeting(k)) { if (q === s) continue; const e = leaves(q, k), across = (d[0] * e[1] - d[1] * e[0]) * o; if (across > 0.45) { const along = d[0] * e[0] + d[1] * e[1]; r = Math.max(r, (q.half + 0.5) / across + ((along > 0 ? s.half + s.walk : s.half) * along) / across); } else if (d[0] * e[0] + d[1] * e[1] < -0.45) r = Math.max(r, 0); } return r; }) as [number, number];
}
export interface Course { pts: Pt[]; len: number }
/** The same line, `off` metres further to the right all along, bend for bend. */
export function offset(P: Pt[], off: number): Pt[] {
  const n = P.length; return P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1; let dx = (i ? (p[0] - a[0]) / l1 : 0) + (i < n - 1 ? (b[0] - p[0]) / l2 : 0), dz = (i ? (p[1] - a[1]) / l1 : 0) + (i < n - 1 ? (b[1] - p[1]) / l2 : 0); const l = Math.hypot(dx, dz), m = i && i < n - 1 ? 2 / l : 1; dx /= l; dz /= l; return [p[0] - dz * off * m, p[1] + dx * off * m]; });
}
/** A line `off` metres to the right of a street, without the first and last few metres. */
export function beside(s: Street, off: number, from = 0, to = 0): Course {
  const n = s.pts.length, line = offset(s.pts, off);
  const at = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const L = at[n - 1], a = from, b = L - to; if (b - a < 1) return { pts: [], len: 0 };
  const spot = (q: number): Pt => { let i = 1; while (i < n - 1 && at[i] < q) i++; const k = (q - at[i - 1]) / (at[i] - at[i - 1]); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k]; };
  return { pts: [spot(a), ...line.filter((_, i) => at[i] > a + 0.6 && at[i] < b - 0.6), spot(b)], len: b - a };
}
/** A straight piece of pavement. */
export interface Strip { x: number; z: number; dx: number; dz: number; len: number; w: number }
const paved: Strip[] = [], ways: (Course & { w: number; street: Street; side: 1 | -1 })[] = [], middle: (Course & { w: number })[] = [];
const pieces = (c: Course, w: number): Strip[] => c.pts.slice(1).map((q, i) => { const p = c.pts[i], len = Math.hypot(q[0] - p[0], q[1] - p[1]); return { x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, dx: (q[0] - p[0]) / len, dz: (q[1] - p[1]) / len, len, w }; });
for (const s of [...STREETS, ...RIM]) for (const side of s.sides) {
  const [a, b] = corners(s, side), c = beside(s, side * (s.half + s.walk / 2), a, b); if (c.len < 4) continue; ways.push({ ...c, w: s.walk, street: s, side }); paved.push(...pieces(c, s.walk));
}
// Boulevards have a strip down the middle, which carries the railway.
for (const s of STREETS) if (s.kind === 'boulevard') { const c = beside(s, 0, 16, 16); if (c.len > 20) middle.push({ ...c, w: 1.9 }); }
const medians = middle.flatMap((c) => pieces(c, c.w));
/** All pavement, in straight pieces; and the same as unbroken lines to walk along. */
export const walks = () => paved;
export const footways = () => ways; export const islands = () => middle;
const stones = new Lines<Strip>(); for (const s of [...paved, ...medians]) stones.add(s, s.x - (s.dx * s.len) / 2, s.z - (s.dz * s.len) / 2, s.x + (s.dx * s.len) / 2, s.z + (s.dz * s.len) / 2, s.w);
export const onPavement = (x: number, z: number) => stones.near(x, z).some((s) => Math.abs((x - s.x) * s.dx + (z - s.z) * s.dz) <= s.len / 2 + 0.05 && Math.abs((z - s.z) * s.dx - (x - s.x) * s.dz) <= s.w / 2);
/** The decks that carry a street over the river. */
export const DECKS: (Seg & { street: Street })[] = STREETS.filter((s) => s.bridge).flatMap((s) => s.pts.slice(1).map((p, i) => ({ ...seg(s.pts[i], p, s.half + s.walk + 0.35), street: s })).filter((d) => [0, 0.5, 1].some((k) => riverDepth(d.x + d.dx * d.len * k, d.z + d.dz * d.len * k) > -6)));
const decks = new Lines<Seg>(); for (const d of DECKS) decks.add(d, d.x, d.z, d.x + d.dx * d.len, d.z + d.dz * d.len, d.r);
export const onDeck = (x: number, z: number) => decks.near(x, z).some((d) => away(d, x, z) <= d.r);
/** Distances to a street or river are known this far out. Beyond it there is just nothing near. */
export const NEAR = 10;
const roads = new Lines<Seg & { street: Street }>(); for (const s of [...STREETS, ...RIM]) for (let i = 1; i < s.pts.length; i++) roads.add({ ...seg(s.pts[i - 1], s.pts[i], s.half), street: s }, ...s.pts[i - 1], ...s.pts[i], s.half + s.walk + NEAR);
/** Metres between a spot and the closest kerb; below zero on the road. Pavement counts as free ground when `walk` is false. */
export function roadGap(x: number, z: number, walk = true, but?: Street) { let d = 99; for (const s of roads.near(x, z)) if (s.street !== but) d = Math.min(d, away(s, x, z) - s.r - (walk ? s.street.walk : 0)); return d; }

/** The kerb is as high as in the old streets. */
export const KERB = 0.15;
/** The low walls along the river, open here and there so that swimmers can get out. */
export const WALLS: Strip[] = RIVERS.flatMap((r) => [1, -1].flatMap((k) => pieces({ pts: offset(r.pts, k * (r.half + 1.4)), len: 0 }, 0.34).filter((s, i) => i % 6 !== 4 && Math.abs(s.x) < LAND.x + 10 && s.z > LAND.north - 10 && s.z < 330 + coastShift(s.x) && [-0.5, 0, 0.5].every((q) => { const x = s.x + s.dx * s.len * q, z = s.z + s.dz * s.len * q; return riverDepth(x, z) < -0.7 && roadGap(x, z) > 0.6; }))));
export const WALL_H = 0.75, RAIL_H = 1.05;
export interface Slab { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot: number }
/** Everything solid that belongs to the streets themselves: pavements, bridges and river walls. */
export const slabs = (): Slab[] => { const flat = (s: Strip, y: number, h: number, w = s.w, off = 0): Slab => ({ x: s.x - s.dz * off, y: y - h / 2, z: s.z + s.dx * off, hx: w / 2, hy: h / 2, hz: s.len / 2 + 0.15, rot: Math.atan2(s.dx, s.dz) }); return [...[...paved, ...medians].map((s) => flat(s, KERB, KERB)), ...WALLS.map((s) => flat(s, WALL_H, WALL_H + 0.3)), ...DECKS.flatMap((d) => { const s: Strip = { x: d.x + (d.dx * d.len) / 2, z: d.z + (d.dz * d.len) / 2, dx: d.dx, dz: d.dz, len: d.len, w: d.r * 2 }; return [flat(s, 0, 0.9), ...[1, -1].map((k) => flat(s, RAIL_H, RAIL_H + 0.4, 0.3, k * (d.r - 0.15)))]; })]; };
/** The land as pieces with a clean edge at the river and the bay, each an outline. */
export function shores(): Pt[][] {
  const X = LAND.x + 14, N = LAND.north - 14, C = (x: number): Pt => [x, LAND.coast + coastShift(x)], [main, side] = RIVERS, inner = offset(main.pts, -main.half), outer = offset(main.pts, main.half), west = offset(side.pts, side.half), east = offset(side.pts, -side.half), dry = (p: Pt) => p[0] < X && p[1] < C(p[0])[1] - 1, mouth = (l: Pt[]) => l.filter(dry), a = mouth(inner), b = mouth(outer), run = (x0: number, x1: number) => { const n = Math.max(1, Math.round(Math.abs(x1 - x0) / 20)); return Array.from({ length: n + 1 }, (_, k) => C(x0 + ((x1 - x0) * k) / n)); };
  const free = (l: Pt[]) => l.filter((p) => p[1] > N && !main.pts.some((q, i) => i && away(seg(main.pts[i - 1], q, 0), p[0], p[1]) < main.half + 0.2)), w = free(west), e = free(east), fork = side.pts.at(-1)![0];
  return [[[X, a[0][1]], ...a, ...run(a.at(-1)![0], X)], [[w[0][0], N], ...w, ...b.filter((p) => p[0] < Math.min(fork, w.at(-1)![0]) - 1), ...run(b.at(-1)![0], -X), [-X, N]], [[X, b[0][1]], ...b.filter((p) => p[0] > Math.max(fork, e.at(-1)![0]) + 1), ...[...e].reverse(), [e[0][0], N], [X, N]]];
}
/** Height of the ground outside EDSA, seen from height `y`. */
export function landHeight(x: number, z: number, y = 100) {
  const d = riverDepth(x, z); if (d > 0 && !(y > -1.6 && onDeck(x, z))) return -Math.min(1, d / BANK) * BED - Math.min(0.5, Math.max(0, d - BANK) * 0.03); return onPavement(x, z) ? KERB : 0;
}
/** Is this part of the wider city, and not of the old one inside EDSA? */
export const outside = (x: number, z: number) => Math.abs(x) > EDSA.x + 10 || z < EDSA.z - 10 || (Math.abs(x) > EDSA.x - EDSA.r && z < EDSA.z + EDSA.r && Math.hypot(Math.abs(x) - EDSA.x + EDSA.r, z - EDSA.z - EDSA.r) > EDSA.r + 11);

export type Quarter = 'Tondo' | 'Navotas' | 'Malabon' | 'Caloocan' | 'Valenzuela' | 'Novaliches' | 'Diliman' | 'Cubao' | 'Fairview' | 'San Juan' | 'Ortigas' | 'Marikina' | 'Pasig' | 'Cainta' | 'Bonifacio' | 'Pateros' | 'Parañaque' | 'Las Piñas' | 'Alabang' | 'Muntinlupa' | 'Bay City';
/** Names of the quarters outside EDSA. */
export function quarterAt(x: number, z: number): Quarter {
  if (x < -425 && z > EDSA.z) return x > -602 ? (z > -60 ? 'Tondo' : 'Caloocan') : z > 110 ? (x > -900 ? 'Navotas' : 'Malabon') : x > -900 ? (z > -112 ? 'Malabon' : 'Caloocan') : 'Valenzuela';
  if (x > 425 && z > EDSA.z) return z > 110 ? (x < 720 ? 'Bay City' : x < 960 ? 'Parañaque' : 'Las Piñas') : z > -112 ? (x < 840 ? 'Parañaque' : 'Las Piñas') : x < 720 ? 'Bonifacio' : x < 960 ? 'Muntinlupa' : 'Alabang';
  if (z < -675) return x < -720 ? (z < -911 ? 'Fairview' : 'Novaliches') : x < -220 ? 'Diliman' : x < 220 ? (z < -911 ? 'Marikina' : 'Cubao') : x < 720 ? (z < -852 ? 'Marikina' : 'Pasig') : z < -852 ? 'Cainta' : 'Pasig';
  return x < -602 ? 'Novaliches' : x < -220 ? 'Diliman' : x < 90 ? 'San Juan' : x < 484 ? 'Ortigas' : x < 838 ? 'Pateros' : 'Muntinlupa';
}

/** Greens: which squares of the street grid are parks. */
export const PARKS: [number, number][] = [[-838, -793], [-484, -911], [77, -911], [720, -439], [956, -911], [-956, -28], [602, 248], [220, -557]];
/** The ground inside a square of the grid, pulled in by `inset` metres from the middle of the streets around it. */
export function plot(cx: number, cz: number, inset: number, n = 5): Pt[][] { const i = XS.findIndex((x) => x > cx) - 1, j = ZS.findIndex((z) => z > cz) - 1, [x0, x1, z0, z1] = [XS[i] + inset, XS[i + 1] - inset, ZS[j] + inset, ZS[j + 1] - inset]; return Array.from({ length: n + 1 }, (_, a) => Array.from({ length: n + 1 }, (_, b) => bend(x0 + ((x1 - x0) * b) / n, z0 + ((z1 - z0) * a) / n))); }
const greens = PARKS.map(([x, z]) => { const p = plot(x, z, 9, 3), l: Pt[] = [...p[0], ...p.slice(1).map((r) => r[3]), ...[...p[3]].reverse().slice(1), ...[p[2][0], p[1][0]]]; return l; });
export const inPark = (x: number, z: number) => greens.some((l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > z !== l[j][1] > z && x < ((l[j][0] - l[i][0]) * (z - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; });
