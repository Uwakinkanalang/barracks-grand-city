import * as THREE from 'three';
import { patch } from '../render/shared';
import type { Sight } from '../render/sight';
import { Tight } from '../render/tight';
import type { House } from './barrio';
import { detail, shells, tiles, type Tile } from './barrioMesh';
import { trimSheet } from './trims';

interface Piece { t: Tile; mesh: THREE.Mesh; seen: boolean; d: number; /** Its doors, signs and grilles, while the camera is close. */ near: THREE.Mesh | null }
/** How many tiles keep their small things at once. The meshes go round from tile to tile. */
const KEEP = 26;
/**
 * The houses of the wider city, drawn by the tile: walls and roofs for all of it, small things only close by and made at the moment they are needed.
 * A tile that is out of the picture or behind other houses is not drawn at all.
 */
export class Suburb {
  readonly group = new THREE.Group(); private list: Piece[]; private stale = true; private castR = 100; private range = 1; private bench = new Tight('trim', 16384); private spare: THREE.Mesh[] = []; private busy: Piece[] = []; private trim: THREE.Material; /** How many tiles are drawn, and how many of them in full. */ shown = 0; full = 0;
  constructor(houses: House[], anisotropy: number) {
    const wall = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'facade-tight', facade: true, tight: true }), b = new Tight('wall', 8192);
    this.trim = patch(new THREE.MeshStandardMaterial({ map: trimSheet(anisotropy), vertexColors: true, roughness: 0.72, alphaTest: 0.5 }), { key: 'trim', fragColor: 'diffuseColor.a=sampledDiffuseColor.a;', fragEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(1.-vColor.a)*uNight*1.15;' });
    this.list = tiles(houses).map((t) => {
      b.clear(); b.origin(t.x, t.z); shells(b, t.houses); const mesh = new THREE.Mesh(b.geometry(), wall), p: Piece = { t, mesh, seen: true, d: 0, near: null }, n = mesh.geometry.drawRange.count; Tight.place(mesh, t.x, t.z); mesh.name = t.tall ? 'towers' : 'houses'; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.userData.n = n; mesh.onBeforeShadow = () => { mesh.geometry.drawRange.count = n; }; mesh.onAfterShadow = () => { if (!p.seen) mesh.geometry.drawRange.count = 0; }; this.group.add(mesh); return p;
    });
  }
  setRange(scale: number, shadow: number) { this.range = scale; this.castR = shadow * 1.45; this.stale = true; }
  cull(cam: THREE.Vector3, sight: Sight, again: boolean) {
    if (again || this.stale) { this.stale = false; this.shown = 0; for (const p of this.list) { const { t, mesh } = p; p.d = Math.max(0, Math.hypot(t.x - cam.x, t.z - cam.z) - t.r); p.seen = sight.sees(t.x, 0, t.z, t.r, t.top) && (p.d > 600 || t.groups.some((g) => sight.sees(g.x, 0, g.z, g.r, g.top))); if (p.seen) this.shown++; mesh.visible = p.seen || p.d < this.castR; mesh.geometry.drawRange.count = p.seen ? mesh.userData.n : 0; if (p.near) p.near.visible = p.seen && p.d < this.reach + 25; } }
    this.furnish();
  }
  private get reach() { return 105 * Math.min(1.15, this.range); }
  /** Make the small things for the nearest tile that lacks them: one in each frame, so nobody notices. */
  private furnish() {
    let want: Piece | null = null; for (const p of this.list) if (!p.near && p.seen && p.d < this.reach && (!want || p.d < want.d)) want = p; if (!want) { this.full = this.busy.length; return; }
    if (this.busy.length >= KEEP) { const far = this.busy.reduce((a, b) => (b.d > a.d ? b : a)); if (far.d <= want.d) return; this.strip(far); }
    const { t } = want, b = this.bench; b.clear(); b.origin(t.x, t.z); detail(b, t.houses); const m = this.spare.pop() || new THREE.Mesh(undefined, this.trim); m.geometry = b.geometry(); Tight.place(m, t.x, t.z); m.name = 'trim'; m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; m.visible = true; want.near = m; this.busy.push(want); this.group.add(m); this.full = this.busy.length;
  }
  private strip(p: Piece) { const m = p.near!; this.group.remove(m); Tight.drop(m.geometry); this.spare.push(m); p.near = null; this.busy.splice(this.busy.indexOf(p), 1); }
}
