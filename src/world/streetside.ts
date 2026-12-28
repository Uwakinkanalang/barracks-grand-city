import { Rng } from '../core/math';
import { along, houses, spot } from './barrio';
import type { LampLight, Prop, PropType, SignDef } from './citymap';
import { KERB, LAND, PARKS, RIM, RIVERS, STREETS, beside, coastShift, inPark, offset, onDeck, onPavement, outside, plot, quarterAt, riverDepth, roadGap, type Pt } from './land';
import { cleared } from './plaza';
import { SAG_FLOOR, type Cable } from './wires';

/** How far the crown or post of each kind reaches to the sides. */
const REACH: Partial<Record<PropType, number>> = { lamp: 0.25, palm: 0.5, tree: 2.1, pole: 0.2 };
/** Lamps, trees, electric poles and their wires in the wider city. None of them stands before one of the given signs. */
export function streetside(signs: readonly SignDef[] = []): { props: Prop[]; lights: LampLight[]; lines: Cable[] } {
  const props: Prop[] = [], lights: LampLight[] = [], lines: Cable[] = [], rng = new Rng(808), cells = new Map<string, Pt[]>(), C = 6;
  const near = (x: number, z: number, r: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b] of cells.get(Math.floor(x / C) + i + ',' + (Math.floor(z / C) + j)) || []) if ((a - x) ** 2 + (b - z) ** 2 < r * r) return true; return false; }, mark = (x: number, z: number) => { const k = Math.floor(x / C) + ',' + Math.floor(z / C), l = cells.get(k); if (l) l.push([x, z]); else cells.set(k, [[x, z]]); };
  // Houses, in squares, to keep trees out of them.
  const H = new Map<string, ReturnType<typeof houses>>(), B = 40; for (const h of houses()) { const r = Math.hypot(h.w, h.d) / 2 + 2; for (let i = Math.floor((h.x - r) / B); i <= Math.floor((h.x + r) / B); i++) for (let j = Math.floor((h.z - r) / B); j <= Math.floor((h.z + r) / B); j++) { const k = i + ',' + j, l = H.get(k); if (l) l.push(h); else H.set(k, [h]); } }
  const inHouse = (x: number, z: number, r: number) => (H.get(Math.floor(x / B) + ',' + Math.floor(z / B)) || []).some((h) => { const c = Math.cos(h.rot), s = Math.sin(h.rot), dx = x - h.x, dz = z - h.z; return Math.abs(dx * c - dz * s) < h.w / 2 + r && Math.abs(dx * s + dz * c) < h.d / 2 + r; });
  const hides = (type: PropType, x: number, z: number, s: number) => signs.some((q) => { const dx = x - q.x, dz = z - q.z; if (dx * dx + dz * dz > 400) return false; const out = dx * Math.sin(q.rot) + dz * Math.cos(q.rot); return out > 0 && out < 9.2 && Math.abs(dx * Math.cos(q.rot) - dz * Math.sin(q.rot)) < q.w / 2 + (REACH[type] || 0) * s; });
  const put = (type: PropType, x: number, z: number, rot: number, s: number, y: number, room: number) => { if (hides(type, x, z, s) || near(x, z, room) || inHouse(x, z, 0.35)) return null; mark(x, z); if (cleared(type, x, z)) return null; /* after marking it, so that everything around stays where it was */ const p: Prop = { type, x, y, z, rot, s, out: true }; props.push(p); return p; };
  const kerb = (x: number, z: number) => outside(x, z) && onPavement(x, z) && !onDeck(x, z) && roadGap(x, z, false) > 0.35 && Math.abs(x) < LAND.x - 8 && z > LAND.north + 8;
  for (const s of [...STREETS, ...RIM]) for (const side of s.sides) {
    const c = beside(s, side * (s.half + 0.75)), wide = s.kind !== 'road', green = ['Diliman', 'Fairview', 'Alabang', 'Bonifacio'].includes(quarterAt(...s.pts[Math.floor(s.pts.length / 2)])); if (c.len < 14) continue;
    const at = (t: number) => { const p = along(c.pts, t); return { ...p, nx: side * p.dz, nz: -side * p.dx }; }; // n looks towards the road
    if (wide || side === s.sides[0]) for (let t = wide && side < 0 ? 24 : 8; t < c.len - 4; t += wide ? 33 : 36) { const p = at(t); if (kerb(p.x, p.z) && put('lamp', p.x, p.z, Math.atan2(p.nx, p.nz), 1, KERB, 1.2)) lights.push({ x: p.x + p.nx * 2.4, y: 7.1, z: p.z + p.nz * 2.4, color: wide ? '#ffd9a0' : '#ffe6c2', size: 1.5, reach: wide ? 19 : 16 }); }
    if (!wide && side === s.sides.at(-1)) { let last: Prop | null = null; for (let t = 5; t < c.len - 3; t += 31) { let q: Prop | null = null; for (const o of [0, 5, -5]) { const p = at(Math.max(4, Math.min(c.len - 3, t + o))); if (!q && kerb(p.x, p.z)) q = put('pole', p.x, p.z, Math.atan2(-p.dz, p.dx), 1, KERB, 1.2); } if (q) { if (last) wires(last, q); if (rng.chance(0.3)) props.push({ type: 'trafo', x: q.x, y: KERB + 5.1, z: q.z, rot: q.rot, s: 1, out: true }); drop(q); } last = q; } }
    if (wide || green) for (let t = 14; t < c.len - 6; t += wide ? 16.5 : 14) { const p = at(t); if (kerb(p.x, p.z)) put(s.kind === 'boulevard' ? 'palm' : rng.chance(0.75) ? 'tree' : 'palm', p.x, p.z, rng.next() * 6, rng.range(0.72, 1.02), KERB, 3.2); }
  }
  function wires(p: Prop, n: Prop) { const pt = (q: Prop, y: number, o: number): [number, number, number] => [q.x + Math.sin(q.rot) * o, q.y + y, q.z + Math.cos(q.rot) * o], d = Math.hypot(p.x - n.x, p.z - n.z), slack = (d * d) / 1000; for (const o of [-0.75, 0, 0.75]) lines.push({ a: pt(p, 9.02, o), b: pt(n, 9.02, o), sag: 0.35 + slack * 0.25, w: 0.02 }); for (let j = 0, m = rng.int(4, 7); j < m; j++) { const o = -0.34 + rng.range(-0.12, 0.12), y = 7.05 + j * 0.13; lines.push({ a: pt(p, y, o), b: pt(n, y, o), sag: Math.min(y + KERB - SAG_FLOOR - 0.12, 0.3 + slack * rng.range(0.25, 0.95)), w: rng.range(0.022, 0.05) }); } }
  /** Lines that branch off to the houses around a pole. */
  function drop(p: Prop) { const l = (H.get(Math.floor(p.x / B) + ',' + Math.floor(p.z / B)) || []).filter((h) => h.h > 5.4 && h.y < 1 && h.kind !== 'court' && Math.hypot(h.x - p.x, h.z - p.z) < 19); for (let k = 0; k < 3 && l.length; k++) { const h = l[Math.floor(rng.next() * l.length)], u = Math.max(-h.w / 2 + 0.5, Math.min(h.w / 2 - 0.5, rng.range(-4, 4))), [x, z] = spot(h, u, h.d / 2 + 0.02); lines.push({ a: [p.x, p.y + 7.6, p.z], b: [x, Math.min(h.h - 0.3, 6.55), z], sag: 0.3, w: 0.022 }); } }
  // Greens, gardens and the river bank.
  const dry = (x: number, z: number, g: number) => outside(x, z) && Math.abs(x) < LAND.x - 10 && z > LAND.north + 10 && z < LAND.coast - 12 + coastShift(x) && roadGap(x, z) > g && riverDepth(x, z) < -2.6;
  for (const [x, z] of PARKS) { const g = plot(x, z, 9, 6).flat(); for (let k = 0; k < 46; k++) { const a = rng.pick(g), b = rng.pick(g), t = rng.next(), px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t; if (inPark(px, pz) && dry(px, pz, 1.5)) put(rng.chance(0.8) ? 'tree' : 'palm', px, pz, rng.next() * 6, rng.range(0.9, 1.35), 0, 5); } }
  for (let k = 0; k < 5200; k++) { const x = rng.range(-LAND.x, LAND.x), z = rng.range(LAND.north, LAND.coast), q = quarterAt(x, z); if (!dry(x, z, 1) || !rng.chance(q === 'Diliman' || q === 'Fairview' ? 1 : 0.42) || inHouse(x, z, 1.1)) continue; put(rng.chance(0.7) ? 'tree' : 'palm', x, z, rng.next() * 6, rng.range(0.6, 1.05), 0, 4.2); }
  for (const r of RIVERS) for (const k of [1, -1]) { const l = offset(r.pts, k * (r.half + 4.2)), L = l.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0); for (let t = 8; t < L; t += 19) { const p = along(l, t); if (dry(p.x, p.z, 1.2)) put(rng.chance(0.55) ? 'palm' : 'tree', p.x, p.z, rng.next() * 6, rng.range(0.75, 1.1), 0, 4); } }
  return { props, lights, lines };
}
