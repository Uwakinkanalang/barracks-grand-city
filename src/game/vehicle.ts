import * as THREE from 'three';
import { clamp, clamp01, damp } from '../core/math';
import { WATER_Y, groundHeight } from '../world/citymap';
import type { Ghost } from '../net/streets';
import { astride, type VehicleKind, type VehicleSpec, type VehicleView } from '../render/vehicles';
import { steerLimit } from './handling';
import type { Berth } from './seating';
import { G_CAR, G_PLAYER, G_STATIC, Physics, RAPIER, STEP, groups } from './physics';

const GRAV = 14.5, REACH = 0.35;
/**
 * What each kind of vehicle rides on. `sag` is how far its weight presses the springs down, so a larger number is a softer car.
 * `damp` is how quickly the shock absorbers calm it (1 stops it dead), `bar` how much the anti-roll bar ties left and right together,
 * `give` how far the body leans on its springs under braking and cornering, and `rate` how fast it rocks, in swings per second.
 */
interface Springs { sag: number; damp: number; bar: number; give: number; rate: number }
const SPRINGS: Record<VehicleKind, Springs> = {
  sports: { sag: 0.055, damp: 0.75, bar: 0.6, give: 0.0011, rate: 2.7 }, hatch: { sag: 0.085, damp: 0.55, bar: 0.3, give: 0.0026, rate: 2 }, sedan: { sag: 0.1, damp: 0.5, bar: 0.25, give: 0.0029, rate: 1.7 }, muscle: { sag: 0.105, damp: 0.42, bar: 0.12, give: 0.0042, rate: 1.55 },
  suv: { sag: 0.13, damp: 0.46, bar: 0.18, give: 0.0036, rate: 1.45 }, pickup: { sag: 0.12, damp: 0.42, bar: 0.12, give: 0.0036, rate: 1.6 }, van: { sag: 0.12, damp: 0.5, bar: 0.25, give: 0.0036, rate: 1.4 }, moto: { sag: 0.07, damp: 0.55, bar: 0, give: 0.0024, rate: 2.2 }, trike: { sag: 0.075, damp: 0.6, bar: 0.5, give: 0.0026, rate: 2.1 },
};
const vA = new THREE.Vector3(), Q = new THREE.Quaternion(), QA = new THREE.Quaternion(), M = new THREE.Matrix4(), S1 = new THREE.Vector3(1, 1, 1), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
let nextId = 1;
export interface Brain { drive(v: Vehicle, dt: number): void }

