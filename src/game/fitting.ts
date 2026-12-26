import * as THREE from 'three';
import { clamp, dampAngle, wrapAngle } from '../core/math';
import type { Appearance } from '../core/store';
import type { Game } from './game';
import type { Physics } from './physics';

/** How far the camera stands off when there is room, and the nearest it can still show someone from. */
const FAR = 3.1, NEAR = 1.4, WAYS = 24;
/** Which way someone standing here can turn so that a camera fits in front of them, turning as little as possible, and how much room it has. */
export function facing(phys: Pick<Physics, 'cast'>, x: number, y: number, z: number, heading: number) {
  let best = { h: heading, free: 0 }, most = -9; for (let i = 0; i < WAYS; i++) { const by = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI * 2) / WAYS, h = heading + by; let free = FAR + 0.3; for (const [side, up] of [[0, 1.35], [-0.14, 1.35], [0.14, 1.35], [0, 0.7]]) { const d = phys.cast(x, y + up, z, Math.sin(h + side), 0, Math.cos(h + side), free); if (d >= 0) free = Math.min(free, d); } const s = free - Math.abs(wrapAngle(by)) * 0.12; if (s > most + 1e-6) { most = s; best = { h, free }; } } return best;
}
/** The player seen from the front while they choose clothes, wearing what they are looking at. Only they see that; nothing is bought or kept here. */
export class Fitting {
  on = false; /** What is tried on over the player's own look. */ trying: Partial<Appearance> | null = null; private yaw = 0; private way = 0; private free = FAR; private was = { h: 0, first: false }; private from = new THREE.Vector3(); private turned = new THREE.Quaternion(); private glide = 0;
  constructor(private g: Game) {}
  begin() {
    const g = this.g, p = g.player, c = g.cam.cam; if (this.on) return; this.on = true; this.yaw = 0; this.was = { h: p.heading, first: g.cam.first }; const f = facing(g.phys, p.x, p.y, p.z, p.heading); this.way = f.h; this.free = f.free; this.from.copy(c.position); this.turned.copy(c.quaternion);
    this.glide = g.cam.first || (c.position.x - p.x) * Math.sin(f.h) + (c.position.z - p.z) * Math.cos(f.h) < 0.4 ? 1 : 0; /* never through the player */ g.cam.first = false; document.body.classList.add('peeking');
  }
  /** Puts something on to look at, or takes it off again. */
  show(look: Partial<Appearance> | null) { if (look === this.trying) return; this.trying = look; this.g.player.refreshLook(); }
  turn(px: number) { this.yaw += px * 0.011; }
  end() { if (!this.on) return; this.on = false; this.show(null); const g = this.g; g.player.heading = this.was.h; g.cam.first = this.was.first; g.cam.cam.clearViewOffset(); document.body.classList.remove('peeking'); g.cam.swap(); }
  /** The camera, with the player in the part of the screen the list leaves free. */
  aim(dt: number) {
    const g = this.g, p = g.player, c = g.cam.cam; if (g.menus.open !== 'panel') return this.end(); p.heading = dampAngle(p.heading, this.way + 0.3 + this.yaw, 12, dt);
    const el = document.querySelector('.panel.side') as HTMLElement | null, W = innerWidth, H = innerHeight, wide = W > H, list = el ? (wide ? (W - el.offsetLeft) / W : (H - el.offsetTop) / H) : 0, tall = wide ? 1 : 1 - list, d = clamp(this.free - 0.25, NEAR, FAR), fov = clamp((Math.atan(1.08 / tall / d) * 360) / Math.PI, 34, 74), seen = 2 * d * Math.tan((fov * Math.PI) / 360) * tall, mid = p.y + (seen > 2.1 ? 0.98 : 2 - seen / 2);
    this.glide = Math.min(1, this.glide + dt * 2.4); const e = this.glide * this.glide * (3 - 2 * this.glide), s = Math.sin(this.way), k = Math.cos(this.way), at = new THREE.Vector3(p.x + s * d, mid + 0.14, p.z + k * d); c.position.copy(at); c.lookAt(p.x, mid, p.z); if (e < 1) { const q = c.quaternion.clone(); c.quaternion.copy(this.turned).slerp(q, e); c.position.copy(this.from).lerp(at, e); }
    c.fov = fov; c.setViewOffset(W, H, wide ? (list / 2) * W * e : 0, wide ? 0 : (list / 2) * H * e, W, H); g.cam.pos.copy(c.position);
  }
}
