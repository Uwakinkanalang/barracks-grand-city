import * as THREE from 'three';
import { clamp } from '../core/math';
import { setHome } from './economy';
import { saveGame } from '../core/store';
import type { Room, RoomKind } from '../world/interiors';
import { CATALOGUE, EXTRAS, FULL, type At, type Pieces } from '../world/pieces';
import type { Game } from './game';
import { Post, shrink } from './photos';

const FIVE = (n: number) => Math.round(n * 20) / 20, EIGHTH = 3, STEPS = 60;

/** Moving the furniture of one home: what is picked, where it is held, and every step that can be taken back. It knows nothing about the screen. */
export class Arranger {
  /** The piece that is picked. */ id = ''; /** Where it is, or is being held. */ at: At | null = null; /** Why it cannot stand there, or why the last thing did not work. */ why = ''; private past: string[] = []; private moving = false;
  constructor(readonly pieces: Pieces, /** Says who is sitting or lying on a piece. */ private busy: (id: string) => string = () => '', private keep: (plan: string) => void = () => {}) {}
  get part() { return this.id ? this.pieces.part(this.id) : null; }
  get undos() { return this.past.length; }
  /** Whether the piece is up in the air. */
  get lifted() { return this.moving; }
  private get now() { return this.pieces.placed.find((q) => q.part.id === this.id)?.at || null; }
  pick(id: string) { if (this.moving) this.drop(); this.id = id; this.at = this.now; this.why = ''; }
  /** Put a finger on a piece. It only comes off the floor once it is really moved. */
  take(id: string) { this.pick(id); if (id) this.why = this.busy(id); }
  move(x: number, z: number) {
    const P = this.pieces, p = this.part, a = this.at; if (!p || !a || (!this.moving && (this.why = this.busy(this.id)))) return; if (!this.moving) { this.moving = true; P.hold(this.id); }
    this.at = p.hang ? { ...a, ...P.hang(this.id, x, z) } : P.snap(this.id, { ...a, x: FIVE(x), z: FIVE(z) }); this.why = P.why(this.id, this.at); P.carry(this.at, p.hang || p.flat ? 0 : 0.06);
  }
  /** Let go. What does not fit goes to the closest place where it does, or back to where it was. */
  drop() { if (!this.moving) return false; this.moving = false; const a = this.at!, to = this.why ? this.pieces.spare(this.id, a.x, a.z, [a.r], 0.9) : a; if (to && this.put({ ...a, ...to })) return true; this.pieces.hold(''); this.at = this.now; return false; }
  /** One small step without snapping to the walls, for the arrow keys. */
  nudge(dx: number, dz: number) { const p = this.part, a = this.now; if (!p || !a || this.moving || (this.why = this.busy(this.id))) return; const to = p.hang ? { ...a, ...this.pieces.hang(this.id, a.x + dx * 0.05, a.z + dz * 0.05) } : { ...a, x: a.x + dx * 0.05, z: a.z + dz * 0.05 }; this.why = this.pieces.why(this.id, to); if (!this.why) this.put(to); }
  /** Turn by an eighth, or by more where that does not fit. */
  turn() { const P = this.pieces, a = this.now, p = this.part; if (!a || !p || this.moving || (this.why = this.busy(this.id))) return; if (p.hang) { this.why = 'Drag it to another wall'; return; } for (let i = 1; i < 8; i++) { const r = (a.r + i * EIGHTH) % FULL, not: At[] = []; for (let n = 0; n < 5; n++) { const to = !n && !P.why(this.id, { ...a, r }) ? { ...a, r } : P.spare(this.id, a.x, a.z, [r], 1.3, not); if (!to) break; if (this.put({ ...a, ...to })) return; not.push(to); } } this.why = 'There is no room to turn it here'; }
  /** Put a photo in the frame that is picked, or take it out. */
  photo(id?: string) { const a = this.now, p = this.part; if (!a || !p?.hang || this.moving) return; const { photo: _, ...at } = a; this.put(id ? { ...at, photo: id } : at); }
  away() { if (!this.now || this.moving || (this.why = this.busy(this.id))) return; if (this.put(null)) this.pick(''); }
  /** Bring something in, from storage by its own name or new by its kind, as close to a point as it fits. */
  add(key: string, x: number, z: number) {
    const P = this.pieces, old = P.stored.some((p) => p.id === key); if (this.moving) this.drop(); if (!old && P.added >= EXTRAS) { this.why = 'That is enough for one home. Put something away first'; return false; } let id = key; if (!old) { let n = 1; while (P.placed.some((q) => q.part.id === `${key}.${n}`)) n++; id = `${key}.${n}`; }
    const was = this.id, not: At[] = []; this.id = id; for (let i = 0; i < 10; i++) { const to = P.spare(id, x, z, undefined, undefined, not); if (!to) break; if (this.put(to)) return true; not.push(to); } this.id = was; this.at = this.now; this.why = `There is no room for ${old ? 'it' : 'one more'} here`; return false;
  }
  undo() { const p = this.past.pop(); if (p === undefined) return; this.moving = false; this.pieces.held = ''; this.pieces.arrange(p); this.pick(this.pieces.placed.some((q) => q.part.id === this.id) ? this.id : ''); this.keep(p); }
  /** Everything as it was when the home was sold. */
  reset() { this.past.push(this.pieces.plan); this.moving = false; this.pieces.held = ''; this.pieces.arrange(''); this.pick(''); this.keep(''); }
  private put(to: At | null) {
    const P = this.pieces, R = P.room, was = P.plan, old = this.now, bed = () => !!R.bed && P.reach(R.spots!.bed.x, R.spots!.bed.z), slept = bed(); P.put(this.id, to); if (slept && R.bed && !bed()) { P.put(this.id, old); this.at = old; this.why = 'Leave a way to the bed'; return false; }
    this.at = to; this.why = ''; if (P.plan === was) return false; this.past.push(was); if (this.past.length > STEPS) this.past.shift(); this.keep(P.plan); return true;
  }
}

