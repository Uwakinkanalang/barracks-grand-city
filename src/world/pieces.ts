import * as THREE from 'three';
import { EXTRAS } from '../../server/plan.mjs';
import { beside, type Bed } from '../game/bed';
import type { Physics } from '../game/physics';
import type { Seat } from '../game/seats';
import type { Screen } from '../game/tv';
import type { MeshBuilder } from '../render/shared';
import type { Room, Solid } from './interiors';

export { EXTRAS };
/** Where a piece of furniture stands: metres from the middle of the room, and the way it faces in steps of 15 degrees. A frame can hold a photo. */
export interface At { x: number; z: number; r: number; photo?: string }
export const TURN = Math.PI / 12, FULL = 24;
/** What a piece is made of: things with their own colour, fabric, light, and the shade under it. */
export type Coat = 'k' | 'fabric' | 'glow' | 'shade';
interface Stand { x: number; z: number; h: number }
/** Something at home that can be picked up. Its solid shape, seats and places to stand are measured from its middle, as if it faced south. */
export interface Part { id: string; kind: string; name: string; /** Where it stood when the home was sold, or null for something added later. */ at: At | null; /** The middle and the turn its shape was made at. */ o: { x: number; z: number; rot: number }; coats: Record<Coat, MeshBuilder>; solids: Solid[]; seats: Seat[]; spots: Record<string, Stand>; bed?: Bed; tv?: Screen; /** Hangs on a wall: how high its lower edge is, and its size. */ hang?: { y: number; w: number; h: number }; /** Lies flat under everything else. */ flat?: { w: number; d: number } }
export interface Placed { part: Part; at: At }
/** The front of a wall: its middle, the way it looks and how long it is. */
export interface Face { x: number; z: number; rot: number; len: number }
/** Something on a wall that nothing can hang over. */
export interface Fixture { x: number; z: number; rot: number; w: number; y0: number; y1: number; name: string }
export interface Fixed extends Solid { name: string }
/** What can be added to a home. */
export const CATALOGUE = [{ kind: 'armchair', name: 'Armchair' }, { kind: 'sofa', name: 'Sofa' }, { kind: 'bigsofa', name: 'Large sofa' }, { kind: 'coffee', name: 'Coffee table' }, { kind: 'dining', name: 'Dining table' }, { kind: 'chair', name: 'Chair' }, { kind: 'stool', name: 'Bar stool' }, { kind: 'nightstand', name: 'Nightstand' }, { kind: 'lamp', name: 'Floor lamp' }, { kind: 'plant', name: 'Plant' }, { kind: 'bigplant', name: 'Tall plant' }, { kind: 'shelf', name: 'Bookshelf' }, { kind: 'rug', name: 'Rug' }, { kind: 'bigrug', name: 'Large rug' }, { kind: 'frame', name: 'Wide frame' }, { kind: 'tallframe', name: 'Tall frame' }, { kind: 'bigframe', name: 'Large frame' }];

export function readPlan(plan?: string): Map<string, At | null> { const m = new Map<string, At | null>(); for (const q of (plan || '').split(';')) { const [id, x, z, r, photo] = q.split(','); if (id && !m.has(id)) m.set(id, x === undefined ? null : { x: +x / 100, z: +z / 100, r: +r, ...(photo ? { photo } : {}) }); } return m; }
const cm = (n: number) => Math.round(n * 100) || 0;
export const writePlan = (m: Map<string, At | null>) => [...m].map(([id, a]) => (a ? [id, cm(a.x), cm(a.z), a.r, ...(a.photo ? [a.photo] : [])].join() : id)).join(';');

