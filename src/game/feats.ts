import { feathersOf } from '../render/herolook';
import { clamp, clamp01, dampAngle, rand, wrapAngle } from '../core/math';
import type { Remote } from '../net/net';
import { CASTS } from '../render/moves';
import { CAR, ICE, NET, PERSON, SHIELD, WAVE, tint, type Tint } from '../render/energy';
import type { CharView } from '../render/characters';
import type { Game } from './game';
import { POWERS, type Guise, type Power } from './hero';
import type { Npc } from './npc';
import { gale } from '../../server/gale.mjs';
import { groundHeight } from '../world/citymap';
import BOOK from './heroes.json';
import SUPER from './superpowers.json';
import type { Vehicle } from './vehicle';

interface Spot { x: number; y: number; z: number }
/** Somewhere to aim, which way that is, and what is there. */
export interface Sighted extends Spot { dx: number; dy: number; dz: number; hit: { npc?: Npc; other?: Remote; vehicle?: Vehicle } | null }
type Prey = { npc: Npc } | { car: Vehicle } | { giant: { x: number; y: number; z: number; head: boolean } };
/** A power on its way, from this player (`id` is empty) or from somebody else. */
export interface Cast { p: Power; id: string; g: Guise; t: number; on: boolean; to: Spot; from: Spot; at: Spot; d: [number, number, number]; l: number; gone: number; prey: Npc | Remote | null; n: number; puff: number; /** Everything a rush has hit already. */ hit?: Set<unknown> }
interface Beam { id: string; ice: boolean; o: Spot; e: Spot; quiet: number; c: Tint }
interface Held { id: string; left: number; net: boolean; c: Tint }
interface Twins { left: number; all: number; next: number; n: number; dash: number; to: Spot | null; g: Guise }

const HAND = 1.35, EYES = 1.62, FAR = 230, NEAR = 2.4, /** Seconds between two words to the city about a beam. */ TELL = 0.06, /** How often a beam bites. */ BITE = 0.16;
/** Gathering energy: seconds between two words to the city about it, how slow somebody has to be, and after how long without a word somebody else's is over. */
const SAY = 0.3, STILL = 1.8 /* the ground always pulls a little */, HUSH = 1, /** How long the light behind a rush stays. */ TAIL = 0.55;
/** How wide the great ball is drawn. Half of that is its bright core. */
const ORB = 2.1;
const WHITE: Tint = [1, 1, 1], FROST: Tint = [0.62, 0.86, 1], TWINE: Tint = [0.72, 0.7, 0.6], DARK: Tint = [0.05, 0.06, 0.08];
/** Whether a hero throws feathers, and what those look like. */
const winged = (g: Guise) => (g.form.wear.parts as string[]).includes('wings');
const plumes = (g: Guise) => feathersOf(g.form);
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), spot = (m: any): Spot | null => (m && [m.x, m.y, m.z].every(real) ? { x: m.x, y: m.y, z: m.z } : null), list = (v: unknown): Spot | null => (Array.isArray(v) && v.length === 3 && v.every(real) ? { x: v[0], y: v[1], z: v[2] } : null);
/** Powers with a button that is held, those the player's own steps take care of, and those that end with a bang. */
const HOLD = new Set(['heat', 'ice']), STEPS = new Set(['line', 'dash', 'blink', 'fly', 'jump', 'run', 'climb', 'sense', 'charge']), BURSTS = new Set(['orb', 'disc', 'rocket']);

/**
 * What heroes do to the world around them, seen from this page. The city decides whether a power may be used at all and what it does to other players;
 * everything that belongs to this page's part of the city, people, cars and the giant, is hurt here, and only by this player's own powers.
 */
