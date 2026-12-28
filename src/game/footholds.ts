import type { House } from '../world/barrio';
import { detail, shells } from '../world/barrioMesh';
import type { Placed } from '../world/modules';
import { Mould, type Lump } from '../world/mould';
import { G_LEDGE, G_STATIC, RAPIER, groups, type Physics } from './physics';

/** Side of a cell, how near everything has to be solid at once, how near it is made in passing, and how far away it goes again. */
const CELL = 32, NOW = 14, SOON = 34, GONE = 44;
type Box6 = [x: number, y: number, z: number, w: number, h: number, d: number];
/** What is solid of the parts hung on walls and put on roofs, each measured like the part itself: from the wall outward. */
const PARTS: Record<string, { ledge?: Box6[]; firm?: Box6[]; faces?: number[][][] }> = {
  skylight: { firm: [[0, 0, -1, 2.6, 0.35, 2]], faces: [[[-1.2, 0.35, 0.9], [1.2, 0.35, 0.9], [1.2, 0.85, 0], [-1.2, 0.85, 0]], [[1.2, 0.35, -0.9], [-1.2, 0.35, -0.9], [-1.2, 0.85, 0], [1.2, 0.85, 0]]] },
  solar: { faces: [-1.1, 0.5].map((z) => [[-1.6, 0.25, z + 0.55], [1.6, 0.25, z + 0.55], [1.6, 0.85, z - 0.45], [-1.6, 0.85, z - 0.45]]) },
  garden: { firm: [[-1.3, 0, -1.5, 0.7, 0.72, 3], [1.3, 0, -1.5, 0.7, 0.72, 3]], ledge: [[0, 2.4, -1.35, 2, 0.08, 2.77]] },
  vents: { firm: [[-0.8, 0, 0.08, 0.44, 1.36, 0.44], [0.1, 0, -0.72, 0.44, 1.06, 0.44], [0.9, 0, 0.18, 0.44, 1.56, 0.44], [0, 0.25, -1.3, 2.4, 0.5, 0.5]] },
  canopy: { ledge: [[0, 3.05, 0, 4.7, 0.27, 1.96]] },
  bay: { ledge: [[0, 0, 0, 1.3, 3.4, 0.78], [0, 0, 0, 1.95, 3.4, 0.4]] }, bayfoot: { ledge: [[0, 2.72, 0, 1.9, 0.68, 0.55]] },
  baycap: { ledge: [[0, 0, 0, 2.6, 0.12, 0.84]], faces: [[[-1.28, 0.12, 0.8], [1.28, 0.12, 0.8], [0.7, 0.62, 0.02], [-0.7, 0.62, 0.02]]] },
  cooler: { ledge: [[0.1, 0.5, 0, 0.78, 0.54, 0.38]] },
  terrace: { ledge: [[-0.7, 0, 0.25, 0.5, 0.48, 0.5], [0.7, 0, 0.25, 0.5, 0.48, 0.5], [0, 0, 0.2, 0.6, 0.7, 0.6], [1.35, 0, 0.3, 0.4, 0.6, 0.4]] },
};
interface Cell { houses: House[]; lumps: Lump[]; placed: Placed[]; x0: number; z0: number; x1: number; z1: number; made: RAPIER.Collider[] | null }

/**
 * Roofs, parapets, awnings, balconies and whatever stands on top of buildings, solid for as long as someone is near. The walls themselves are always
 * there. All of this for the whole city would be tens of thousands of shapes, and nobody touches those three streets away.
 */
