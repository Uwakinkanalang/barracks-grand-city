import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PROP_BOX, Physics, RAPIER, STEP } from '../src/game/physics';
import { Walker } from '../src/game/walker';
import { generateCity, groundHeight } from '../src/world/citymap';

const city = generateCity(); let phys: Physics; vi.setConfig({ testTimeout: 20000 }); beforeAll(async () => { await RAPIER.init(); phys = new Physics(city, []); phys.world.step(); });
interface Box { x: number; z: number; hx: number; hz: number; c: number; s: number; name: string }
const solids: Box[] = [], cells = new Map<string, Box[]>(), CELL = 12;
const add = (x: number, z: number, hx: number, hz: number, rot: number, name: string) => { const b = { x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), name }, r = Math.hypot(hx, hz) + 1; solids.push(b); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const k = i + ',' + j; cells.get(k)?.push(b) ?? cells.set(k, [b]); } };
for (const b of city.buildings) if (b.y < 1.5) add(b.x, b.z, b.w / 2, b.d / 2, 0, 'building');
for (const p of city.props) { if (p.y > 1.5) continue; const s = PROP_BOX[p.type]; if (s) add(p.x, p.z, s[0] * p.s, s[2] * p.s, p.rot, p.type); else if (p.len) add(p.x, p.z, p.type === 'hedge' ? 0.45 : 0.1, p.len / 2, p.rot, p.type); }
/** Distance and direction from a solid to a point outside it. */
const away = (b: Box, x: number, z: number) => { const dx = x - b.x, dz = z - b.z, l = dx * b.c - dz * b.s, f = dx * b.s + dz * b.c, ql = Math.max(-b.hx, Math.min(b.hx, l)), qf = Math.max(-b.hz, Math.min(b.hz, f)), el = l - ql, ef = f - qf, d = Math.hypot(el, ef); return { d, x: d ? (el * b.c + ef * b.s) / d : 0, z: d ? (-el * b.s + ef * b.c) / d : 0 }; };
/** Spots where a person would touch things on two opposite sides. */
function tight(max: number) {
  const out: { x: number; z: number; wide: number; what: string }[] = [], seen = new Set<string>();
  for (const b of solids) { if (b.name === 'building' && Math.max(b.hx, b.hz) > 60) continue; const R = 0.75; for (let u = -b.hx - R; u <= b.hx + R; u += 0.15) for (let v = -b.hz - R; v <= b.hz + R; v += 0.15) {
    if (Math.abs(u) < b.hx && Math.abs(v) < b.hz) continue; const x = b.x + u * b.c + v * b.s, z = b.z - u * b.s + v * b.c, A = away(b, x, z); if (A.d < 0.2 || A.d > max / 2 + 0.08) continue;
    for (const o of cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) { if (o === b) continue; const B = away(o, x, z); if (B.d < 0.2 || Math.abs(A.d - B.d) > 0.08 || A.x * B.x + A.z * B.z > -0.6) continue; const wide = A.d + B.d; if (wide > max) continue; const k = Math.round(x) + ',' + Math.round(z); if (seen.has(k)) continue; seen.add(k); out.push({ x, z, wide: +wide.toFixed(2), what: [b.name, o.name].sort().join('+') }); }
  } } return out;
}
/** Farthest a person standing there can get by walking for a second in any direction. */
const escape = (x: number, z: number) => { let best = 0; for (let k = 0; k < 16 && best < 1.5; k++) { const w = new Walker(phys), a = k * Math.PI / 8; w.place(x, groundHeight(x, z) + 0.02, z); for (let i = 0; i < 70; i++) { w.move(Math.sin(a) * 4.3, -1.5, Math.cos(a) * 4.3, STEP, groundHeight(w.x, w.z, w.y + 1)); phys.world.step(); } best = Math.max(best, Math.hypot(w.x - x, w.z - z)); w.place(0, -80, 0); } return best; };

describe('narrow gaps', () => {
  it('are never left between a fence and a wall', () => { expect(tight(1.2).filter((t) => /fence|hedge/.test(t.what) && t.what !== 'fence+fence').map((t) => `${t.what} ${t.wide} m at ${t.x.toFixed()},${t.z.toFixed()}`)).toEqual([]); });
  it('can always be walked out of', () => { for (const t of tight(0.9)) expect(escape(t.x, t.z), `${t.what} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`).toBeGreaterThan(1); });
  it('let go of someone wedged between things that moved', () => {
    const x = 0, z = 200, y = groundHeight(x, z), P = [phys.box(x - 0.75, 1, z, 0.5, 1, 4), phys.box(x + 0.75, 1, z, 0.5, 1, 4)]; phys.world.step(); const w = new Walker(phys); w.place(x, y, z); expect(escape(x, z)).toBeLessThan(1); expect(w.squeezed).toBe(true); expect(w.free((a, b) => groundHeight(a, b))).toBe(true); expect(Math.hypot(w.x - x, w.z - z)).toBeLessThan(5.5); expect(w.squeezed).toBe(false); expect(escape(w.x, w.z)).toBeGreaterThan(1); for (const b of P) phys.world.removeCollider(b, false); phys.world.step();
  });
  it('do not count one wall, or a corner, as being wedged', () => { const x = 0, z = 200, P = [phys.box(x - 0.85, 1, z, 0.5, 1, 4), phys.box(x, 1, z - 0.85, 4, 1, 0.5)]; phys.world.step(); const w = new Walker(phys); w.place(x, groundHeight(x, z), z); expect(w.squeezed).toBe(false); for (const b of P) phys.world.removeCollider(b, false); phys.world.step(); });
});
