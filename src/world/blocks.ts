import type * as THREE from 'three';
import type { Sight, Solid } from '../render/sight';
import type { Building, CityData } from './citymap';

/** Buildings that hide what stands behind them. */
export const solids = (city: CityData): Solid[] => [...city.buildings.filter((b) => b.solid && b.y < 1 && b.roof !== 'none').map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, top: b.y + b.h })), ...city.houses.filter((h) => h.kind !== 'court').map((h) => ({ x: h.x, z: h.z, w: h.w, d: h.d, top: h.y + h.h, rot: h.rot }))];
/** One block of buildings is one mesh. A block nobody can see is left out of the picture; near enough to throw a shadow into it, it still does that. */
export class Blocks {
  private list: { mesh: THREE.Mesh; parts: Building[]; x: number; z: number; seen: boolean }[]; private stale = true; private castR = 100; /** How many are drawn. */ shown = 0;
  constructor(meshes: THREE.Mesh[]) {
    this.list = meshes.map((mesh) => { const parts = mesh.userData.parts as Building[], o = { mesh, parts, x: parts.reduce((s, b) => s + b.x, 0) / parts.length, z: parts.reduce((s, b) => s + b.z, 0) / parts.length, seen: true }; mesh.onBeforeShadow = () => { mesh.geometry.drawRange.count = Infinity; }; mesh.onAfterShadow = () => { if (!o.seen) mesh.geometry.drawRange.count = 0; }; return o; });
  }
  setRange(shadow: number) { this.castR = shadow * 1.45 + 70; this.stale = true; }
  cull(cam: THREE.Vector3, sight: Sight, again: boolean) {
    if (!again && !this.stale) return; this.stale = false; this.shown = 0;
    for (const o of this.list) { o.seen = o.parts.some((b) => sight.sees(b.x, b.y, b.z, Math.hypot(b.w, b.d) / 2 + 1.2, b.h + (b.roof === 'gable' ? Math.min(b.w, b.d) * 0.27 + 1 : 3.2))); if (o.seen) this.shown++; o.mesh.visible = o.seen || Math.hypot(o.x - cam.x, o.z - cam.z) < this.castR; o.mesh.geometry.drawRange.count = o.seen ? Infinity : 0; }
  }
}
