import * as THREE from 'three';
import { dampAngle } from '../core/math';
import { profile, type Appearance } from '../core/store';
import { lookFrom } from '../render/characters';
import { FACES, SLIDERS, shift } from '../render/faces';
import type { Part } from '../ui/parts';
import type { Game } from './game';
import type { Guise } from './hero';

/** How the camera frames someone: the height it looks at (of someone of usual size), how much it shows from top to bottom, and how far it stands off, in metres. */
const VIEWS = { whole: { mid: 0.93, seen: 2.2, d: 3.1 }, head: { mid: 1.64, seen: 0.68, d: 1.25 }, face: { mid: 1.658, seen: 0.42, d: 1.1 } };
/** The way the camera looks from, how far the person turns away from it, and what sits on a head and hides it: caps, glasses and helmets. */
const FROM = 0.2, TURN = 0.28, HATS = 1 | 2 | 8 | 32, SMALL = 128;
export type View = keyof typeof VIEWS;
const SPOTS: [Part, number, number, number][] = [['eyes', 0.0315, 1.681, 0.087], ['brows', 0.034, 1.7, 0.088], ['brows', 0, 1.73, 0.09], ['nose', 0, 1.644, 0.115], ['nose', 0, 1.665, 0.105], ['mouth', 0, 1.607, 0.109], ['mouth', 0.018, 1.607, 0.1], ['jaw', 0, 1.572, 0.092], ['jaw', 0.05, 1.59, 0.045], ['cheeks', 0.05, 1.645, 0.068], ['cheeks', 0.08, 1.665, -0.01]];

/** The part of the face at a point of the screen, or null when it is nowhere near. */
export function partAt(g: Pick<Game, 'player' | 'cam'>, px: number, py: number, reach = 0.034): Part | null {
  const p = g.player, c = g.cam.cam, k = p.look.scale, s = Math.sin(p.heading), q = Math.cos(p.heading), at = (x: number, y: number, z: number) => { const v = new THREE.Vector3(p.pos.x + (x * q + z * s) * k, p.pos.y + y * k, p.pos.z + (z * q - x * s) * k), far = v.distanceTo(c.position); v.project(c); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, far }; };
  const a = at(0, 1.6, 0), b = at(0, 1.7, 0), metre = Math.hypot(a.x - b.x, a.y - b.y) / 0.1; let best: Part | null = null, near = reach * metre;
  for (const [part, x, y, z] of SPOTS) for (const m of x ? [1, -1] : [1]) { const o = shift(p.look.face, p.look.gender, x * m, y, z), t = at(x * m + o[0], y + o[1], z + o[2]), d = Math.hypot(t.x - px, t.y - py) + (t.far - a.far > 0.02 ? near : 0); if (d < near) { near = d; best = part; } } return best;
}

