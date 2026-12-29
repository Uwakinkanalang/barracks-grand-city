import { MOST, NAMES, PETS, type Pet } from '../../server/pets.mjs';
import * as THREE from 'three';
import { cityTime } from '../core/forecast';
import { money, rand } from '../core/math';
import { profile, saveGame } from '../core/store';
import { PetBody } from '../render/petBody';
import type { Room, RoomKind } from '../world/interiors';
import { penFloor } from '../world/petshop';
import type { Game } from './game';
import type { Panel, Prompt, Row } from './interact';
import { adopt, call, follower, lodgers, sayWhere, sendHome } from './petcare';
import { Critter, Den, Follower, type Lead, type World } from './petwalk';
import { G_CAR, G_LEDGE, G_STATIC } from './physics';

/** How close another player has to be for their pet to be there too. */
const CLOSE = 70, list = () => profile.getState().pets, turnOf = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Every pet around: the player's own, those of others, the ones at home and the ones in the shop. */
export class Pets {
  readonly body = new PetBody(); /** The one that goes along with the player. */ mine: Follower | null = null; private others = new Map<string, Follower>(); private dens: Den[] = []; private lair = ''; /** Looked at in the shop, and not adopted yet. */ private trying: Critter | null = null; private air = 0; private floor = 0; private voices = new WeakMap<Critter, number>(); private last: { id: string; x: number; z: number } | null = null;
  constructor(private g: Game) {}
  private readonly world: World = {
    ground: (x, z, y) => { const g = this.g, t = g.phys.cast(x, y + 0.55, z, 0, -1, 0, 2.6, G_STATIC | G_CAR | G_LEDGE), h = g.surface(x, z, y); return t > 0.02 ? Math.max(y + 0.55 - t, h) : h; },
    open: (ax, az, bx, bz, y) => { const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); return d < 0.02 || this.g.phys.cast(ax, y + 0.35, az, dx / d, 0, dz / d, d) < 0; },
  };
  private lead(dt: number): Lead {
    const g = this.g, p = g.player, up = p.stance === 'air' || p.aloft; this.air = up ? this.air + dt : 0; if (!up) this.floor = p.y;
    return { x: p.x, y: up ? this.floor : p.y, z: p.z, heading: p.heading, place: p.inst, away: !p.alive || !!p.vehicle || !!p.aboard || !!p.ride || !!p.guest || !!g.rail.ride || p.stance === 'swim' || p.aloft || p.cheat.fly || p.blazing || p.speed > 13 || g.admin.unseen || this.air > 2.5 };
  }
  /** All that are here, whether or not they are in sight. */
  all(): Critter[] { return [...(this.mine ? [this.mine] : []), ...this.others.values(), ...this.dens.flatMap((d) => d.pets), ...(this.trying ? [this.trying] : [])]; }
  update(dt: number) {
    const g = this.g, p = g.player; if (g.mode === 'title' || g.mode === 'creator') { this.mine = this.trying = null; this.others.clear(); this.dens = []; this.lair = ''; return; }
    this.own(dt); this.theirs(dt); this.rooms(dt); if (this.trying && (g.menus.open !== 'panel' || !g.fitting.on)) { if (this.trying.size > 0) this.trying = null; } else if (this.trying) this.pose(this.trying);
    this.hand(p.x, p.y, p.z, p.heading, p.rig); if (g.net.on) for (const r of g.net.remotes.values()) this.hand(r.x, r.y, r.z, r.heading, r.rig);
    for (const c of this.all()) { if (c === this.trying || c.size < 1 || c.mood === 'sleep') continue; const t = this.voices.get(c) ?? rand(6, 50); if (t > 0) this.voices.set(c, t - dt); else { this.voices.set(c, rand(24, 80)); if (Math.hypot(c.x - p.x, c.z - p.z) < 16) this.speak(c); } }
  }
  private own(dt: number) {
    const g = this.g, f = follower(), was = this.mine; if (!f) { if (was) this.last = { id: was.pet.id, x: was.x, z: was.z }; this.mine = null; this.lead(dt); return; }
    if (was?.pet.id !== f.id) { const n = (this.mine = new Follower(f)), d = this.dens.flatMap((q) => q.pets).find((q) => q.pet.id === f.id); if (d && g.player.inst) { /* it was here already, and gets up */ n.x = d.x; n.y = d.y; n.z = d.z; n.h = d.h; n.mood = d.mood; n.size = 1; n.place = g.player.inst; } } this.mine!.pet = f; this.mine!.update(dt, this.lead(dt), this.world);
  }
  private theirs(dt: number) {
    const g = this.g, p = g.player, here = new Set<string>(); if (g.net.on) for (const r of g.net.remotes.values()) {
      const q = g.net.people.get(r.id)?.pets?.find((k) => k.with); if (!q || r.inst !== p.inst || Math.hypot(r.x - p.x, r.z - p.z) > CLOSE) continue; here.add(r.id); let c = this.others.get(r.id); if (!c || c.pet.id !== q.id || c.pet.coat !== q.coat) this.others.set(r.id, (c = new Follower(q))); c.pet = q; const s = r.rig.stance;
      c.update(dt, { x: r.x, y: s === 'air' && c.size ? c.y : r.y, z: r.z, heading: r.heading, place: r.inst, away: !!r.car || r.tie.startsWith('seat:') || !!r.rail || s === 'swim' || s === 'dead' || s === 'ride' || s === 'sit' || r.rig.speed > 13 || (s === 'air' && r.y - c.y > 4) }, this.world);
    } for (const id of this.others.keys()) if (!here.has(id)) this.others.delete(id);
  }
  /** Who lives where the player is now. */
  private rooms(dt: number) {
    const g = this.g, p = g.player, R = p.interior ? (g.rooms[p.interior as RoomKind] as Room) : null, [k, home, who] = p.inst.split(':'); let live: Pet[] = [], key = ''; if (R?.pens && p.interior === 'pets') key = 'shop'; else if (R && k === 'home') { live = who === 'me' ? lodgers(home) : (g.net.people.get(who)?.pets || []).filter((q) => !q.with && q.home === home); key = live.length ? `${p.inst} ${live.map((q) => q.id + q.coat).join()}` : ''; }
    const time = g.net.on ? cityTime() / 1000 : g.time; if (key !== this.lair) { const last = this.last; this.lair = key; this.dens = !key ? [] : key === 'shop' ? R!.pens!.map((n, i) => new Den(penFloor(n), n.pets.map(([kind, coat], j) => ({ id: `shop${i}${j}`, kind, coat, name: PETS[kind].name })))) : [new Den(R!, live)]; for (const d of this.dens) { d.update(0, time); if (last && who === 'me') d.enter(last.id, last); } }
    this.last = null; const names = new Map(live.map((q) => [q.id, q])); this.dens.forEach((d, i) => { d.update(dt, time); const y = key === 'shop' ? R!.pens![i].y : 0; for (const c of d.pets) { c.y = y; const q = names.get(c.pet.id); if (q) c.pet = q; c.eye = c.mood !== 'sleep' && Math.hypot(p.x - c.x, p.z - c.z) < 4 ? { x: p.x, y: p.y + 1.5, z: p.z } : null; } });
  }
  /** Furniture was moved: they find their way around it. */
  arrange() { if (this.lair && this.lair !== 'shop') for (const d of this.dens) d.arrange(); }
  private spot = new THREE.Vector3();
  /** Whoever is petting has a hand on the animal in front of them. */
  private hand(x: number, y: number, z: number, h: number, rig?: { stance: string; pat: { up: number; off: number; side: number } }) {
    if (rig?.stance !== 'pet') return; let c: Critter | null = null, d = 2.2; for (const q of this.all()) { const e = Math.hypot(q.x - x, q.z - z); if (q !== this.trying && e < d) { d = e; c = q; } } if (!c) return;
    c.glad = Math.max(c.glad, 0.9); const t = this.nape(c), dx = t.x - x, dz = t.z - z, s = Math.sin(h), k = Math.cos(h); rig.pat.up = t.y - y; rig.pat.off = dx * s + dz * k; rig.pat.side = Math.max(-0.3, Math.min(0.3, dx * k - dz * s));
  }
  private nape(c: Critter) { return c.rig && c.rig.root.visible && c.rig.root.parent ? c.rig.nape(this.spot) : this.spot.set(c.x, c.y + c.long * 0.45, c.z); }
  /** Next to the player, facing the camera. */
  private pose(c: Critter) { const g = this.g, p = g.player, f = g.fitting.front, r = 0.42 + c.long * 0.45; let side = 1; for (const s of [1, -1]) { const a = f + s * 1.05; if (this.world.open(p.x, p.z, p.x + Math.sin(a) * (r + c.long * 0.4), p.z + Math.cos(a) * (r + c.long * 0.4), p.y)) { side = s; break; } } const a = f + side * 1.05; c.x = p.x + Math.sin(a) * r; c.z = p.z + Math.cos(a) * r; c.y = p.y; c.h = turnOf(f - side * 0.55 + g.fitting.spin); c.size = 1; c.mood = 'stand'; c.eye = g.fitting.spin ? null : { x: p.x + Math.sin(f) * 3, y: p.y + 1.1, z: p.z + Math.cos(f) * 3 }; }
  draw(seen: (x: number, z: number, r: number, m: number) => boolean, dt: number) { const g = this.g; for (const c of this.all()) if (c.size > 0.5 && seen(c.x, c.z, 1, 30)) g.shade.under(c.x, c.y, c.z, c.h, c.long * (c.mood === 'stand' ? 0.42 : 0.6), c.long * (c.mood === 'sit' ? 0.75 : 1.05), c.mood === 'stand' ? 0.5 : 0.7); this.body.draw(g.mode === 'title' || g.mode === 'creator' ? [] : this.all(), g.cam.cam.position, seen, g.preset.fine, g.preset.shadow > 0, dt); }
  private speak(c: Critter) { const K = PETS[c.pet.kind]; c.talk = K.voice === 'crow' ? 1.4 : K.voice === 'moo' ? 1 : 0.5; this.g.audio.pet(K.voice, K.pitch, c.x, c.z); }

  // ------------------------------------------------------------ what the player does with them
  prompts(add: (key: Prompt['key'], text: string, act: () => void) => void, taken: (k: Prompt['key']) => boolean) {
    const g = this.g, p = g.player; if (taken('interact') || p.vehicle || p.speed > 0.7) return; const R = p.interior === 'pets' ? (g.rooms.pets as Room) : null;
    if (R?.pens) { for (const n of R.pens) if (Math.hypot(Math.max(0, Math.abs(p.x - n.x) - n.w / 2), Math.max(0, Math.abs(p.z - n.z) - n.d / 2)) < 0.8) { const kinds = [...new Set(n.pets.map(([k]) => k))]; add('interact', `Adopt: ${kinds.map((k) => PETS[k].name.toLowerCase()).join(', ')}`, () => g.menus.panel(this.shop(kinds))); return; } }
    let best: Critter | null = null, most = 1.75; for (const c of this.all()) { if (c === this.trying || c.size < 1 || Math.abs(c.y - p.y) > 0.9 || c.pet.id.startsWith('shop')) continue; const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) - c.long * 0.25; if (d < most && Math.cos(Math.atan2(dx, dz) - p.heading) > 0.35) { most = d; best = c; } } if (best) { const c = best; add('interact', `Pet ${c.pet.name}`, () => this.stroke(c)); }
  }
  private stroke(c: Critter) { const g = this.g, p = g.player; c.glad = 2; this.speak(c); g.hud.strikes.heart(c.x, c.y + c.long * 0.75 + 0.25, c.z); const t = this.nape(c), dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz) || 1, go = d - 0.72, x = p.x + (dx / d) * go, z = p.z + (dz / d) * go, R = p.interior ? (g.rooms[p.interior as RoomKind] as Room) : null, ok = this.world.open(p.x, p.z, x, z, p.y) && (!R || R.fits(x, z)); // close enough to touch it
    g.tasks.start({ label: `Petting ${c.pet.name}`, secs: 2.6, pin: { x: ok ? x : p.x, z: ok ? z : p.z, h: Math.atan2(dx, dz), stance: 'pet' }, done: () => {} }); }
  /** Whistle: the pet that is along goes home, and one that is at home comes. */
  whistle() {
    const g = this.g, l = list(), f = follower(); if (!l.length) { g.audio.ui('bad'); g.hud.toast('You have no pet yet. Look for the pet shop on your map', 'warn'); return; } g.audio.whistle(); if (f) { sendHome(f.id); g.hud.toast(`${f.name}: ${sayWhere(list().find((q) => q.id === f.id)!).replace(/^./, (c) => c.toLowerCase())}`); saveGame(); } else if (l.length === 1) this.come(l[0].id); else g.menus.panel(this.choose());
  }
  /** Have one come along. */
  come(id: string) { const g = this.g; if (!call(id)) return; const p = g.player, f = follower()!; g.audio.whistle(); g.hud.toast(p.vehicle || p.ride || p.aloft || g.rail.ride ? `${f.name} joins you when you are on your feet` : `${f.name} is coming`, 'good'); saveGame(); }
  private choose(): Panel { const g = this.g; return { title: 'Your pets', sub: 'Who comes along?', rows: () => list().map((q): Row => ({ label: q.name, note: `${PETS[q.kind].name}. ${sayWhere(q)}`, swatch: swatch(q.kind, q.coat), act: () => { g.menus.close(); this.come(q.id); } })) }; }
  /** Every kind that can be adopted, or only some of them. */
  shop(only?: string[]): Panel {
    const g = this.g, full = () => list().length >= MOST, kinds = Object.keys(PETS).filter((k) => !only || only.includes(k)); return { title: 'Alaga Pet Shop', sub: () => (full() ? `You look after ${MOST} already, and that is as many as one person can.` : 'Pick an animal. You choose its color and its name next.'), rows: () => [...kinds.map((k): Row => ({ label: PETS[k].name, note: PETS[k].about, price: money(PETS[k].price), off: full(), act: () => g.menus.panel(this.coats(k)) })), ...(only ? [{ label: 'See all the animals', act: () => g.menus.panel(this.shop()) }] : [])] };
  }
  /** One kind: its colours next to the player, a name, and the button that makes it theirs. */
  coats(kind: string): Panel {
    const g = this.g, K = PETS[kind], used = new Set(list().map((q) => q.name)), names = NAMES.filter((n) => !used.has(n)); let coat = 0, n = Math.floor(Math.random() * names.length); const see = () => { this.trying = new Critter({ id: 'try' + coat, kind, coat, name: names[n] || K.name }); }, name = () => names[n % names.length] || K.name; see();
    return { title: K.name, fit: true, sub: K.about + '. Drag to turn around.', close: () => { this.trying = null; }, rows: () => [...K.coats.map((c, i): Row => ({ label: c.name, swatch: swatch(kind, i), on: i === coat, act: () => { coat = i; g.audio.ui('move'); see(); } })), { label: `Name: ${name()}`, note: 'Pick for another one. Your phone can change it to anything later', act: () => { n++; g.audio.ui('move'); } }, { label: `Adopt ${name()}`, price: money(K.price), act: () => { const q = adopt(kind, coat, name()); if (!q) { g.audio.ui('bad'); return list().length >= MOST ? 'You cannot look after any more' : 'Not enough money'; } this.trying = null; g.menus.close(); g.audio.ui('pass'); g.hud.toast(`${q.name} is yours, and comes along`, 'good'); saveGame(); return; } }, { label: 'Look at other animals', act: () => { this.trying = null; g.menus.panel(this.shop()); } }] };
  }
}
/** The colours of a coat in one small square. */
export const swatch = (kind: string, coat: number) => { const c = PETS[kind].coats[coat] || PETS[kind].coats[0]; return `linear-gradient(135deg, ${c.main} 0 45%, ${c.light} 45% 70%, ${c.mark} 70%)`; };
