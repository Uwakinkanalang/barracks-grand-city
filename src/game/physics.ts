import RAPIER from '@dimforge/rapier3d-compat';
import { COURT, FENCE } from '../../server/hoops.mjs';
import { spot } from '../world/barrio';
import { LAND, slabs } from '../world/land';
import { blocks, slopes } from '../world/plaza';
import { gates, walkMesh } from '../world/stations';
import { BLOCK_HALF, BOUNDS, CURB, NX, NZ, blockX, blockZ, type CityData, COURT_Y, courtFence } from '../world/citymap';

export { RAPIER };
export const G_STATIC = 1, G_CAR = 2, G_PLAYER = 4, /** Wire mesh: solid to walk or drive into, but cameras and shots go through. */ G_FENCE = 8, /** The edges of low things such as benches, for people only: see `edges`. */ G_EDGE = 32, /** Awnings, balconies and other ledges: they stop and carry people. Cars, cameras and shots pass. */ G_LEDGE = 16;
export const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
export const STEP = 1 / 60;
export const PROP_BOX: Record<string, [number, number, number]> = { lamp: [0.14, 3, 0.14], palm: [0.24, 3, 0.24], tree: [0.24, 2, 0.24], container: [1.22, 1.3, 3.05], tank: [2.6, 3.5, 2.6], dumpster: [1.1, 0.7, 0.65], pump: [0.45, 0.9, 0.3], watertower: [2.2, 6, 2.2], pole: [0.17, 4.5, 0.17], cart: [0.85, 0.7, 0.5], watertank: [0.6, 0.9, 0.6], atm: [0.45, 1, 0.24] };