/** Raycast suspension with an arcade tyre model on a Rapier rigid body. The origin sits at ground level. */
export class Vehicle implements VehicleView {
  readonly id = nextId++; readonly body: RAPIER.RigidBody;
  steer = 0; throttle = 0; brakeIn = 0; hand = false; // controls: throttle -1..1
  private steerNow = 0; speed = 0; side = 0; slip = 0; grounded = 0; rpm = 0; gear = 1;
  hp: number; engineLv = 0; brakesLv = 0; armorLv = 0; dead = false; fire = 0; sunk = false;
  driver: 'none' | 'player' | 'ai' = 'none'; brain: Brain | null = null; persistent = false; locked = false; stolen = false; age = 0; flipped = 0; /** A bike lying on its side. */ fallen = false; private lay = 1;
  x = 0; y = 0; z = 0; heading = 0; up = 1; vx = 0; vy = 0; vz = 0;
  private p0 = new THREE.Vector3(); private p1 = new THREE.Vector3(); private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion(); private pre = new THREE.Vector3();
  private comp = [0, 0, 0, 0]; private spin = 0; private lean = 0; readonly springs: Springs; /** Weight moving on the springs: nose down and to the right are positive, each with its speed. */ private dip = { p: 0, pv: 0, r: 0, rv: 0, spd: 0, h: 0, a: 0, l: 0, who: '' }; private frame = new THREE.Matrix4();
  matrix = new THREE.Matrix4(); wheels = [0, 1, 2, 3].map(() => new THREE.Matrix4()); paint = new THREE.Color(); head = 0; brake = 0; siren = 0; damage = 0; burnt = 0; doors: [number, number] = [0, 0]; /** Someone getting in or out. */ berth: Berth | null = null; private ajar = [0, 0]; /** A passenger has this door in their hand. */ held = [false, false];
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); /** Set when another player is driving, or their game looks after it: that game decides where it goes. */ remote = ''; /** Set as well when nobody of flesh and blood is at the wheel. */ ghost: Ghost | null = null; /** The name everyone's game knows it by. */ tag = ''; /** Since when nobody here looks after it. */ parting = 0; /** Seconds it stays frozen to the spot. */ stiff = 0; /** Not solid while somebody holds it over their head. */ solid = true;
  onCrash: ((dv: number) => void) | null = null;
  constructor(private phys: Physics, readonly spec: VehicleSpec, public color: string, x: number, z: number, heading: number, y?: number) {
    this.springs = SPRINGS[spec.kind]; this.comp.fill(this.springs.sag); const s = spec, yy = y ?? groundHeight(x, z) + 0.02, m = s.mass, moto = s.kind === 'moto', q = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
    this.body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, yy, z).setRotation(q).setLinearDamping(0.02).setAngularDamping(0.9));
    const w = s.wid, l = s.len, h = Math.min(s.ht, 1.5), I = { x: (m / 12) * (h * h + l * l), y: (m / 12) * (w * w + l * l) * (moto ? 2 : 1), z: (m / 12) * (w * w + h * h) * (moto ? 6 : 1.7) };
    this.body.setAdditionalMassProperties(m, { x: 0, y: Math.min(0.42, s.ht * 0.3), z: 0.05 }, I, { x: 0, y: 0, z: 0, w: 1 }, true);
    const lo = 0.32, hh = (s.ht * 0.92 - lo) / 2, half = moto ? 0.2 : w / 2; // a bike is only as wide as its tank, so it can lie down on its bars and tyres
    phys.world.createCollider(RAPIER.ColliderDesc.roundCuboid(half - 0.1, Math.max(0.12, Math.min(hh, 0.3) - 0.1), l / 2 - 0.1, 0.1).setTranslation(0, lo + Math.min(hh, 0.3), 0).setDensity(0).setFriction(0.25).setRestitution(0.12).setCollisionGroups(groups(G_CAR, G_STATIC | G_CAR | G_PLAYER)), this.body);
    if (!moto) phys.world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.42, Math.max(0.1, hh - 0.25), l * (s.kind === 'van' ? 0.44 : 0.26)).setTranslation(0, s.ht * 0.92 - Math.max(0.1, hh - 0.25), s.kind === 'van' ? -0.3 : -0.1).setDensity(0).setFriction(0.25).setCollisionGroups(groups(G_CAR, G_STATIC | G_CAR | G_PLAYER)), this.body);
    this.hp = this.maxHp; this.paint.set(color); this.sync(); this.p0.copy(this.p1); this.q0.copy(this.q1); this.interpolate(1);
  }
  get maxHp() { return this.spec.hp * (1 + this.armorLv * 0.35); }
  get health() { return clamp01(this.hp / this.maxHp); }
  private sync() {
    const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(); this.p1.set(t.x, t.y, t.z); this.q1.set(r.x, r.y, r.z, r.w); this.x = t.x; this.y = t.y; this.z = t.z; this.vx = v.x; this.vy = v.y; this.vz = v.z;
    const fx = 2 * (r.x * r.z + r.w * r.y), fz = 1 - 2 * (r.x * r.x + r.y * r.y); this.heading = Math.atan2(fx, fz); this.up = 1 - 2 * (r.x * r.x + r.z * r.z); this.speed = v.x * Math.sin(this.heading) + v.z * Math.cos(this.heading); this.side = v.x * Math.cos(this.heading) - v.z * Math.sin(this.heading);
  }
  teleport(x: number, z: number, heading: number, y = groundHeight(x, z) + 0.05) { this.body.setTranslation({ x, y, z }, true); this.body.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.fallen = false; this.sync(); this.p0.copy(this.p1); this.q0.copy(this.q1); this.pre.set(0, 0, 0); this.calm(); }
  setSpeed(v: number) { this.body.setLinvel({ x: Math.sin(this.heading) * v, y: 0, z: Math.cos(this.heading) * v }, true); this.sync(); }
  private calm() { const d = this.dip; d.p = d.pv = d.r = d.rv = d.a = d.l = 0; d.spd = this.speed; d.h = this.heading; }
  /** Rock the body on its springs. Weight shifts forward when braking, back when pulling away and outward in a bend. */
  private rock(dt: number) {
    const s = this.springs, d = this.dip, w = 6.283 * s.rate, k = w * w, c = 2 * s.damp * 0.62 * w, turn = clamp(Math.atan2(Math.sin(this.heading - d.h), Math.cos(this.heading - d.h)) / dt, -3, 3), air = this.grounded ? 1 : 0, along = clamp((this.speed - d.spd) / dt, -24, 24) * air, across = this.spec.kind === 'moto' ? 0 : clamp(turn * this.speed, -20, 20) * air; d.spd = this.speed; d.h = this.heading; const f = 1 - Math.exp(-16 * dt), still = Math.abs(this.speed) < 0.25; d.a += ((still ? 0 : along) - d.a) * f; d.l += ((still ? 0 : across) - d.l) * f;
    if (d.who !== this.driver) { if (this.spec.kind !== 'moto') d.rv += this.driver === 'none' ? 0.22 : -0.22; d.who = this.driver; } // the car dips as someone gets in or out
    d.pv += (k * (-d.a * s.give - d.p) - c * d.pv) * dt; d.p = clamp(d.p + d.pv * dt, -0.07, 0.07); d.rv += (k * (d.l * s.give - d.r) - c * d.rv) * dt; d.r = clamp(d.r + d.rv * dt, -0.08, 0.08);
  }
  get wheel() { return this.steerNow; }
  get dials(): [number, number] { return this.on ? [Math.abs(this.speed) / (this.spec.top * 1.12), this.remote ? clamp01(0.15 + Math.abs(this.speed) / this.spec.top) : this.rpm] : [0, 0]; }
  get on() { return this.driver !== 'none' && !this.dead; }
  get tilt() { return this.lean; }
  /** Someone gets out by themselves: the door swings open and shut behind them. */
  swing(side: 0 | 1) { if (!astride(this.spec)) this.ajar[side] = 0.75; }
  /** Doors nobody is holding fall shut. Returns true at the moment one does. */
  hinges(dt: number) { let shut = false; for (const i of [0, 1] as const) { if (this.held[i]) { this.held[i] = false; continue; } if (this.berth && (this.berth.side > 0 ? 0 : 1) === i && this.berth.act !== 'over' && this.berth.act !== 'back') continue; this.ajar[i] -= dt; const was = this.doors[i], n = this.ajar[i] > 0 ? Math.min(1, was + dt * 4.5) : Math.max(0, was - dt * (2.6 + Math.abs(this.speed) * 0.3)); this.doors[i] = n; if (was > 0 && !n) shut = true; } return shut; }
  /** Hand the car over to another player's game. It still blocks the road, but no longer has physics of its own. */
  puppet(id: string) { this.remote = id; this.driver = 'ai'; this.brain = null; this.locked = this.persistent = true; this.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); }
  /** From here on this game decides where it goes, starting with the speed it has. */
  wake() { const b = this.body, w = { x: this.vx, y: 0, z: this.vz }; this.remote = ''; this.ghost = null; this.locked = this.persistent = false; b.setBodyType(RAPIER.RigidBodyType.Dynamic, true); b.setTranslation({ x: this.x, y: this.y, z: this.z }, true); const q = this.q1; b.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); b.setLinvel(w, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); this.age = 0; this.sync(); this.p0.copy(this.p1); this.q0.copy(this.q1); this.pre.set(w.x, 0, w.z); this.calm(); }
  /** Place a car driven by another player for this frame. */
  follow(x: number, y: number, z: number, q: THREE.Quaternion, speed: number, wheel: number, dt: number) {
    this.p1.set(x, y, z); this.q1.copy(q); this.p0.copy(this.p1); this.q0.copy(q); const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y); this.heading = Math.atan2(fx, fz); this.up = 1 - 2 * (q.x * q.x + q.z * q.z); this.x = x; this.y = y; this.z = z; this.speed = speed; this.vx = Math.sin(this.heading) * speed; this.vz = Math.cos(this.heading) * speed; this.vy = 0; this.steerNow = wheel; this.lean = 0; this.spin += (speed / this.spec.wr) * dt; this.grounded = 4; this.slip = 0; this.reach(q); this.body.setNextKinematicTranslation({ x, y, z }); this.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }
  /** Let the wheels of a car that has no physics here find the ground by themselves. */
  private reach(q: THREE.Quaternion) { const s = this.spec, moto = s.kind === 'moto', track = moto ? 0 : s.wid / 2 - s.ww / 2 - 0.02; for (let i = 0; i < 4; i++) { const a = vA.set((i % 2 ? -1 : 1) * track, 0, ((i < 2 ? 1 : -1) * s.base) / 2).applyQuaternion(q), y = this.y + a.y; this.comp[i] = this.springs.sag + clamp(groundHeight(this.x + a.x, this.z + a.z, y + 0.6) - y, -0.2, 0.2); } }
  /** Pick a fallen bike back up. It swings upright over the next moments. */
  stand() { if (!this.fallen) return; this.fallen = false; this.age = 0; this.body.wakeUp(); }
  /** Steer a bike's roll toward upright, or toward resting on its bars once it has gone down. */
  private balance(up: THREE.Vector3, fw: THREE.Vector3, wake: boolean) {
    const b = this.body, w = b.angvel(), ry = 1 - fw.y * fw.y; if (ry < 0.05) return; const roll = w.x * fw.x + w.y * fw.y + w.z * fw.z, k = 1 / Math.sqrt(ry), tx = -fw.x * fw.y * k, ty = ry * k, tz = -fw.z * fw.y * k; // target: straight up, squared off against the direction of travel
    const cx = up.y * tz - up.z * ty, cy = up.z * tx - up.x * tz, cz = up.x * ty - up.y * tx, off = Math.atan2(cx * fw.x + cy * fw.y + cz * fw.z, up.x * tx + up.y * ty + up.z * tz), want = clamp((this.fallen ? off - this.lay * 1.2 : off) * 9, -5, 5), d = (want - roll) * 0.35; if (!wake && Math.abs(d) < 0.02) return;
    b.setAngvel({ x: w.x + fw.x * d, y: w.y + fw.y * d, z: w.z + fw.z * d }, wake);
  }
  /** Held by somebody, right there. Nothing bumps into it until it is let go. */
  carry(x: number, y: number, z: number, heading: number) { const b = this.body; if (this.solid) { this.solid = false; b.setEnabled(false); } b.setTranslation({ x, y, z }, false); b.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, false); }
  /** Out of the hands again, at this speed. */
  letGo(vx: number, vy: number, vz: number) { const b = this.body, l = Math.hypot(vx, vz); this.solid = true; b.setEnabled(true); b.setLinvel({ x: vx, y: vy, z: vz }, true); b.setAngvel(l > 3 ? { x: (vz / l) * 1.6, y: 0.8, z: (-vx / l) * 1.6 } : { x: 0, y: 0, z: 0 }, true); this.pre.set(vx, vy, vz); this.age = 0; this.calm(); }
  hurt(n: number) { if (this.dead || this.remote) return; this.hp = Math.max(0, this.hp - n / (1 + this.armorLv * 0.2)); }

  /** Apply suspension and tyre forces. Call once before each physics step. */
  preStep(precise: boolean) {
    if (this.remote) return;
    this.p0.copy(this.p1); this.q0.copy(this.q1); const b = this.body, s = this.spec, idle = this.driver === 'none'; if (!this.solid) { this.pre.set(0, 0, 0); this.slip = this.grounded = 0; return; }
    if (this.stiff > 0) { this.stiff -= STEP; const k = Math.exp(-5 * STEP), n = b.linvel(), a = b.angvel(); b.setLinvel({ x: n.x * k, y: n.y, z: n.z * k }, true); b.setAngvel({ x: a.x * k, y: a.y * k, z: a.z * k }, true); }
    if (idle && b.isSleeping()) { this.pre.set(0, 0, 0); this.slip = 0; return; }
    const v = b.linvel(), w = b.angvel(), q = this.q1, p = this.p1, m = s.mass, dt = STEP, moto = s.kind === 'moto', com = Math.min(0.42, s.ht * 0.3);
    const R = (x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyQuaternion(q);
    const up = R(0, 1, 0, new THREE.Vector3()), C = R(0, com, 0.05, new THREE.Vector3()).add(p), top = s.top * (1 + this.engineLv * 0.07), sp = Math.abs(this.speed), alive = !this.dead && !this.sunk && this.stiff <= 0, thr = alive ? this.throttle : 0;
    this.steerNow = damp(this.steerNow, clamp(this.steer, -1, 1) * steerLimit(s, sp), 14, dt);
    const SAG = this.springs.sag, k = (m * GRAV) / (4 * SAG), c = 2 * this.springs.damp * Math.sqrt((k * m) / 4), bar = this.springs.bar * k, track = moto ? 0.24 : s.wid / 2 - s.ww / 2 - 0.02; let contacts = 0, slip = 0; const pt = vA, wake = !idle;
    if (this.fallen) { this.steerNow = damp(this.steerNow, 0.3, 4, dt); this.lean = damp(this.lean, 0, 9, dt); this.brake = 0; this.grounded = 0; this.slip = 0; this.comp.fill(SAG); this.calm(); this.balance(up, R(0, 0, 1, new THREE.Vector3()), !b.isSleeping()); const f = Math.max(0, 1 - (7 * dt) / Math.max(0.05, Math.hypot(v.x, v.z))); if (this.y < groundHeight(this.x, this.z, this.y + 1) + 0.5) { const n = b.linvel(); b.setLinvel({ x: n.x * f, y: n.y, z: n.z * f }, false); const a = b.angvel(); b.setAngvel({ x: a.x, y: a.y * 0.94, z: a.z }, false); } const n = b.linvel(); this.pre.set(n.x, n.y, n.z); return; }
    const rev = thr < 0 && this.speed < 1.5, braking = this.brakeIn > 0 || (thr < 0 && this.speed > 1.5), drv = braking ? 0 : rev ? (thr * 0.62 * clamp01(1 + this.speed / 11)) : thr * clamp01(1 - (this.speed / top) ** 3) * (1 + 0.35 * clamp01(1 - sp / 14)); this.brake = alive && !idle && (braking || this.hand) ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const front = i < 2, lx = (i % 2 ? -1 : 1) * track, lz = ((front ? 1 : -1) * s.base) / 2; R(lx, s.wr + REACH, lz, pt).add(p); const L = s.wr + REACH + SAG; let dist: number;
      if (precise) { dist = this.phys.cast(pt.x, pt.y, pt.z, -up.x, -up.y, -up.z, L + 0.1); if (dist < 0) dist = 99; } else { dist = (pt.y - groundHeight(pt.x, pt.z, pt.y)) / Math.max(0.35, up.y); if (up.y < 0.3) dist = 99; }
      const comp = clamp(L - dist, 0, 0.32), prev = this.comp[i]; this.comp[i] = comp; if (comp <= 0) continue; contacts++;
      const F = clamp(k * comp + bar * (comp - this.comp[i ^ 1]) + (c * (comp - prev)) / dt, 0, m * GRAV * 1.3), gx = pt.x - up.x * dist, gy = pt.y - up.y * dist, gz = pt.z - up.z * dist;
      const rx = gx - C.x, ry = gy - C.y, rz = gz - C.z, cx = v.x + w.y * rz - w.z * ry, cy = v.y + w.z * rx - w.x * rz, cz = v.z + w.x * ry - w.y * rx;
      const a = front ? this.steerNow : 0, f = R(Math.sin(a), 0, Math.cos(a), new THREE.Vector3()).addScaledVector(up, 0).normalize(), r = new THREE.Vector3().crossVectors(up, f), vl = cx * f.x + cy * f.y + cz * f.z, vs = cx * r.x + cy * r.y + cz * r.z;
      const lock = this.hand && !front, mu = s.grip * (lock ? s.drift * 0.62 : front ? 1 : 1 - 0.09 * clamp01(Math.abs(thr)) * clamp01(sp / 12)), maxF = mu * Math.max(F, m * GRAV * 0.12); let fl = 0;
      let fs = (-vs * (m / 4) * 0.42) / dt; if (Math.abs(fs) > maxF) { slip = Math.max(slip, Math.abs(vs)); fs = Math.sign(fs) * maxF * (lock ? 0.9 : 0.94); }
      fl += (drv * s.power * (1 + this.engineLv * 0.16) * m) / 4; const bk = (braking ? Math.max(this.brakeIn, thr < 0 ? -thr : 0) * s.brake * (1 + this.brakesLv * 0.14) : 0) + (lock ? 9 : 0) + (idle ? 7 : Math.abs(thr) < 0.05 ? 1.1 : 0) + 0.06 + sp * sp * 0.0011;
      fl -= clamp((vl * (m / 4)) / dt, (-bk * m) / 4, (bk * m) / 4); if (lock && sp > 5) slip = Math.max(slip, 3); fl = clamp(fl, -maxF * 1.5, maxF * 1.5);
      const lift = 0.62; b.applyImpulseAtPoint({ x: up.x * F * dt, y: up.y * F * dt, z: up.z * F * dt }, { x: gx, y: gy, z: gz }, wake);
      b.applyImpulseAtPoint({ x: (f.x * fl + r.x * fs) * dt, y: (f.y * fl + r.y * fs) * dt, z: (f.z * fl + r.z * fs) * dt }, { x: gx + up.x * com * lift, y: gy + up.y * com * lift, z: gz + up.z * com * lift }, wake);
    }
    this.grounded = contacts; this.slip = contacts ? slip : 0; this.lean = damp(this.lean, moto ? (idle && sp < 1 ? -0.14 : clamp(-this.steerNow * sp * 0.14, -0.72, 0.72)) : 0, 7, dt); // left alone, a bike rests on its stand
    if (moto) this.balance(up, R(0, 0, 1, new THREE.Vector3()), wake); if (!contacts) { const t = m * (moto ? 5 : 7) * dt * 0.2; b.applyTorqueImpulse({ x: -up.z * t, y: 0, z: up.x * t }, wake); } // in the air, drift back toward wheels-down
    if (contacts && this.phys.pull !== 1) b.applyImpulse({ x: 0, y: -GRAV * (1 - this.phys.pull) * m * dt, z: 0 }, wake); // tyres always grip as usual: less gravity only shows once a car is in the air
    if (this.y < WATER_Y - 0.75 && this.x < 1500) { const d = clamp01(WATER_Y - this.y); b.applyImpulse({ x: -v.x * m * 0.03, y: (GRAV * this.phys.pull * 0.72 * d - v.y * 1.2) * m * dt, z: -v.z * m * 0.03 }, wake); this.sunk = true; }
    const nv = b.linvel(); this.pre.set(nv.x, nv.y, nv.z);
  }
  /** Read back the result and turn sudden velocity changes into damage. */
  postStep() {
    if (this.remote) return;
    const sleeping = this.solid && this.driver === 'none' && this.body.isSleeping(); if (sleeping && this.age > 1) return; this.sync(); this.age += STEP; this.rock(STEP);
    const dv = Math.hypot(this.vx - this.pre.x, (this.vy - this.pre.y) * 0.5, this.vz - this.pre.z); if (dv > 2.4 && this.age > 0.5) { this.hurt((dv - 1.6) * 2.3); this.onCrash?.(dv); }
    if (this.spec.kind === 'moto' && !this.fallen && this.age > 0.5 && (dv > (this.driver === 'none' ? 3 : 8) || this.up < 0.4)) { const r = this.body.rotation(), lx = 1 - 2 * (r.y * r.y + r.z * r.z), ly = 2 * (r.x * r.y + r.w * r.z); this.lay = Math.abs(ly) > 0.05 ? Math.sign(ly) : this.steerNow * lx < 0 ? 1 : -1; this.fallen = true; this.throttle = this.steer = 0; }
    this.flipped = this.up < 0.25 && Math.abs(this.speed) < 3 ? this.flipped + STEP : 0; this.damage = clamp01(1 - this.health); this.spin += (this.speed / this.spec.wr) * STEP;
    const sp = Math.abs(this.speed), g = [0, 9, 17, 27, 39, 90]; let n = 1; while (n < 5 && sp > g[n]) n++; this.gear = this.speed < -0.5 ? 0 : n; this.rpm = damp(this.rpm, clamp01(0.16 + 0.84 * ((sp - g[n - 1] * 0.55) / (g[n] - g[n - 1] * 0.55)) + (this.grounded ? 0 : 0.2)), 9, STEP);
  }
  interpolate(a: number) {
    this.pos.lerpVectors(this.p0, this.p1, a); this.quat.slerpQuaternions(this.q0, this.q1, a); const s = this.spec, moto = s.kind === 'moto', d = this.dip, sag = this.springs.sag, base = this.frame;
    if (moto) this.quat.multiply(QA.setFromAxisAngle(AZ, this.lean)); base.compose(this.pos, this.quat, S1); // the wheels stay with the road while the body rocks above them
    if (!this.remote && (d.p || d.r)) this.quat.multiply(Q.setFromAxisAngle(AX, d.p)).multiply(QA.setFromAxisAngle(AZ, d.r)); this.matrix.compose(this.pos, this.quat, S1);
    if (moto) { for (let i = 0; i < 2; i++) { M.compose(vA.set(0, s.wr + clamp((this.comp[i * 2] + this.comp[i * 2 + 1]) / 2 - sag, -0.09, 0.08), ((i ? -1 : 1) * s.base) / 2), Q.setFromAxisAngle(AY, i ? 0 : this.steerNow).multiply(QA.setFromAxisAngle(AX, this.spin)), new THREE.Vector3(s.ww, s.wr, s.wr)); this.wheels[i].multiplyMatrices(base, M); this.wheels[i + 2].copy(this.wheels[i]); } return; }
    if (s.off) { const c = this.comp, roll = QA.setFromAxisAngle(AX, this.spin).clone(), size = new THREE.Vector3(s.ww, s.wr, s.wr); for (let i = 0; i < 4; i++) { const side = i > 1, sag2 = side ? (c[1] + c[3]) / 2 : c[i * 2] * 0.8 + c[i * 2 + 1] * 0.2; M.compose(vA.set(side ? -0.82 : s.off, s.wr + clamp(sag2 - sag, -0.1, 0.09), side ? -0.35 : ((i ? -1 : 1) * s.base) / 2), Q.setFromAxisAngle(AY, i ? 0 : this.steerNow).multiply(roll), size); this.wheels[i].multiplyMatrices(base, M); } return; } // two under the bike, one under the sidecar
    for (let i = 0; i < 4; i++) { const front = i < 2, lx = (i % 2 ? -1 : 1) * (s.wid / 2 - s.ww / 2 - 0.02), y = s.wr + clamp(this.comp[i] - sag, -0.17, 0.12); M.compose(vA.set(lx, y, ((front ? 1 : -1) * s.base) / 2), Q.setFromAxisAngle(AY, front ? this.steerNow : 0).multiply(QA.setFromAxisAngle(AX, this.hand && !front ? 0 : this.spin)), new THREE.Vector3(s.ww, s.wr, s.wr)); this.wheels[i].multiplyMatrices(base, M); }
  }
  /** World position of a point given in the vehicle's own frame. */
  point(x: number, y: number, z: number, o = new THREE.Vector3()) { return o.set(x, y, z).applyQuaternion(this.quat).add(this.pos); }
  /** Signed overlap test for people: local offset if inside the footprint grown by r. */
  touch(px: number, pz: number, r: number) { const dx = px - this.x, dz = pz - this.z, s = Math.sin(this.heading), c = Math.cos(this.heading), f = dx * s + dz * c, l = dx * c - dz * s; return Math.abs(f) < this.spec.len / 2 + r && Math.abs(l) < this.spec.wid / 2 + r ? { f, l } : null; }
  dispose() { this.phys.world.removeRigidBody(this.body); }
}
