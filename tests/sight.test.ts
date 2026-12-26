import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { generateCity } from '../src/world/citymap';
import { Sight, type Solid } from '../src/render/sight';

const camera = (x: number, y: number, z: number, yaw: number, pitch = 0, fov = 62) => { const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.12, 1100); c.position.set(x, y, z); c.lookAt(x + Math.sin(yaw) * Math.cos(pitch), y + Math.sin(pitch), z + Math.cos(yaw) * Math.cos(pitch)); c.updateMatrixWorld(); return c; };
const wall: Solid = { x: 0, z: 20, w: 30, d: 4, top: 10 };

describe('what the camera can see', () => {
  it('leaves out what is behind it', () => {
    const s = new Sight([]); s.look(camera(0, 2, 0, 0)); expect(s.sees(0, 0, 30, 1, 2)).toBe(true); expect(s.sees(0, 0, -30, 1, 2)).toBe(false); expect(s.sees(60, 0, 5, 1, 2)).toBe(false);
  });
  it('leaves out what a building hides, and keeps what looks over or past it', () => {
    const s = new Sight([wall]); s.look(camera(0, 2, 0, 0)); expect(s.sees(0, 0, 60, 1, 3)).toBe(false); // right behind the wall
    expect(s.sees(0, 0, 60, 1, 40)).toBe(true); // a tower shows above it
    expect(s.sees(0, 0, 10, 1, 3)).toBe(true); // in front of it
    expect(s.sees(56, 0, 60, 1, 3)).toBe(true); // past its end
  });
  it('sees over a low roof from above', () => {
    const s = new Sight([wall]); s.look(camera(0, 30, 0, 0, -0.4)); expect(s.sees(0, 0, 60, 1, 3)).toBe(true); expect(s.sees(0, 0, 23.5, 0.3, 1)).toBe(false);
  });
  it('keeps things near the edges of the picture when a margin is asked for', () => {
    const s = new Sight([]), c = camera(0, 2, 0, 0); s.look(c); const half = Math.atan(Math.tan((31 * Math.PI) / 180) * (16 / 9)), a = half + 0.06, x = Math.sin(a) * 50, z = Math.cos(a) * 50; expect(s.sees(x, 0, z, 0.2, 2)).toBe(false); s.look(c, 0.12, 1.5); expect(s.sees(x, 0, z, 0.2, 2)).toBe(true);
  });
  it('looks again only after a few steps or a turn, and its answers hold until then', () => {
    const s = new Sight([wall]), c = camera(0, 2, 0, 0); expect(s.follow(c)).toBe(true); expect(s.follow(c)).toBe(false); expect(s.follow(camera(0.5, 2, 0, 0.03))).toBe(false); expect(s.follow(camera(0.5, 2, 0, 0.3))).toBe(true); expect(s.follow(camera(6, 2, 0, 0.3))).toBe(true); expect(s.follow(camera(6, 2, 0, 0.3, 0, 40))).toBe(true);
    // Whatever a camera at the edge of the tolerance sees was already let through.
    const a = new Sight([wall]), b = new Sight([wall]); a.follow(camera(0, 2, 0, 0)); for (const [x, z, yaw] of [[1, 0, 0.09], [-0.8, 0.6, -0.09], [0, 1.1, 0.05]]) { expect(a.follow(camera(x, 2, z, yaw))).toBe(false); b.look(camera(x, 2, z, yaw)); for (let i = -40; i <= 40; i++) for (const d of [12, 30, 60, 120]) if (b.sees(i * 2, 0, d, 0.5, 2)) expect(a.sees(i * 2, 0, d, 0.5, 2), `${i * 2},${d}`).toBe(true); }
  });
  it('never hides anything in the city that a sight line reaches', () => {
    const city = generateCity(), solids: Solid[] = city.buildings.filter((b) => b.solid && b.y < 1).map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, top: b.y + b.h })), s = new Sight(solids); let seen = 0, hidden = 0; const wrong: string[] = [];
    /** Whether the straight line from the eye to a point misses every building. */
    const open = (e: THREE.Vector3, x: number, y: number, z: number) => !solids.some((b) => { let t0 = 0, t1 = 0.9999; for (const [o, d, lo, hi] of [[e.x, x - e.x, b.x - b.w / 2, b.x + b.w / 2], [e.z, z - e.z, b.z - b.d / 2, b.z + b.d / 2], [e.y, y - e.y, -1, b.top]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; } const p = (lo - o) / d, q = (hi - o) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } return t0 < t1; });
    for (const [x, y, z, yaw, pitch] of [[2, 3, 60, 0, 0], [-180, 3, 60, 1.57, -0.1], [47, 9, 0, 3, -0.3], [0, 40, 340, 3.1, -0.3], [268, 3, -16, 3.1, 0.1], [-268, 2, 135, -1.2, 0]]) {
      const c = camera(x, y, z, yaw, pitch), f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); s.look(c);
      for (const p of city.props) { const r = 1, h = p.type === 'lamp' ? 7 : 3, ok = s.sees(p.x, p.y, p.z, r, h); if (ok) { seen++; continue; } hidden++; for (const [ox, oy, oz] of [[0, h * 0.97, 0], [0, h * 0.5, 0], [0.95, h * 0.9, 0], [-0.95, h * 0.9, 0], [0, h * 0.9, 0.95], [0, h * 0.9, -0.95], [0, 0.3, 0]]) { const q = new THREE.Vector3(p.x + ox, p.y + oy, p.z + oz); if (f.containsPoint(q) && open(c.position, q.x, q.y, q.z)) wrong.push(`${p.type} ${p.x.toFixed(1)},${p.z.toFixed(1)} from ${x},${z}`); } }
    }
    { const by = new Map<string, number>(); for (const w of wrong) { const k = w.split(' ')[0] + ' from ' + w.split('from ')[1]; by.set(k, (by.get(k) || 0) + 1); } expect([...by].map((q) => q.join(': ')).join(' | ')).toBe(''); } expect(hidden).toBeGreaterThan(seen * 2); // and it does leave out most of the city
  });
});
