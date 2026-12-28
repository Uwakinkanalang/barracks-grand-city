import * as THREE from 'three';
import { Rng } from '../core/math';
import type { MeshBuilder } from '../render/shared';
import { BANK, DECKS, KERB, LAND, RAIL_H, RIVERS, STREETS, WALLS, WALL_H, XS, ZS, bend, coastShift, crossing, footways, islands, landHeight, leaves, meeting, offset, riverDepth, shores, type Pt, type Street } from './land';

/** Draws the ground outside EDSA: land, river banks, winding roads, pavements, road paint and bridges. */
export interface Tri { pos: Float32Array; idx: Uint32Array }
type V = [number, number, number];
/** A flat band between two lines that bend together. */
function band(m: MeshBuilder, a: Pt[], b: Pt[], y: number, color = '#fff') { for (let i = 1; i < a.length; i++) { const [p, q, r, s] = [a[i - 1], a[i], b[i], b[i - 1]]; const up = (r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0]) > 0, l = up ? [p, q, r, s] : [s, r, q, p]; m.quad([l[0][0], y, l[0][1]], [l[1][0], y, l[1][1]], [l[2][0], y, l[2][1]], [l[3][0], y, l[3][1]], [0, 1, 0], l.flat(), color); } }
const disc = (m: MeshBuilder, [x, z]: Pt, r: number, y: number, color = '#fff', n = 14) => { const p = (k: number): V => [x + Math.cos((k / n) * 6.2832) * r, y, z - Math.sin((k / n) * 6.2832) * r]; for (let k = 0; k < n; k += 2) { const l = [[x, y, z], p(k), p(k + 1), p(k + 2)]; m.quad(l[0], l[1], l[2], l[3], [0, 1, 0], l.flatMap((q) => [q[0], q[2]]), color); } };

/** The three pieces of land, as triangles that face up. */
function plains(): { p: Pt[]; idx: number[] }[] {
  return shores().map((l) => { const tri = THREE.ShapeUtils.triangulateShape(l.map(([x, z]) => new THREE.Vector2(x, z)), []), idx: number[] = []; for (const [a, b, c] of tri) { const [A, B, C] = [l[a], l[b], l[c]]; if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0) idx.push(a, c, b); else idx.push(a, b, c); } return { p: l, idx }; });
}
/** River beds and banks: rows of points across the river, as deep as the ground really is there. */
function beds() {
  const pos: number[] = [], idx: number[] = []; for (const r of RIVERS) { const h = r.half, cols = [-h - 1.5, -h, -h + BANK / 2, -h + BANK, -h * 0.4, h * 0.4, h - BANK, h - BANK / 2, h, h + 1.5], lines = cols.map((u) => offset(r.pts, u)), base = pos.length / 3; for (let i = 0; i < r.pts.length; i++) for (let j = 0; j < cols.length; j++) { const [x, z] = lines[j][i], past = z - LAND.coast - coastShift(x); pos.push(x, past > 6 ? -5 : Math.min(landHeight(x, z, -50), -0.02 - (j && j < 9 ? 0 : 0.03)), z); } for (let i = 0; i < r.pts.length - 1; i++) for (let j = 0; j < cols.length - 1; j++) { const a = base + i * cols.length + j, b = a + cols.length; idx.push(a, a + 1, b, b, a + 1, b + 1); } }
  const up = (a: number, b: number, c: number) => (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]) - (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) > 0; for (let i = 0; i < idx.length; i += 3) if (!up(idx[i], idx[i + 1], idx[i + 2])) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; return { pos, idx };
}
/** What cars and feet stand on outside EDSA. */
export function landTriangles(): Tri[] { const b = beds(); return [...plains().map((l) => ({ pos: new Float32Array(l.p.flatMap(([x, z]) => [x, 0, z])), idx: new Uint32Array(l.idx) })), { pos: new Float32Array(b.pos), idx: new Uint32Array(b.idx) }]; }

/** Greens: which squares of the street grid are parks. */
export const PARKS: [number, number][] = [[-838, -793], [-484, -911], [77, -911], [720, -439], [956, -911], [-956, -28], [602, 248], [220, -557]];
/** The ground inside a square of the grid, pulled in by `inset` metres from the middle of the streets around it. */
export function plot(cx: number, cz: number, inset: number, n = 5): Pt[][] { const i = XS.findIndex((x) => x > cx) - 1, j = ZS.findIndex((z) => z > cz) - 1, [x0, x1, z0, z1] = [XS[i] + inset, XS[i + 1] - inset, ZS[j] + inset, ZS[j + 1] - inset]; return Array.from({ length: n + 1 }, (_, a) => Array.from({ length: n + 1 }, (_, b) => bend(x0 + ((x1 - x0) * b) / n, z0 + ((z1 - z0) * a) / n))); }

