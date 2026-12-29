import * as THREE from 'three';

/** Joints of every animal: hips, waist, chest, neck, head, jaw, ears, three of the tail, then each leg from the top (front left, front right, hind left, hind right), and the eyes. The same list is in tools/pets.mjs. */
export const PARENT = [-1, 0, 1, 2, 3, 4, 4, 4, 0, 8, 9, 2, 11, 12, 2, 14, 15, 0, 17, 18, 0, 20, 21, 4, 4];
/** Measurements of one kind of animal, in metres: its joints, where its toes touch the ground, and how low its belly hangs. The left side is +x. */
export interface Shape { J: [number, number, number][]; toes: [number, number, number][]; belly: number }
export type Mood = 'stand' | 'sit' | 'lie' | 'sleep';
const LEG = [11, 14, 17, 20], TAU = Math.PI * 2, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a: number, b: number, t: number) => a + (b - a) * t, soft = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, ease = (t: number) => t * t * (3 - 2 * t), near = (v: number, to: number, k: number, dt: number) => v + (to - v) * (1 - Math.exp(-k * dt));
/** When each foot is lifted: in a walk one after the other, in a trot across, in a gallop front and back. */
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 1, 0, 0.5], GALLOP = [0.6, 0.72, 0, 0.12], HOP = [0.5, 0.56, 0, 0.03];