export class Feats {
  casts: Cast[] = []; /** The car this player holds over their head. */ load: Vehicle | null = null; private loadT = 0; private asked = 0; private beam: { p: string; t: number; bite: number; pain: number; dry: boolean; o: Spot; e: Spot; on: boolean } = { p: '', t: 0, bite: 0, pain: 0, dry: false, o: { x: 0, y: 0, z: 0 }, e: { x: 0, y: 0, z: 0 }, on: false }; private beams = new Map<string, Beam>(); private domes = new Map<string, { left: number; all: number; c: Tint }>(); private twins = new Map<string, Twins>(); private stuck: Held[] = []; private blasts: (Spot & { r: number; t: number; all: number; c: Tint })[] = []; private flung: { v: Vehicle; t: number } | null = null; /** Energy the player gathers: whether they want to, whether it has begun, since when, their health, and whether this press of the button is used up. */ private soak = { want: false, on: false, t: 0, hp: 0, say: 0, spent: false }; private auras = new Map<string, { t: number; quiet: number }>(); private tails: { c: Tint; pts: (Spot & { t: number })[] }[] = []; private seeing = 0; private sight = 0; private facing = 0; private warnedAt = -9; private time = 0;
  constructor(private g: Game) {}
  // ------------------------------------------------------------ the player's own hands
  private get level() { return clamp(Math.round((this.g.hero.now?.form.might || 1) * 1.7), 1, 5) - 1; }
  /** How hard a power hits when this hero uses it. */
  private force(c: Guise, p: Power) { return (p.dmg || 0) * (0.7 + 0.3 * c.form.might) * this.g.hero.hard; }
  /** Out in the city and able to do something. */
  get free() { const p = this.g.player; return !!this.g.hero.now && p.alive && !p.vehicle && !p.interior && !p.busy && !p.pin && !p.carry && !p.ball && p.stance !== 'down' && p.stance !== 'swim' && !(p.tied > 0); }
  /** Whether the buttons for fighting are free for powers. A gun needs them itself. */
  private get bare() { const w = this.g.player.weapon; return w === 'fists' || w === 'bat' || w === 'blade'; }
  /** Whether the next press throws energy. Somebody right in front is hit by hand. */
  get shoots() {
    const { hero, player: p, npcs, company } = this.g; if (p.weapon !== 'fists' || this.load || hero.slot('fire') !== 'bolt' || !this.free) return false; const s = Math.sin(this.g.cam.yaw), c = Math.cos(this.g.cam.yaw);
    return ![...npcs.filter((n) => n.state !== 'dead' && n.kind !== 'actor'), ...company.near(NEAR)].some((n) => { const x = n.x - p.x, z = n.z - p.z, d = Math.hypot(x, z); return d < NEAR && Math.abs(n.y - p.y) < 1.6 && (d < 0.6 || (x * s + z * c) / d > 0.6); });
  }
  /** Whether the hands are taken by a power or a car, so a press is no punch. */ get hands() { return !!this.load || this.shoots; }
  /** How much farther back the camera stands, so there is room for something huge overhead. */ get room() { return this.load ? 3.4 : this.casts.some((c) => !c.id && !c.on && c.p.id === 'orb') ? 3 : 0; }
  /** Whether there is anything to aim, so the crosshair helps. */
  get aims() { const h = this.g.hero; return this.free && this.bare && ['bolt', 'heat', 'ice', 'ray', 'orb', 'disc', 'rocket', 'snare', 'blink', 'line'].some((p) => h.has(p)); }
  /** What the fists of somebody strong do, or nothing for anyone else. */
  get fists() { const { hero, player: p } = this.g; return hero.now && (hero.has('lift') || hero.has('brawn')) && p.weapon === 'fists' ? { dmg: Math.round(SUPER.damage[this.level].punch * hero.hard), shove: SUPER.strength[this.level].shove } : null; }
  /** Something is about to hurt the player. Gives back whether it does not, because of a shield, an admin, or a quick step aside. */
  guards(_n: number, x?: number, z?: number, blow = false) {
    const h = this.g.hero; if (!h.now) return false; if (h.tough || this.domes.has('')) { if (x !== undefined && this.domes.has('')) this.ripple(''); return true; } if (blow || x === undefined || z === undefined || !this.free || !h.ready('sense')) return false; if (!h.spend('sense', { x, y: this.g.player.y + 1, z })) return false; this.warned(x, z); return true;
  }
  /** Whether this power is going on right now. */
  doing(id: string) { return id === 'xray' ? this.seeing > 0 : id === 'dome' ? this.domes.has('') : id === 'twins' ? this.twins.has('') : id === 'lift' ? !!this.load : id === 'charge' ? this.soak.on : HOLD.has(id) ? this.beam.on && this.beam.p === id : this.casts.some((c) => !c.id && !c.on && c.p.id === id); }
  /** Danger, and where it came from. */
  warned(x: number, z: number) { const g = this.g; if (this.time - this.warnedAt < 0.4) return; this.warnedAt = this.time; g.hud.warn(x, z); g.audio.ui('check'); g.player.rig.play(CASTS.sense); g.slow(0.45, 0.35); }
  /** The buttons, once for every picture. */
  press(dt: number, play: boolean) {
    const g = this.g, i = g.input, h = g.hero, p = g.player, on = play && this.free; if (this.load && (!h.has('lift') || !on)) this.release(0, 0, 0); this.asked -= dt; this.facing -= dt; if (this.facing > 0 && on) p.heading = dampAngle(p.heading, g.cam.yaw, 22, dt);
    if (this.seeing > 0 && ((this.seeing -= dt) <= 0 || !h.has('xray') || !p.alive)) this.seeing = 0; this.hold(dt, on); this.gatherUp(dt, on); if (!on) return; if (this.load && i.hit('fire')) return this.grab(false); if (this.load && !p.aloft && i.hit('crouch')) return this.grab(true); const bare = this.bare && !this.load;
    for (const key of ['fire', 'aim', 'reload', 'power', 'sight', 'grab'] as const) {
      const id = h.slot(key); if (!id || HOLD.has(id) || STEPS.has(id)) continue; if (id === 'bolt') { if (this.shoots && i.down('fire') && (i.hit('fire') || !h.rest(id))) this.cast(id); continue; } if (!i.hit(key)) continue;
      if (id === 'lift') this.grab(i.down('crouch')); else if (id === 'xray') { if (this.seeing > 0) this.seeing = 0; else if (h.spend(id)) { this.seeing = POWERS.get(id)!.lasts!; g.audio.ui('star'); } } else if (key === 'power' || bare) this.cast(id);
    }
  }
  /** Where a hand is, or the eyes: how far ahead, to the right and up. */
  private from(id: string, up: number, ahead = 0.55, right = 0): Spot { const w = id ? this.g.net.remotes.get(id)! : this.g.player, q = id ? (w as Remote) : this.g.player.pos, s = Math.sin(w.heading), c = Math.cos(w.heading); return { x: q.x + s * ahead - c * right, y: q.y + up, z: q.z + c * ahead + s * right }; }
  /** Whether they stand still to gather energy, or are about to. */ get rooted() { return this.soak.want; }
  /** Energy pours in for as long as the button is held. It needs somebody who stands still, does nothing else and is left alone. */
  private gatherUp(dt: number, on: boolean) {
    const g = this.g, h = g.hero, i = g.input, p = g.player, S = this.soak, down = h.slot('grab') === 'charge' && i.down('grab'); if (!down) S.spent = false; if (!S.want) S.hp = p.hp;
    if (!S.on && h.energy >= BOOK.most.energy) S.spent = true; if (!on || p.comet || p.hp < S.hp - 0.01 || (['fire', 'aim', 'reload', 'power', 'sight', 'jump'] as const).some((k) => i.hit(k))) S.spent = true;
    S.hp = p.hp; S.want = down && !S.spent; if (!S.want) return this.settle(); if (!S.on) { if (p.rush > STILL || (p.stance === 'air' && !p.aloft)) return; S.on = true; S.t = S.say = 0; h.extra = POWERS.get('charge')!.more!; p.rig.play(CASTS.charge); }
    S.t += dt; if ((S.say -= dt) <= 0) { S.say = SAY; g.net.send({ t: 'charge', on: true }); } if (h.energy < BOOK.most.energy) return;
    /* full to the brim */ S.spent = true; S.want = false; this.settle(); const c = tint(h.now!.form.aura), q = this.from('', 1, 0); p.rig.charge = 1.3; this.pop(q, 3.2, c); g.fx.ring(q.x, q.y - 0.95, q.z, 3, c); g.audio.zap(0.8, q.x, q.z); g.audio.ui('star'); g.cam.shake(0.25);
  }
  private settle() { const S = this.soak; if (!S.on) return; S.on = false; this.g.hero.extra = 0; this.g.net.send({ t: 'charge', on: false }); this.g.player.rig.hush(CASTS.charge); }
  /** Somebody else gathers energy. */
  charged(m: any) { const g = this.g, r = g.net.remotes.get(m.id); if (m.off || !r || !g.hero.of(m.id)) { if (this.auras.delete(m.id)) r?.rig.hush(CASTS.charge); return; } const a = this.auras.get(m.id); if (a) a.quiet = 0; else { this.auras.set(m.id, { t: 0, quiet: 0 }); r.rig.play(CASTS.charge); } }
  /** Shoot forward with the whole body: level over the ground, or wherever the camera looks while flying. */
  private dive() {
    const g = this.g, h = g.hero, p = g.player, q = POWERS.get('rush')!, y = g.cam.yaw, k = p.aloft ? Math.cos(g.cam.pitch) : 1, d: [number, number, number] = [Math.sin(y) * k, p.aloft ? Math.sin(g.cam.pitch) : 0, Math.cos(y) * k], w = g.phys.cast(p.x, p.y + 1, p.z, ...d, q.reach! + 0.6), l = w >= 0 ? Math.max(0.5, w - 0.6) : q.reach!, to = { x: p.x + d[0] * l, y: p.y + 1 + d[1] * l, z: p.z + d[2] * l };
    if (!h.spend('rush', to)) return; p.heading = y; this.facing = q.after! + 0.1; this.begin('', h.now!, q, to, null); p.hurl(d, l, q.goes!, q.after!);
  }
  /** Use a power towards whatever the camera points at. */
  private cast(id: string) {
    if (id === 'rush') return this.dive(); const g = this.g, h = g.hero, p = POWERS.get(id)!, q = p.reach ? g.player.sighted(p.reach + 6) : null; let to: Spot = q || { ...g.player.pos }; this.facing = 0.35; if (q) g.player.heading = this.toward(q);
    if (q) { const o = this.from('', HAND), x = q.x - o.x, y = q.y - o.y, z = q.z - o.z, l = Math.hypot(x, y, z) || 1, far = Math.min(l, p.reach!), w = g.phys.cast(o.x, o.y, o.z, x / l, y / l, z / l, far), t = w >= 0 && w < far ? Math.max(0.2, w - 0.1) : far; to = { x: o.x + (x / l) * t, y: o.y + (y / l) * t, z: o.z + (z / l) * t }; }
    const prey = q?.hit?.npc || q?.hit?.other || null; if (!h.spend(id, q ? to : undefined, q?.hit?.other?.id)) return; this.begin('', h.now!, p, to, id === 'rocket' ? prey : null);
  }
  private toward(q: Spot) { const p = this.g.player, x = q.x - p.x, z = q.z - p.z; return Math.hypot(x, z) > 1 ? Math.atan2(x, z) : this.g.cam.yaw; }
  /** The city would not have it after all. */
  refused(p: string) { const c = this.casts.filter((c) => !c.id && c.p.id === p).pop(); if (c) this.casts.splice(this.casts.indexOf(c), 1); if (p === 'dome') this.domes.delete(''); if (p === 'twins') this.twins.delete(''); if (p === 'xray') this.seeing = 0; if (HOLD.has(p)) this.beam.dry = true; if (p === 'rush') this.g.player.comet = null; if (p === 'charge') { this.soak.spent = true; this.soak.want = false; this.settle(); } }
  /** Beams that last for as long as a button is held. */
  private hold(dt: number, on: boolean) {
    const g = this.g, B = this.beam, h = g.hero, i = g.input, want = on && this.bare && !this.load ? (['aim', 'reload'] as const).find((k) => HOLD.has(h.slot(k)) && i.down(k)) : undefined, id = want ? h.slot(want) : ''; if (id !== B.p) { if (B.on) this.quiet(); B.p = id; B.dry = false; B.t = 0; } if (!id || B.dry) { if (B.on) this.quiet(); return; } if (!h.drain(id, dt)) { B.dry = true; if (B.on) this.quiet(); return; }
    const far = SUPER.reach[id as 'heat'], q = g.player.sighted(far + 4), o = this.from('', EYES, 0.12), x = q.x - o.x, y = q.y - o.y, z = q.z - o.z, l = Math.hypot(x, y, z) || 1, d: [number, number, number] = [x / l, y / l, z / l], w = g.phys.cast(o.x, o.y, o.z, ...d, Math.min(l, far)); let t = w >= 0 ? Math.min(l, w) : Math.min(l, far); if (!B.on) { B.on = true; g.audio.zap(0.5); } this.facing = 0.2; B.bite += dt;
    if (id === 'heat') { const first = this.along(o, d, t + 0.6, 0.45)[0]; if (first) { t = first.t; B.pain += SUPER.damage[this.level].heat * h.hard * dt; if (B.bite >= BITE) { this.harm(first.q, B.pain, d[0], d[2]); B.pain = 0; B.bite = 0; } } else B.pain = 0; if (Math.random() < dt * 26) { g.fx.sparks(o.x + d[0] * t, o.y + d[1] * t, o.z + d[2] * t, 3, 3); g.fx.smoke(o.x + d[0] * t, o.y + d[1] * t, o.z + d[2] * t, 0.4, 0.2, 0.8, 0.3); } }
    B.o = o; B.e = { x: o.x + d[0] * t, y: o.y + d[1] * t, z: o.z + d[2] * t }; if (id === 'ice') this.breath(o, B.e, dt); if ((B.t -= dt) <= 0) { B.t = TELL; g.net.send({ t: 'beam', k: id, ...B.e }); }
  }
  private quiet() { this.beam.on = false; this.beam.pain = 0; this.g.net.send({ t: 'beam', off: true }); }
  /** Cold air rolling along. */
  private breath(o: Spot, e: Spot, dt: number) { const n = dt * 46; for (let k = 0; k < n; k++) if (k + 1 <= n || Math.random() < n - k) { const u = Math.random(), r = 0.15 + u * 1.5; this.g.fx.smoke(o.x + (e.x - o.x) * u + rand(-r, r), o.y + (e.y - o.y) * u + rand(-r, r) * 0.7, o.z + (e.z - o.z) * u + rand(-r, r), 0.25 + u * 0.9, 1, 0.5, 0.2); } }
  // ---- strong arms
  private grab(down: boolean) {
    const g = this.g, p = g.player, S = SUPER.strength[this.level]; if (this.load) { const v = this.load; if (down) return g.net.send({ t: 'toss', id: v.tag, vx: 0, vy: 0, vz: 0 }); const q = p.sighted(60), x = q.x - v.x, y = q.y - v.y, z = q.z - v.z, l = Math.hypot(x, y, z) || 1, up = y / l + Math.min(0.22, l * 0.006), k = S.toss / (Math.hypot(x / l, up, z / l) || 1); this.facing = 0.3; p.rig.play(CASTS.toss); return g.net.send({ t: 'toss', id: v.tag, vx: (x / l) * k, vy: up * k, vz: (z / l) * k }); }
    if (this.asked > 0) return; const s = Math.sin(g.cam.yaw), c = Math.cos(g.cam.yaw), v = (g.vehicles as Vehicle[]).filter((v) => !v.dead && v !== p.vehicle && (!v.remote || v.ghost) && Math.abs(v.y - p.y) < 4).map((v) => ({ v, d: Math.hypot(v.x - p.x, v.z - p.z) - v.spec.len / 2 - ((v.x - p.x) * s + (v.z - p.z) * c) * 0.2 })).filter((q) => q.d < 2.6).sort((a, b) => a.d - b.d)[0]?.v;
    if (!v) return g.hud.toast('Stand next to a car to lift it'); this.asked = 0.6; g.net.send({ t: 'lift', id: g.streets.announce(v) });
  }
  /** What the city says about a car the player wants to lift. */
  lifted(m: any) { const g = this.g, v = (g.vehicles as Vehicle[]).find((k) => k.tag === m.id); this.asked = 0; if (!m.ok || !v || !g.hero.has('lift')) { if (m.ok) g.net.send({ t: 'toss', id: m.id, vx: 0, vy: 0, vz: 0 }); return; } g.unseat(v); v.stolen = true; this.load = v; this.loadT = 0; g.audio.crash(3, v.x, v.z); g.fx.dust(v.x, v.y + 0.2, v.z, 8, [0.6, 0.56, 0.5], 2, 0.7); }
  tossed(m: any) { const v = this.load; if (!v || v.tag !== m.id) return; this.release(m.vx, m.vy, m.vz); if (Math.hypot(m.vx, m.vz) > 3) { this.flung = { v, t: 4 }; this.g.audio.whoosh(); this.g.cam.shake(0.2); } }
  private release(x: number, y: number, z: number) { const v = this.load, g = this.g, p = g.player; if (!v) return; this.load = null; p.rig.hoist = 0; if (p.y < groundHeight(p.x, p.z) + 1 && g.nav.inside(v.x, v.z, 0.6)) { const q = { x: v.x, z: v.z }; g.nav.pushOut(q, v.spec.wid / 2 + 0.3); v.carry(q.x, v.y, q.z, v.heading); } /* never into a house */ v.letGo(x, y, z); }
  /** Every step of the world: the car goes where the hands are, and one that was thrown hits the giant. */
  step(dt: number) {
    const g = this.g, v = this.load, p = g.player; if (v && (v.dead || !(g.vehicles as Vehicle[]).includes(v))) { if (v.dead) this.release(0, 0, 0); this.load = null; p.rig.hoist = 0; } else if (v) { this.loadT += dt; const k = clamp01(this.loadT / 0.4), e = k * k * (3 - 2 * k), up = 1.98 * e; p.rig.hoist = e; v.carry(p.x + (v.x - p.x) * (1 - e) * 0.9, p.y + up, p.z + (v.z - p.z) * (1 - e) * 0.9, p.heading + Math.PI / 2); }
    const F = this.flung; if (!F) return; const sp = Math.hypot(F.v.vx, F.v.vy, F.v.vz); if ((F.t -= dt) < 0 || sp < 3 || F.v.dead) { this.flung = null; return; } const h = g.giant.ray(F.v.x, F.v.y + 0.6, F.v.z, F.v.vx / sp, F.v.vy / sp, F.v.vz / sp, sp * dt * 2 + F.v.spec.len * 0.6); if (h) { this.flung = null; g.giant.strike((F.v.spec.mass / 1000) * sp * 5, F.v.x, F.v.y + 1, F.v.z, h.head); F.v.hurt(sp * 3); F.v.letGo(-F.v.vx * 0.25, 2, -F.v.vz * 0.25); g.audio.crash(14, F.v.x, F.v.z); g.cam.shake(0.4); }
  }
  /** Whether this car was thrown by the player a moment ago. */
  threw(v: Vehicle) { return this.flung?.v === v; }
  // ------------------------------------------------------------ what it does to this page's part of the city
  /** People, cars and the giant along a line, nearest first. */
  private along(o: Spot, d: readonly number[], far: number, wide: number) {
    const g = this.g, out: { t: number; q: Prey }[] = [], flat = d[0] * d[0] + d[2] * d[2]; if (flat > 0.002) { const past = (x: number, z: number) => ((x - o.x) * d[0] + (z - o.z) * d[2]) / flat; for (const n of g.npcs) { if (n.state === 'dead' || n.kind === 'actor') continue; const t = past(n.x, n.z), y = o.y + d[1] * t; if (t > 0 && t < far && Math.hypot(o.x + d[0] * t - n.x, o.z + d[2] * t - n.z) < wide && y > n.y - wide * 0.5 && y < n.y + 1.85 + wide * 0.5) out.push({ t, q: { npc: n } }); } for (const v of g.vehicles as Vehicle[]) { if (v === g.player.vehicle || v === this.load) continue; const t = clamp(past(v.x, v.z), 0, far), y = o.y + d[1] * t; if (t > 0 && y > v.y - 0.4 - wide * 0.5 && y < v.y + v.spec.ht + 0.4 + wide * 0.5 && v.touch(o.x + d[0] * t, o.z + d[2] * t, wide * 0.6)) out.push({ t, q: { car: v } }); } }
    const h = g.giant.ray(o.x, o.y, o.z, d[0], d[1], d[2], far); if (h) out.push({ t: h.t, q: { giant: { x: o.x + d[0] * h.t, y: o.y + d[1] * h.t, z: o.z + d[2] * h.t, head: h.head } } }); return out.sort((a, b) => a.t - b.t);
  }
  /** One of them is hurt, and pushed if there is anything behind it. */
  private harm(q: Prey, d: number, x: number, z: number, push = 0, lift = 0) {
    const g = this.g, l = Math.hypot(x, z) || 1, ux = x / l, uz = z / l; if (!(d > 0)) return; if ('npc' in q) { const n = q.npc; if (lift || push > 4) n.fling(g, d, ux * push, lift, uz * push, 'player'); else n.hurt(g, d, 'player', ux, uz); g.hud.hitmark(n.state === 'dead'); g.hud.strikes?.number(n.x + rand(-0.2, 0.2), n.y + 1.8, n.z + rand(-0.2, 0.2), Math.max(1, Math.round(d)), d > 45); }
    else if ('car' in q) { const v = q.car; g.streets?.strike(v, d * 0.5, ux * push * 0.45, uz * push * 0.45, lift * 0.4); v.hurt(d * 0.5); if (push && !v.remote) v.body.applyImpulse({ x: ux * push * v.spec.mass * 0.45, y: lift * v.spec.mass * 0.4, z: uz * push * v.spec.mass * 0.45 }, true); g.onVehicleShot(v); } else g.giant.strike(d, q.giant.x, q.giant.y, q.giant.z, q.giant.head);
  }
  private burst(c: Cast) {
    const g = this.g, b = c.at, r = c.p.wide!, d = this.force(c.g, c.p); for (const n of g.npcs) { if (n.state === 'dead' || n.kind === 'actor') continue; const x = n.x - b.x, z = n.z - b.z, l = Math.hypot(x, Math.max(0, Math.abs(n.y + 0.9 - b.y) - 1), z), k = 1 - 0.65 * (l / r); if (l < r) this.harm({ npc: n }, d * k, x || 0.01, z, 9 * k, 5 * k); else if (l < r * 4) n.scare(b.x, b.z); }
    for (const v of g.vehicles as Vehicle[]) { if (v === g.player.vehicle || v === this.load) continue; const x = v.x - b.x, z = v.z - b.z, l = Math.max(0, Math.hypot(x, v.y - b.y, z) - v.spec.wid / 2); if (l < r) this.harm({ car: v }, d * (1 - 0.65 * (l / r)), x || 0.01, z, 9 * (1 - l / r), 5 * (1 - l / r)); } g.giant.blast(b.x, b.y, b.z, r + 2, d); g.alarm(b.x, b.z, 60, 'player');
  }
  // ------------------------------------------------------------ powers on their way
  private begin(id: string, w: Guise, p: Power, to: Spot, prey: Npc | Remote | null) {
    const g = this.g, rig = id ? g.net.remotes.get(id)!.rig : g.player.rig, pose = CASTS[p.id], c = tint(w.form.aura), at = this.from(id, HAND); if (pose) rig.play(pose); if (p.id === 'dome') { this.domes.set(id, { left: p.lasts!, all: p.lasts!, c }); this.pop(at, 3.2, c, 0.4); g.audio.zap(0.8, at.x, at.z); if (!id) for (const n of g.npcs) if (n.angry && Math.hypot(n.x - at.x, n.z - at.z) < 3.2 && Math.abs(n.y + 1 - at.y) < 2) this.harm({ npc: n }, 4, n.x - at.x, n.z - at.z, 9, 3); return; }
    if (p.id === 'twins') { this.twins.set(id, { left: p.lasts!, all: p.lasts!, next: 0.9, n: p.count!, dash: 0, to: null, g: w }); g.audio.whoosh(); return; } if (p.id === 'dash' || p.id === 'blink' || p.id === 'line' || p.id === 'sense' || p.id === 'xray') return; if (p.id === 'gust') { g.chars.wings.strike(rig); g.audio.whoosh(); } else if (p.after) g.audio.zap(0.4, at.x, at.z);
    this.casts.push({ p, id, g: w, t: 0, on: false, to, from: at, at: { ...at }, d: [0, 0, 1], l: 0, gone: 0, prey, n: 0, puff: 0 });
  }
  /** Somebody else used a power. */
  seen(m: any) {
    const g = this.g, w = typeof m.id === 'string' ? g.hero.of(m.id) : null, p = typeof m.p === 'string' ? POWERS.get(m.p) : undefined, r = g.net.remotes.get(m.id), to = spot(m); if (!w || !p || !r || (p.reach && !to)) return; if (p.id === 'line') this.ropes.set(m.id, { ...to!, t: 0 }); if (p.id === 'blink') { g.fx.ring(r.x, r.y + 0.9, r.z, 2.2, [0.9, 0.95, 1]); g.fx.ring(to!.x, to!.y, to!.z, 2.8, [0.9, 0.95, 1]); }
    this.begin(m.id, w, p, to || { x: r.x, y: r.y, z: r.z }, p.id === 'rocket' && typeof m.to === 'string' ? g.net.remotes.get(m.to) || null : null);
  }
  private ropes = new Map<string, Spot & { t: number }>();
  /** Where somebody else's beam goes. */
  beamed(m: any) { const w = this.g.hero.of(m.id), o = list(m.o), e = list(m.e); if (m.off || !w || !o || !e || !this.g.net.remotes.has(m.id)) { this.beams.delete(m.id); return; } this.beams.set(m.id, { id: m.id, ice: m.k === 'ice', o, e, quiet: 0, c: tint(w.form.aura) }); }
  /** Something or somebody is frozen, or caught in a net. */
  iced(m: any) {
    const g = this.g; if (typeof m.id !== 'string' || !real(m.s)) return; const net = m.k === 'net', s = clamp(m.s, 0, 20), me = m.id === '@' + g.net.me; if (me) { const v = g.player.vehicle; if (v) v.stiff = s; else if (net) g.player.bind(s); g.hud.toast(net ? 'You are caught in a net' : 'You are frozen', 'warn'); g.audio.ui('bad'); }
    else if (m.id[0] === '@') { if (!g.net.remotes.has(m.id.slice(1))) return; } else { const n = g.npcs.find((k) => k.tag === m.id), v = (g.vehicles as Vehicle[]).find((k) => k.tag === m.id); if (!n && !v) return; if (n && !n.ghost) n.stiff = s; if (v && !v.remote) v.stiff = s; } this.stuck = this.stuck.filter((k) => k.id !== m.id); this.stuck.push({ id: m.id, left: s, net, c: net ? TWINE : FROST });
  }
  private pop(at: Spot, r: number, c: Tint, all = 0.45) { this.blasts.push({ x: at.x, y: at.y, z: at.z, r, t: 0, all, c }); }
  private ripple(id: string) { const c = this.domes.get(id); if (c) this.pop(this.from(id, 1, 0), 2.1, c.c, 0.2); }
  update(dt: number) {
    const g = this.g; this.time += dt; this.sight = clamp01(this.sight + (this.seeing > 0 ? dt : -dt) * 3); for (const b of this.blasts) b.t += dt; this.blasts = this.blasts.filter((b) => b.t < b.all); for (const l of this.tails) for (const q of l.pts) q.t += dt; for (const l of this.tails) l.pts = l.pts.filter((q) => q.t < TAIL); this.tails = this.tails.filter((l) => l.pts.length || this.casts.some((c) => c.p.id === 'rush' && c.on)); if (this.soak.on) this.pour('', this.soak.t, dt); for (const [id, a] of this.auras) { a.t += dt; if ((a.quiet += dt) > HUSH || !this.still(id, 'charge')) { this.auras.delete(id); g.net.remotes.get(id)?.rig.hush(CASTS.charge); } else this.pour(id, a.t, dt); } for (const [id, b] of this.beams) if ((b.quiet += dt) > 0.6 || !g.net.remotes.has(id)) this.beams.delete(id); for (const [id, r] of this.ropes) if ((r.t += dt) > 9 || g.net.remotes.get(id)?.rig.stance !== 'swing' && r.t > 0.5) this.ropes.delete(id);
    for (const [id, d] of this.domes) if ((d.left -= dt) <= 0 || !this.still(id, 'dome')) this.domes.delete(id); for (const s of this.stuck) s.left -= dt; this.stuck = this.stuck.filter((s) => s.left > 0); for (const [id, w] of this.twins) if ((w.left -= dt) <= 0 || !this.still(id, 'twins')) { this.puffs(id, w); this.twins.delete(id); } else this.shadows(id, w, dt);
    for (const c of [...this.casts]) if (!this.still(c.id, c.p.id) || !this.fly(c, dt)) this.casts.splice(this.casts.indexOf(c), 1); if (this.stuck.length && Math.random() < dt * 5) for (const s of this.stuck) { const q = s.net ? null : this.whereIs(s.id); if (q) g.fx.smoke(q.x + rand(-1, 1), q.y + 0.3, q.z + rand(-1, 1), 0.5, 1, 0.8, 0.16); }
  }
  /** Whether whoever did this is still here, and still the hero who can. */
  private still(id: string, p: string) { const g = this.g; if (id) { const k = g.hero.of(id); return !!k && (k.hero.powers.includes(p) || !!k.form.adds?.includes(p)) && g.net.remotes.has(id); } return !!g.hero.now && g.player.alive && g.hero.has(p); }
  /** One power, a little further on. Gives back whether there is anything left of it. */
  private fly(c: Cast, dt: number): boolean {
    const g = this.g, p = c.p, was = c.t; c.t += dt; if (p.id === 'palms') return this.palms(c, was); if (p.id === 'gust') return this.gust(c, was); if (p.id === 'rush') return this.rush(c, dt); const wait = p.after || 0; if (c.t < wait) { if (!c.id) this.facing = 0.2; c.at = this.gather(c); if (Math.random() < dt * 30) g.fx.sparks(c.at.x + rand(-1, 1), c.at.y + rand(-0.8, 0.8), c.at.z + rand(-1, 1), 1, 1.5); return true; }
    if (!c.on) { c.on = true; c.from = p.after ? this.gather(c) : this.from(c.id, HAND, 0.6, p.id === 'bolt' ? (Math.random() < 0.5 ? 0.2 : -0.2) : 0.15); c.at = { ...c.from }; this.turn(c, c.to); this.leave(c); if (p.id === 'ray') return true; }
    if (p.id === 'ray') { if (!c.id) this.facing = 0.2; c.from = this.gather(c); return c.t < wait + 0.6; } if (c.prey) { const q = c.prey as Npc, far = Math.hypot(q.x - c.to.x, q.z - c.to.z), gone = (q as Npc).gone === true || (c.prey && 'id' in c.prey && typeof c.prey.id === 'string' && !g.net.remotes.has(c.prey.id)); if (!gone && far < 24) this.turn(c, { x: q.x, y: q.y + 0.95, z: q.z }); }
    const v = Math.min(p.goes! * dt, c.l); if (!c.id && p.id === 'bolt') { const h = this.along(c.at, c.d, v + 0.1, 0.8)[0]; if (h) { c.at = { x: c.at.x + c.d[0] * h.t, y: c.at.y + c.d[1] * h.t, z: c.at.z + c.d[2] * h.t }; this.harm(h.q, this.force(c.g, p), c.d[0], c.d[2], 1.5); this.land(c); return false; } } c.at.x += c.d[0] * v; c.at.y += c.d[1] * v; c.at.z += c.d[2] * v; c.l -= v; c.gone += v;
    if (p.id === 'rocket' && (c.puff += dt) > 0.035) { c.puff = 0; g.fx.smoke(c.at.x, c.at.y, c.at.z, 0.4, 0.7, 0.7, 0.3); } if (c.l > 0.02 && c.t < 9) return true; this.land(c); return false;
  }
  /** What gathering energy does to the ground around somebody, and to their suit. */
  private pour(id: string, t: number, dt: number) {
    const g = this.g, w = id ? g.net.remotes.get(id)! : g.player, k = clamp01(t / 1.8), q = this.from(id, 0, 0); w.rig.charge = Math.max(w.rig.charge, 0.3 + k * 0.6); g.audio.swell(k, q.x, q.z); if (Math.random() < dt * (10 + k * 16)) { const a = Math.random() * 6.283, r = 0.7 + Math.random() * 1.6; g.fx.dust(q.x + Math.cos(a) * r, q.y + 0.1, q.z + Math.sin(a) * r, 1, [0.6, 0.56, 0.5], 1.4 + k, 0.7); } if (Math.random() < dt * k * 14) g.fx.sparks(q.x + rand(-0.9, 0.9), q.y + rand(0.2, 1.8), q.z + rand(-0.9, 0.9), 1, 2);
  }
  /** The body is the weapon: everybody it meets on the way is hit once, and thrown aside. */
  private rush(c: Cast, dt: number) {
    const g = this.g, wait = c.p.after!, me = this.from(c.id, 1, 0), a = tint(c.g.form.aura); if (c.t < wait) { if (!c.id) this.facing = 0.15; c.at = this.from(c.id, 1.05, -0.15, 0.32); return true; }
    if (!c.on) { c.on = true; c.from = c.at = me; c.hit = new Set(); this.turn(c, c.to); this.tails.push({ c: a, pts: [{ ...me, t: 0 }] }); this.pop(me, 1.8, a, 0.28); g.fx.ring(me.x, me.y - 0.9, me.z, 2.6, a); g.fx.dust(me.x, me.y - 0.9, me.z, 12, [0.6, 0.56, 0.5], 4, 0.9); g.audio.streak(me.x, me.z); g.cam.shake(0.3 * this.near(me)); return true; }
    const x = me.x - c.at.x, y = me.y - c.at.y, z = me.z - c.at.z, l = Math.hypot(x, y, z); if (l > 0.01) {
      const d: [number, number, number] = [x / l, y / l, z / l]; if (!c.id) for (const { q } of this.along(c.at, d, l + 1.1, 1.5)) { const who = 'npc' in q ? q.npc : 'car' in q ? q.car : 'giant'; if (c.hit!.has(who)) continue; c.hit!.add(who); const o = 'npc' in q ? q.npc : 'car' in q ? q.car : q.giant, side = (o.x - c.at.x) * d[2] - (o.z - c.at.z) * d[0] > 0 ? 0.35 : -0.35; this.harm(q, this.force(c.g, c.p), d[0] + d[2] * side, d[2] - d[0] * side || 0.01, 14, 5); g.fx.impact(o.x, me.y, o.z, a, 1.3); g.audio.strike(true, false, o.x, o.z); g.cam.shake(0.18); if (c.hit!.size === 1) g.alarm(o.x, o.z, 40, 'player'); }
      c.d = d; c.at = me; c.gone += l; this.tails.at(-1)?.pts.push({ ...me, t: 0 }); if (Math.random() < dt * 40) g.fx.sparks(me.x, me.y, me.z, 1, 3);
    }
    if (c.id ? c.t < wait + c.l / c.p.goes! + 0.1 : !!g.player.comet) return true; this.pop(me, 1.6, a, 0.25); g.fx.dust(me.x, me.y - 0.9, me.z, 8, [0.6, 0.56, 0.5], 3, 0.8); return false;
  }
  /** The wings draw back, sweep forward, and the wind they make rolls over whoever is in front. */
  private gust(c: Cast, was: number) {
    const g = this.g, p = c.p, wait = p.after!, far = p.reach!; if (c.t < wait) { if (!c.id) this.facing = 0.2; return true; } if (was >= wait) return c.t < wait + 0.7; const o = this.from(c.id, 1.2, 0.4), x = c.to.x - o.x, z = c.to.z - o.z, l = Math.hypot(x, z), h = l > 0.5 ? Math.atan2(x, z) : (c.id ? g.net.remotes.get(c.id)! : g.player).heading, dx = Math.sin(h), dz = Math.cos(h), near = this.near(o); c.at = o; c.d = [dx, 0, dz]; const w = plumes(c.g);
    for (let i = 0; i < 16; i++) { const a = h + rand(-0.75, 0.75), r = rand(1.5, far * 0.7), k = { x: o.x + Math.sin(a) * r, z: o.z + Math.cos(a) * r }; g.fx.dust(k.x, groundHeight(k.x, k.z) + 0.2, k.z, 2, [0.6, 0.56, 0.5], 4, 0.9); } g.chars.wings.shed(o.x + dx, o.y + 0.4, o.z + dz, 14, 9, w, groundHeight(o.x, o.z), 0.8); g.cam.shake(0.35 * near); g.audio.gust(o.x, o.z); if (c.id) return true;
    const d = this.force(c.g, p), y = c.to.y - o.y, aim = l > 0.5 || Math.abs(y) > 0.5 ? [x, y, z] : c.d, hit = (px: number, py: number, pz: number, more = 0) => gale(aim, far, px - o.x, py - g.player.y, pz - o.z, more);
    for (const n of g.npcs) { if (n.state === 'dead' || n.kind === 'actor') continue; const k = hit(n.x, n.y, n.z); if (k) this.harm({ npc: n }, d * k, n.x - o.x || 0.01, n.z - o.z, p.push! * k, p.lift! * k); } for (const v of g.vehicles as Vehicle[]) { if (v === g.player.vehicle || v === this.load) continue; const k = hit(v.x, v.y, v.z, v.spec.wid / 2); if (k) this.harm({ car: v }, d * k * 0.6, v.x - o.x || 0.01, v.z - o.z, p.push! * k * 1.7, p.lift! * k * 1.9); } const G = g.giant.ray(o.x, o.y + 1, o.z, dx, 0.2, dz, far); if (G) g.giant.strike(d, o.x + dx * G.t, o.y + 1, o.z + dz * G.t, G.head); g.alarm(o.x, o.z, 30, 'player'); return true;
  }
  private turn(c: Cast, to: Spot) { const x = to.x - c.at.x, y = to.y - c.at.y, z = to.z - c.at.z, l = Math.hypot(x, y, z); c.l = l; if (l > 0.01) c.d = [x / l, y / l, z / l]; }
  /** Where energy gathers before it goes: between the hands, at the hip, or high overhead. */
  private gather(c: Cast): Spot { const k = c.p.id, on = c.on || c.t > (c.p.after || 0); return k === 'orb' ? this.from(c.id, 2.1, 0.1) : k === 'disc' ? this.from(c.id, on ? 1.45 : 1.35, on ? 0.8 : 0.15, 0.55) : this.from(c.id, on ? 1.38 : 1.05, on ? 0.75 : 0.1, on ? 0 : 0.35); }
  /** It leaves the hands. A great ray is everywhere along its way at once. */
  private leave(c: Cast) {
    const g = this.g, { x, z } = c.from, near = this.near(c.from); if (c.p.id === 'ray') { if (!c.id) for (const h of this.along(c.from, c.d, c.l + 1, 1.7)) this.harm(h.q, this.force(c.g, c.p), c.d[0], c.d[2], 9, 4); this.pop(c.from, 0.8, tint(c.g.form.aura), 0.25); this.pop(c.to, 3, tint(c.g.form.aura), 0.5); g.fx.ring(c.to.x, c.to.y, c.to.z, 3, tint(c.g.form.aura)); g.fx.dust(c.to.x, c.to.y, c.to.z, 14, [0.6, 0.56, 0.5], 5, 1); g.audio.boom(x, z); g.audio.zap(1.4, x, z); g.flash(c.from.x, c.from.y, c.from.z); g.cam.shake(0.5 * near); if (!c.id) g.alarm(c.to.x, c.to.z, 50, 'player'); return; }
    if (c.p.id === 'bolt') { g.audio.zap(0.55, x, z); g.fx.impact(c.from.x, c.from.y, c.from.z, tint(c.g.form.aura), 0.5); } else if (c.p.id === 'rocket') { g.audio.strike(true, false, x, z); g.fx.muzzle(c.from.x, c.from.y, c.from.z); } else g.audio.whoosh(); if (c.p.id === 'orb') g.cam.shake(0.25 * near);
  }
  /** How much of something over there is felt here. */ private near(q: Spot) { const p = this.g.player; return clamp01(1.15 - Math.hypot(q.x - p.x, q.z - p.z) / 55); }
  private land(c: Cast) {
    const g = this.g, { x, y, z } = c.at, k = c.p.id, a = tint(c.g.form.aura); if (k === 'bolt') { g.fx.impact(x, y, z, a, 0.9); g.fx.sparks(x, y, z, 5, 4); this.pop(c.at, 0.5, a, 0.16); return; } if (k === 'snare') { this.pop(c.at, 1.1, TWINE, 0.2); g.audio.rustle(1.4); return; } if (!BURSTS.has(k)) return; const r = c.p.wide!; if (!c.id) this.burst(c); this.pop(c.at, r, a, 0.3 + r * 0.035); g.fx.ring(x, y, z, r, a); g.fx.dust(x, y + 0.2, z, 8 + r * 2, [0.6, 0.56, 0.5], 3 + r * 0.6, 1); g.fx.sparks(x, y, z, 12, 9); if (k === 'rocket') g.fx.explode(x, y, z); g.flash(x, y + 1, z); if (k === 'disc') g.audio.zap(1.2, x, z); g.audio.boom(x, z); g.cam.shake((0.15 + r * 0.06) * this.near(c.at));
  }
  /** Six strikes with the open hand at whoever stands in front. The last one throws them back. */
  private palms(c: Cast, was: number) {
    const g = this.g, N = 6; for (let i = 0; i < N; i++) { const at = 0.12 + i * 0.16; if (was >= at || c.t < at) continue; const last = i === N - 1, s = this.from(c.id, 1.15 + rand(-0.25, 0.35), rand(0.9, 1.7), rand(-0.4, 0.4)), w = c.id ? g.net.remotes.get(c.id)! : g.player, fx = Math.sin(w.heading), fz = Math.cos(w.heading), a = tint(c.g.form.aura); g.fx.impact(s.x, s.y, s.z, a, last ? 1.7 : 0.9); g.audio.strike(last, false, s.x, s.z); if (last) { this.pop(this.from(c.id, 1.1, 1.6), 2.2, a, 0.3); g.cam.shake(0.3 * this.near(s)); } if (c.id) continue; this.facing = 0.25;
      for (const n of g.npcs) { if (n.state === 'dead' || n.kind === 'actor') continue; const x = n.x - w.x, z = n.z - w.z, l = Math.hypot(x, z); if (l > c.p.reach! || Math.abs(n.y - w.y) > 2.5 || (l > 0.4 && (x * fx + z * fz) / l < 0.5)) continue; this.harm({ npc: n }, this.force(c.g, c.p) / N, x || 0.01, z, last ? 8 : 0.4, last ? 3.5 : 0); } if (last) for (const v of g.vehicles as Vehicle[]) if (v.touch(w.x + fx * 1.4, w.z + fz * 1.4, 0.8) && Math.abs(v.y - w.y) < 2) this.harm({ car: v }, this.force(c.g, c.p) * 0.6, fx, fz, 6, 1); const h = g.giant.ray(w.x, w.y + 1.2, w.z, fx, 0, fz, c.p.reach! + 0.5); if (h) g.giant.strike(this.force(c.g, c.p) / N, w.x + fx * h.t, w.y + 1.2, w.z + fz * h.t, false); }
    return c.t < 1.15;
  }
  // ---- shadows at their side
  private place(id: string, w: Twins, i: number): Spot { const g = this.g, r = id ? g.net.remotes.get(id)! : g.player, q = id ? (r as Remote) : g.player.pos, a = r.heading + Math.PI + (i - (w.n - 1) / 2) * 1.15, s = Math.sin(a), c = Math.cos(a), k = g.nav.inside(q.x + s * 1.7, q.z + c * 1.7, 0.3) ? 0.7 : 1.7, x = q.x + s * k, z = q.z + c * k, f = g.surface(x, z, q.y + 0.5); return { x, y: Math.abs(f - q.y) < 0.9 ? f : q.y, z }; }
  private puffs(id: string, w: Twins) { if (id && !this.g.net.remotes.has(id)) return; for (let i = 0; i < w.n; i++) { const q = this.place(id, w, i); for (let k = 0; k < 4; k++) this.g.fx.smoke(q.x, q.y + 0.3 + k * 0.45, q.z, 0.7, 0.06, 0.8, 0.5); } }
  private shadows(id: string, w: Twins, dt: number) {
    const g = this.g; if (w.all - w.left <= dt * 1.5) this.puffs(id, w); w.dash = Math.max(0, w.dash - dt); if ((w.next -= dt) > 0) return; w.next = 0.9; const p = id ? g.net.remotes.get(id)! : g.player, foe = g.npcs.filter((n) => n.angry && n.state !== 'dead' && Math.hypot(n.x - p.x, n.z - p.z) < 9 && Math.abs(n.y - p.y) < 3).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (!foe) return; w.dash = 0.36; w.to = { x: foe.x, y: foe.y, z: foe.z }; g.audio.strike(false, false, foe.x, foe.z);
    g.fx.impact(foe.x, foe.y + 1.2, foe.z, tint(w.g.form.aura), 0.9); if (!id) this.harm({ npc: foe }, 3 * w.n * g.hero.hard, foe.x - p.x || 0.01, foe.z - p.z, 1);
  }
  // ------------------------------------------------------------ to be seen
  private whereIs(id: string): (Spot & { h: number; car: Vehicle | null }) | null {
    const g = this.g; if (id[0] === '@') { const me = id.slice(1) === g.net.me, r = me ? null : g.net.remotes.get(id.slice(1)); if (!me && !r) return null; const v = me ? g.player.vehicle : r!.car, q = v ? v.pos || v : me ? g.player.pos : r!; return { x: q.x, y: q.y, z: q.z, h: v ? v.heading : me ? g.player.heading : r!.heading, car: v || null }; }
    const v = (g.vehicles as Vehicle[]).find((k) => k.tag === id); if (v) { const q = v.pos || v; return { x: q.x, y: q.y, z: q.z, h: v.heading, car: v }; } const n = g.npcs.find((k) => k.tag === id); return n ? { x: n.x, y: n.y, z: n.z, h: n.heading, car: null } : null;
  }
  draw(dt: number) {
    const g = this.g, E = g.energy, P = g.player, first = g.cam.first, gone = (q: Spot) => Math.hypot(q.x - P.x, q.z - P.z) > FAR; if (P.interior) return; const B = this.beam; if (B.on) this.ray2(B.o, B.e, B.p === 'ice', tint(g.hero.now!.form.aura), P.heading, first); for (const b of this.beams.values()) { if (b.ice) this.breath(b.o, b.e, dt); this.ray2(b.o, b.e, b.ice, b.c, g.net.remotes.get(b.id)?.heading || 0, false); }
    for (const c of this.casts) if (!gone(c.at)) this.show(c); for (const b of this.blasts) { const u = b.t / b.all, r = b.r * (0.25 + 0.75 * Math.sqrt(u)); E.shell(b.x, b.y, b.z, r, r, r, 0, b.c, WAVE, (1 - u) * 1.2); g.glow.add(b.x, b.y, b.z, b.r * 1.3, b.c[0] * (1 - u), b.c[1] * (1 - u), b.c[2] * (1 - u), 0.5); }
    for (const [id, d] of this.domes) { const q = this.from(id, 1, 0), k = Math.min(1, (d.all - d.left) * 5, d.left * 2.5), r = 1.75 * (0.7 + 0.3 * k); if (!gone(q)) E.shell(q.x, q.y, q.z, r, r, r, 0, d.c, SHIELD, k * (first && !id ? 0.45 : 1)); }
    for (const s of this.stuck) { const q = this.whereIs(s.id); if (!q || gone(q)) continue; const S = q.car?.spec, k = Math.min(1, s.left * 4); if (S) E.shell(q.x, q.y + S.ht * 0.5, q.z, S.wid * 0.72, S.ht * 0.72, S.len * 0.62, q.h, s.c, s.net ? NET : ICE, k); else E.shell(q.x, q.y + 0.92, q.z, 0.62, 1.12, 0.62, q.h, s.c, s.net ? NET : ICE, k * (first && s.id === '@' + g.net.me ? 0.4 : 1)); }
    for (const [id, w] of this.twins) { if (first && !id && !w.to) continue; const r = id ? g.net.remotes.get(id)! : null; if (r && (r.car || r.inst !== g.net.here || !r.near(120))) continue; const me: CharView = r ? { x: r.x, y: r.y, z: r.z, heading: r.heading, rig: r.rig, look: r.look } : g.me(), turn = Math.floor((w.all - w.left) / 0.9) % w.n; for (let i = 0; i < w.n; i++) { const q = this.place(id, w, i); if (w.to && w.dash > 0 && i === turn) { const u = Math.sin((w.dash / 0.36) * Math.PI); q.x += (w.to.x - q.x) * u * 0.85; q.z += (w.to.z - q.z) * u * 0.85; } g.chars.add({ ...me, x: q.x, y: q.y, z: q.z, own: false }); } }
    for (const l of this.tails) for (let i = 1; i < l.pts.length; i++) { const A = l.pts[i - 1], B = l.pts[i], k = 1 - A.t / TAIL; E.beam(A.x, A.y, A.z, B.x, B.y, B.z, 0.5 * k, l.c, k * 0.55); E.beam(A.x, A.y, A.z, B.x, B.y, B.z, 0.13 * k, WHITE, k * 0.8); }
    if (this.soak.on) this.aura('', this.soak.t, first); for (const [id, a] of this.auras) { const r = g.net.remotes.get(id); if (r && !r.car && r.inst === g.net.here && !gone(r)) this.aura(id, a.t, false); }
    const R = P.rope; if (R) this.rope('', R); for (const [id, r] of this.ropes) if (g.net.remotes.get(id)?.rig.stance === 'swing') this.rope(id, r); if (this.sight > 0.01) this.through();
  }
  /** Light rises out of the ground around somebody and circles in, brighter and faster the longer it lasts. */
  private aura(id: string, t: number, first: boolean) {
    const g = this.g, E = g.energy, w = id ? g.hero.of(id) : g.hero.now; if (!w) return; const c = tint(w.form.aura), q = this.from(id, 0, 0), k = clamp01(t / 1.8), on = clamp01(t * 5), T = this.time, n = 5 + Math.floor(k * 11); if (!first) E.flame(q.x, q.y, q.z, 1.1 + k * 0.8, 2.5 + k * 1.7, c, on * (0.3 + k * 0.45));
    for (let i = 0; i < n; i++) { const f = (T * (0.8 + k * 0.9) + i * 0.618) % 1, a = i * 2.4 + T * (1.2 + k * 2.2) + f * 1.6, r = 1.75 - f * 1.35, y = q.y + f * (1.7 + k * 0.9), x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, l = 0.18 + k * 0.4; E.beam(x + Math.sin(a) * l, y - l * 0.7, z - Math.cos(a) * l, x, y, z, 0.05, i % 3 ? c : WHITE, on * Math.sin(f * Math.PI) * (first ? 0.5 : 0.9)); }
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + T * 0.8, b = a + 0.6283, d = b + 0.6283, R = 1.15 + k * 0.7, p = (s: number, r: number): [number, number, number] => [q.x + Math.cos(s) * r, q.y + 0.06, q.z + Math.sin(s) * r]; E.beam(...p(a, R), ...p(b, R * 0.46), 0.05, c, on * (0.4 + k * 0.5)); E.beam(...p(b, R * 0.46), ...p(d, R), 0.05, c, on * (0.4 + k * 0.5)); } g.glow.add(q.x, q.y + 0.4, q.z, 1.6 + k * 1.6, c[0] * k * 0.6, c[1] * k * 0.6, c[2] * k * 0.6, 0.3);
  }
  private rope(id: string, to: Spot) { const g = this.g, q = this.from(id, 1.95, 0.12, 0.12), w = id ? g.hero.of(id) : g.hero.now; g.energy.rope(q.x, q.y, q.z, to.x, to.y, to.z, 0.022, tint(w?.form.trim || '#dddddd')); }
  /** Two hot lines from the eyes, or a cone of cold from the mouth. */
  private ray2(o: Spot, e: Spot, ice: boolean, c: Tint, h: number, first: boolean) {
    const g = this.g, E = g.energy; if (ice) { E.beam(o.x, o.y - 0.1, o.z, e.x, e.y, e.z, 0.5, FROST, 0.35); return; } const hot: Tint = [Math.max(c[0], 0.9), c[1] * 0.45 + 0.12, c[2] * 0.25], s = Math.cos(h) * 0.034, t = -Math.sin(h) * 0.034, y = first ? o.y - 0.12 : o.y; for (const k of [-1, 1]) E.beam(o.x + s * k, y, o.z + t * k, e.x + s * k, e.y, e.z + t * k, 0.055, hot, 1); E.ball(e.x, e.y, e.z, 0.42 + Math.random() * 0.12, hot, 0.9); g.glow.add(e.x, e.y, e.z, 1.6, hot[0], hot[1], hot[2], 0.6);
  }
  private show(c: Cast) {
    const g = this.g, E = g.energy, k = c.p.id, a = tint(c.g.form.aura), wait = c.p.after || 0, { x, y, z } = c.at; if (k === 'gust') { const u = clamp01((c.t - wait) / 0.55), r = 0.8 + u * c.p.reach! * 0.62; if (c.t >= wait) E.shell(x + c.d[0] * r * 0.6, y, z + c.d[2] * r * 0.6, r * 0.75, r * 0.45, r * 0.5, Math.atan2(c.d[0], c.d[2]), a, WAVE, (1 - u) * 0.45); return; } if (k === 'rush' && c.on) { const h = Math.atan2(c.d[0], c.d[2]); E.shell(x + c.d[0] * 0.5, y + c.d[1] * 0.5, z + c.d[2] * 0.5, 0.85, 0.85, 1.7, h, a, WAVE, 0.6); E.ball(x + c.d[0] * 1.1, y + c.d[1] * 1.1, z + c.d[2] * 1.1, 0.46, a, 0.9); g.glow.add(x, y, z, 2.2, a[0] * 0.8, a[1] * 0.8, a[2] * 0.8, 0.5); return; } if (k === 'palms') { for (const s of [-1, 1]) { const q = this.from(c.id, 1.25, 0.55 + 0.35 * Math.abs(Math.sin(c.t * 19.6 + (s > 0 ? 0 : 1.57))), s * 0.2); E.ball(q.x, q.y, q.z, 0.3, a, 0.85); } return; }
    if (!c.on) { const u = clamp01(c.t / wait), q = u * u * (3 - 2 * u); if (k === 'orb') E.ball(x, y + 0.15 + q * ORB * 0.5, z, 0.4 + q * (ORB - 0.4), a, Math.min(1, c.t * 4)); else if (k === 'disc') E.disc(x, y + 0.2, z, 0.2 + q * 0.7, a, Math.min(1, c.t * 6)); else E.ball(x, y, z, 0.15 + q * 0.42, a, 1); g.glow.add(x, y, z, 0.8 + q * (k === 'orb' ? 3.4 : 1), a[0] * q * 0.7, a[1] * q * 0.7, a[2] * q * 0.7, 0.4); return; }
    if (k === 'ray') { const u = clamp01((c.t - wait) / 0.6), w = 0.95 * (1 - u * u) * Math.min(1, (c.t - wait) * 14 + 0.3), o = c.from; E.beam(o.x, o.y, o.z, c.to.x, c.to.y, c.to.z, w, a, 1 - u * u); E.ball(o.x, o.y, o.z, w * 0.62, a, 1 - u); E.ball(c.to.x, c.to.y, c.to.z, w * 2.6, a, 1 - u); g.glow.add(c.to.x, c.to.y, c.to.z, 4 * (1 - u), a[0], a[1], a[2], 0.5); return; }
    if (k === 'bolt' && winged(c.g)) { /* three black feathers instead of light */ const w = plumes(c.g), W = g.chars.wings; for (const i of [-1, 0, 1]) { const s = i * 0.13, b = Math.abs(i) * 0.22; W.dart(x + c.d[2] * s - c.d[0] * (0.5 + b), y + i * 0.05 - c.d[1] * (0.5 + b), z - c.d[0] * s - c.d[2] * (0.5 + b), c.d, 0.52, c.t * 14 + i * 2, w); } const l = Math.min(1.1, c.gone); E.beam(x - c.d[0] * (l + 0.4), y - c.d[1] * (l + 0.4), z - c.d[2] * (l + 0.4), x - c.d[0] * 0.3, y - c.d[1] * 0.3, z - c.d[2] * 0.3, 0.07, a, 0.6); return; }
    if (k === 'bolt') { const l = Math.min(1.5, c.gone + 0.2); E.beam(x - c.d[0] * l, y - c.d[1] * l, z - c.d[2] * l, x, y, z, 0.1, a, 1); E.ball(x, y, z, 0.3, a, 1); g.glow.add(x, y, z, 1.1, a[0], a[1], a[2], 0.4); return; } if (k === 'orb') { E.ball(x, y + ORB * 0.5 * Math.max(0, 1 - c.gone / 6), z, ORB * (1 + Math.min(0.5, c.gone * 0.02)), a, 1); g.glow.add(x, y, z, 4.5, a[0] * 0.7, a[1] * 0.7, a[2] * 0.7, 0.4); return; } if (k === 'disc') { E.disc(x, y, z, 1.15, a, 1); g.glow.add(x, y, z, 2.4, a[0], a[1], a[2], 0.4); return; }
    if (k === 'rocket') { E.rope(x - c.d[0] * 0.42, y - c.d[1] * 0.42, z - c.d[2] * 0.42, x, y, z, 0.075, DARK); E.ball(x - c.d[0] * 0.5, y - c.d[1] * 0.5, z - c.d[2] * 0.5, 0.34, [1, 0.5, 0.15], 1); g.glow.add(x, y, z, 1.6, 1, 0.5, 0.15, 0.5); return; }
    const r = 0.25 + Math.min(0.75, c.gone * 0.07); E.shell(x, y, z, r, r, r * 0.6, Math.atan2(c.d[0], c.d[2]) + c.t * 5, TWINE, NET, 1); const o = this.from(c.id, HAND, 0.6, 0.15); E.rope(o.x, o.y, o.z, x, y, z, 0.012, TWINE);
  }
  /** People, cars and the giant behind whatever is in the way. Other players are left out: where they hide is their business. */
  private through() {
    const g = this.g, p = g.player, r = POWERS.get('xray')!.wide!, k = this.sight; for (const n of g.npcs) { const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < r && n.state !== 'dead') g.energy.mark(n.x, n.y + 0.92, n.z, 0.95, 1.85, n.police ? [0.25, 0.5, 1] : n.hostile ? [1, 0.2, 0.14] : [0.35, 0.95, 0.85], PERSON, k * Math.min(1, (r - d) * 0.15)); }
    for (const v of g.vehicles as Vehicle[]) { if (v === p.vehicle || (v.remote && !v.ghost)) continue; const d = Math.hypot(v.x - p.x, v.z - p.z); if (d >= r) continue; const a = wrapAngle(v.heading - Math.atan2(v.x - p.x, v.z - p.z)), w = Math.abs(Math.sin(a)) * v.spec.len + Math.abs(Math.cos(a)) * v.spec.wid; g.energy.mark(v.x, v.y + v.spec.ht * 0.5, v.z, w, v.spec.ht, [1, 0.7, 0.2], CAR, k * 0.8 * Math.min(1, (r - d) * 0.15)); }
  }
  /** The player has left the city, or becomes somebody else. */
  reset() { this.release(0, 0, 0); this.casts = []; this.beams.clear(); this.domes.clear(); this.twins.clear(); this.ropes.clear(); this.stuck = []; this.blasts = []; this.seeing = this.sight = 0; this.settle(); this.soak.want = this.soak.spent = false; this.auras.clear(); this.tails = []; this.beam.on = false; this.beam.p = ''; this.flung = null; }
}
