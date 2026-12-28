import { Rng } from '../core/math';
import { BLOCK_HALF, CURB, NX, blockX, blockZ, type BlockType, type CityData, type Prop } from './citymap';

/** Electric poles along the older streets, and the tangle of cables between them. */
export interface Cable { a: [number, number, number]; b: [number, number, number]; sag: number; w: number }
/** No cable hangs lower than this. */
export const SAG_FLOOR = 5.6;
/** How far from the middle of a block things stand beside the kerb. Worked out when asked for: this file and the city map need each other, so its numbers may not be there yet while loading. */
const off = () => BLOCK_HALF - 0.9, WANT: Partial<Record<BlockType, number[]>> = { H: [-30, 0, 30], C: [-30, 0, 30], A: [-30, 0, 30], GS: [-30, 30], I: [-30, 30], HQ: [-30, 30], GR: [-30, 30], PL: [-30, 30], HO: [-30, 30] };

type Bare = Omit<CityData, 'posts' | 'houses' | 'lines'>; type Posts = { x: number; z: number; w: number }[];
/** Is this spot beside the kerb clear of doors, gates, parked cars and everything that already stands there? */
function clear(city: Bare, posts: Posts) {
  const shops = city.signs.filter((s) => s.style === 'neon' && s.y < 6 && !s.blade), drives = city.ground.filter((g) => g.type === 'asphalt' && g.w < 12);
  return (x: number, z: number, alongX: boolean, room = 1.35) => !city.props.some((q) => Math.hypot(q.x - x, q.z - z) < room) && !city.pois.some((q) => Math.hypot(q.x - x, q.z - z) < 2.1) && !city.slots.some((q) => Math.hypot(q.x - x, q.z - z) < 2) && !posts.some((q) => Math.hypot(q.x - x, q.z - z) < q.w / 2 + 1.3) && !city.yards.some((y) => Math.abs(x - y.gate) < 6.5 && Math.abs(z - y.s) < 7)
    && (!alongX || (!shops.some((s) => Math.abs(s.x - x) < s.w / 2 + 0.3 && (z - s.z) * Math.cos(s.rot) > 0 && Math.abs(z - s.z) < 9) && !drives.some((g) => Math.abs(g.x - x) < g.w / 2 + 0.9 && Math.abs(Math.abs(g.z - z) - g.d / 2) < 5)));
}
export function placePoles(city: Bare, posts: Posts): Prop[] {
  const out: Prop[] = [], free = clear(city, posts), put = (c: number, r: number, alongX: boolean, side: number) => { const type = city.types[r * NX + c]; for (const t of WANT[type] || []) for (let k = 0; k < 40; k++) { const e = t + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5; if (Math.abs(e) > 33) continue; const x = blockX(c) + (alongX ? e : side * off()), z = blockZ(r) + (alongX ? side * off() : e); if (!free(x, z, alongX) || out.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) continue; out.push({ type: 'pole', x, y: CURB, z, rot: alongX ? 0 : Math.PI / 2, s: 1 }); if (out.length % 4 === 1) hung.push({ type: 'trafo', x, y: CURB + 5.1, z, rot: alongX ? 0 : Math.PI / 2, s: 1 }); break; } }, hung: Prop[] = [];
  for (const [r, side] of [[0, -1], [0, 1], [1, 1], [2, 1], [3, 1], [5, 1]]) for (let c = 0; c < NX; c++) put(c, r, true, side);
  for (const c of [0, 1, 6]) for (let r = 0; r < 6; r++) put(c, r, false, 1);
  return [...out, ...hung];
}
/** Food carts with plastic chairs on the pavements, laundry and blue drums behind the houses, steel water tanks on the roofs. */
export function placeLife(city: Bare, posts: Posts): Prop[] {
  const rng = new Rng(4107), out: Prop[] = [], free = clear(city, posts), hues = ['#d8432f', '#2f78b7', '#f0b62e', '#3b9a5b', '#e8782d'], gap = (x: number, z: number, d: number) => !out.some((q) => Math.hypot(q.x - x, q.z - z) < d);
  for (let r = 0; r < 6; r++) for (let c = 0; c < NX; c++) {
    const type = city.types[r * NX + c], n = type === 'C' ? 3 : type === 'PL' || type === 'P' ? 4 : type === 'A' || type === 'B' ? 2 : type === 'H' ? 1 : 0; let left = n;
    for (let k = 0; k < 30 && left; k++) { const side = rng.int(0, 3), t = rng.range(-29, 29), alongX = side < 2, s = side % 2 ? 1 : -1, x = blockX(c) + (alongX ? t : s * off()), z = blockZ(r) + (alongX ? s * off() : t); if (!free(x, z, alongX, 2.1) || !gap(x, z, 9)) continue; const rot = alongX ? (s > 0 ? Math.PI : 0) : s > 0 ? -Math.PI / 2 : Math.PI / 2; out.push({ type: 'cart', x, y: CURB, z, rot, s: 1, c: hues[rng.int(0, 4)] }); left--;
      for (const q of [-1.45, 1.55]) { const cx = alongX ? x + q : x, cz = alongX ? z : z + q; if (rng.chance(0.75) && free(cx, cz, alongX, 1.15)) out.push({ type: 'monobloc', x: cx, y: CURB, z: cz, rot: rot + rng.range(-0.5, 0.5), s: 1, c: rng.chance(0.6) ? '#f4f4f0' : ['#c9352b', '#2c6db0', '#2e8b57'][rng.int(0, 2)] }); } }
  }
  for (const b of city.buildings) if (b.solid && b.y < 1 && b.layer === 8 && b.w > 8) { const s = Math.sign(b.z - blockZ(Math.round(b.z / 90 + 3))) || 1, z = b.z - s * (b.d / 2 + 2.6); if (rng.chance(0.6)) out.push({ type: 'laundry', x: b.x + rng.range(-1.5, 1.5), y: CURB, z, rot: 0, s: 1 }); if (rng.chance(0.55)) { const n = rng.int(1, 3); for (let k = 0; k < n; k++) out.push({ type: 'drum', x: b.x - b.w / 2 + 0.7 + k * 0.68, y: CURB, z: b.z - s * (b.d / 2 + 0.45), rot: rng.next() * 6, s: 1 }); } }
  for (const b of city.buildings) if (b.solid && (b.roof === 'flat' || b.roof === 'parapet') && b.y + b.h > 6 && b.y + b.h < 24 && b.w > 7 && b.d > 7 && b.seed > 0.35) out.push({ type: 'watertank', x: b.x + b.w * (b.seed > 0.7 ? 0.3 : -0.3), y: b.y + b.h, z: b.z + b.d * 0.28, rot: 0, s: 1.05 });
  return out;
}

