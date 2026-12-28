import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALL, furnish } from './rooms';

describe('floors', async () => {
  const { group, rooms } = await furnish();
  it.each(ALL)('are real boards or tiles from wall to wall in the %s', (kind) => {
    const R = rooms[kind], room = group.getObjectByName('room-' + kind)!, laid: THREE.Mesh[] = []; expect(room).toBeTruthy();
    room.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.MeshStandardMaterial).map && (m.material as THREE.MeshStandardMaterial).normalMap) laid.push(m); }); expect(laid.length).toBeGreaterThan(0);
    const box = new THREE.Box3(); for (const m of laid) box.union(new THREE.Box3().setFromObject(m)); expect(box.min.y).toBeGreaterThan(-0.02); expect(box.min.y).toBeLessThan(0.02); for (const [x, z] of [[box.min.x + 0.3, box.min.z + 0.3], [box.max.x - 0.3, box.max.z - 0.3], [R.door.x, R.door.z]]) expect(R.fits(x, z)).toBe(true); expect(R.fits(box.min.x - 0.3, R.z), 'reaches the wall').toBe(false);
  });
});