/** The bones of a pet and everything that moves them: feet that stay where they are put down, a tail with a mood of its own, and sleep. */
export class PetRig {
  readonly root = new THREE.Object3D(); readonly bones: THREE.Bone[]; speed = 0; mood: Mood = 'stand'; /** How fast it turns, in radians a second. */ turn = 0;
  /** Where it looks, to the side and up. */ look = 0; up = 0; /** How happy it is right now, from 0 to 1: it wags, or rubs its head. */ glad = 0; /** Seconds its mouth stays open for a sound. */ talk = 0; /** Drinks and eats with its head down. */ graze = 0;
  private phase = Math.random(); private time = Math.random() * 100; private sit = 0; private lie = 0; private nap = 0; private lookNow = 0; private upNow = 0; private blink = 2; private going = 0; private gladNow = 0; private bend = 0; private ear = 0; private earT = 3; private down = 0;
  private readonly P = PARENT.map(() => new THREE.Vector3()); private readonly Q = PARENT.map(() => new THREE.Quaternion()); private readonly J: THREE.Vector3[]; private readonly tip: THREE.Vector3[]; private readonly bird: boolean; private readonly hops: boolean; private readonly cat: boolean; private readonly dog: boolean; private readonly heavy: boolean; /** Which way each piece of the tail points as it was made: 0 is straight back, a quarter turn is up. */ private readonly tail: number[];
  /** How long its legs are, and how far apart hips and shoulders are. */ readonly leg: number; private readonly back: number;
  constructor(readonly kind: string, readonly S: Shape) {
    this.J = S.J.map((p) => new THREE.Vector3(...p)); this.tip = S.toes.map((p) => new THREE.Vector3(...p)); this.bird = kind === 'manok'; this.hops = kind === 'rabbit'; this.cat = kind === 'puspin' || kind === 'persian'; this.heavy = kind === 'carabao'; this.dog = !this.bird && !this.hops && !this.cat && !this.heavy; this.leg = this.J[17].y; this.back = this.J[2].z - this.J[0].z; const rise = (a: THREE.Vector3, b: THREE.Vector3) => { const e = Math.atan2(b.y - a.y, a.z - b.z); return e < -1.8 ? e + TAU : e; }, e8 = rise(this.J[8], this.J[9]), e9 = rise(this.J[9], this.J[10]); this.tail = [e8, e9, e9 + (e9 - e8) * 0.8];
    this.bones = PARENT.map((p, i) => { const b = new THREE.Bone(); b.position.copy(this.J[i]); if (p >= 0) b.position.sub(this.J[p]); return b; }); PARENT.forEach((p, i) => (p < 0 ? this.root : this.bones[p]).add(this.bones[i]));
  }
  /** Where a hand goes that strokes it: on its back, just behind the neck. */
  nape(out: THREE.Vector3) { return out.copy(this.P[2]).lerp(this.P[3], 0.35).setY(Math.max(this.P[2].y, this.P[3].y * 0.92) + (this.J[2].y - this.S.belly) * 0.3).multiplyScalar(this.root.scale.x).applyQuaternion(this.root.quaternion).add(this.root.position); }
  private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly c = new THREE.Vector3(); private readonly d = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly e = new THREE.Quaternion();
  /** Turn a joint, seen from the ground: `x` nods, `y` looks aside, `z` leans over. Its place follows from the joint before it. */
  private set(i: number, x: number, y = 0, z = 0) { const p = PARENT[i]; this.P[i].copy(this.J[i]).sub(this.J[p]).applyQuaternion(this.Q[p]).add(this.P[p]); this.Q[i].setFromAxisAngle(Y, y).multiply(this.q.setFromAxisAngle(X, x)); if (z) this.Q[i].multiply(this.q.setFromAxisAngle(Z, z)); }
  /** Carried along by the joint before it, with a turn of its own. */
  private bent(i: number, x: number, y = 0, z = 0) { const p = PARENT[i]; this.P[i].copy(this.J[i]).sub(this.J[p]).applyQuaternion(this.Q[p]).add(this.P[p]); this.Q[i].copy(this.Q[p]); if (y) this.Q[i].multiply(this.q.setFromAxisAngle(Y, y)); if (x) this.Q[i].multiply(this.q.setFromAxisAngle(X, x)); if (z) this.Q[i].multiply(this.q.setFromAxisAngle(Z, z)); }
  /** Put a foot at `t`, tilted by `tilt`, and bend the leg so that it gets there. */
  private step(n: number, t: THREE.Vector3, tilt: number) {
    const i = LEG[n], J = this.J, top = this.P[i].copy(J[i]).sub(J[PARENT[i]]).applyQuaternion(this.Q[PARENT[i]]).add(this.P[PARENT[i]]), foot = this.Q[i + 2].setFromAxisAngle(X, tilt), l1 = J[i].distanceTo(J[i + 1]), l2 = J[i + 1].distanceTo(J[i + 2]), ankle = this.a.copy(J[i + 2]).sub(this.tip[n]).applyQuaternion(foot).add(t), to = this.b.copy(ankle).sub(top); let d = to.length(); const most = (l1 + l2) * 0.998, least = Math.abs(l1 - l2) * 1.02 + 1e-4;
    if (d > most || d < least) { const k = clamp(d, least, most); ankle.copy(to.multiplyScalar(k / Math.max(d, 1e-6))).add(top); to.copy(ankle).sub(top); d = k; } to.divideScalar(d);
    // the elbow points back, the knee points forward, as it was made
    const pole = this.c.copy(J[i + 1]).sub(J[i]), rest = this.d.copy(J[i + 2]).sub(J[i]).normalize(); pole.addScaledVector(rest, -pole.dot(rest)).normalize().applyQuaternion(this.Q[PARENT[i]]); pole.addScaledVector(to, -pole.dot(to)); if (pole.lengthSq() < 1e-6) pole.set(0, 0, n > 1 ? 1 : -1); pole.normalize(); const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)), mid = this.P[i + 1].copy(top).addScaledVector(to, along).addScaledVector(pole, out);
    this.Q[i].setFromUnitVectors(this.c.copy(J[i + 1]).sub(J[i]).normalize(), this.d.copy(mid).sub(top).normalize()); this.Q[i + 1].setFromUnitVectors(this.c.copy(J[i + 2]).sub(J[i + 1]).normalize(), this.d.copy(ankle).sub(mid).normalize()); this.P[i + 2].copy(ankle);
  }
  private readonly t = new THREE.Vector3(); private readonly toes = [0, 1, 2, 3].map(() => new THREE.Vector3());
  update(dt: number) {
    const J = this.J, L = this.leg, v = Math.abs(this.speed), m = v > 0.05 ? 'stand' : this.heavy && this.mood === 'sit' ? 'stand' : this.mood; this.time += dt; const T = this.time, B = this.bird, H = this.hops;
    this.sit = near(this.sit, m === 'sit' ? 1 : 0, 5, dt); this.lie = near(this.lie, m === 'lie' || m === 'sleep' ? 1 : 0, 3.6, dt); this.nap = near(this.nap, m === 'sleep' ? 1 : 0, 2.2, dt); this.going = near(this.going, soft(0, 0.18, v), 10, dt); this.lookNow = near(this.lookNow, clamp(this.look, -1.25, 1.25) * (1 - this.nap), 5, dt); this.upNow = near(this.upNow, clamp(this.up, -0.6, 0.6) * (1 - this.nap), 5, dt); this.gladNow = near(this.gladNow, this.glad, 6, dt); this.bend = near(this.bend, clamp(this.turn * 0.12, -0.35, 0.35) * this.going, 6, dt); this.down = near(this.down, this.graze * (1 - this.lie), 4, dt); this.talk = Math.max(0, this.talk - dt);
    const G = this.going, sit = this.sit, lie = this.lie, nap = this.nap, fr = v / Math.sqrt(9.81 * L), t1 = soft(0.62, 0.95, fr), t2 = H ? 1 : B ? 0 : soft(1.7, 2.4, fr), stride = H ? 0.16 + 0.13 * v : B ? L * (1 + 0.8 * Math.min(fr, 6)) : L * (1.35 + 1.15 * Math.min(fr, 6)); let duty = mix(mix(B ? 0.6 : 0.66, 0.52, t1), 0.36, t2); duty = Math.min(duty, (L * (B ? 0.72 : H ? 0.75 : 1.05)) / stride); this.phase = (this.phase + (v / stride) * dt) % 1; const ph = this.phase, sweep = stride * duty;
    // the body: it rides up and down, and pitches when it gallops or sits
    const wave = Math.sin(ph * TAU * 2 + 0.6), rock = Math.sin(ph * TAU + (H ? 2.2 : 1.1)) * t2 * G, breath = Math.sin(T * (nap > 0.5 ? 1.5 : 2.4)) * 0.004, P = this.P, Q = this.Q, hipDown = this.heavy ? 0 : B ? L * 0.35 : H ? L * 0.08 : L * 0.5, sink = Math.max(0, J[0].y - (J[0].y - this.S.belly) - 0.012), lean = B ? 0 : Math.asin(clamp((hipDown * sit) / this.back, 0, 0.85));
    P[0].copy(J[0]); P[0].y += L * (0.022 * wave * (1 - t2) + (H ? 0.55 * Math.max(0, Math.sin(ph * TAU + 2.6)) : 0.06 * Math.sin(ph * TAU + 2.4)) * t2) * G - L * (B ? 0.13 : 0.045 + 0.03 * t2) * G - hipDown * sit * (1 - lie) - sink * lie; P[0].z += this.back * (1 - Math.cos(lean)) * (1 - lie); const pitch = -lean * (1 - lie) + rock * (H ? 0.22 : 0.13), roll = nap * (B || this.heavy ? 0 : 0.1) + Math.sin(ph * TAU) * 0.035 * G * (1 - t2);
    Q[0].setFromAxisAngle(Y, -this.bend).multiply(this.q.setFromAxisAngle(X, pitch + 0.1 * rock)).multiply(this.q.setFromAxisAngle(Z, roll)); this.bent(1, -0.12 * rock + breath, this.bend * 0.9); this.bent(2, -0.12 * rock, this.bend * 0.9);
    // the head stays level whatever the body does
    const bob = B ? (((ph * 2) % 1) < 0.35 ? mix(-1, 1, ((ph * 2) % 1) / 0.35) : mix(1, -1, (((ph * 2) % 1) - 0.35) / 0.65)) * 0.24 * G : 0, nod = Math.sin(ph * TAU * 2 + 1.4) * 0.05 * G * (1 - t2), low = this.down * (B ? 1.75 : this.heavy ? 1.05 : 1.15), rub = this.gladNow * (this.cat || this.heavy ? Math.sin(T * 2.6) * 0.3 : 0), aside = this.lookNow, idle = (1 - G) * (1 - nap) * (Math.sin(T * 0.37) * 0.16 + Math.sin(T * 0.83 + 1) * 0.08) * (Math.abs(aside) > 0.05 ? 0.2 : 1);
    this.set(3, bob + nod + low + t2 * G * 0.28 * (H ? 0.4 : 1) + pitch * 0.4 + nap * (B ? 0.2 : H ? 0.35 : 0.95) + lie * (1 - nap) * 0.12, aside * 0.45 + idle * 0.5 + nap * 0.35 + this.bend, 0); this.set(4, nod * 0.5 + low * (B ? 0.75 : 0.55) - this.upNow + nap * (H ? 0.2 : 0.42) - (this.talk > 0 && (B || this.dog) ? 0.3 * soft(0, 0.12, this.talk) : 0) + Math.sin(T * 0.51) * 0.05 * (1 - nap), aside + idle + nap * 0.75 + this.bend + rub, rub * 0.7 + nap * (B ? 0 : 0.22) + (this.dog ? Math.sin(T * 0.23) ** 9 * 0.3 * (1 - G) * (1 - nap) : 0));
    const pant = this.dog ? (0.1 + 0.05 * Math.sin(T * 15)) * soft(2.5, 5, v + this.gladNow * 4) * (1 - nap) : 0, chew = this.heavy ? 0.06 * Math.max(0, Math.sin(T * 5)) * (Math.sin(T * 0.3) > 0 ? 1 : 0) : this.down > 0.5 ? 0.12 * Math.max(0, Math.sin(T * 11)) : H ? 0.05 * Math.max(0, Math.sin(T * 16)) * (1 - nap) : 0; this.bent(5, soft(0, 0.1, this.talk) * 0.42 + pant + chew);
    if ((this.earT -= dt) < 0) { this.earT = 1.5 + Math.random() * 5; this.ear = 1; } this.ear = Math.max(0, this.ear - dt * 5); const flick = Math.sin(this.ear * Math.PI * 3) * this.ear * 0.3, flat = (t2 * G * 0.5 + this.gladNow * (this.dog ? 0.35 : 0) + nap * 0.25) * (B ? 0 : 1) * (H ? 1.5 : 1); this.bent(6, -flat, 0, -flick - flat * 0.2); this.bent(7, -flat, 0, flat * 0.2);
    // the tail
    const wag = this.dog ? Math.sin(T * mix(6, 15, this.gladNow)) * (0.12 + 0.5 * this.gladNow) * (1 - nap) : this.cat ? Math.sin(T * 1.15) * 0.22 * (1 - nap * 0.7) : this.heavy ? Math.sin(T * 1.7) * 0.28 * Math.max(0, Math.sin(T * 0.4)) : Math.sin(T * 9) * 0.05 * this.gladNow, stream = -G * t2 * (this.cat ? 0.8 : 0.5) - (this.cat ? G * (1 - t2) * 0.25 : 0);
    if (B || H) { this.set(8, B ? pitch : 0, wag, 0); this.bent(9, 0, wag * 0.8); this.bent(10, 0, wag * 0.9); }
    else { // sitting and lying it comes down to the floor and curls round the side
      const rest = clamp(lie + sit * (1 - lie) * (this.dog ? 0.55 : this.cat ? 1 : 0)), curl = lie * (this.cat ? 0.75 : this.heavy ? 0.2 : 0.5) + sit * (1 - lie) * (this.cat ? 0.6 : 0.1), thick = L * (this.heavy ? 0.05 : 0.11);
      for (let n = 0; n < 3; n++) {
        const i = 8 + n, was = this.tail[n], long = n < 2 ? J[i].distanceTo(J[i + 1]) : J[9].distanceTo(J[10]) * 0.7, from = n ? P[i].copy(J[i]).sub(J[i - 1]).applyQuaternion(Q[i - 1]).add(P[i - 1]).y : P[i].copy(J[i]).sub(J[0]).applyQuaternion(Q[0]).add(P[0]).y, down = Math.max(-1.15, Math.asin(clamp((thick - from) / long, -1, 0.3))), up = Math.abs(Math.sin(was)), free = 1 - rest * 0.75;
        this.set(i, mix(stream * (1 + n * 0.1) + (this.cat && n === 2 ? Math.sin(T * 1.15 - 1) * 0.3 : 0), down - was, rest), (wag * (0.7 + 0.5 * n)) * (rest + (1 - rest) * (1 - up)) + curl * (n + 1) * (this.cat ? 1 : 0.8), wag * up * (1 - rest) * (0.8 + 0.6 * n) * free);
      }
    }
    // the feet
    for (let n = B ? 2 : 0; n < 4; n++) {
      const off = H ? HOP[n] : mix(mix(WALK[n], TROT[n], t1), GALLOP[n], t2), u = (((ph + off) % 1) + 1) % 1, hind = n > 1, tip = this.tip[n], t = this.t, swing = clamp((u - duty) / (1 - duty)), lift = L * (mix(B ? 0.34 : 0.16, 0.36, t2) + t1 * 0.08) * Math.sin(Math.PI * swing), z = u < duty ? sweep * (0.5 - u / duty) : sweep * (ease(swing) - 0.5), top = J[LEG[n]], side = Math.sign(tip.x), wide = 1 - 0.18 * G * t1;
      t.set(tip.x * wide, u < duty ? 0 : lift * G, tip.z + z * G); let tilt = (u < duty ? soft(0.7, 1, u / duty) * 0.32 : Math.sin(Math.PI * swing) * (hind ? 0.75 : 0.95)) * G * (H ? 0.4 : 1);
      if (sit > 0.002 && !B) { const k = sit * (1 - lie); if (hind) { t.x = mix(t.x, tip.x * 1.3, k); t.z = mix(t.z, P[0].z + L * (H ? 0.3 : 0.42), k); tilt = mix(tilt, H ? 0 : -1.12, k); } else t.z = mix(t.z, t.z - L * 0.05, k); }
      if (lie > 0.002) { if (B) { tilt = mix(tilt, 0, lie); } else if (hind) { t.x = mix(t.x, tip.x + side * L * 0.16, lie); t.z = mix(t.z, P[0].z + L * (H ? 0.45 : 0.5), lie); tilt = mix(tilt, H ? 0 : -1.3, lie); } else { t.x = mix(t.x, tip.x * 1.15, lie); t.z = mix(t.z, top.z + L * (this.heavy ? 0.42 : 0.72), lie); tilt = mix(tilt, H ? -0.5 : -1.28, lie); } }
      this.toes[n].copy(t); this.step(n, t, tilt);
    }
    if (B) { const flap = this.gladNow > 0.6 || (this.talk > 0.2 && this.talk < 1.1) ? Math.abs(Math.sin(T * 17)) * 0.9 : v > 3 ? Math.abs(Math.sin(T * 12)) * 0.5 : 0.02 * Math.sin(T * 1.3); for (const [i, s] of [[11, 1], [14, -1]] as const) { this.bent(i, 0, 0, s * flap); this.bent(i + 1, 0); this.bent(i + 2, 0); } }
    // eyes: a blink now and then, closed when it sleeps
    if ((this.blink -= dt) < 0) this.blink = 2.5 + Math.random() * 4; const shut = Math.max(nap > 0.6 ? 1 : 0, this.blink < 0.13 ? 1 : 0, this.cat ? this.gladNow * 0.75 : 0); for (const i of [23, 24]) { this.bent(i, 0); this.bones[i].scale.y = near(this.bones[i].scale.y, 1 - 0.93 * shut, 30, dt); }
    // from places on the ground to turns of each joint
    for (let i = 0; i < PARENT.length; i++) { const p = PARENT[i], b = this.bones[i]; if (p < 0) { b.quaternion.copy(Q[0]); b.position.copy(P[0]); } else b.quaternion.copy(this.e.copy(Q[p]).invert()).multiply(Q[i]); }
  }
  /** Where the tip of a foot is, next to the animal's own middle. */
  toe(n: number, out: THREE.Vector3) { this.root.updateMatrixWorld(true); const i = LEG[n] + 2; return out.copy(this.tip[n]).sub(this.J[i]).applyMatrix4(this.bones[i].matrixWorld); }
}
