import * as THREE from 'three';
import { clamp01, rand } from '../core/math';
import { jetsOf, type CharView, type Rig } from '../render/characters';
import { SHIELD, WAVE, tint, type Energy, type Tint } from '../render/energy';
import { CASTS } from '../render/moves';
import { feathersOf } from '../render/herolook';
import { wantHeroes } from '../render/people';
import type { Game } from './game';
import type { Guise } from './hero';

/** The shows there are for turning into somebody: heroes.json says which one a hero has. */
export const CHANGES = ['wind', 'spark', 'rope', 'steel', 'sun', 'smoke', 'water', 'feathers', 'star'] as const;
export type Show = (typeof CHANGES)[number];
interface Change { id: string; from: Guise | null; to: Guise | null; t: number; /** When the new look appears. */ at: number; end: number; kind: Show; c: Tint; trim: Tint; on: boolean; pieces: number }
const FIRST = [0.6, 1.5], NEXT = [0.34, 1], BACK = [0.24, 0.7], PIECE = 0.15, STRONG = 1.6, FAR = 110, FIRE: Tint = [1, 0.55, 0.18], STEEL: Tint = [0.42, 0.46, 0.52], NOBODY = { who: null, pieces: 0 };
const jets = [0, 1, 2, 3].map(() => ({ at: new THREE.Vector3(), down: new THREE.Vector3() }));

/**
 * The moment somebody turns into a hero, into another form or back into themselves. The light gathers, the new look is there in a flash,
 * and it dies down again. This is only what it looks like: the powers are the city's business and work from the first moment.
 */
