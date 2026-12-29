import { clamp } from '../core/math';
import { G_CAR, G_EDGE, G_FENCE, G_LEDGE, G_PLAYER, G_STATIC, RAPIER, groups, type Physics } from './physics';

/** Tallest ledge that can be walked up without jumping. */
export const STEP_UP = 0.42;
const RADIUS = 0.3, HALF = 0.36, MID = STEP_UP + HALF + RADIUS, HOLDS = G_STATIC | G_CAR | G_LEDGE, STOPS = HOLDS | G_FENCE, SOLID = groups(G_PLAYER, STOPS | G_EDGE);

/**
 * Walks a body around the city. The capsule floats above the ground and only ever meets walls, cars and props;
 * the feet are placed by looking straight down. Letting the capsule rest on the ground made it sink into the
 * kilometre-wide road surface and jam there.
 */
export class Walker {
  private body: RAPIER.RigidBody; private col: RAPIER.Collider; private cc: RAPIER.KinematicCharacterController;
  x = 0; y = 0; z = 0; grounded = false;
  constructor(private phys: Physics) {
    const w = phys.world; this.body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); this.col = w.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(SOLID), this.body);
    this.cc = w.createCharacterController(0.02); this.cc.disableAutostep(); this.cc.disableSnapToGround(); this.cc.setMaxSlopeClimbAngle(1.1); this.cc.setApplyImpulsesToDynamicBodies(false);
  }
  /** What can stop this body: not itself, and no edge of something it is high enough to step on. */
  private readonly meets = (c: RAPIER.Collider) => { if (c === this.col) return false; const top = this.phys.edges.get(c.handle); return top === undefined || top > this.y + STEP_UP; };
  place(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.grounded = false; this.body.setTranslation({ x, y: y + MID, z }, true); this.body.setNextKinematicTranslation({ x, y: y + MID, z }); }
  /** Put the body out of the way while its owner is in a vehicle. It is gone at once: a body that travels there would drag along whatever it touches. */
  park(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.body.setTranslation({ x, y: -60, z }, false); this.body.setNextKinematicTranslation({ x, y: -60, z }); }
  private hits(x: number, y: number, z: number, a: number, reach: number) { return this.phys.cast(x, y + 0.9, z, Math.sin(a), 0, Math.cos(a), reach, STOPS) >= 0; }
  /** Held between two things, one on either side. */
  get squeezed() { for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 4; if (this.hits(this.x, this.y, this.z, a, 0.42) && this.hits(this.x, this.y, this.z, a + Math.PI, 0.42)) return true; } return false; }
  /** Step out to the nearest open ground at about the same height. */
  free(floor: (x: number, z: number) => number): boolean {
    for (let r = 0.6; r <= 5; r += 0.4) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r, y = floor(x, z); if (Math.abs(y - this.y) > 0.6) continue; let open = true; for (let j = 0; j < 8 && open; j++) open = !this.hits(x, y, z, (j * Math.PI) / 4, 0.7); if (open) { this.place(x, y + 0.02, z); return true; }
    } return false;
  }
  /** Highest surface under a point that the feet could be standing on, or -Infinity. */
  under(x: number, z: number, reach: number) {
    const top = this.y + STEP_UP + 0.08, t = this.phys.cast(x, top, z, 0, -1, 0, STEP_UP + 0.08 + reach, HOLDS); return t > 0.03 ? top - t : -Infinity;
  }
  /** Fly for one step, in any direction: stopped by whatever is solid and sliding along it. Whoever starts inside a wall can still get out. */
  fly(vx: number, vy: number, vz: number, dt: number, floor: (x: number, z: number) => number) {
    const w = { x: vx * dt, y: vy * dt, z: vz * dt }, stuck = this.phys.cast(this.x, this.y + MID, this.z, 0, 1, 0, 0.01, G_STATIC) === 0; let m = w; if (!stuck) { this.cc.computeColliderMovement(this.col, w, undefined, SOLID, this.meets); m = this.cc.computedMovement(); }
    const y0 = this.y; this.x += m.x; this.y += m.y; this.z += m.z; const g = Math.max(stuck ? -Infinity : this.under(this.x, this.z, 0), floor(this.x, this.z)); if (this.y < g) this.y = g; this.grounded = false; this.body.setNextKinematicTranslation({ x: this.x, y: this.y + MID, z: this.z }); return { x: m.x, y: this.y - y0, z: m.z };
  }
  /** Move for one step. `floor` is the known terrain height, used where the ground has no collider. */
  move(vx: number, vy: number, vz: number, dt: number, floor: number, swimming = false) {
    const wx = vx * dt, wz = vz * dt, wy = vy * dt; this.cc.computeColliderMovement(this.col, { x: wx, y: Math.max(0, wy), z: wz }, undefined, SOLID, this.meets);
    const m = this.cc.computedMovement(); this.x += m.x; this.z += m.z; const mx = m.x, mz = m.z; let y = this.y + (wy > 0 ? m.y : wy); const l = Math.hypot(vx, vz);
    // Look under the feet and a little ahead, so a curb lifts the leading foot first.
    const near = swimming ? 0.05 : this.grounded && vy <= 0 ? 0.36 : Math.max(0.02, -wy + 0.02); let g = Math.max(this.under(this.x, this.z, near), floor <= this.y + STEP_UP ? floor : -Infinity);
    if (l > 0.4 && vy <= 0) { const a = this.under(this.x + (vx / l) * 0.2, this.z + (vz / l) * 0.2, 0); if (a > g && a - this.y < STEP_UP) g = a; }
    this.grounded = false; if (vy <= 0 && y <= g + (near > 0.3 ? 0.36 : 0.001)) { y = g > this.y ? Math.min(g, this.y + clamp((g - this.y) * 0.35, 0.02, 0.09)) : g; this.grounded = true; } else if (y < g) y = g;
    const dy = y - this.y; this.y = y; this.body.setNextKinematicTranslation({ x: this.x, y: y + MID, z: this.z }); return { x: mx, y: dy, z: mz };
  }
}
