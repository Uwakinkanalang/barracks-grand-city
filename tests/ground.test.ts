// @ts-nocheck
import fs from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CELL, FAR, GROUND, HIGH, WIDE, X0, Z0 } from '../server/ground.mjs';
import { generateCity, groundHeight } from '../src/world/citymap';

/** What stands where, in squares of a few metres: 0 a street or a field, 1 something low that a giant steps over, 2 something tall, 3 water. */
function survey() {
  const c = generateCity(), o = new Uint8Array(WIDE * HIGH), mark = (b, rot, k, room) => { const cs = Math.cos(rot), sn = Math.sin(rot), hx = b.w / 2 + room, hz = b.d / 2 + room, rx = Math.abs(cs) * hx + Math.abs(sn) * hz, rz = Math.abs(sn) * hx + Math.abs(cs) * hz; for (let j = Math.max(0, Math.floor((b.z - rz - Z0) / CELL)); j <= Math.min(HIGH - 1, Math.floor((b.z + rz - Z0) / CELL)); j++) for (let i = Math.max(0, Math.floor((b.x - rx - X0) / CELL)); i <= Math.min(WIDE - 1, Math.floor((b.x + rx - X0) / CELL)); i++) { const dx = X0 + (i + 0.5) * CELL - b.x, dz = Z0 + (j + 0.5) * CELL - b.z, u = dx * cs - dz * sn, v = dx * sn + dz * cs; if (Math.abs(u) < hx && Math.abs(v) < hz) o[j * WIDE + i] = Math.max(o[j * WIDE + i], k); } };
  const put = (b, rot) => { const tall = b.y + b.h > 9; if (b.y < 9) mark(b, rot, tall ? 2 : 1, tall ? 4.5 : 3); }; for (const b of c.buildings) if (b.solid) put(b, 0); for (const h of c.houses) if (h.kind !== 'court') put(h, h.rot); for (const p of c.posts) mark(p, p.rot, 1, 2.5);
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) if (groundHeight(X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL) < -0.6) o[j * WIDE + i] = 3; return o;
}
const packed = (o) => { const b = Buffer.alloc(Math.ceil(o.length / 4)); o.forEach((v, i) => { b[i >> 2] |= v << ((i & 3) * 2); }); return b; };

describe('the streets as the server knows them', () => {
  it('are those of the city. After changing the map, bake them again: BAKE=1 npx vitest run tests/ground.test.ts', () => { const now = packed(survey()); if (process.env.BAKE) { fs.writeFileSync('server/ground.bin', deflateRawSync(now, { level: 9 })); return; } expect(Buffer.compare(now, packed(GROUND.squares))).toBe(0); }, 30000);
  it('are open where cars drive, and closed where towers stand', () => { const c = generateCity(), tower = c.buildings.find((b) => b.solid && b.h > 60); expect(GROUND.at(tower.x, tower.z)).toBe(2); expect(GROUND.at(1e5, 0)).toBe(3); expect(GROUND.at(NaN, 0)).toBe(3); let open = 0, n = 0; for (const e of c.edges) { n++; if (GROUND.at((e.x1 + e.x2) / 2, (e.z1 + e.z2) / 2) < 2) open++; } expect(open / n).toBeGreaterThan(0.75); });
});
describe('finding a way for something very big', () => {
  const c = generateCity(), tower = c.buildings.filter((b) => b.solid && b.h > 40)[0], beside = (dx) => GROUND.near(tower.x + dx, tower.z, 60);
  const walk = (from, to) => { const l = GROUND.route(from.x, from.z, to.x, to.z); let worst = 0, far = 0, p = from; for (const q of l) { const d = Math.hypot(q.x - p.x, q.z - p.z); far += d; for (let t = 0; t <= d; t += 1) worst = Math.max(worst, GROUND.at(p.x + ((q.x - p.x) * t) / (d || 1), p.z + ((q.z - p.z) * t) / (d || 1))); p = q; } return { l, worst, far, end: p }; };
  it('goes around a tower, never through it', () => { const a = beside(-60), b = beside(60); expect(GROUND.clear(a.x, a.z, b.x, b.z)).toBe(false); const w = walk(a, b); expect(w.l.length).toBeGreaterThan(1); expect(w.worst).toBeLessThan(2); expect(Math.hypot(w.end.x - b.x, w.end.z - b.z)).toBeLessThan(CELL * 2); });
  it('goes straight where nothing is in the way', () => { let a = null; for (const e of c.edges) { if (Math.hypot(e.x2 - e.x1, e.z2 - e.z1) > 40 && GROUND.clear(e.x1, e.z1, e.x2, e.z2)) { a = e; break; } } expect(a).toBeTruthy(); expect(GROUND.route(a.x1, a.z1, a.x2, a.z2)).toEqual([{ x: a.x2, z: a.z2 }]); });
  it('gets as close as it can to somebody on top of a tower, or out on the water', () => { const a = beside(-60), w = walk(a, tower); expect(w.worst).toBeLessThan(2); expect(Math.hypot(w.end.x - tower.x, w.end.z - tower.z)).toBeLessThan(Math.max(tower.w, tower.d)); });
  it('is quick, also across half the city', () => { const a = GROUND.near(-300, -200, 80), b = GROUND.near(900, -900, 80), t = performance.now(); for (let i = 0; i < 5; i++) GROUND.route(a.x, a.z, b.x, b.z); expect((performance.now() - t) / 5).toBeLessThan(120); expect(walk(a, b).l.length).toBeGreaterThan(2); expect(FAR).toBeGreaterThan(200); });
  it('finds an open spot nearby, and says so when there is none', () => { const s = GROUND.near(tower.x, tower.z, 80); expect(GROUND.at(s.x, s.z)).toBe(0); expect(GROUND.near(1e6, 1e6, 40)).toBeNull(); });
});
it('checks every square a line touches, also where it only cuts a corner', () => { let worst = 0; const c = generateCity(); for (let i = 0; i < 400; i++) { const a = c.edges[(i * 37) % c.edges.length], b = c.edges[(i * 91 + 5) % c.edges.length], ax = a.x1, az = a.z1, d = Math.hypot(b.x2 - ax, b.z2 - az), k = Math.min(1, 120 / d), bx = ax + (b.x2 - ax) * k, bz = az + (b.z2 - az) * k, n = 2400; let free = true; for (let t = 0; t <= n && free; t++) if (GROUND.at(ax + ((bx - ax) * t) / n, az + ((bz - az) * t) / n) > 0) free = false; if (GROUND.clear(ax, az, bx, bz) && !free) worst++; } expect(worst).toBe(0); });
