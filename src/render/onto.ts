import * as THREE from 'three';

/** A point on the page as the camera sees it, not yet divided by its distance `w`, which is negative behind the camera. */
export type Spot = [number, number, number];
const v = new THREE.Vector4();
/** Where a point in the world lands on a page of `w` by `h` pixels. Bring the camera's matrices up to date first. */
export function page(c: THREE.PerspectiveCamera, x: number, y: number, z: number, w: number, h: number): Spot { v.set(x, y, z, 1).applyMatrix4(c.matrixWorldInverse).applyMatrix4(c.projectionMatrix); return [((v.x + v.w) / 2) * w, ((v.w - v.y) / 2) * h, v.w]; }
/** The CSS matrix that lays a flat `w` by `h` box over a rectangle in the world, given its top left, top right and bottom left. The browser cuts off what is behind the camera. Null when there is nothing to see. */
export function onto(w: number, h: number, a: Spot, b: Spot, c: Spot): number[] | null {
  const far = Math.max(a[2], b[2], c[2], b[2] + c[2] - a[2]), front = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); if (far < 0.05 || front <= 1e-6) return null; const k = 1 / far;
  return [((b[0] - a[0]) * k) / w, ((b[1] - a[1]) * k) / w, 0, ((b[2] - a[2]) * k) / w, ((c[0] - a[0]) * k) / h, ((c[1] - a[1]) * k) / h, 0, ((c[2] - a[2]) * k) / h, 0, 0, 1, 0, a[0] * k, a[1] * k, 0, a[2] * k];
}
