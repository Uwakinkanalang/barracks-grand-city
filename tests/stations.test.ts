import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateCity, groundHeight } from '../src/world/citymap';
import { corners4 } from '../src/world/barrio';
import { roadGap } from '../src/world/land';
import { landTriangles } from '../src/world/landMesh';
import { cables } from '../src/world/wires';
import { Nav } from '../src/world/nav';
import { EDGE, HALL, HALTS, RUN, footY, hallPosts, lift, spotAt, stairY, type Halt, type Side } from '../src/world/stations';
import { Physics, RAPIER, STEP } from '../src/game/physics';
import { Walker } from '../src/game/walker';

vi.setConfig({ testTimeout: 30000 });
const city = generateCity(), nav = new Nav(city); let phys: Physics; beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, landTriangles()); phys.world.step(); });
const all: [Halt, Side][] = HALTS.flatMap((h) => h.sides.map((s): [Halt, Side] => [h, s])), name = (h: Halt, s: Side) => `${h.line.id} ${h.stop.name} ${s.k}`;
/** Walk towards a place in the station until there, or until the time is up. */
function go(w: Walker, h: Halt, u: number, v: number, speed = 4.3, secs = 12) { const p = spotAt(h, u, v); let vy = -1.5; for (let t = 0; t < secs; t += STEP) { const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz); if (d < 0.15) return true; const k = Math.min(speed, d / STEP); vy -= 21 * STEP; w.move((dx / d) * k, vy, (dz / d) * k, STEP, groundHeight(w.x, w.z, w.y + 1)); if (w.grounded) vy = -1.5; phys.world.step(); } return false; }