/** Normal gravity for things. People fall a little faster, which makes jumping feel right. */
const GRAVITY = 14.5;
export class Physics {
  private k = 1;
  /** How strong gravity is, as a part of what is normal. */
  get pull() { return this.k; }
  set pull(k: number) { this.k = k; this.world.gravity = { x: 0, y: -GRAVITY * k, z: 0 }; this.world.bodies.forEach((b) => { if (b.isDynamic()) b.wakeUp(); }); }
  /**
   * Edges of low things, by collider, with how high the thing is. The walking body floats knee-high and has a round end, so on its own it would glide over
   * anything lower than half a person. An edge stands a little taller than its thing and only stops those whose feet are too low to step on it.
   */
  readonly edges = new Map<number, number>();
  readonly world: RAPIER.World;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  constructor(city: CityData, trimeshes: { pos: Float32Array; idx: Uint32Array }[], signals: { x: number; z: number }[] = []) {
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }); this.world.timestep = STEP;
    // Every loose shape costs time in every step, moving or not. So the city's boxes go into one combined shape for each kind of grip.
    const sets = new Map<number, { s: RAPIER.Shape[]; p: RAPIER.Vector3[]; r: RAPIER.Quaternion[] }>();
    const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, rot = 0, friction = 0.6) => { let l = sets.get(friction); if (!l) sets.set(friction, (l = { s: [], p: [], r: [] })); l.s.push(new RAPIER.Cuboid(hx, hy, hz)); l.p.push(new RAPIER.Vector3(x, y, z)); l.r.push(new RAPIER.Quaternion(0, Math.sin(rot / 2), 0, Math.cos(rot / 2))); };
    box(0, -1, -60, 520, 1, 405); // ground, top at y = 0, ending where the sand begins
    box(0, -7, 640, LAND.x + 60, 1, 260); // sea bed
    for (const s of slabs()) box(s.x, s.y, s.z, s.hx, s.hy, s.hz, s.rot);
    for (let r = 0; r < NZ; r++) for (let c = 0; c < NX; c++) box(blockX(c), CURB / 2, blockZ(r), BLOCK_HALF, CURB / 2, BLOCK_HALF);
    box(0, CURB / 2, 334, 440, CURB / 2, 11);
    for (const r of city.ground) if (r.type !== 'walk' && r.type !== 'wood') box(r.x, r.y - 0.06, r.z, r.w / 2, 0.06, r.d / 2); // paving, lawns and driveways, exactly as high as they look
    for (const b of city.buildings) box(b.x, b.y + b.h / 2, b.z, b.w / 2, b.h / 2, b.d / 2, 0, 0.2);
    for (const h of city.houses) if (h.kind === 'court') for (const s of [-1, 1]) for (const v of [-0.46, -0.16, 0.16, 0.46]) { const [x, z] = spot(h, s * (h.w / 2 - 0.4), v * h.d); box(x, 2.5, z, 0.2, 2.5, 0.2, h.rot, 0.2); } else box(h.x, h.y + h.h / 2, h.z, h.w / 2, h.h / 2, h.d / 2, h.rot, 0.2);
    for (const p of city.props) {
      const s = PROP_BOX[p.type];
      if (s) box(p.x, p.y + s[1] * p.s, p.z, s[0] * p.s, s[1] * p.s, s[2] * p.s, p.rot, 0.2);
      else if (p.len) box(p.x, p.y + 0.8, p.z, p.type === 'hedge' ? 0.45 : 0.1, 0.8, p.len / 2, p.rot, 0.2);
    }
    for (const p of city.posts) box(p.x, p.h / 2, p.z, p.w / 2, p.h / 2, p.d / 2, p.rot ?? 0, 0.2);
    for (const f of courtFence()) this.box((f.x1 + f.x2) / 2, COURT_Y + FENCE.h / 2, (f.z1 + f.z2) / 2, 0.05, FENCE.h / 2, Math.hypot(f.x2 - f.x1, f.z2 - f.z1) / 2 + 0.05, Math.atan2(f.x2 - f.x1, f.z2 - f.z1), 0.2, G_FENCE); for (const s of [-1, 1]) this.box(COURT.x + s * (COURT.half + 0.55), COURT_Y + 1.5, COURT.z, 0.13, 1.5, 0.13, 0, 0.2, G_FENCE);
    { const m = walkMesh(), g = gates(), Q = (rot: number) => new RAPIER.Quaternion(0, Math.sin(rot / 2), 0, Math.cos(rot / 2)); this.world.createCollider(RAPIER.ColliderDesc.trimesh(m.pos, m.idx).setCollisionGroups(groups(G_STATIC, 0xffff)).setFriction(0.7)); this.world.createCollider(RAPIER.ColliderDesc.compound(g.map((q) => new RAPIER.Cuboid(q.hx, q.hy, q.hz)), g.map((q) => new RAPIER.Vector3(q.x, q.y, q.z)), g.map((q) => Q(q.rot))).setCollisionGroups(groups(G_FENCE, 0xffff)).setFriction(0.2)); }
    for (const b of blocks()) box(b.x, b.y + b.h / 2, b.z, b.w / 2, b.h / 2, b.d / 2);
    for (const s of signals) box(s.x, 3, s.z, 0.14, 3, 0.14);
    for (const e of city.edges) if (e.kind === 'freeway' && e.len > 40) box((e.x1 + e.x2) / 2, 0.42, (e.z1 + e.z2) / 2, 0.28, 0.42, (e.len - 34) / 2, Math.atan2(e.dx, e.dz), 0.1);
    const B = BOUNDS, mx = (B.minX + B.maxX) / 2, mz = (B.minZ + B.maxZ) / 2, hx = (B.maxX - B.minX) / 2 + 2, hz = (B.maxZ - B.minZ) / 2 + 2;
    box(B.minX - 1, 20, mz, 1, 40, hz, 0, 0); box(B.maxX + 1, 20, mz, 1, 40, hz, 0, 0); box(mx, 20, B.minZ - 1, hx, 40, 1, 0, 0); box(mx, 20, B.maxZ + 1, hx, 40, 1, 0, 0);
    for (const [friction, l] of sets) this.world.createCollider(RAPIER.ColliderDesc.compound(l.s, l.p, l.r).setCollisionGroups(groups(G_STATIC, 0xffff)).setFriction(friction));
    for (const t of [...trimeshes, slopes()]) this.world.createCollider(RAPIER.ColliderDesc.trimesh(t.pos, t.idx).setCollisionGroups(groups(G_STATIC, 0xffff)).setFriction(0.7));
  }
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, rot = 0, friction = 0.6, member = G_STATIC) {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) }).setFriction(friction).setCollisionGroups(groups(member, 0xffff)));
  }
  /**
   * A piece of furniture. The walking body floats knee-high so that it can take kerbs and steps, which let it glide over a
   * sofa's edge. So anything lower than a person also gets an unseen wall, which stops feet but not cameras or shots.
   */
  furniture(x: number, y: number, z: number, hx: number, hy: number, hz: number, rot = 0) { const l = [this.box(x, y, z, hx, hy, hz, rot)]; if (y + hy < 2.2) l.push(this.box(x, 1.3, z, hx, 1.3, hz, rot, 0.2, G_FENCE)); return l; }
  /** Distance along the ray to the first hit, or -1. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mask = G_STATIC, exclude?: RAPIER.RigidBody) {
    const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const h = this.world.castRay(r, max, true, undefined, groups(0xffff, mask), undefined, exclude); return h ? h.timeOfImpact : -1;
  }
  /** The first solid thing along a ray, and which way its surface faces. */
  face(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) { const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz; const h = this.world.castRayAndGetNormal(r, max, true, undefined, groups(0xffff, G_STATIC)); return h ? { t: h.timeOfImpact, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z } : null; }
  castCar(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, exclude?: RAPIER.RigidBody) {
    const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const h = this.world.castRay(r, max, true, undefined, groups(0xffff, G_CAR), undefined, exclude); return h ? { t: h.timeOfImpact, body: h.collider.parent()?.handle ?? -1 } : null;
  }
}