/** Where to get the picture for a photo, and whether other people's photos are shown at all. */
export const album = { root: '', hidden: false, url: (id: string) => `${album.root}/photo/${id}.jpg`, /** Photos hang in the city that is joined, which need not be where this page came from. */ from(city: string) { album.root = city.replace(/^ws/, 'http').replace(/\/play$/, ''); } };
type Rect = { x: number; z: number; w: number; d: number; rot: number };
const SLACK = 0.03, SLIM = 0.3, SQUARE = 0.15, axes = (rot: number): [number, number, number, number] => [Math.cos(rot), -Math.sin(rot), Math.sin(rot), Math.cos(rot)];
/** From a place measured from a piece to one in the room. */
const out = (a: { x: number; z: number }, rot: number, u: number, v: number) => { const c = Math.cos(rot), s = Math.sin(rot); return { x: a.x + u * c + v * s, z: a.z - u * s + v * c }; };
/** The other way round. */
export const into = (a: { x: number; z: number }, rot: number, x: number, z: number) => { const c = Math.cos(rot), s = Math.sin(rot), dx = x - a.x, dz = z - a.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
const corners = (r: Rect) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => out(r, r.rot, (a * r.w) / 2, (b * r.d) / 2));
/** Whether two rectangles on the floor overlap by more than a finger's width. */
export function overlap(a: Rect, b: Rect, slack = SLACK) {
  const dx = b.x - a.x, dz = b.z - a.z, A = axes(a.rot), B = axes(b.rot); for (const [ex, ez] of [[A[0], A[1]], [A[2], A[3]], [B[0], B[1]], [B[2], B[3]]]) { const half = (q: number[], r: Rect) => (Math.abs(q[0] * ex + q[1] * ez) * r.w + Math.abs(q[2] * ex + q[3] * ez) * r.d) / 2; if (Math.abs(dx * ex + dz * ez) > half(A, a) + half(B, b) - slack) return false; } return true;
}
const away = (r: Rect, x: number, z: number) => { const q = into(r, r.rot, x, z); return Math.hypot(Math.max(0, Math.abs(q.x) - r.w / 2), Math.max(0, Math.abs(q.z) - r.d / 2)); };

/** The furniture of one home. Everyone who comes in arranges it by the owner's plan, so all see the same rooms. */
export class Pieces {
  placed: Placed[] = []; private more = new Map<string, Part>(); private walls: ReturnType<Physics['furniture']> = []; private meshes: THREE.Mesh[] = []; private prints: THREE.Object3D[] = []; private pics = new Map<string, THREE.Texture>(); private inHand: THREE.Group | null = null; private kept: { solids: Solid[]; seats: Seat[]; spots: Record<string, Stand> };
  private group: THREE.Group | null = null; private mats: Record<Coat, THREE.Material> | null = null; private lit: (m: THREE.MeshStandardMaterial) => THREE.Material = (m) => m; /** The piece that is being moved. It is drawn by itself, so that it can follow the pointer. */ held = '';
  constructor(readonly room: Room, private phys: Physics, readonly size: { w: number; d: number; h: number }, readonly base: Part[], private fixed: Fixed[], /** Floor that has to stay free. */ private clear: Fixed[], private faces: Face[], private fixtures: Fixture[], private make: (id: string) => Part | null) { this.kept = { solids: room.solids, seats: room.seats!, spots: room.spots! }; }
  /** What it is drawn with. */
  dress(group: THREE.Group, mats: Record<Coat, THREE.Material>, lit: (m: THREE.MeshStandardMaterial) => THREE.Material) { this.group = group; this.mats = mats; this.lit = lit; }

  // ------------------------------------------------------------ what there is
  /** A piece by name, also one that was added or could be. */
  part(id: string): Part | null { const b = this.base.find((p) => p.id === id); if (b) return b; const m = this.more.get(id) || (/^[a-z]+\.\d+$/.test(id) && CATALOGUE.some((c) => id.startsWith(c.kind + '.')) ? this.make(id) : null); if (m) this.more.set(id, m); return m; }
  /** Things that came with the home and are put away. */
  get stored() { return this.base.filter((b) => !this.placed.some((q) => q.part === b)); }
  get added() { return this.placed.filter((q) => !q.part.at).length; }
  /** How it is furnished now, with only what is different from when it was sold. */
  get plan() { const m = new Map<string, At | null>(); for (const b of this.base) { const q = this.placed.find((p) => p.part === b); if (!q) m.set(b.id, null); else if (q.at.photo || q.at.r !== b.at!.r || cm(q.at.x) !== cm(b.at!.x) || cm(q.at.z) !== cm(b.at!.z)) m.set(b.id, q.at); } for (const q of this.placed) if (!q.part.at) m.set(q.part.id, q.at); return writePlan(m); }