export class Footholds {
  private cells = new Map<number, Cell>(); private live = new Set<Cell>(); private mould = new Mould();
  constructor(private phys: Physics, o: { lumps: Lump[]; houses: House[]; placed: Placed[] }) {
    for (const h of o.houses) { const r = Math.hypot(h.w, h.d) / 2 + 2; this.cell(h.x, h.z, r, r).houses.push(h); }
    for (const l of o.lumps) { const c = l.corners, r = c ? 0 : Math.hypot(l.hx, l.hz), s = Math.abs(Math.sin(l.rot)), k = Math.abs(Math.cos(l.rot)), rx = c ? Math.max(...[0, 3, 6, 9].map((i) => Math.abs(c[i] - l.x))) : Math.min(r, l.hx * k + l.hz * s), rz = c ? Math.max(...[2, 5, 8, 11].map((i) => Math.abs(c[i] - l.z))) : Math.min(r, l.hx * s + l.hz * k); this.cell(l.x, l.z, rx, rz).lumps.push(l); }
    for (const p of o.placed) if (PARTS[p.kind]) this.cell(p.x, p.z, 3, 3).placed.push(p);
  }
  private cell(x: number, z: number, rx: number, rz: number) { const k = Math.floor(x / CELL) * 8192 + Math.floor(z / CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { houses: [], lumps: [], placed: [], x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9, made: null })); c.x0 = Math.min(c.x0, x - rx); c.x1 = Math.max(c.x1, x + rx); c.z0 = Math.min(c.z0, z - rz); c.z1 = Math.max(c.z1, z + rz); return c; }
  private away(c: Cell, x: number, z: number) { return Math.max(c.x0 - x, x - c.x1, c.z0 - z, z - c.z1, 0); }
  private make(c: Cell) {
    const m = this.mould; m.clear(); if (c.houses.length) { shells(m, c.houses); detail(m, c.houses); }
    for (const p of c.placed) { const s = PARTS[p.kind]; m.frame(p.x, p.z, p.rot); for (const hold of ['firm', 'ledge'] as const) for (const [x, y, z, w, h, d] of s[hold] ?? []) m.block(x * p.sx, p.y + y * p.sy, z + d / 2, w * p.sx, h * p.sy, d, hold); for (const f of s.faces ?? []) { const q = f.map(([x, y, z]) => [x * p.sx, p.y + y * p.sy, z]); m.skin(q[0], q[1], q[2], q[3], p.roof ? 'firm' : 'ledge'); } }
    const w = this.phys.world, all = [...c.lumps, ...m.list]; c.made = [];
    for (const ledge of [false, true]) {
      const boxes = all.filter((l) => l.ledge === ledge && !l.corners), skins = all.filter((l) => l.ledge === ledge && l.corners), put = (d: RAPIER.ColliderDesc) => c.made!.push(w.createCollider(d.setCollisionGroups(groups(ledge ? G_LEDGE : G_STATIC, 0xffff)).setFriction(0.5)));
      if (boxes.length) put(RAPIER.ColliderDesc.compound(boxes.map((l) => new RAPIER.Cuboid(l.hx, l.hy, l.hz)), boxes.map((l) => new RAPIER.Vector3(l.x, l.y, l.z)), boxes.map((l) => new RAPIER.Quaternion(0, Math.sin(l.rot / 2), 0, Math.cos(l.rot / 2)))));
      if (skins.length) put(RAPIER.ColliderDesc.trimesh(Float32Array.from(skins.flatMap((l) => l.corners!)), Uint32Array.from(skins.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)))));
    }
    this.live.add(c);
  }
  private drop(x: number, z: number) { for (const c of this.live) if (this.away(c, x, z) > GONE) { for (const q of c.made!) this.phys.world.removeCollider(q, false); c.made = null; this.live.delete(c); } }
  /** Call this in every step with where the player is. */
  update(x: number, z: number) { let next: Cell | null = null, best = SOON; for (const c of this.cells.values()) { if (c.made) continue; const d = this.away(c, x, z); if (d < NOW) this.make(c); else if (d < best) { best = d; next = c; } } if (next) this.make(next); this.drop(x, z); }
  /** Someone has just turned up here: make everything around them solid at once. */
  settle(x: number, z: number) { for (const c of this.cells.values()) if (!c.made && this.away(c, x, z) < SOON) this.make(c); this.drop(x, z); }
  /** How many cells within `r` metres are not solid yet. */
  missing(x: number, z: number, r: number) { let n = 0; for (const c of this.cells.values()) if (!c.made && this.away(c, x, z) < r) n++; return n; }
}
