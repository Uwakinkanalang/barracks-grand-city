import { Rng } from '../core/math';
import { F } from './citymap';
import { LAND, NEAR, RIM, STREETS, beside, coastShift, inPark, outside, quarterAt, riverDepth, roadGap, type Pt, type Quarter, type Street } from './land';

/** The houses of the wider city: rows along every winding street, alleys behind them, and in each quarter the kind of buildings it is known for. */
export type HouseKind = 'house' | 'shop' | 'flats' | 'podium' | 'tower' | 'church' | 'belfry' | 'school' | 'court' | 'mall';
/** A box that may stand at any angle. `w` runs along its front, which looks towards (sin rot, cos rot). */
export interface House { x: number; z: number; w: number; d: number; h: number; rot: number; /** Where it starts: above the ground only for towers on a base. */ y: number; kind: HouseKind; floors: number; /** Which wall pictures it wears, above and at street level. */ layer: number; ground: number; tint: string; roof: 'gable' | 'flat'; cover: string; seed: number; name?: string; /** Has an address of its own, and so its own sign. */ named?: boolean }
type Style = 'dense' | 'town' | 'green' | 'city';
const STYLE: Record<Quarter, Style> = { Tondo: 'dense', Navotas: 'dense', Malabon: 'dense', Caloocan: 'dense', Valenzuela: 'town', Novaliches: 'town', Diliman: 'green', Cubao: 'city', Fairview: 'green', 'San Juan': 'town', Ortigas: 'city', Marikina: 'town', Pasig: 'dense', Cainta: 'town', Bonifacio: 'city', Pateros: 'dense', 'Parañaque': 'town', 'Las Piñas': 'town', Alabang: 'city', Muntinlupa: 'town', 'Bay City': 'city' };
/** Lots per style: widths, depths, floors, how far back from the pavement, how many rows deep, how wide the alleys are, and the gap between neighbours. */
const LOTS: Record<Style, { w: [number, number]; d: [number, number]; floors: [number, number]; set: number; rows: number; alley: number; gap: [number, number] }> = {
  dense: { w: [5.2, 8.6], d: [7, 9.6], floors: [1, 3], set: 0.35, rows: 4, alley: 2.3, gap: [0.14, 0.14] }, town: { w: [7, 11], d: [8, 11], floors: [1, 3], set: 1.1, rows: 4, alley: 3, gap: [0.2, 1.2] },
  green: { w: [10, 14], d: [9, 12], floors: [1, 2], set: 4, rows: 2, alley: 7, gap: [3, 5.5] }, city: { w: [9, 15], d: [9, 13], floors: [3, 6], set: 0.6, rows: 4, alley: 4, gap: [0.2, 1.5] },
};
const PAINT = ['#c98d7c', '#93aabd', '#a3b596', '#d6b088', '#d8c794', '#c9bfae', '#b7b1a6', '#d4b3b4', '#9dbab4', '#e6dcc4', '#b8abbd', '#cfd4d2', '#e0d6c8', '#bf967c', '#a8a59c', '#d3cbbb'], SOFT = ['#f2e8d6', '#e4d3b8', '#dfe6e0', '#efd9c8', '#d4dde6', '#f3efe4', '#e9cfc0', '#cfe0d2'], GLASSY = ['#c7d6de', '#aeb6bf', '#dfe5e6', '#cfc2a4', '#e6e9ea', '#b9c7cf'], ROOFS = ['#a8604f', '#8f5b4c', '#668872', '#66859c', '#b0957a', '#a8adaf', '#8b9092', '#b0745a', '#9c8a7c', '#bfc0ba'];
const FLOOR = 3.3;

