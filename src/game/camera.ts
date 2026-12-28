import * as THREE from 'three';
import { clamp, clamp01, damp, dampAngle, lerp, wrapAngle } from '../core/math';
import { settings } from '../core/store';
import { eyesOf } from '../render/characters';
import { rush } from '../render/storm';
import { astride } from '../render/vehicles';
import { groundHeight } from '../world/citymap';
import type { Game } from './game';
import type { RoomKind } from '../world/interiors';

const NEAR = 0.06;
export const VIEWS = ['Behind you', 'Further back', 'Close up', 'First person'];
const EYES = 3, UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
/** Orbit camera on foot, spring chase camera in vehicles, shoulder camera while aiming. */
export class CameraRig {
  yaw = Math.PI; pitch = -0.12; pos = new THREE.Vector3(); private target = new THREE.Vector3(); private dist = 4; private side = 0; private idle = 9; private trauma = 0; private kick = 0; private fov = 62; private t = 0; /** Looking through the player's own eyes right now. */ first = false; /** Where they look inside a vehicle, compared with straight ahead. */ private glance = 0; private seat: unknown = null; private tilt = 0; private head = new THREE.Vector3(); private eye = new THREE.Vector3(); private ahead = new THREE.Vector3(); private fresh = true; /** Counts up after getting in or out, while the view glides over. */ private glide = 1; private look = new THREE.Vector3();
  constructor(private g: Game, readonly cam: THREE.PerspectiveCamera) {}
  shake(n: number) { if (settings.getState().shake) this.trauma = clamp01(this.trauma + n); }
  /** A quick push in on a heavy hit. */
  punch(n: number) { if (settings.getState().shake) this.kick = Math.min(1.2, this.kick + n); }
  snap() { this.idle = 9; this.t = 0; this.dist = 1; this.fresh = true; }
  get mode() { return settings.getState().view; }
  /** Getting in or out: glide from one view to the other. */
  swap() { this.idle = 9; this.glide = 0; }
  /** First person cannot show someone being knocked over or carried off, so for that moment the view steps back. */
  /** What running with Flash does to the picture. */
  private get rush() { const p = this.g.player; return rush(p.speed, p.blazing); }
  private get eyes() { const g = this.g, p = g.player; return this.mode === EYES && p.alive && p.stance !== 'down' && !g.arresting && g.mode !== 'over'; }
  /** Through the player's own eyes. The head moves with every step and with the vehicle, softened so it stays easy to watch. */
  private own(dt: number) {
    const g = this.g, p = g.player, v = p.vehicle, a = p.aboard, c = this.cam, ride = v || a, me = g.me(), fast = v ? Math.abs(v.speed) : 0, moto = !!ride && astride(ride.spec); eyesOf(me, this.eye, this.ahead); if (this.fresh) { this.head.set(0, 0, 0); this.tilt = v ? 1 : 0; this.seat = null; }
    const abed = !ride && (p.rig.stance === 'abed' || p.rig.stance === 'asleep');
    if (v) {
      if (this.seat !== v) { this.seat = v; this.glance = wrapAngle(this.yaw - v.heading); if (this.fresh) this.glance = 0; } else this.glance = wrapAngle(this.yaw - this.was) + this.glance; this.glance = clamp(wrapAngle(this.glance), -2.5, 2.5);
      if (!p.aiming && (this.idle > (g.input.device === 'mouse' ? 1.1 : 0.6) || this.glide < 1) && (fast > 2 || this.glide < 1)) { this.glance = damp(this.glance, clamp(v.wheel * 0.55, -0.3, 0.3), this.glide < 1 ? 5 : 2.6, dt); this.pitch = damp(this.pitch, moto ? -0.24 : -0.07, 2.4, dt); } this.yaw = wrapAngle(v.heading + this.glance);
    } else { this.seat = null; if (a) { const h = Math.atan2(this.ahead.x, this.ahead.z), n = Math.asin(clamp(this.ahead.y, -1, 1)); this.yaw = dampAngle(this.yaw, h, 7, dt); this.pitch = damp(this.pitch, clamp(n * 0.8, -0.75, 0.2), 6, dt); } else if (p.busy) this.yaw = dampAngle(this.yaw, p.heading, 6, dt); else if (abed) { this.yaw = dampAngle(this.yaw, p.heading, 6, dt); this.pitch = damp(this.pitch, clamp(Math.asin(clamp(this.ahead.y, -1, 1)) * 0.75, -0.4, 1.1), 3.5, dt); } else if (p.pin) this.yaw = wrapAngle(p.pin.h + clamp(wrapAngle(this.yaw - p.pin.h), -1.8, 1.8)); } this.was = this.yaw; this.pitch = clamp(this.pitch, -1.35, 1.2);
    // Where the eyes sit, compared with something steady: the vehicle, or the spot on the ground under the player.
    const base = ride ? ride.pos : p.pos, o = this.look.subVectors(this.eye, base), s = Math.sin(this.yaw), k = Math.cos(this.yaw); if (ride) o.applyQuaternion(qa.copy(ride.quat).invert()); else { const f = o.x * s + o.z * k, r = o.x * k - o.z * s; o.set(r * (abed ? 1 : 0.5), o.y, f); if (p.rig.clip || p.stance === 'swim') o.set(0, (p.stance === 'swim' ? 1.5 : p.crouch ? 1.2 : 1.6) * p.look.scale, 0.12); if (p.aiming) { o.x -= 0.075; o.y -= 0.07; } /* eye to the sights */ }
    if (this.fresh || Math.abs(this.head.y - o.y) > 1.6) this.head.copy(o); else { const q = ride ? (a ? 16 : 12) : 13; this.head.set(damp(this.head.x, o.x, q, dt), damp(this.head.y, o.y, q, dt), damp(this.head.z, o.z, q, dt)); } if (ride !== this.held) { this.held = ride; this.head.copy(o); }
    const P = c.position; if (ride) P.copy(this.head).applyQuaternion(ride.quat).add(base); else P.set(base.x + s * this.head.z + k * this.head.x, base.y + this.head.y, base.z + k * this.head.z - s * this.head.x); const push = (ride ? 0.03 : p.pin ? 0.1 : 0.03) + (ride || p.pin ? 0.12 : 0.045) * clamp01(-this.pitch), out = 1; P.x += s * push * out; P.z += k * push * out;
    this.tilt = damp(this.tilt, v ? (moto ? 0.5 : 1) : 0, 5, dt); qa.setFromAxisAngle(UP, this.yaw + Math.PI).multiply(qb.setFromAxisAngle(RIGHT, this.pitch)); if (v && this.tilt > 0.01) { qc.copy(v.quat).multiply(qb.setFromAxisAngle(UP, this.glance + Math.PI)).multiply(qb.setFromAxisAngle(RIGHT, this.pitch)); qa.slerp(qc, this.tilt); } c.quaternion.copy(qa); this.pos.copy(P); this.fresh = false; this.glide = Math.min(1, this.glide + dt * 1.2);
    this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.5); const n = this.trauma * this.trauma, q = this.t * 34; c.rotateX(Math.sin(q * 1.37) * n * 0.035); c.rotateY(Math.sin(q * 1.1 + 1) * n * 0.035); c.rotateZ(Math.sin(q * 1.2) * n * 0.03); this.kick *= Math.exp(-7 * dt);
    const R = this.rush; this.fov = damp(this.fov, p.aiming ? 48 : v ? 70 + clamp01(fast / 55) * 12 : (p.speed > 5.5 ? 72 : 68) + R.wide * 0.8, 8, dt); const f = this.fov - this.kick * 5; if (Math.abs(c.fov - f) > 0.05 || c.near !== NEAR) { c.fov = f; c.near = NEAR; c.updateProjectionMatrix(); } g.post.speed = v ? lerp(0, 1.1, clamp01((fast - 24) / 40)) : g.fight.dodging ? 0.7 : R.blur * 0.75; this.target.copy(P); this.dist = 0.5; this.side = 0;
  }
  private was = 0; private held: unknown = null;
  /** Slow flight over the city behind the title screen. */
  title(dt: number) { this.t += dt; const a = this.t * 0.035 + 2.2, c = this.cam; c.position.set(Math.sin(a) * 235 + 20, 62 + Math.sin(this.t * 0.09) * 16, Math.cos(a) * 235 + 60); this.pos.copy(c.position); this.yaw = a + Math.PI; c.lookAt(30, 34, 0); if (c.fov !== 52) { c.fov = 52; c.updateProjectionMatrix(); } }
  /** What the phone's camera sees: out from the eyes, or back at the player from the end of their arm. */
  private photo(self: boolean, zoom: number) {
    const g = this.g, p = g.player, c = this.cam, y = p.pos.y + (p.stance === 'swim' ? 1.05 : p.crouch ? 1.15 : 1.62) * p.look.scale, s = Math.sin(this.yaw), k = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); if (self) { const hit = g.phys.cast(p.pos.x, y, p.pos.z, s, 0, k, 0.8), d = hit >= 0 ? Math.max(0.45, hit - 0.12) : 0.66; c.position.set(p.pos.x + s * d - k * 0.12, y + 0.16 - sp * 0.3, p.pos.z + k * d + s * 0.12); c.lookAt(p.pos.x - k * 0.05, y - 0.06, p.pos.z + s * 0.05); } else { c.position.set(p.pos.x + s * 0.12, y, p.pos.z + k * 0.12); c.lookAt(c.position.x + s * cp, c.position.y + sp, c.position.z + k * cp); }
    const f = (self ? 66 : 56) / zoom; if (Math.abs(c.fov - f) > 0.05) { c.fov = this.fov = f; c.updateProjectionMatrix(); } this.pos.copy(c.position); this.kick = this.trauma = 0; g.post.speed = 0;
  }
  update(dt: number) {
    const g = this.g, p = g.player, i = g.input, v = p.vehicle, aim = p.aiming, k = aim ? 0.62 : 1; if (g.mode === 'play') { this.yaw = wrapAngle(this.yaw - i.lookX * k); this.pitch = clamp(this.pitch - i.lookY * k, -1.25, 0.95); if (Math.abs(i.lookX) + Math.abs(i.lookY) > 0.0006) this.idle = 0; else this.idle += dt; if (i.hit('camera')) { const n = (this.mode + 1) % VIEWS.length; settings.setState({ view: n }); g.hud.toast(VIEWS[n]); } } const first = this.eyes && !g.phone.lens; if (first !== this.first) { this.first = first; this.fresh = true; if (!first) { this.cam.near = 0.12; this.cam.updateProjectionMatrix(); } } if (first) return this.own(dt); if (g.phone.lens && !v) return this.photo(g.phone.lens === 'front', g.phone.zoom);
    const R = this.rush, m = this.mode === EYES ? 0 : this.mode, on = !v && !!g.rail.ride; let tx: number, ty: number, tz: number, D: number, S = 0, F = 62;
    if (v) {
      const sp = Math.abs(v.speed); if (!aim && this.idle > (g.input.device === 'mouse' ? 0.9 : 0.5) && sp > 2.5) { const h = v.speed < -2 ? v.heading + Math.PI : Math.atan2(v.vx, v.vz); this.yaw = dampAngle(this.yaw, dampAngle(v.heading, h, 1, 0.35), clamp(sp * 0.3, 1, 4.6), dt); this.pitch = damp(this.pitch, -0.16, 1.8, dt); }
      tx = v.pos.x; ty = v.pos.y + v.spec.ht * 0.78 + 0.5; tz = v.pos.z; D = v.spec.len * [1.1, 1.55, 0.6][m] + [2, 2.8, 0.4][m] + sp * 0.03; F = 62 + clamp01(sp / 55) * 21;
    } else { const c = p.crouch ? 0.45 : 0; tx = p.pos.x; ty = p.pos.y + (p.aboard ? p.rig.place.y + 0.62 : p.stance === 'swim' ? 1.05 : p.rig.stance === 'lounge' ? 0.92 : p.rig.stance === 'recline' ? 0.7 : p.rig.stance === 'abed' ? 0.62 : p.rig.stance === 'asleep' ? 0.34 : 1.52) - c; tz = p.pos.z; if (on) { const w = g.rail.pivot; tx = w.x; tz = w.z; } D = on ? 2.4 : p.interior ? 2.9 : [3.7, 5.4, 2.6][m]; S = on ? lerp(0.6, 0.2, clamp01((g.rail.room(tx, ty, tz, -Math.sin(this.yaw), 0, -Math.cos(this.yaw), D) - 0.7) / 1.3)) /* a coach is narrow: look past their shoulder, not at the back of their head */ : p.interior ? 0.25 : 0.42; if (g.fight.heat > 0 && !aim) { D += 0.9; S = 0.2; } if (aim) { D = 1.75; S = 0.62; F = 47; } else if (p.speed > 5.5) { F = 67 + R.wide; D += R.wide * 0.03; } if (!on && !p.interior) D += g.feats?.room || 0; }
    this.fov = damp(this.fov, F, 7, dt); this.side = damp(this.side, S, 9, dt); this.glide = Math.min(1, this.glide + dt * 1.3); const e = this.glide, K = e < 1 ? 1 - Math.exp(-(5 + 50 * e * e) * dt) : v || on ? 1 : 1 - Math.exp(-(22 + R.wide * 1.6) * dt); if (this.target.distanceToSquared(this.look.set(tx, ty, tz)) > 400) { this.target.copy(this.look); this.dist = D; } this.target.lerp(this.look, K);
    const cp = Math.cos(this.pitch), f = this.look.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp), rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw), T = this.target; let sx = this.side; const sc = on ? g.rail.room(T.x, T.y, T.z, rx, 0, rz, sx + 0.25) : g.phys.cast(T.x, T.y, T.z, rx, 0, rz, sx + 0.25); if (sc >= 0) sx = Math.max(0, sc - 0.25); const ox = T.x + rx * sx, oz = T.z + rz * sx, h = on ? g.rail.room(ox, T.y, oz, -f.x, -f.y, -f.z, D) + 0.28 : g.phys.cast(ox, T.y, oz, -f.x, -f.y, -f.z, D + 0.3), /* rooms are open at the top, so stay under the ceiling */ high = p.interior && g.rooms[p.interior as RoomKind]?.height, roof = high && f.y < 0 ? Math.max(0.35, (high - 0.2 - T.y) / -f.y) : 99, want = Math.min(roof, h >= 0 ? Math.max(0.35, h - 0.28) : D); this.dist = Math.min(roof, want < this.dist ? damp(this.dist, want, 30, dt) : damp(this.dist, want, 5, dt));
    this.pos.set(ox - f.x * this.dist, T.y - f.y * this.dist, oz - f.z * this.dist); if (!p.interior) this.pos.y = Math.max(this.pos.y, groundHeight(this.pos.x, this.pos.z, this.pos.y + 1) + 0.28); this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.5); const s = this.trauma * this.trauma, q = this.t * 34, c = this.cam; c.position.set(this.pos.x + Math.sin(q * 1.1) * s * 0.28, this.pos.y + Math.sin(q * 1.37 + 1) * s * 0.28, this.pos.z + Math.sin(q * 0.93 + 2) * s * 0.28); c.lookAt(c.position.x + f.x, c.position.y + f.y, c.position.z + f.z); c.rotateZ(Math.sin(q * 1.2) * s * 0.035);
    this.kick *= Math.exp(-7 * dt); const fv = this.fov - this.kick * 7; if (Math.abs(c.fov - fv) > 0.05) { c.fov = fv; c.updateProjectionMatrix(); } g.post.speed = v ? lerp(0, 1.5, clamp01((Math.abs(v.speed) - 20) / 40)) : g.fight.dodging ? 0.9 : Math.max(R.blur, this.kick * 0.8);
  }
}