export class Changes {
  private list = new Map<string, Change>(); private time = 0;
  constructor(private g: Game) {}
  get busy() { return this.list.size; }
  /** Who somebody looks like at the moment, given who they are now, and how many pieces of the outfit are on. */
  shown(id: string, now: Guise | null): { who: Guise | null; pieces: number } { const c = this.list.get(id), who = c && !c.on ? c.from : now; if (!who) return NOBODY; const n = who.form.wear.parts.length; return { who, pieces: c?.on ? Math.min(n, c.pieces) : n }; }
  begin(id: string, from: Guise | null, to: Guise | null) {
    const was = this.list.get(id); if (was && !was.on) from = was.from; if (from?.form === to?.form) { this.list.delete(id); return; } const p = this.person(id); if (!p) return; const k = (to || from)!, [at, end] = !to ? BACK : from?.hero === to.hero ? NEXT : FIRST; wantHeroes();
    this.list.set(id, { id, from, to, t: 0, at, end: end + (k.hero.change === 'steel' && to ? PIECE * to.form.wear.parts.length : 0), kind: k.hero.change as Show, c: tint(k.form.aura), trim: tint(k.form.trim), on: false, pieces: to && k.hero.change === 'steel' ? 1 : 99 });
    if (to) { const r = p.rig as Rig; if (!p.riding && r.stance === 'move') r.play(CASTS.change, at === FIRST[0] ? 1 : 1.7); this.g.audio.gather(k.hero.change, at, p.x, p.z); }
  }
  reset() { this.list.clear(); }
  private person(id: string) { const g = this.g, r = id ? g.net.remotes.get(id) : null; if (id && !r) return null; const p = g.player, q = r || p.pos; return { x: q.x, y: q.y, z: q.z, heading: r ? r.heading : p.heading, rig: r ? r.rig : p.rig, look: r ? r.look : p.look, riding: !!(r ? r.car : p.vehicle), here: r ? r.inst === g.net.here && r.near(FAR) : true }; }
  step(dt: number) {
    this.time += dt; for (const c of [...this.list.values()]) {
      const p = this.person(c.id); if (!p) { this.list.delete(c.id); continue; } const was = c.t; c.t += dt; if (!c.on) { p.rig.charge = Math.max(p.rig.charge, clamp01(c.t / c.at)); if (c.t >= c.at) { c.on = true; this.flash(c, p); } }
      else if (c.pieces < 99) { const n = c.to!.form.wear.parts.length, k = Math.min(n, 1 + Math.floor((c.t - c.at) / PIECE)); if (k > c.pieces) { c.pieces = k; p.rig.charge = 1; const y = p.y + [1, 1.2, 1.3, 1.5, 1.68][k % 5]; if (p.here) { this.g.fx.sparks(p.x, y, p.z, 7, 3); this.g.audio.clank(k / n, p.x, p.z); } } }
      if (was < c.end && c.t >= c.end) this.list.delete(c.id);
    }
  }
  /** The new look is here. */
  private flash(c: Change, p: NonNullable<ReturnType<Changes['person']>>) {
    const g = this.g, big = !!c.to; p.rig.charge = 1.4; if (c.id) g.net.remotes.get(c.id)?.turned(); if (!p.here) return; const near = clamp01(1 - Math.hypot(p.x - g.player.x, p.z - g.player.z) / 30), a = c.c;
    g.fx.impact(p.x, p.y + 1.1, p.z, a, big ? 1.8 : 0.9); if (!big) { g.audio.whoosh(); return; } g.fx.ring(p.x, p.y, p.z, 3.4, a); g.flash(p.x, p.y + 1.4, p.z, 10 * near + 2); g.cam.shake(0.32 * near); g.audio.appear(c.kind, p.x, p.z);
    if (c.kind === 'feathers') { g.chars.wings.unfold(p.rig); g.chars.wings.shed(p.x, p.y + 1.2, p.z, 34, 6, feathersOf(c.to!.form), p.y); g.fx.dust(p.x, p.y + 0.6, p.z, 12, [0.04, 0.04, 0.06], 2.2, 1.1); g.fx.dust(p.x, p.y + 0.15, p.z, 10, [0.6, 0.56, 0.5], 4, 0.8); } else if (c.kind === 'smoke') g.fx.dust(p.x, p.y + 0.5, p.z, 26, [0.05, 0.05, 0.07], 2.4, 1.5); else if (c.kind === 'water') { for (let i = 0; i < 14; i++) g.fx.dust(p.x + rand(-0.5, 0.5), p.y + rand(0.4, 1.8), p.z + rand(-0.5, 0.5), 1, [0.75, 0.9, 0.95], 2.6, 0.24); } else g.fx.dust(p.x, p.y + 0.15, p.z, 14, [0.6, 0.56, 0.5], 4, 0.8);
  }
  draw(dt: number) {
    const g = this.g, E = g.energy, first = g.cam.first; for (const c of this.list.values()) { const p = this.person(c.id); if (p?.here && !(first && !c.id)) this.show(E, c, p, dt); }
    if (!first) this.glow(E, '', g.hero.now); for (const [id] of g.net.remotes) { const w = g.hero.of(id); if (w) this.glow(E, id, w); }
  }
  /** What stays around somebody for as long as they are a hero: a glow for the strongest forms, and flames under whoever wears jets. */
  private glow(E: Energy, id: string, now: Guise | null) {
    const { who } = this.shown(id, now); if (!who) return; const w = who.form, strong = w.might >= STRONG, flies = (w.wear.parts as string[]).includes('jets'); if (!strong && !flies) return; const p = this.person(id); if (!p?.here || p.riding) return; const r = p.rig, up = r.stance === 'soar' || r.stance === 'air', s = p.look.scale, a = tint(w.aura);
    if (strong && !(id === '' && this.g.player.visible === false)) { const k = 0.2 + (w.might - STRONG) * 0.2 + r.charge * 0.5; if (r.stance !== 'soar' || r.speed < 9) E.flame(p.x, p.y, p.z, 0.95 * s, 2.5 * s, a, k * 1.25); this.g.glow.add(p.x, p.y + 0.3, p.z, 1.4, a[0] * k * 0.4, a[1] * k * 0.4, a[2] * k * 0.4, 0.08); }
    if (flies && up) { const v: CharView = id ? this.g.net.remotes.get(id)! : this.g.me(); jetsOf(v, jets); for (const [i, j] of jets.entries()) { const l = (i < 2 ? 0.75 : 0.42) * (0.75 + 0.35 * Math.random()) * (1 + Math.min(1, r.speed * 0.02)), { at, down } = j; E.beam(at.x, at.y, at.z, at.x + down.x * l, at.y + down.y * l, at.z + down.z * l, i < 2 ? 0.085 : 0.05, FIRE, 0.95); E.ball(at.x, at.y, at.z, i < 2 ? 0.17 : 0.1, a, 0.9); } this.g.glow.add(p.x, p.y + 0.6, p.z, 1.8, FIRE[0], FIRE[1], FIRE[2], 0.4); }
  }
  private show(E: Energy, c: Change, p: NonNullable<ReturnType<Changes['person']>>, dt: number) {
    const { x, y, z } = p, u = clamp01(c.t / c.at), v = clamp01((c.t - c.at) / 0.55), q = c.on ? 1 - v : u, T = this.time, a = c.c, k = c.to ? 1 : 0.6, w = u * u; if (q <= 0) return; const ring = (r: number, h: number, t: number): [number, number, number] => [x + Math.cos(t) * r, y + h, z + Math.sin(t) * r];
    E.flame(x, y, z, 1.25 + q * 0.35, 1.6 + q * 1.7, a, q * k); this.g.glow.add(x, y + 0.4, z, 1.2 + q * 2.4, a[0] * q * 0.45, a[1] * q * 0.45, a[2] * q * 0.45, 0.3); if (c.on) { const r = 0.6 + Math.sqrt(v) * 3.4 * k; E.shell(x, y + 1, z, r, r * 0.85, r, 0, a, WAVE, (1 - v) * 1.2); E.ball(x, y + 1.15, z, 1.1 * (1 - v) + 0.2, a, (1 - v) ** 3 * 0.9); } if (!c.to) return;
    switch (c.kind) {
      case 'wind': for (let s = 0; s < 2; s++) for (let i = 0; i < 13; i++) { const o = (j: number) => ring((1.05 - w * 0.35 + v * 1.6) * (0.5 + j * 0.05), 0.05 + ((j + v * 6) * 2.3) / 13, s * 3.14 + j * 0.42 + T * 8), A = o(i), B = o(i + 1.25); E.beam(...A, ...B, 0.13, a, q * 0.42 * Math.sin(((i + 1) / 14) * Math.PI)); } break;
      case 'spark': { const n = Math.floor(T * 22), h = (i: number) => { const f = Math.sin(n * 12.9 + i * 78.2) * 43758.5; return f - Math.floor(f); }; for (let i = 0; i < 6; i++) { const t = h(i) * 6.28, r = 1.7 - w * 0.6; let A = ring(r, h(i + 9) * 2.6, t); for (let j = 1; j < 4; j++) { const B = ring(r * (1 - j / 3.2) + 0.12, 0.3 + h(i * 5 + j) * 1.6, t + (h(i * 3 + j) - 0.5) * 1.6); E.beam(...A, ...B, 0.035, a, q); A = B; } } if (c.on && v < 0.55) { let A: [number, number, number] = [x + (h(1) - 0.5) * 5, y + 30, z + (h(2) - 0.5) * 5]; for (let j = 1; j <= 7; j++) { const B: [number, number, number] = [x + (h(j + 20) - 0.5) * 2.6 * (1 - j / 7), y + 30 - (j * 29) / 7, z + (h(j + 40) - 0.5) * 2.6 * (1 - j / 7)]; E.beam(...A, ...B, 0.16, a, 1 - v); A = B; } } break; }
      case 'rope': if (!c.on) for (let s = 0; s < 2; s++) for (let i = 0; i < 18; i++) { const o = (j: number) => ring(1.5 - w * 1.18, (j * 1.85 * Math.min(1, u * 1.6)) / 18 + 0.06, s * 3.14 + j * 0.57 * (s ? -1 : 1) + T * 6 * (s ? -1 : 1)), A = o(i), B = o(i + 1); E.rope(...A, ...B, 0.016, c.trim); } break;
      case 'steel': { const up = c.on ? clamp01((c.t - c.at) / 0.7) : u, N = 12; for (let i = 0; i < N; i++) E.beam(...ring(0.62, up * 1.95, (i / N) * 6.283), ...ring(0.62, up * 1.95, ((i + 1) / N) * 6.283), 0.03, a, c.on ? 1 - v * 0.6 : 0.9); for (let i = 0; i < 10; i++) { const f = (T * 1.7 + i * 0.37) % 1, r = 1.7 * (1 - f) + 0.2, t = i * 2.4 + f * 1.3, A = ring(r, 0.3 + ((i * 0.31) % 1) * 1.5, t); E.rope(A[0] - Math.sin(t) * 0.08, A[1], A[2] + Math.cos(t) * 0.08, A[0] + Math.sin(t) * 0.08, A[1] + 0.05, A[2] - Math.cos(t) * 0.08, 0.05, STEEL); } break; }
      case 'sun': for (let i = 0; i < 12; i++) { const t = i * 0.5236 + T * 0.9, l = (i % 2 ? 1.2 : 1.9) * (0.35 + w * 0.65) + v * 2.4; E.beam(...ring(0.42, 1.12, t), ...ring(0.42 + l, 1.12 + (i % 2 ? 0.25 : 0), t), 0.07, a, q * 0.85); } if (c.on) E.beam(x, y, z, x, y + 26, z, 0.95 * (1 - v), a, (1 - v) * 0.8); break;
      case 'smoke': { const t = T * 11, [sx, sy, sz] = ring(0.55, 0.15 + Math.random() * 1.7 * u, t); if (Math.random() < dt * 60) this.g.fx.dust(sx, sy, sz, 2, [0.03, 0.03, 0.045], 0.7, 1.15); for (let i = 0; i < 5; i++) { const f = (T * 1.3 + i * 0.2) % 1, A = ring(0.5 + v, 0.1 + f * 1.9, i * 1.26 + T * 3), B = ring(0.42 + v, 0.35 + f * 1.9, i * 1.26 + T * 3 + 0.5); E.beam(...A, ...B, 0.07, a, q * (1 - f) * 0.8); } break; }
      case 'feathers': { /* a flock of feathers circles in, closes around them, and bursts apart */ const W = this.g.chars.wings, k = feathersOf(c.to.form); for (let i = 0; i < 44; i++) { const h = ((i * 0.618) % 1) * 2.1, s = i % 2 ? 1 : 0.82, t = i * 2.4 + T * (7 + w * 6) * s, r = 1.9 - w * 1.42 + (i % 5) * 0.06 + v * 2.6, y = 0.05 + ((h + T * 0.5 * s) % 2.1), A = ring(r, y, t); W.dart(A[0], A[1], A[2], [-Math.sin(t) * 0.96, 0.25, Math.cos(t) * 0.96], (0.5 + (i % 4) * 0.08) * Math.min(1, u * 5) * (1 - v), t + i, k); if (i % 6 === 0) E.beam(...ring(r, y, t - 0.45), ...A, 0.05, a, q * 0.5); } break; }
      case 'star': { /* a star falls out of the sky onto them, and opens like a paper lantern */ const h = p.heading, five = (r: number, i: number) => (i % 2 ? r * 0.46 : r), R = c.on ? 1.3 + Math.sqrt(v) * 2.4 : 0.4 + w * 1; if (!c.on) { const s = 1 - w, A: [number, number, number] = [x + Math.cos(h + 2) * s * 17, y + 1.2 + s * 40, z + Math.sin(h + 2) * s * 17], l = 3 + s * 7; E.beam(A[0] + Math.cos(h + 2) * l * 0.4, A[1] + l, A[2] + Math.sin(h + 2) * l * 0.4, ...A, 0.34, a, 0.85); E.ball(...A, 0.55 + w * 0.5, a, Math.min(1, u * 5)); }
        for (let i = 0; i < 10; i++) { const s = i * 0.6283 + T * 1.3, t = i * 0.6283; E.beam(...ring(five(R, i), 0.07, s), ...ring(five(R, i + 1), 0.07, s + 0.6283), 0.07, i % 2 ? a : c.trim, q * 0.9); if (!c.on) continue; const up = (j: number, b: number): [number, number, number] => { const e = five(0.7 + Math.sqrt(v) * 1.9, j), m = Math.sin(b) * e; return [x + Math.cos(h) * m, y + 1.25 + Math.cos(b) * e, z - Math.sin(h) * m]; }; E.beam(...up(i, t), ...up(i + 1, t + 0.6283), 0.1, i % 2 ? c.trim : a, 1 - v); if (i % 2 === 0) E.beam(x, y + 1.25, z, ...up(i, t), 0.05, a, (1 - v) * 0.7); } break; }
      case 'water': { const r = 1.5 - w * 0.55; if (!c.on) E.shell(x, y + 1, z, r, r, r, T, a, SHIELD, u * 0.8); for (let i = 0; i < 12; i++) { const t = i * 0.5236 + T * (i % 2 ? 4 : -3), A = ring(0.95 - w * 0.3 + v * 1.9, 0.35 + (i % 4) * 0.45 + Math.sin(T * 5 + i) * 0.16, t); E.ball(...A, 0.13 + 0.05 * (i % 3), i % 3 ? a : c.trim, q); } break; }
    }
  }
}