const P = (h: { x: number; z: number; rot: number }, u: number, v: number): Pt => { const c = Math.cos(h.rot), s = Math.sin(h.rot); return [h.x + u * c + v * s, h.z - u * s + v * c]; };
export const spot = P;
type Box = { x: number; z: number; w: number; d: number; rot: number };
export const corners4 = (h: Box): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P(h, (a * h.w) / 2, (b * h.d) / 2));
/** Do two turned boxes overlap, or come closer than `gap`? */
export function across(a: Box, b: Box, gap = 0.1) {
  const dx = b.x - a.x, dz = b.z - a.z, far = (Math.sqrt(a.w * a.w + a.d * a.d) + Math.sqrt(b.w * b.w + b.d * b.d)) / 2 + gap; if (dx * dx + dz * dz > far * far) return false;
  // Along the walls of either box: is there a line between the two?
  const ca = Math.cos(a.rot), sa = Math.sin(a.rot), cb = Math.cos(b.rot), sb = Math.sin(b.rot), c = Math.abs(ca * cb + sa * sb), s = Math.abs(sa * cb - ca * sb);
  return Math.abs(dx * ca - dz * sa) < (a.w + c * b.w + s * b.d) / 2 + gap && Math.abs(dx * sa + dz * ca) < (a.d + s * b.w + c * b.d) / 2 + gap && Math.abs(dx * cb - dz * sb) < (b.w + c * a.w + s * a.d) / 2 + gap && Math.abs(dx * sb + dz * cb) < (b.d + s * a.w + c * a.d) / 2 + gap;
}
class Taken {
  private m = new Map<number, Box[]>(); private static C = 32;
  private cells(h: Box, f: (k: number) => boolean | void) { const r = Math.hypot(h.w, h.d) / 2, C = Taken.C; for (let i = Math.floor((h.x - r) / C); i <= Math.floor((h.x + r) / C); i++) for (let j = Math.floor((h.z - r) / C); j <= Math.floor((h.z + r) / C); j++) if (f(i * 4096 + j)) return true; return false; }
  add(h: Box) { this.cells(h, (k) => { const l = this.m.get(k); if (l) l.push(h); else this.m.set(k, [h]); }); }
  hits(h: Box, gap: number) { return this.cells(h, (k) => (this.m.get(k) || []).some((b) => across(h, b, gap))); }
}
/** Is this ground free of streets, water, parks and the old city? */
export function open(h: Box, room = 0.05) {
  // Both are distances, so one look from the middle often settles it.
  const half = Math.hypot(h.w, h.d) / 2, gap = Math.min(NEAR, roadGap(h.x, h.z)), wet = Math.max(-NEAR, riverDepth(h.x, h.z)); if (gap < Math.min(NEAR, Math.min(h.w, h.d) / 2 + room) || wet > Math.max(-NEAR, -3.2 - Math.min(h.w, h.d) / 2)) return false; if (gap - half >= room && wet + half < -3.2) return corners4(h).every(([x, z]) => Math.abs(x) < LAND.x - 14 && z > LAND.north + 14 && z < LAND.coast - 10 + coastShift(x) && outside(x, z)) && !inPark(h.x, h.z);
  const nw = Math.max(1, Math.ceil(h.w / 5)), nd = Math.max(1, Math.ceil(h.d / 5)), ok = (u: number, v: number) => { const [x, z] = P(h, u, v); return Math.abs(x) < LAND.x - 14 && z > LAND.north + 14 && z < LAND.coast - 10 + coastShift(x) && outside(x, z) && roadGap(x, z) >= room && riverDepth(x, z) < -3.2; };
  for (let i = 0; i <= nw; i++) for (const k of [-1, 1]) if (!ok((i / nw - 0.5) * h.w, (k * h.d) / 2)) return false; for (let j = 1; j < nd; j++) for (const k of [-1, 1]) if (!ok((k * h.w) / 2, (j / nd - 0.5) * h.d)) return false; return !inPark(h.x, h.z);
}
/** A point `t` metres along a line, and the way it runs there. */
export function along(pts: Pt[], t: number): { x: number; z: number; dx: number; dz: number } { let i = 1; for (; i < pts.length - 1; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (t <= l) break; t -= l; } const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; return { x: a[0] + dx * t, z: a[1] + dz * t, dx, dz }; }