/** Where a camera has to hang so that a whole room fits on the screen above the buttons. It stays between the walls, so none of them is ever in front of the furniture. */
export function overhead(s: { w: number; d: number; h: number }, aspect: number, bar: number, fov = 45) {
  const t = Math.tan((fov * Math.PI) / 360); let best = { y: 60, z: 0, pitch: Math.PI / 2 - 0.03, fov }, cost = 1e9; for (let y = s.h + 0.5; y < cost; y += 0.2) for (let deg = 70; deg <= 88; deg += 3) { const p = (deg * Math.PI) / 180, S = Math.sin(p), C = Math.cos(p), c = y + (deg - 70) * 0.06; if (c >= cost) break;
    for (let z = s.d / 2 - 0.25; z > -s.d / 2 + 0.3; z -= 0.1) if ([[s.w / 2, 0, -s.d / 2], [s.w / 2, 0, s.d / 2], [s.w / 2, 2.1, -s.d / 2]].every(([a, h, b]) => { const u = h - y, v = b - z, far = -u * S - v * C, x = a / far / t / aspect, k = (u * C - v * S) / far / t + bar; return far > 0 && x <= 0.99 && k <= 0.99 && k >= -1 + 2 * bar + 0.01; })) { cost = c; best = { y, z, pitch: p, fov }; break; } } return best;
}

