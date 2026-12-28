import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Sight } from '../src/render/sight';
import { Tiled } from '../src/render/tiled';

const camera = (x: number, z: number, yaw: number) => { const c = new THREE.PerspectiveCamera(62, 16 / 9, 0.12, 1100); c.position.set(x, 2, z); c.lookAt(x + Math.sin(yaw), 2, z + Math.cos(yaw)); c.updateMatrixWorld(); return c; };
/** Little squares all over a map of 1200 metres, and one long strip across it, in no particular order. */
function carpet() {
  const pos: number[] = [], idx: number[] = [], quad = (x: number, z: number, w: number, d: number) => { const i = pos.length / 3; pos.push(x, 0, z, x + w, 0, z, x + w, 0, z + d, x, 0, z + d); idx.push(i, i + 2, i + 1, i, i + 3, i + 2); };
  for (let i = 0; i < 1600; i++) { const k = (i * 617) % 1600; quad(((k % 40) - 20) * 30, (Math.floor(k / 40) - 20) * 30, 1, 1); } quad(-600, 50, 1200, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return new THREE.Mesh(g, new THREE.MeshBasicMaterial());
}
const triples = (a: ArrayLike<number>, from = 0, n = a.length) => { const s: string[] = []; for (let i = from; i < from + n; i += 3) s.push(`${a[i]},${a[i + 1]},${a[i + 2]}`); return s; };
const drawn = (t: Tiled) => { const s = new Set<string>(); for (let i = 0; i < t.runs.length; i += 2) triples(t.mesh.geometry.index!.array, t.runs[i], t.runs[i + 1]).forEach((q) => s.add(q)); return s; };

describe('a mesh over the whole map', () => {
  it('keeps every triangle when it puts them in order', () => {
    const m = carpet(), before = triples(m.geometry.index!.array).sort(); new Tiled(m); expect(triples(m.geometry.index!.array).sort()).toEqual(before);
  });
  it('draws a small part of the map, and leaves out nothing that is in the picture', () => {
    const m = carpet(), t = new Tiled(m), all = m.geometry.index!.count / 3, p = m.geometry.getAttribute('position'), v = new THREE.Vector3();
    for (const [x, z, yaw] of [[0, 0, 0], [200, -300, 1.2], [-450, 420, 4]]) {
      const c = camera(x, z, yaw), s = new Sight([]), f = new THREE.Frustum(); s.follow(c, true); t.cull(c.position, s, true); const on = drawn(t); expect(on.size).toBeLessThan(all * 0.45); expect(on.size).toBeGreaterThan(20);
      f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); for (const q of triples(m.geometry.index!.array)) if (!on.has(q)) for (const i of q.split(',')) expect(f.containsPoint(v.fromBufferAttribute(p, +i)), q).toBe(false);
    }
  });
  it('draws less of what is only worth seeing close by', () => {
    const t = new Tiled(carpet()), c = camera(0, 0, 0), s = new Sight([]); s.follow(c, true); t.cull(c.position, s, true); const far = drawn(t).size; t.setReach(150); t.cull(c.position, s, false); expect(drawn(t).size).toBeLessThan(far * 0.4); expect(drawn(t).size).toBeGreaterThan(5);
  });
  it('draws large pieces first, so that small ones laid on top stay on top', () => {
    const m = carpet(); new Tiled(m); const a = m.geometry.index!.array, p = m.geometry.getAttribute('position'), wide = (i: number) => Math.max(p.getX(a[i]), p.getX(a[i + 1]), p.getX(a[i + 2])) - Math.min(p.getX(a[i]), p.getX(a[i + 1]), p.getX(a[i + 2])); expect(wide(0)).toBe(1200); expect(wide(3)).toBe(1200); expect(wide(6)).toBe(1);
  });
  it('casts the shadow of all of it, seen or not', () => {
    const m = carpet(); m.castShadow = true; const t = new Tiled(m), c = camera(0, 0, 0), s = new Sight([]), none = null as never; s.follow(c, true); t.cull(c.position, s, true); const had = m.geometry.drawRange.count; m.onBeforeShadow(none, none, none, none, none, none, none); expect(m.geometry.drawRange.count).toBe(Infinity); expect(m.geometry.drawRange.start).toBe(0); m.onAfterShadow(none, none, none, none, none, none, none); expect(m.geometry.drawRange.count).toBe(had);
  });
});
