import * as THREE from 'three';
import { clamp, dampAngle, wrapAngle } from '../core/math';
import { profile, type Appearance } from '../core/store';
import { crown } from '../render/characters';
import type { Game } from './game';
import type { Guise } from './hero';
import type { Physics } from './physics';

/** How far the camera stands off when there is room, and the nearest it can still show someone from. */
const FAR = 3.1, NEAR = 1.4, WAYS = 24;
/** How close the camera comes to someone at the barber's, how far round their head it goes, and what they take off for it. */
const HEAD = 1.15, ROUND = 2.35, HATS = 1 | 32;
/** The screens that have the player standing next to a list. */
const SCREENS = new Set(['panel', 'heroes']);
/** Which way someone standing here can turn so that a camera fits in front of them, turning as little as possible, and how much room it has. */
export function facing(phys: Pick<Physics, 'cast'>, x: number, y: number, z: number, heading: number) {
  let best = { h: heading, free: 0 }, most = -9; for (let i = 0; i < WAYS; i++) { const by = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI * 2) / WAYS, h = heading + by; let free = FAR + 0.3; for (const [side, up] of [[0, 1.35], [-0.14, 1.35], [0.14, 1.35], [0, 0.7]]) { const d = phys.cast(x, y + up, z, Math.sin(h + side), 0, Math.cos(h + side), free); if (d >= 0) free = Math.min(free, d); } const s = free - Math.abs(wrapAngle(by)) * 0.12; if (s > most + 1e-6) { most = s; best = { h, free }; } } return best;
}
/** The player seen from the front while they choose clothes, wearing what they are looking at. Only they see that; nothing is bought or kept here. */
export class Fitting {
  on = false; /** The hero they are looking at, before they turn into them. */ guise: Guise | null = null; /** What is tried on over the player's own look. */ trying: Partial<Appearance> | null = null; /** What hides their hair comes off while they sit there. */ private bare: Partial<Appearance> | null = null; private yaw = 0; private seen = 0; private way = 0; private free = FAR; private was = { h: 0, first: false }; private from = new THREE.Vector3(); private turned = new THREE.Quaternion(); private glide = 0; /** Sitting in a barber's chair, seen from close by. */ private chair = false;
  constructor(private g: Game) {}
  begin() {
    const g = this.g, p = g.player, c = g.cam.cam; if (this.on) return; this.on = true; this.yaw = this.seen = 0; this.was = { h: p.heading, first: g.cam.first }; this.chair = !!g.salon?.seated; if (this.chair) { const a = profile.getState().look.accessory; this.bare = a & HATS ? { accessory: a & ~HATS } : null; if (this.bare) this.show(null); } const f = this.chair ? { h: p.pin!.h, free: HEAD } : facing(g.phys, p.x, p.y, p.z, p.heading); this.way = f.h; this.free = f.free; this.from.copy(c.position); this.turned.copy(c.quaternion);
    this.glide = g.cam.first || (c.position.x - p.x) * Math.sin(f.h) + (c.position.z - p.z) * Math.cos(f.h) < 0.4 ? 1 : 0; /* never through the player */ g.cam.first = false; document.body.classList.add('peeking');
  }
  /** Puts something on to look at, or takes it off again. */
  show(look: Partial<Appearance> | null) { const on = this.bare ? { ...this.bare, ...look } : look; if (!this.bare && on === this.trying) return; this.trying = on; this.g.player.refreshLook(); }
  turn(px: number) { this.yaw += px * 0.011; if (this.chair) this.yaw = clamp(this.yaw, -ROUND, ROUND); }
  /** The side the camera sees them from. */
  get front() { return this.way; }
  /** How far they were turned by dragging. */
  get spin() { return this.yaw; }
  /** How far round the head the camera has gone. */
  get round() { return this.chair ? -this.yaw : 0; }
  end() { if (!this.on) return; this.on = false; if (this.guise) { this.guise = null; this.g.mirror.forget(); } if (this.bare) { this.bare = null; this.trying = { }; } this.show(null); const g = this.g; g.player.heading = this.was.h; g.cam.first = this.was.first; g.cam.cam.clearViewOffset(); document.body.classList.remove('peeking'); g.cam.swap(); }
  /** The camera, with the player in the part of the screen the list leaves free. */
  aim(dt: number) {
    const g = this.g, p = g.player, c = g.cam.cam; if (!SCREENS.has(g.menus.open)) return this.end(); if (this.chair) return this.close(dt); p.heading = dampAngle(p.heading, this.way + 0.3 + this.yaw, 12, dt);
    const el = document.querySelector('.panel.side') as HTMLElement | null, W = innerWidth, H = innerHeight, wide = W > H, list = el ? (wide ? (W - el.offsetLeft) / W : (H - el.offsetTop) / H) : 0, tall = wide ? 1 : 1 - list, d = clamp(this.free - 0.25, NEAR, FAR), fov = clamp((Math.atan(1.08 / tall / d) * 360) / Math.PI, 34, 74), seen = 2 * d * Math.tan((fov * Math.PI) / 360) * tall, mid = p.y + (seen > 2.1 ? 0.98 : 2 - seen / 2);
    this.glide = Math.min(1, this.glide + dt * 2.4); const e = this.glide * this.glide * (3 - 2 * this.glide), s = Math.sin(this.way), k = Math.cos(this.way), at = new THREE.Vector3(p.x + s * d, mid + 0.14, p.z + k * d); c.position.copy(at); c.lookAt(p.x, mid, p.z); if (e < 1) { const q = c.quaternion.clone(); c.quaternion.copy(this.turned).slerp(q, e); c.position.copy(this.from).lerp(at, e); }
    c.fov = fov; c.setViewOffset(W, H, wide ? (list / 2) * W * e : 0, wide ? 0 : (list / 2) * H * e, W, H); g.cam.pos.copy(c.position);
  }
  /** Round the head of someone in a barber's chair, who stays the way they sit. */
  private close(dt: number) {
    const g = this.g, p = g.player, c = g.cam.cam, el = document.querySelector('.panel.side') as HTMLElement | null, W = innerWidth, H = innerHeight, wide = W > H, list = el ? (wide ? (W - el.offsetLeft) / W : (H - el.offsetTop) / H) : 0, tall = wide ? 1 : 1 - list, mid = crown(p.rig, p.pos.y, p.look.scale) - 0.3 * p.look.scale; this.seen += (this.round - this.seen) * (1 - Math.exp(-10 * dt));
    const a = this.way + 0.16 + this.seen, s = Math.sin(a), k = Math.cos(a), hit = g.phys.cast(p.x, mid, p.z, s, 0, k, HEAD + 0.2), d = clamp((hit < 0 ? HEAD + 0.2 : hit) - 0.2, 0.7, HEAD), fov = clamp((Math.atan(0.33 / tall / d) * 360) / Math.PI, 24, 70); this.glide = Math.min(1, this.glide + dt * 2.4); const e = this.glide * this.glide * (3 - 2 * this.glide), at = new THREE.Vector3(p.x + s * d, mid + 0.06, p.z + k * d);
    c.position.copy(at); c.lookAt(p.x, mid, p.z); if (e < 1) { const q = c.quaternion.clone(); c.quaternion.copy(this.turned).slerp(q, e); c.position.copy(this.from).lerp(at, e); } c.fov = fov; c.setViewOffset(W, H, wide ? (list / 2) * W * e : 0, wide ? 0 : (list / 2) * H * e, W, H); g.cam.pos.copy(c.position);
  }
}