export function cables(city: CityData): Cable[] {
  const rng = new Rng(77), out: Cable[] = [], rows = new Map<string, Prop[]>(); for (const p of city.props) if (p.type === 'pole' && !p.out) { const k = p.rot ? 'z' + p.x.toFixed(1) : 'x' + p.z.toFixed(1); rows.set(k, [...(rows.get(k) || []), p]); }
  for (const [k, row] of rows) {
    const along = k[0] === 'x', q = (p: Prop) => (along ? p.x : p.z); row.sort((a, b) => q(a) - q(b));
    const pt = (p: Prop, y: number, off: number): [number, number, number] => (along ? [p.x, p.y + y, p.z + off] : [p.x + off, p.y + y, p.z]);
    row.forEach((p, i) => {
      const n = row[i + 1], d = n ? q(n) - q(p) : 99, slack = (d * d) / 1000; if (d < 47) { for (const o of [-0.75, 0, 0.75]) out.push({ a: pt(p, 9.02, o), b: pt(n, 9.02, o), sag: 0.35 + slack * 0.25, w: 0.02 }); const loose = rng.int(5, 8); for (let j = 0; j < loose; j++) { const o = -0.34 + rng.range(-0.12, 0.12), y = 7.05 + j * 0.13; out.push({ a: pt(p, y + rng.range(-0.05, 0.05), o), b: pt(n, y + rng.range(-0.05, 0.05), o), sag: Math.min(y + CURB - SAG_FLOOR - 0.12, 0.3 + slack * rng.range(0.25, 0.95)), w: rng.range(0.022, 0.05) }); } }
      // Lines that branch off to the houses.
      const near = city.buildings.filter((b) => b.solid && b.y < 1 && b.h > 6.6 && b.roof !== 'none' && Math.abs(p.x - b.x) - b.w / 2 < 12 && Math.abs(p.z - b.z) - b.d / 2 < 12); for (let j = 0; j < 3 && near.length; j++) { const b = near[Math.floor(rng.next() * near.length)], tx = Math.max(b.x - b.w / 2 + 0.6, Math.min(b.x + b.w / 2 - 0.6, p.x + rng.range(-7, 7))), tz = Math.max(b.z - b.d / 2 + 0.6, Math.min(b.z + b.d / 2 - 0.6, p.z + rng.range(-7, 7))); if (Math.abs(p.z - b.z) - b.d / 2 > Math.abs(p.x - b.x) - b.w / 2) out.push({ a: pt(p, 7.6, -0.2), b: [tx, 6.55, b.z + (Math.sign(p.z - b.z) * b.d) / 2], sag: 0.3, w: 0.022 }); else out.push({ a: pt(p, 7.6, -0.2), b: [b.x + (Math.sign(p.x - b.x) * b.w) / 2, 6.55, tz], sag: 0.3, w: 0.022 }); }
    });
  }
  return out;
}