/** The view of someone who is being made: the camera in front of them, and small pictures of the faces to pick from. */
export class Mirror {
  on = false; view: View = 'whole'; /** What they do not wear while their head is in view. */ bare: Partial<Appearance> | null = null; private dirty = false; private now: { mid: number; seen: number; d: number; list: number } | null = null; private queue: { face?: number; guise?: Guise; done: (picture: HTMLCanvasElement) => void }[] = [];
  constructor(private g: Game) {}
  /** Look at another part of them, from the front. */
  look(view: View) { this.view = view; this.g.creatorYaw = 0; const a = profile.getState().look.accessory; this.bare = view !== 'whole' && a & HATS ? { accessory: a & ~HATS } : null; this.dirty = true; }
  /** Something about them changed. It shows from the next picture on. */
  changed() { this.dirty = true; }
  end() { if (!this.on) return; this.on = false; this.now = null; this.queue = []; this.view = 'whole'; this.g.cam.cam.clearViewOffset(); if (this.bare) { this.bare = null; this.g.player.refreshLook(); } }
  aim(dt: number) {
    this.on = true; const g = this.g, p = g.player, c = g.cam.cam; if (this.dirty) { this.dirty = false; p.refreshLook(); } p.heading = dampAngle(p.heading, FROM + TURN + g.creatorYaw, 12, dt);
    const el = document.querySelector('.panel.side') as HTMLElement | null, W = innerWidth, H = innerHeight, wide = W > H, list = el ? (wide ? (W - el.offsetLeft) / W : (H - el.offsetTop) / H) : 0, V = VIEWS[this.view], to = { mid: V.mid * (this.view === 'whole' ? 1 : p.look.scale), seen: V.seen / (wide ? 1 : 1 - list), d: V.d, list }, k = this.now ? 1 - Math.exp(-dt * 7) : 1; this.now ??= to; for (const n of ['mid', 'seen', 'd', 'list'] as const) this.now[n] += (to[n] - this.now[n]) * k;
    const n = this.now; this.frame(n.mid, n.seen, n.d); c.setViewOffset(W, H, wide ? (n.list / 2) * W : 0, wide ? 0 : (n.list / 2) * H, W, H); g.cam.pos.copy(c.position); g.cam.yaw = Math.PI;
  }
  /** A soft light from beside the camera, as in a photo studio. */
  lamp(l: THREE.SpotLight) { const p = this.g.player.pos, a = FROM - 0.35; l.position.set(p.x + Math.sin(a) * 3, p.y + 2.3, p.z + Math.cos(a) * 3); l.target.position.set(p.x, p.y + 1.35, p.z); l.target.updateMatrixWorld(); l.intensity = 5; }
  private frame(mid: number, seen: number, d: number, from = FROM) { const p = this.g.player, c = this.g.cam.cam, y = p.pos.y + mid; c.position.set(p.pos.x + Math.sin(from) * d, y + d * 0.03, p.pos.z + Math.cos(from) * d); c.lookAt(p.pos.x, y, p.pos.z); c.fov = (Math.atan(seen / 2 / d) * 360) / Math.PI; c.updateProjectionMatrix(); }
  /** Have a small picture taken of this person with every ready-made face. They come in one by one. */
  portraits(done: (face: number, picture: HTMLCanvasElement) => void) { this.queue = Array.from({ length: FACES + 1 }, (_, face) => ({ face, done: (c) => done(face, c) })); }
  /** And one of them as this hero, head and shoulders. */
  portrait(guise: Guise, done: (picture: HTMLCanvasElement) => void) { if (!this.queue.some((q) => q.guise?.form === guise.form)) this.queue.push({ guise, done }); }
  /** Nobody waits for pictures any more. */ forget() { this.queue = []; }
  /** Take the next one, if there is any. `draw` draws the scene as it is now. Afterwards everything is as it was, except what is on the canvas. */
  picture(draw: () => void) {
    /* a 3D model may still be on its way: whoever looks like it has to wait */ const n = this.queue.findIndex((k) => !k.guise?.form.model || this.g.chars.avatars.state(k.guise.form.model) !== 'soon'), q = n < 0 ? undefined : this.queue.splice(n, 1)[0]; if (!q) return false; const g = this.g, p = g.player, c = g.cam.cam, was = { look: p.clothes, h: p.heading, at: c.position.clone(), turn: c.quaternion.clone(), fov: c.fov, view: c.view && { ...c.view } }, { width: w, height: h } = g.canvas, side = Math.min(w, h);
    const fit = g.fitting, worn = fit?.guise; if (q.guise) { const k = q.guise.form.model ? q.guise.form.model.high / 1.8 : p.look.scale; fit.guise = q.guise; p.heading = fit.front + TURN; c.clearViewOffset(); this.frame(1.52 * k, (0.92 * k * h) / side, 1.3 * k, fit.front); } else { p.clothes = lookFrom({ ...profile.getState().look, accessory: 0, face: q.face ? [q.face, ...SLIDERS.map(() => 0)] : undefined }); p.heading = FROM + TURN; c.clearViewOffset(); this.frame(VIEWS.face.mid * p.look.scale, (0.3 * h) / side, 1.1); } c.updateMatrixWorld(); draw();
    const to = document.createElement('canvas'); to.width = to.height = SMALL; to.getContext('2d')!.drawImage(g.canvas, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SMALL, SMALL);
    p.clothes = was.look; if (q.guise) fit.guise = worn; p.heading = was.h; c.position.copy(was.at); c.quaternion.copy(was.turn); c.fov = was.fov; if (was.view?.enabled) c.setViewOffset(was.view.fullWidth, was.view.fullHeight, was.view.offsetX, was.view.offsetY, was.view.width, was.view.height); else c.updateProjectionMatrix(); c.updateMatrixWorld(); q.done(to); return true;
  }
}