describe('the stations', () => {
  it('have stairs from the pavement on both sides', () => { expect(HALTS.length).toBeGreaterThanOrEqual(11); for (const h of HALTS) expect(h.sides.map((s) => s.k).sort()).toEqual([-1, 1]); });
  it('put the foot of every stair on open ground, off the road', () => {
    const bad: string[] = [];
    for (const [h, s] of all) for (let w = s.b + RUN - 4; w <= s.b + RUN + 1; w += 0.5) for (const u of [s.u1, (s.u1 + s.u2) / 2, s.u2]) {
      const p = spotAt(h, u * s.k, w * s.g), at = `${name(h, s)} at ${w - s.b}`; if (Math.abs(groundHeight(p.x, p.z) - footY(s)) > 0.03) bad.push(`${at}: ground ${groundHeight(p.x, p.z).toFixed(2)}`); if (roadGap(p.x, p.z, false) < 0) bad.push(`${at}: on the road`);
      if (city.buildings.some((b) => b.solid && b.y < 3 && Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2)) bad.push(`${at}: in a building`); for (const e of city.edges) { const t = Math.max(0, Math.min(e.len, (p.x - e.x1) * e.dx + (p.z - e.z1) * e.dz)); if (Math.hypot(p.x - e.x1 - e.dx * t, p.z - e.z1 - e.dz * t) < e.half - 0.05) bad.push(`${at}: on ${e.name}`); }
    }
    expect([...new Set(bad)].slice(0, 8)).toEqual([]);
  });
  it('leave houses, props, posts and doors alone', () => {
    const bad: string[] = [], own = new Set(hallPosts().map((p) => `${p.x},${p.z}`));
    for (const [h, s] of all) { const inside = (x: number, z: number, pad: number, from = 0) => { const q = toLocal(h, x, z), u = q.u * s.k, w = q.v * s.g; return u > s.u1 - pad && u < s.u2 + pad && w > s.b + from - pad && w < s.b + RUN + pad; };
      for (const p of city.props) if (p.y < 2 && (['lamp', 'tree', 'palm', 'pole'].includes(p.type) ? inside(p.x, p.z, 0.25) : inside(p.x, p.z, 0.4, RUN - 4))) bad.push(`${name(h, s)}: ${p.type}`); for (const p of city.posts) if (!own.has(`${p.x},${p.z}`) && inside(p.x, p.z, p.w / 2, 0)) bad.push(`${name(h, s)}: post`); for (const p of city.pois) if (p.type !== 'station' && inside(p.x, p.z, 0.9, RUN - 6)) bad.push(`${name(h, s)}: door of ${p.name}`);
      for (const b of city.houses) if (corners4(b).some(([x, z]) => inside(x, z, 0.2))) bad.push(`${name(h, s)}: house`); }
    expect(bad).toEqual([]);
  });
  it('have no power line running through them', () => {
    const bad: string[] = []; for (const c of cables(city)) for (let i = 0; i <= 20; i++) { const t = i / 20, x = c.a[0] + (c.b[0] - c.a[0]) * t, z = c.a[2] + (c.b[2] - c.a[2]) * t, y = c.a[1] + (c.b[1] - c.a[1]) * t - c.sag * 4 * t * (1 - t); for (const [h, s] of all) { if (Math.abs(x - h.x) > 60 || Math.abs(z - h.z) > 60) continue; const q = toLocal(h, x, z), u = q.u * s.k, w = q.v * s.g; if (u < s.u1 - 0.2 || u > s.u2 + 0.2 || w < s.b - HALL || w > s.b + RUN) continue; const f = w > s.b ? stairY(h, s, w) : lift(h); if (y > f - 0.4 && y < f + 3.4) bad.push(name(h, s)); } }
    expect([...new Set(bad)]).toEqual([]);
  });
  it('can be walked up and down, at a jog and at a sprint', () => {
    const bad: string[] = [];
    for (const [h, s] of all) for (const speed of [4.3, 7.4]) { const w = new Walker(phys), m = ((s.u1 + s.u2) / 2) * s.k, a = spotAt(h, m, (s.b + RUN + 0.8) * s.g); w.place(a.x, groundHeight(a.x, a.z), a.z); if (!go(w, h, m, (s.b - 1) * s.g, speed)) bad.push(`${name(h, s)}: stuck going up at ${speed}`); else if (Math.abs(w.y - lift(h)) > 0.05) bad.push(`${name(h, s)}: hall at ${w.y.toFixed(2)}`); else if (!go(w, h, m, (s.b + RUN + 0.8) * s.g, speed) || w.y > 0.3) bad.push(`${name(h, s)}: stuck going down at ${speed}`); }
    expect(bad).toEqual([]);
  });
  it('let nobody past the gate without a ticket, and join the platforms where the line ends', () => {
    const bad: string[] = [];
    for (const [h, s] of all) { const w = new Walker(phys), a = spotAt(h, (7 + 1.2) * s.k, s.gate * s.g); w.place(a.x, lift(h), a.z); if (go(w, h, 5.6 * s.k, s.gate * s.g, 4, 2)) bad.push(`${name(h, s)}: walked through the gate`);
      const b = spotAt(h, 5.6 * s.k, 0); w.place(b.x, lift(h), b.z); for (const v of [-20, 20]) if (!go(w, h, 5.4 * s.k, v) || Math.abs(w.y - lift(h)) > 0.05) bad.push(`${name(h, s)}: platform blocked at ${v}`); }
    for (const h of HALTS.filter((q) => q.stop.end)) { const e = h.end, w = new Walker(phys), a = spotAt(h, 5.6, e * 20); w.place(a.x, lift(h), a.z); if (!go(w, h, 5.6, e * 25.2) || !go(w, h, -5.6, e * 25.2) || !go(w, h, -5.6, e * 20) || Math.abs(w.y - lift(h)) > 0.05) bad.push(`${h.stop.name}: no way across`); }
    expect(bad).toEqual([]);
  });
  it('have no edge to fall from, except to the tracks', () => {
    const bad: string[] = []; for (const [h, s] of all) for (const [u, v] of [[5.4, 30], [5.4, -30], [12, (s.b - 6) * s.g], [(s.u2 + 7) / 2, (s.b - 14) * s.g], [s.u2 + 4, (s.b - 5) * s.g]]) { const w = new Walker(phys), a = u === 5.4 ? spotAt(h, u * s.k, 0) : spotAt(h, ((s.u2 + 7) / 2) * s.k, (s.b - 4.6) * s.g); w.place(a.x, lift(h), a.z); go(w, h, u * s.k, v, 5, 7); if (w.y < lift(h) - 0.1) bad.push(`${name(h, s)}: fell going to ${u},${v}`); } expect(bad).toEqual([]);
  });
  it('keep people on the pavement out of the low end of the stairs', () => { for (const [h, s] of all) { const p = spotAt(h, ((s.u1 + s.u2) / 2) * s.k, (s.b + RUN - 2) * s.g); expect(nav.inside(p.x, p.z)).toBe(true); const q = spotAt(h, ((s.u1 + s.u2) / 2) * s.k, (s.b + RUN - 7) * s.g); expect(nav.inside(q.x, q.z)).toBe(false); expect(stairY(h, s, s.b + RUN - 7) - footY(s)).toBeGreaterThan(3); } });
  it('are on the map, with their name on signs that can be read', () => { for (const h of HALTS) { expect(city.pois.some((p) => p.type === 'station' && p.id === `${h.line.id}:${h.stop.name}`)).toBe(true); expect(city.signs.filter((q) => q.text.includes(h.stop.name)).length).toBeGreaterThan(3); } });
  it('leave a gap to the train that anyone can step over', () => { expect(EDGE - 1.95 - 1.38).toBeGreaterThan(0.05); expect(EDGE - 1.95 - 1.38).toBeLessThan(0.2); });
});
function toLocal(h: Halt, x: number, z: number) { const dx = x - h.x, dz = z - h.z; return { u: -dx * h.dz + dz * h.dx, v: dx * h.dx + dz * h.dz }; }