export function drawLand(G: Record<'asphalt' | 'walk' | 'grass' | 'yard', MeshBuilder>, solid: MeshBuilder) {
  const C = new THREE.Color(), rng = new Rng(311);
  for (const l of plains()) { const m = G.yard, base = m.pos.length / 3; C.set('#cfc6b4'); for (const [x, z] of l.p) { m.pos.push(x, -0.03, z); m.nor.push(0, 1, 0); m.uv.push(x, z); m.col.push(C.r, C.g, C.b); } for (const k of l.idx) m.idx.push(base + k); }
  { const b = beds(), m = G.walk, base = m.pos.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setIndex(b.idx); g.computeVertexNormals(); const n = g.getAttribute('normal'); for (let i = 0; i < b.pos.length; i += 3) { const y = b.pos[i + 1]; C.set(y < -0.9 ? '#4d5146' : y < -0.4 ? '#7f7c70' : '#aaa598'); m.pos.push(b.pos[i], y, b.pos[i + 2]); m.nor.push(n.getX(i / 3), n.getY(i / 3), n.getZ(i / 3)); m.uv.push(b.pos[i], b.pos[i + 2]); m.col.push(C.r, C.g, C.b); } for (const k of b.idx) m.idx.push(base + k); }
  for (const [x, z] of PARKS) { const p = plot(x, z, 11); for (let a = 1; a < p.length; a++) band(G.grass, p[a - 1], p[a], 0.012); }
  // Roads lie a hair above each other, so that crossings do not flicker.
  STREETS.forEach((s, i) => band(G.asphalt, offset(s.pts, -s.half), offset(s.pts, s.half), 0.004 + (i % 4) * 0.0016, s.kind === 'road' ? '#c9c4bb' : '#fff'));
  const ends = new Set(STREETS.flatMap((s) => [s.a, s.b])); for (const k of ends) disc(G.asphalt, crossing(k), Math.max(...meeting(k).map((s) => s.half)) * 1.12, 0.011, meeting(k).every((s) => s.kind === 'road') ? '#c9c4bb' : '#fff');
  for (const [list, dark] of [[footways(), false], [islands(), true]] as const) for (const c of list) {
    const L = offset(c.pts, -c.w / 2), R = offset(c.pts, c.w / 2), kerb = (l: Pt[], k: number) => { for (let i = 1; i < l.length; i++) { const [a, b] = k > 0 ? [l[i], l[i - 1]] : [l[i - 1], l[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; G.walk.quad([a[0], -0.05, a[1]], [b[0], -0.05, b[1]], [b[0], KERB, b[1]], [a[0], KERB, a[1]], [-(b[1] - a[1]) / d, 0, (b[0] - a[0]) / d], [0, 0, d, 0, d, 0.3, 0, 0.3], dark ? (i % 2 ? '#e8c53a' : '#33332f') : '#c9c5bb'); } }; band(G.walk, L, R, KERB, dark ? '#8f9a78' : '#fff'); kerb(L, -1); kerb(R, 1); kerb([L[0], R[0]], 1); kerb([R.at(-1)!, L.at(-1)!], 1);
  }
  for (const w of WALLS) solid.box(w.x, -0.4, w.z, w.w, WALL_H + 0.4, w.len + 0.1, rng.chance(0.2) ? '#a9a394' : '#bdb7a8', { rot: Math.atan2(w.dx, w.dz) });
  for (const d of DECKS) {
    const rot = Math.atan2(d.dx, d.dz), x = d.x + (d.dx * d.len) / 2, z = d.z + (d.dz * d.len) / 2; solid.box(x, -1.15, z, d.r * 2, 1.12, d.len + 0.2, '#9c988d', { rot, noTop: true, bottom: true });
    for (const k of [1, -1]) { const o = k * (d.r - 0.15), px = x - d.dz * o, pz = z + d.dx * o; solid.box(px, -0.05, pz, 0.3, 0.5, d.len + 0.1, '#c8c3b4', { rot }); solid.box(px, RAIL_H - 0.16, pz, 0.22, 0.16, d.len + 0.1, '#3f7f86', { rot, bottom: true }); for (let t = 1; t < d.len; t += 2.4) solid.box(d.x + d.dx * t - d.dz * o, 0.4, d.z + d.dz * t + d.dx * o, 0.14, RAIL_H - 0.5, 0.14, '#3f7f86', { rot }); }
    for (const q of [0.25, 0.75]) { const cx = d.x + d.dx * d.len * q, cz = d.z + d.dz * d.len * q; if (riverDepth(cx, cz) > BANK) solid.box(cx, -5, cz, d.r * 1.7, 4, 1.3, '#8b877c', { rot, noTop: true }); }
  }
}

/** Lines, zebra crossings and yellow boxes, bent along with the streets. */
export function paintLand(m: MeshBuilder) {
  const Y = 0.024, white = '#d9d9d2', yellow = '#d6a52c';
  const dash = (s: Street, off: number, w: number, on: number, gap: number, from: number, to: number, c: string) => { const l = offset(s.pts, off), at = [0]; for (let i = 1; i < l.length; i++) at.push(at[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); for (let t = from; t < at.at(-1)! - to; t += on + gap) for (let i = 1; i < l.length; i++) { const a = Math.max(t, at[i - 1]), b = Math.min(t + on, at[i], at.at(-1)! - to); if (b - a < 0.05) continue; const L = at[i] - at[i - 1], dx = (l[i][0] - l[i - 1][0]) / L, dz = (l[i][1] - l[i - 1][1]) / L, k = (a + b) / 2 - at[i - 1]; m.flat(l[i - 1][0] + dx * k, l[i - 1][1] + dz * k, w, b - a + 0.02, Y, c, Math.atan2(dx, dz)); } };
  const clear = (s: Street, k: number) => { let r = 0; for (const q of meeting(k)) if (q !== s) { const d = leaves(s, k), e = leaves(q, k), x = Math.abs(d[0] * e[1] - d[1] * e[0]); if (x > 0.45) r = Math.max(r, (q.half + s.half * Math.abs(d[0] * e[0] + d[1] * e[1])) / x); } return r; };
  for (const s of STREETS) {
    const ra = clear(s, s.a) + (s.a ? 1 : 1), rb = clear(s, s.b) + 1, big = s.kind !== 'road';
    if (s.kind === 'avenue') { for (const o of [-0.17, 0.17]) dash(s, o, 0.12, 400, 1, ra + 6, rb + 6, yellow); for (const o of [-3.85, 3.85]) dash(s, o, 0.13, 3, 4.5, ra + 7, rb + 7, white); }
    else if (s.kind === 'boulevard') { for (const o of [-5.3, 5.3]) dash(s, o, 0.13, 3, 4.5, ra + 7, rb + 7, white); for (const o of [-1.35, 1.35]) dash(s, o, 0.12, 400, 1, ra + 6, rb + 6, yellow); }
    else dash(s, 0, 0.11, 2.4, 5.2, ra + 4, rb + 4, '#c9c7bd');
    for (const [k, r, dir] of [[s.a, ra, 1], [s.b, rb, -1]] as const) { const all = meeting(k); if (all.length < 3) continue; const l = leaves(s, k), [x, z] = crossing(k), rot = Math.atan2(l[0], l[1]), w = s.half - 1; if (!big && all.every((q) => q.kind === 'road') && (k * 7) % 3) continue; for (let o = -w; o <= w; o += 1.25) m.flat(x + l[0] * (r + 1.6) - l[1] * o, z + l[1] * (r + 1.6) + l[0] * o, 0.62, 2.6, Y, white, rot); if (big) { const o = dir > 0 ? -s.half / 2 : -s.half / 2; m.flat(x + l[0] * (r + 3.9) - l[1] * o, z + l[1] * (r + 3.9) + l[0] * o, s.half - 0.8, 0.4, Y, white, rot); } }
  }
  // Yellow boxes where the big streets meet.
  for (const k of new Set(STREETS.flatMap((s) => [s.a, s.b]))) { const all = meeting(k); if (all.length < 4 || all.filter((s) => s.kind !== 'road').length < 2) continue; const [x, z] = crossing(k), l = leaves(all[0], k), r = Math.min(...all.map((s) => s.half)) * 0.92, rot = Math.atan2(l[0], l[1]); for (const q of [-1, 1]) { m.flat(x + l[0] * q * r, z + l[1] * q * r, r * 2, 0.16, Y + 0.002, yellow, rot); m.flat(x - l[1] * q * r, z + l[0] * q * r, 0.16, r * 2, Y + 0.002, yellow, rot); } for (let c = -r * 1.6; c <= r * 1.61; c += r * 0.4) for (const q of [1, -1]) { const len = (r * 2 - Math.abs(c)) * 1.414 - 0.3; if (len > 0.6) { const u = c / 2, v = (q * c) / 2; m.flat(x - l[1] * u + l[0] * v, z + l[0] * u + l[1] * v, 0.12, len, Y + 0.002, yellow, rot + (q * Math.PI) / 4); } } }
}