  // ------------------------------------------------------------ where things may stand
  private known = new WeakMap<At, (Rect & { h: number })[]>();
  private rects(p: Part, at: At) { let l = this.known.get(at); if (!l) this.known.set(at, (l = this.shape(p, at))); return l; }
  private shape(p: Part, at: At): (Rect & { h: number })[] { const rot = at.r * TURN, l = p.flat ? [{ x: 0, z: 0, ...p.flat, h: 0.02, rot: 0 }] : p.solids.length ? p.solids : [{ x: 0, z: 0, w: 0.26, d: 0.26, h: 1.5, rot: 0 }]; return l.map((s) => ({ ...out(at, rot, s.x, s.z), w: s.w, d: s.d, h: s.h, rot: rot + s.rot })); }
  /** The strip of wall behind a picture. */
  private strip(p: { w: number }, at: At): Rect { return { ...out(at, at.r * TURN, 0, 0.05), w: p.w, d: 0.1, rot: at.r * TURN }; }
  private named(p: Part) { return `the ${p.name.toLowerCase()}`; }
  /** The bed's middle of the pillow in the room, and whether there is floor beside it. */
  private bedAt(p: Part, at: At, solids: Rect[]) { const b = p.bed!, rot = at.r * TURN, q: Bed = { ...b, ...out(at, rot, b.x, b.z), rot, side: 1 }, ok = (side: 1 | -1) => { const e = beside({ ...q, side }); return this.stand(e.x, e.z, solids); }, r = ok(1), l = ok(-1); return r || l ? { ...q, side: (r ? 1 : -1) as 1 | -1, both: r && l } : null; }
  private stand(x: number, z: number, solids: Rect[], r = SLIM + 0.01) { return Math.abs(x) < this.size.w / 2 - r && Math.abs(z) < this.size.d / 2 - r && solids.every((s) => away(s, x, z) > r); }
  private solidsOf(l: Placed[]) { return [...this.fixed, ...l.flatMap((q) => (q.part.flat || q.part.hang || !q.part.solids.length ? [] : this.rects(q.part, q.at)))]; }
  /** Why a piece cannot stand somewhere, in words for the player, or nothing when it can. */
  why(id: string, at: At, rest = this.placed): string {
    const p = this.part(id); if (!p) return 'There is no such thing'; const { w, d } = this.size, others = rest.filter((q) => q.part.id !== id), rot = at.r * TURN;
    if (p.hang) {
      const f = this.faces.find((k) => { const q = into(k, k.rot, at.x, at.z); return Math.abs(Math.sin(k.rot - rot)) < 0.01 && Math.cos(k.rot - rot) > 0 && Math.abs(q.z) < 0.02 && Math.abs(q.x) <= k.len / 2 - p.hang!.w / 2 + 0.01; }); if (!f) return 'It has to hang on a wall'; const s = this.strip(p.hang, at), y0 = p.hang.y, y1 = y0 + p.hang.h;
      for (const k of this.fixtures) if (k.y0 < y1 && k.y1 > y0 && overlap(s, { ...out(k, k.rot, 0, 0.05), w: k.w, d: 0.1, rot: k.rot })) return `The ${k.name} is in the way`; for (const k of this.fixed) if (k.h > y0 && k.name !== 'wall' && overlap(s, k)) return `The ${k.name} is in the way`;
      for (const q of others) if (q.part.hang ? q.part.hang.y < y1 && q.part.hang.y + q.part.hang.h > y0 && overlap(s, this.strip(q.part.hang, q.at)) : !q.part.flat && this.rects(q.part, q.at).some((k) => k.h > y0 && overlap(s, k))) return q.part.hang ? 'Another picture is in the way' : `${this.named(q.part).replace(/^t/, 'T')} is in the way`; return '';
    }
    const l = this.rects(p, at); if (l.some((r) => corners(r).some((c) => Math.abs(c.x) > w / 2 + 0.02 || Math.abs(c.z) > d / 2 + 0.02))) return 'That goes through the wall'; if (p.flat) return '';
    for (const r of l) { for (const k of this.clear) if (overlap(r, k)) return k.name; for (const k of this.fixed) if (overlap(r, k)) return k.name === 'wall' ? 'That goes through the wall' : `The ${k.name} is in the way`; }
    for (const q of others) { if (q.part.flat) continue; if (q.part.hang ? l.some((r) => r.h > q.part.hang!.y && overlap(r, this.strip(q.part.hang!, q.at))) : this.rects(q.part, q.at).some((k) => l.some((r) => overlap(r, k)))) return q.part.hang ? 'A picture is in the way' : `${this.named(q.part).replace(/^t/, 'T')} is in the way`; }
    const now = [...others, { part: p, at }], bed = now.find((q) => q.part.bed); if (bed && !this.bedAt(bed.part, bed.at, this.solidsOf(now))) return 'Leave room beside the bed'; return '';
  }
  /** The nearest place on a wall for something that hangs. */
  hang(id: string, x: number, z: number): At { const p = this.part(id)!, half = p.hang!.w / 2 + 0.05, { w, d: deep } = this.size; x = Math.max(-w / 2, Math.min(w / 2, x)); z = Math.max(-deep / 2, Math.min(deep / 2, z)); let best: At = { x, z, r: 0 }, bd = 1e9; for (const f of this.faces) { if (f.len < half * 2) continue; const q = into(f, f.rot, x, z), u = Math.max(-f.len / 2 + half, Math.min(f.len / 2 - half, q.x)), d = Math.hypot(q.x - u, q.z) + (q.z < -0.2 ? 0.8 : 0); if (d < bd) { bd = d; best = { ...out(f, f.rot, u, 0), r: ((Math.round(f.rot / TURN) % FULL) + FULL) % FULL }; } } return best; }
  /** Pull a piece flush against a wall it nearly touches. */
  snap(id: string, at: At, reach = 0.16): At {
    const p = this.part(id)!; if (p.hang) return { ...at, ...this.hang(id, at.x, at.z) }; const c = this.rects(p, at).flatMap(corners), { w, d } = this.size, pull = (lo: number, hi: number, half: number) => (Math.abs(lo + half) < reach || lo < -half ? -half - lo : Math.abs(hi - half) < reach || hi > half ? half - hi : 0), xs = c.map((q) => q.x), zs = c.map((q) => q.z);
    return { ...at, x: at.x + pull(Math.min(...xs), Math.max(...xs), w / 2), z: at.z + pull(Math.min(...zs), Math.max(...zs), d / 2) };
  }
  /** The closest free place to a point for something that is not in the room yet, or that no longer fits after a turn. */
  spare(id: string, x = 0, z = 0, turns = [0, 6, 12, 18], far = 99, /** Places that were tried before and turned out not to work. */ not: At[] = []): At | null {
    const p = this.part(id); if (!p) return null; const spots: { x: number; z: number; d: number }[] = [], put = (u: number, v: number) => spots.push({ x: u, z: v, d: Math.hypot(u - x, v - z) }); if (p.hang) { for (const f of this.faces) for (let u = -f.len / 2; u <= f.len / 2; u += 0.15) { const q = out(f, f.rot, u, 0.05); put(q.x, q.z); } } else { put(x, z); for (let i = -this.size.w / 2; i <= this.size.w / 2; i += 0.2) for (let j = -this.size.d / 2; j <= this.size.d / 2; j += 0.2) put(i, j); }
    spots.sort((q, r) => q.d - r.d); for (const q of spots) { if (q.d > far) break; for (const r of p.hang ? [0] : turns) { const a = p.hang ? this.hang(id, q.x, q.z) : this.snap(id, { x: q.x, z: q.z, r }); if (!not.some((n) => n.r === a.r && Math.hypot(n.x - a.x, n.z - a.z) < 0.5) && !this.why(id, a)) return { x: cm(a.x) / 100, z: cm(a.z) / 100, r: a.r }; } } return null;
  }
  private walked: Set<number> | null = null;
  /** All the floor that can be walked to from the door, in small squares. */
  private get walkable() { if (this.walked) return this.walked; const solids = this.solidsOf(this.placed), D = this.gate, seen = new Set<number>(), out = new Set<number>(), todo = [[0, 0]]; while (todo.length) { const [i, j] = todo.pop()!, k = i * 1000 + j; if (seen.has(k)) continue; seen.add(k); if (!this.stand(D.x + i * SQUARE, D.z + j * SQUARE, solids, SLIM - 0.02)) continue; out.add(k); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); } return (this.walked = out); }
  private get gate() { return { x: this.room.door.x - this.room.x, z: this.room.door.z }; }
  /** Whether someone could walk from the door to a point. */
  reach(x: number, z: number) { const D = this.gate, tx = x - this.room.x, i = Math.round((tx - D.x) / SQUARE), j = Math.round((z - D.z) / SQUARE); if (!this.stand(tx, z, this.solidsOf(this.placed), SLIM - 0.02)) return false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (this.walkable.has((i + a) * 1000 + j + b) && Math.abs(D.x + (i + a) * SQUARE - tx) <= SQUARE && Math.abs(D.z + (j + b) * SQUARE - z) <= SQUARE) return true; return false; }
  /** The same point if someone can walk away from there, or else the closest floor from where they can. */
  floor(x: number, z: number) { if (this.reach(x, z)) return { x, z }; const D = this.gate; let best = { x: this.room.door.x, z: this.room.door.z }, bd = 1e9; for (const k of this.walkable) { const i = Math.round(k / 1000), j = k - i * 1000, q = { x: this.room.door.x + i * SQUARE, z: D.z + j * SQUARE }, d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } } return best; }

  // ------------------------------------------------------------ putting it all in place
  /** Where each seat of a piece is in the room. */
  seatsOf(id: string) { const q = this.placed.find((p) => p.part.id === id); return q ? q.part.seats.map((s) => { const e = out(q.at, q.at.r * TURN, s.x, s.z); return { x: this.room.x + e.x, z: e.z }; }) : []; }
  /** Furnish the room by a plan. Anything that cannot be where the plan says goes back to where it was at first, or away. */
  arrange(plan?: string) {
    const m = readPlan(plan), l: Placed[] = []; for (const part of this.base) { const a = m.has(part.id) ? m.get(part.id)! : part.at!; if (a) l.push({ part, at: a }); }
    let n = 0; for (const [id, at] of m) if (at && !this.base.some((b) => b.id === id) && n < EXTRAS) { const part = this.part(id); if (part) { l.push({ part, at }); n++; } }
    /* what was moved has to fit with the walls, the door and the bed; two things that touch are left alone */ const sound = (q: Placed) => !this.why(q.part.id, q.at, []); this.placed = l.flatMap((q) => (sound(q) ? [q] : q.part.at ? [{ part: q.part, at: { ...q.part.at, ...(q.at.photo ? { photo: q.at.photo } : {}) } }] : [])); this.settle();
  }
  /** Put one piece somewhere, or away with null. */
  put(id: string, at: At | null) { const part = this.part(id); if (!part) return; this.held = ''; this.placed = this.placed.filter((q) => q.part.id !== id); if (at) { this.placed.push({ part, at }); this.placed.sort((a, b) => this.rank(a.part) - this.rank(b.part)); } this.settle(); }
  private rank(p: Part) { const i = this.base.indexOf(p); return i < 0 ? 99 : i; }
  private settle() {
    this.walked = null;
    const R = this.room, X = R.x, K = this.kept, seats: Seat[] = [...K.seats], spots = { ...K.spots }, solids: Solid[] = [...K.solids]; delete R.bed; delete R.tv; for (const c of this.walls) this.phys.world.removeCollider(c, false); this.walls = [];
    for (const { part: p, at } of this.placed) {
      const rot = at.r * TURN, to = (q: { x: number; z: number }) => { const e = out(at, rot, q.x, q.z); return { x: X + e.x, z: e.z }; }; for (const s of p.solids) { const e = to(s), a = rot + s.rot; solids.push({ ...e, w: s.w, d: s.d, h: s.h, rot: a }); this.walls.push(...this.phys.furniture(e.x, s.h / 2, e.z, s.w / 2, s.h / 2, s.d / 2, a)); }
      for (const s of p.seats) seats.push({ ...s, ...to(s), h: s.h + rot }); for (const [id, s] of Object.entries(p.spots)) spots[id] = { ...to(s), h: s.h + rot }; if (p.tv) R.tv = { ...p.tv, ...to(p.tv), rot: rot + p.tv.rot };
    }
    const b = this.placed.find((q) => q.part.bed), at = b && this.bedAt(b.part, b.at, this.solidsOf(this.placed)); if (at) { R.bed = { ...at, x: X + at.x }; const e = beside(R.bed); spots.bed = { ...e, h: at.rot! - (at.side * Math.PI) / 2 }; } R.solids = solids; R.seats = seats; R.spots = spots; this.draw();
  }

  // ------------------------------------------------------------ drawing
  private stitch(l: Placed[], coat: Coat, X: number): THREE.BufferGeometry | null {
    let n = 0, m = 0; for (const { part } of l) { n += part.coats[coat].pos.length / 3; m += part.coats[coat].idx.length; } if (!m) return null; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(m); let v = 0, i = 0;
    for (const { part, at } of l) { const K = part.coats[coat], a = at.r * TURN - part.o.rot, c = Math.cos(a), s = Math.sin(a), { x: ox, z: oz } = part.o, N = K.pos.length / 3; for (let k = 0; k < N; k++) { const x = K.pos[k * 3] - ox, z = K.pos[k * 3 + 2] - oz, p = K.nor[k * 3], q = K.nor[k * 3 + 2], o = (v + k) * 3; pos[o] = X + at.x + x * c + z * s; pos[o + 1] = K.pos[k * 3 + 1]; pos[o + 2] = at.z - x * s + z * c; nor[o] = p * c + q * s; nor[o + 1] = K.nor[k * 3 + 1]; nor[o + 2] = q * c - p * s; } col.set(K.col, v * 3); uv.set(K.uv, v * 2); for (let k = 0; k < K.idx.length; k++) idx[i + k] = K.idx[k] + v; v += N; i += K.idx.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
  }
  private drop(l: THREE.Object3D[]) { for (const o of l) { o.removeFromParent(); o.traverse((q) => { const m = q as THREE.Mesh; m.geometry?.dispose(); if (q.userData.own) (m.material as THREE.Material).dispose(); }); } l.length = 0; }
  private cast(l: Placed[], X: number, to: THREE.Object3D) { const r: THREE.Mesh[] = []; for (const coat of ['k', 'fabric', 'glow', 'shade'] as Coat[]) { const g = this.stitch(l, coat, X); if (!g) continue; const o = new THREE.Mesh(g, this.mats![coat]); o.name = 'loose-' + coat; o.castShadow = o.receiveShadow = coat === 'k' || coat === 'fabric'; to.add(o); r.push(o); } return r; }
  /** A photo on its frame, standing out just enough to cover the picture that came with it. */
  private print(q: Placed, x: number, z: number, rot: number) { const { photo } = q.at, h = q.part.hang; if (!photo || !h || album.hidden) return null; let t = this.pics.get(photo); if (!t) { t = new THREE.TextureLoader().load(album.url(photo), () => this.develop(), undefined, () => this.pics.delete(photo)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; this.pics.set(photo, t); } const o = new THREE.Mesh(new THREE.BoxGeometry(h.w - 0.1, h.h - 0.1, 0.06), this.lit(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }))), e = out({ x, z }, rot, 0, 0.034); o.position.set(e.x, h.y + h.h / 2, e.z); o.rotation.y = rot; o.name = 'photo'; o.userData.own = true; o.receiveShadow = true; o.visible = !!t.image; return o; }
  /** A photo has arrived: show it wherever it hangs. Until then, and if it never comes, the frame keeps its own picture. */
  private develop() { for (const o of [...this.prints, ...(this.inHand?.children || [])]) { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (o.name === 'photo') o.visible = !!m.map?.image; } }
  /** Draw it all again, for when photos are switched on or off. */
  refresh() { this.draw(); }
  /** Everything that stands still becomes a few large shapes again, so moving things costs nothing once they are down. */
  private draw() {
    if (!this.group || !this.mats) return; this.drop(this.meshes); this.drop(this.prints); this.lift(); const X = this.room.x, l = this.placed.filter((q) => q.part.id !== this.held); this.meshes = this.cast(l, X, this.group); for (const q of l) { const o = this.print(q, X + q.at.x, q.at.z, q.at.r * TURN); if (o) { this.group.add(o); this.prints.push(o); } }
    const used = new Set(this.placed.map((q) => q.at.photo)); for (const [id, t] of this.pics) if (!used.has(id)) { t.dispose(); this.pics.delete(id); }
  }
  /** Take a piece in hand, or let go of it. */
  hold(id: string) { if (id === this.held) return; this.held = id; this.draw(); }
  private lift() { if (this.inHand) { this.drop([this.inHand]); this.inHand = null; } const q = this.held && this.placed.find((p) => p.part.id === this.held); if (!q || !this.group) return; const g = (this.inHand = new THREE.Group()); this.cast([{ part: q.part, at: { x: 0, z: 0, r: 0 } }], 0, g); const o = this.print(q, 0, 0, 0); if (o) g.add(o); this.group.add(g); this.carry(q.at); }
  /** Show the piece in hand somewhere else, without putting it down. */
  carry(at: At, up = 0) { this.inHand?.position.set(this.room.x + at.x, up, at.z); if (this.inHand) this.inHand.rotation.y = at.r * TURN; }
  /** The piece a ray from the camera meets first. Pictures count a little thicker than they are, or nobody could hit one from above. */
  pick(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): string {
    let best = '', bt = 1e9; const X = this.room.x, box = (r: Rect, y0: number, y1: number, id: string, bias = 0) => { const a = into({ x: r.x + X, z: r.z }, r.rot, o.x, o.z), c = Math.cos(r.rot), s = Math.sin(r.rot), v = { x: d.x * c - d.z * s, z: d.x * s + d.z * c }; let t0 = 0, t1 = 1e9; for (const [p, q, lo, hi] of [[a.x, v.x, -r.w / 2, r.w / 2], [o.y, d.y, y0, y1], [a.z, v.z, -r.d / 2, r.d / 2]]) { if (Math.abs(q) < 1e-9) { if (p < lo || p > hi) return; continue; } const e = (lo - p) / q, f = (hi - p) / q; t0 = Math.max(t0, Math.min(e, f)); t1 = Math.min(t1, Math.max(e, f)); } if (t0 <= t1 && t0 + bias < bt) { bt = t0 + bias; best = id; } };
    for (const q of this.placed) { const p = q.part, h = p.hang; if (h) box({ ...out(q.at, q.at.r * TURN, 0, 0.15), w: h.w, d: 0.3, rot: q.at.r * TURN }, h.y - 0.05, h.y + h.h + 0.05, p.id); else for (const r of this.rects(p, q.at)) box(r, 0, Math.max(r.h, p.flat ? 0.02 : 0.35), p.id, p.flat ? 0.4 : 0); } return best;
  }
  /** The rectangle on the floor around a piece, to draw a line around it. */
  frame(id: string, at: At): Rect { const p = this.part(id)!; if (p.hang) return { ...out(at, at.r * TURN, 0, 0.12), w: p.hang.w, d: 0.24, rot: at.r * TURN }; const l = this.rects(p, { x: 0, z: 0, r: 0 }).flatMap(corners), xs = l.map((c) => c.x), zs = l.map((c) => c.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); return { ...out(at, at.r * TURN, (x0 + x1) / 2, (z0 + z1) / 2), w: x1 - x0, d: z1 - z0, rot: at.r * TURN }; }
}
