import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Sight } from '../src/render/sight';
import { generateCity } from '../src/world/citymap';

/** A stand-in for the browser's canvas that draws nothing. */
function pen(c: object) { const own: Record<string, unknown> = { canvas: c, createImageData: (w: number, h: number) => { return { data: new Uint8ClampedArray(w * h * 4) }; }, getImageData: (_x: number, _y: number, w: number, h: number) => { return { data: new Uint8ClampedArray(w * h * 4) }; } }, other = () => { return { addColorStop() {} }; }; return new Proxy(own, { get: (o, k) => { return k in o ? o[k as string] : other; }, set: (o, k, v) => { o[k as string] = v; return true; } }); }
beforeAll(() => { vi.stubGlobal('document', { createElement: () => { const c = { width: 1, height: 1, getContext: () => pen(c) }; return c; } }); });
afterAll(() => { vi.unstubAllGlobals(); });

const all = { sees: () => true } as unknown as Sight;
describe('trees far away', () => {
  it('are drawn once each: as a model close by, as a flat picture beyond that', async () => {
    const { Props } = await import('../src/world/props'), city = generateCity(), props = new Props(city), cam = new THREE.PerspectiveCamera(), trees = city.props.filter((p) => p.type === 'tree' || p.type === 'palm'); props.setRange(1, 0);
    for (const [x, z] of [[0, 60], [-760, -640], [520, -300], [900, -900]]) {
      cam.position.set(x, 3, z); cam.updateMatrixWorld(); props.cull(cam, all, true); const far = props.faraway, eye = far.eye.value;
      const solid = (['tree', 'palm'] as const).reduce((s, k) => s + props.batches.get(k)!.meshes[0].count + props.batches.get(k)!.far[0].count, 0), at = far.mesh.geometry.getAttribute('aAt'); let flat = 0; for (let i = 0; i < at.count; i++) if (far.flat(Math.hypot(at.getX(i) - eye.x, at.getZ(i) - eye.z))) flat++;
      const beyond = trees.filter((t) => Math.hypot(t.x - x, t.z - z) >= far.end.value).length; expect(at.count).toBe(trees.length); expect(solid).toBeGreaterThan(0); expect(flat).toBeGreaterThan(300); expect(solid + flat + beyond).toBe(trees.length);
    }
  });
  it('take one draw for all of them, two triangles each', async () => {
    const { Props } = await import('../src/world/props'), props = new Props(generateCity()), g = props.faraway.mesh.geometry as THREE.InstancedBufferGeometry; expect(g.index!.count).toBe(6); expect(g.instanceCount).toBeGreaterThan(1500);
  });
});