/** Looking down into the player's own home to move things around, with the ceiling out of the way. */
export class Decor {
  on = false; arranger: Arranger | null = null; /** Brings the buttons up to date. */ draw: (() => void) | null = null; private room: Room | null = null; private view = { y: 9, z: 2, pitch: 1.2, fov: 45 }; private fits = ''; zoom = 1; private mid = { x: 0, z: 0 }; private glide = 0; private from = new THREE.Vector3(); private turned = new THREE.Quaternion(); private grip = { x: 0, z: 0 }; private mark: THREE.Mesh | null = null; private ray = new THREE.Raycaster();
  /** A photo is on its way to the city. */ posting = false; readonly post = new Post((m) => this.g.net.send(m));
  constructor(private g: Game) {}
  /** Hang up a picture from this device in the frame that is picked. */
  async hangUp(file: Blob) {
    const a = this.arranger, id = a?.id, h = a?.part?.hang; if (!a || !id || !h || this.posting) return; const wrong = (why: string) => { a.why = why; this.g.audio.ui('bad'); }; if (!this.g.net.on) return wrong('Connect to the city first'); this.posting = true; const small = await shrink(file, (h.w - 0.1) / (h.h - 0.1)), r = typeof small === 'string' ? { why: small } : await this.post.send(small); this.posting = false; if (this.arranger !== a) return; if (!r.id) return wrong(r.why || 'That did not work. Try again'); a.pick(id); a.photo(r.id); this.g.audio.ui('ok');
  }
  /** The home the player owns and stands in. */
  get home() { const [k, id, who] = this.g.player.inst.split(':'); return k === 'home' && who === 'me' && this.g.player.interior ? id : ''; }
  begin() {
    const g = this.g, id = this.home, R = id ? g.rooms[g.player.interior as RoomKind] : null; if (!R?.pieces || this.on || g.tasks.now) return; const c = g.cam.cam; g.kitchen.packUp(); this.on = true; this.room = R; this.arranger = new Arranger(R.pieces, (q) => this.user(q), (plan) => { setHome(id, { plan: plan || undefined }); saveGame(); });
    this.from.copy(c.position); this.turned.copy(c.quaternion); this.glide = 0; this.zoom = 1; this.fits = ''; g.menus.decor(); document.body.classList.add('peeking');
  }
  end() {
    if (!this.on) return; const g = this.g, R = this.room!; this.arranger!.pick(''); this.on = false; this.arranger = null; this.draw = null; R.lid?.(true); if (this.mark) this.mark.visible = false; document.body.classList.remove('peeking'); g.cam.cam.clearViewOffset(); (document.activeElement as HTMLElement | null)?.blur?.(); if (g.player.interior === R.kind) g.life.unstick(); g.pets?.arrange(); g.cam.swap();
  }
  /** Who is on a piece right now. */
  private user(id: string) { const N = this.g.net, P = this.room!.pieces!, seats = P.seatsOf(id), bed = !!P.part(id)?.bed; if (N.on) for (const r of N.remotes.values()) if (r.inst === N.here && ((bed && r.tie.startsWith('bed:')) || seats.some((s) => Math.hypot(s.x - r.x, s.z - r.z) < 0.4))) return `${r.name} is using it`; return ''; }
  // ------------------------------------------------------------ the view
  aim(dt: number) {
    const g = this.g, c = g.cam.cam, R = this.room!, P = R.pieces!; if (g.menus.open !== 'decor') return this.end(); const W = innerWidth, H = innerHeight, bar = (document.querySelector('.deck') as HTMLElement | null)?.offsetHeight || 120, key = [W, H, bar].join(); if (key !== this.fits) { this.fits = key; this.view = overhead(P.size, W / H, clamp(bar / H, 0, 0.5)); }
    const v = this.view, tan = Math.tan(v.pitch), free = 1 - 1 / this.zoom, cz = v.z - v.y / tan; this.mid.x = clamp(this.mid.x, (-P.size.w / 2) * free, (P.size.w / 2) * free); this.mid.z = clamp(this.mid.z, (-P.size.d / 2) * free, (P.size.d / 2) * free); const y = v.y / this.zoom; this.glide = Math.min(1, this.glide + dt * 2); const e = this.glide * this.glide * (3 - 2 * this.glide); if (this.glide > 0.35) R.lid?.(false);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-v.pitch, 0, 0)); c.position.set(R.x + this.mid.x, y, cz + this.mid.z + y / tan).lerp(this.from, 1 - e); c.quaternion.copy(this.turned).slerp(q, e); c.fov = v.fov; c.setViewOffset(W, H, 0, (bar / 2) * e, W, H); g.cam.pos.copy(c.position); this.outline(); this.draw?.();
  }
  /** A patch of colour on the floor around the piece that is picked, or on the wall around a frame. */
  private outline() {
    const a = this.arranger!, R = this.room!; if (!this.mark) { const m = (this.mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false }))); m.renderOrder = 3; this.g.scene.add(m); } const m = this.mark; m.visible = !!a.at; if (!a.at) return;
    const f = R.pieces!.frame(a.id, a.at), hang = R.pieces!.part(a.id)!.hang; m.rotation.set(hang ? Math.PI / 2 : 0, f.rot, 0, 'YXZ'); if (hang) { m.position.set(R.x + f.x - Math.sin(f.rot) * 0.11, hang.y + hang.h / 2, f.z - Math.cos(f.rot) * 0.11); m.scale.set(hang.w + 0.24, 1, hang.h + 0.24); } else { m.position.set(R.x + f.x, 0.025, f.z); m.scale.set(f.w + 0.16, 1, f.d + 0.16); } const k = m.material as THREE.MeshBasicMaterial; k.polygonOffset = !hang; k.opacity = hang ? 0.9 : 0.62; k.color.set(a.lifted && a.why ? '#ff3b1f' : '#ffb020');
  }
  // ------------------------------------------------------------ the pointer
  private aimed(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.g.cam.cam); return this.ray.ray; }
  /** Where a point of the screen is on the floor plan, at a height. */
  private spot(x: number, y: number, h = 0) { const r = this.aimed(x, y), t = (h - r.origin.y) / Math.min(-0.01, r.direction.y); return { x: r.origin.x + r.direction.x * t - this.room!.x, z: r.origin.z + r.direction.z * t }; }
  private get grab() { const h = this.arranger!.part?.hang; return h ? h.y + h.h / 2 : 0; }
  /** Press on something. Returns whether there was a piece there. */
  down(x: number, y: number) { const a = this.arranger; if (!a) return false; const r = this.aimed(x, y), id = this.room!.pieces!.pick(r.origin, r.direction); a.take(id); if (!id) return false; const p = this.spot(x, y, this.grab); this.grip = { x: a.at!.x - p.x, z: a.at!.z - p.z }; this.g.audio.ui('move'); return true; }
  drag(x: number, y: number) { const a = this.arranger; if (!a?.id) return; const p = this.spot(x, y, this.grab); a.move(p.x + this.grip.x, p.z + this.grip.z); }
  up() { const a = this.arranger; if (!a?.lifted) return; const bad = !!a.why; this.g.audio.ui(a.drop() ? 'ok' : bad ? 'bad' : 'move'); }
  /** Shift the view along with a finger or the mouse. */
  pan(x0: number, y0: number, x1: number, y1: number) { const a = this.spot(x0, y0), b = this.spot(x1, y1); this.mid.x += a.x - b.x; this.mid.z += a.z - b.z; }
  scale(k: number) { this.zoom = clamp(this.zoom * k, 1, Math.max(1, this.view.y / 3.2)); }
  /** The middle of what is on the screen, where new things arrive. */
  get centre() { return this.spot(innerWidth / 2, (innerHeight - ((document.querySelector('.deck') as HTMLElement | null)?.offsetHeight || 120)) / 2); }
  get stock() { const P = this.room?.pieces; return { stored: P?.stored || [], fresh: CATALOGUE, left: EXTRAS - (P?.added || 0) }; }
  key(e: KeyboardEvent) {
    const a = this.arranger; if (!a) return false; const go: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; if (go[e.code] && a.id) { a.nudge(...go[e.code]); return true; } if (e.code === 'KeyR') { a.turn(); return true; } if (e.code === 'Delete' || e.code === 'Backspace') { a.away(); return true; } if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) { a.undo(); return true; } return !!go[e.code];
  }
}