/** Buildings that each stand once, close to a given place and facing the street there. */
interface Site { kind: HouseKind; near: Pt; w: number; d: number; h: number; floors: number; name?: string; layer: number; ground?: number; tint: string; roof?: 'gable' | 'flat'; cover?: string; set?: number; tower?: { w: number; d: number; floors: number; layer: number; tint: string } }
function sites(): Site[] {
  const church = (name: string, x: number, z: number, tint: string): Site => ({ kind: 'church', near: [x, z], w: 17, d: 34, h: 10, floors: 1, name, layer: F.plain, tint, roof: 'gable', cover: '#b0402f', set: 7 });
  const school = (name: string, x: number, z: number): Site => ({ kind: 'school', near: [x, z], w: 46, d: 40, h: 7, floors: 2, name, layer: F.siding, tint: '#f1e3b4', roof: 'gable', cover: '#b0402f', set: 2 }), court = (x: number, z: number, cover: string): Site => ({ kind: 'court', near: [x, z], w: 20, d: 32, h: 8, floors: 1, layer: F.plain, tint: '#e8e4da', roof: 'gable', cover, set: 2 });
  const mall = (name: string, x: number, z: number, tint: string): Site => ({ kind: 'mall', near: [x, z], w: 66, d: 44, h: 15, floors: 4, name, layer: F.ribbon, ground: F.shop, tint, set: 3 });
  const high = (x: number, z: number, floors: number, layer: number, tint: string, w = 24): Site => ({ kind: 'podium', near: [x, z], w: w + 8, d: w + 6, h: 9.9, floors: 3, layer: F.ribbon, ground: F.shop, tint: '#d9d6cf', set: 1.2, tower: { w, d: w - 2, floors, layer, tint } });
  return [
    mall('PERLAS MALL', -60, -900, '#e9ded0'), mall('ORTIGAS PLAZA', 210, -560, '#dfe5e6'), mall('BAYBAYIN MALL', 610, 245, '#efe4d2'), mall('KANLUNGAN CENTER', 980, -300, '#e6e0d6'),
    church('SAN ROQUE', -500, 110, '#efe2bd'), church('STO. NIÑO', 640, -560, '#f0e8d8'), church('SAN ISIDRO', 330, -960, '#e9d3b0'), church('STA. CLARA', -900, -560, '#f3efe4'), church('SAN ANDRES', 860, 130, '#ecdcc0'),
    school('TONDO HIGH SCHOOL', -700, 90), school('MARIKINA ELEMENTARY', 120, -1010), school('PARAÑAQUE CENTRAL SCHOOL', 740, 20), school('NOVALICHES HIGH SCHOOL', -830, -650), school('PASIG CENTRAL SCHOOL', 800, -840),
    court(-480, 210, '#3d6f9c'), court(-820, 60, '#3f7a56'), court(-960, -420, '#3d6f9c'), court(-300, -880, '#b0402f'), court(420, -800, '#3d6f9c'), court(700, -420, '#3f7a56'), court(860, 260, '#3d6f9c'), court(1040, -180, '#b0402f'),
    high(150, -440, 34, F.darkGlass, '#aeb6bf', 26), high(230, -430, 27, F.glass, '#c7d6de'), high(330, -470, 41, F.ribbon, '#dfe5e6', 26), high(420, -530, 22, F.balcony, '#efe4d2'), high(300, -620, 30, F.glass, '#b9c7cf'), high(180, -640, 19, F.stucco, '#e4d3b8'),
    high(490, -330, 38, F.glass, '#c7d6de', 26), high(560, -300, 29, F.balcony, '#f2e8d6'), high(640, -330, 45, F.darkGlass, '#b9c7cf', 28), high(600, -180, 33, F.ribbon, '#e6e9ea'), high(500, -160, 24, F.glass, '#cfd9dd'), high(690, -210, 26, F.balcony, '#dfe6e0'),
    high(-150, -860, 21, F.stucco, '#e9cfc0'), high(20, -800, 26, F.balcony, '#f3efe4'), high(120, -840, 18, F.ribbon, '#dfe5e6'), high(1040, -330, 28, F.glass, '#c7d6de'), high(1110, -200, 22, F.balcony, '#efd9c8'), high(1000, -420, 18, F.ribbon, '#dfe5e6'),
    high(480, 200, 24, F.balcony, '#f2e8d6'), high(560, 290, 30, F.glass, '#aec4cf'), high(680, 280, 20, F.balcony, '#e6e9ea'), high(-300, -480, 16, F.stucco, '#e4d3b8'), high(-560, -430, 15, F.balcony, '#dfe6e0'), high(-470, -240, 17, F.siding, '#e8ddd0'),
  ];
}

/** Everything a row of houses can stand along: the streets outside, and EDSA's outer side. */
const fronts = () => [...STREETS, ...RIM];
export function placeHouses(): House[] {
  const out: House[] = [], taken = new Taken(), rng = new Rng(20260);
  const face = (s: Street, side: 1 | -1, back: number) => beside(s, side * (s.half + s.walk + back)), stand = (p: ReturnType<typeof along>, side: 1 | -1, d: number, flip: boolean, w: number): Box => { const nx = side * p.dz, nz = -side * p.dx, k = flip ? 1 : -1; return { x: p.x + nx * k * (d / 2), z: p.z + nz * k * (d / 2), w, d, rot: Math.atan2(flip ? -nx : nx, flip ? -nz : nz) }; };
  const put = (h: House) => { out.push(h); if (h.y < 1) taken.add(h); return h; };
  // First the ones that have a place of their own.
  for (const q of sites()) {
    let best: Box | null = null, bd = 1e9; for (const s of fronts()) { if (Math.hypot(s.pts[0][0] - q.near[0], s.pts[0][1] - q.near[1]) > 420) continue; for (const side of s.sides) { const c = face(s, side, q.set ?? 1); for (let t = q.w / 2; t < c.len - q.w / 2; t += 5) { const b = stand(along(c.pts, t), side, q.d, false, q.w), d = Math.hypot(b.x - q.near[0], b.z - q.near[1]); if (d < bd && d < 240 && open(b, (q.set ?? 1) - 0.4) && !taken.hits(b, 1.5)) { best = b; bd = d; } } } }
    if (!best) continue; const seed = rng.next(); const at = best, whole: House = { ...best, h: q.h, y: 0, kind: q.kind, floors: q.floors, layer: q.layer, ground: q.ground ?? q.layer, tint: q.tint, roof: q.roof ?? 'flat', cover: q.cover ?? '#a9a7a2', seed, name: q.name }, part = (u: number, v: number, w: number, d: number, o: Partial<House> = {}) => { const [x, z] = P(at, u, v); out.push({ ...whole, name: undefined, x, z, w, d, ...o }); };
    if (q.kind === 'school') { taken.add(best); part(0, -best.d / 2 + 4.5, best.w, 9, { name: q.name }); for (const k of [-1, 1]) part(k * (best.w / 2 - 4.5), 4.6, 9, best.d - 9.2); } // three wings around a yard
    else if (q.kind === 'church') { taken.add(best); part(2.9, 0, best.w - 5.8, best.d, { name: q.name }); part(-best.w / 2 + 2.75, best.d / 2 - 2.9, 5.5, 5.5, { kind: 'belfry', h: 19, roof: 'flat' }); }
    else put(whole);
    if (q.tower) put({ ...best, w: q.tower.w, d: q.tower.d, y: q.h, h: q.tower.floors * FLOOR, kind: 'tower', floors: q.tower.floors, layer: q.tower.layer, ground: q.tower.layer, tint: q.tower.tint, roof: 'flat', cover: '#a9a7a2', seed });
  }
  const seen = new Map<string, Style>(), styleOf = (s: Street, side: 1 | -1) => { const k = s.name + s.pts[0] + side; let v = seen.get(k); if (!v) { const c = face(s, side, 14).pts, m = along(c.length ? c : s.pts, 40); seen.set(k, (v = STYLE[quarterAt(m.x, m.z)])); } return v; };
  // Then every street gets its rows, the ones along the pavement before those behind.
  for (let row = 0; row < 4; row++) for (const s of fronts()) for (const side of s.sides) {
    const style = styleOf(s, side), L = LOTS[style]; if (row >= L.rows) continue;
    const flip = row % 2 === 1, D = L.d[1], front = row === 0 ? L.set : row === 1 ? L.set + 2 * D + 0.25 : row === 2 ? L.set + 2 * D + 0.25 + L.alley : L.set + 4 * D + 0.5 + L.alley, c = face(s, side, front), wide = s.kind !== 'road', trade = row === 0 && (wide ? 0.78 : 0.3) * (style === 'green' ? 0.5 : 1);
    for (let t = 0.5, run = 0; t < c.len; ) {
      const shop = rng.chance(trade || 0), k = shop && wide ? 1.25 : 1, w = rng.range(...L.w) * k, d = Math.min(D, rng.range(...L.d)); if (t + w > c.len) break; const b = stand(along(c.pts, t + w / 2), side, d, flip, w);
      if (!open(b) || taken.hits(b, 0.1)) { t += 1.4; continue; }
      const bonus = shop && wide ? 1 : 0, floors = Math.min(L.floors[1] + bonus, rng.int(L.floors[0], L.floors[1]) + bonus), high = style === 'city' || floors > 3, gable = !high && (style === 'green' || floors < 3) && rng.chance(style === 'dense' ? 0.68 : 0.72);
      const layer = high ? rng.pick([F.stucco, F.siding, F.brick, F.balcony, F.ribbon]) : rng.pick(style === 'dense' ? [F.siding, F.brick, F.brick, F.siding, F.metal] : [F.siding, F.stucco, F.brick, F.siding]);
      put({ ...b, y: 0, h: floors * (high ? FLOOR : 2.95) + (gable ? 0 : 0.2), kind: shop ? 'shop' : floors > 3 ? 'flats' : 'house', floors, layer: shop && layer === F.metal ? F.brick : layer, ground: shop ? F.shop : layer, tint: rng.pick(style === 'dense' ? PAINT : style === 'city' ? (rng.chance(0.5) ? GLASSY : SOFT) : rng.chance(0.5) ? SOFT : PAINT), roof: gable ? 'gable' : 'flat', cover: rng.pick(ROOFS), seed: rng.next() });
      t += w + rng.range(...L.gap); if (++run % 5 === 0) t += style === 'dense' ? 2 : 1.6; // a way through to the alley behind
    }
  }
  return out;
}
let made: House[] | null = null;
/** All of them, worked out once. */
export const houses = () => (made ??= placeHouses());
