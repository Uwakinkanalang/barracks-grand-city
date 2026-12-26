import { clamp01, damp, dampAngle, wrapAngle } from '../core/math';
import { settings } from '../core/store';
import type { Remote } from '../net/net';
import type { Blow } from '../render/moves';
import type { Rig } from '../render/characters';
import { HANDS_APART } from '../render/embrace';
import { WEAPONS } from './combat';
import type { Game } from './game';
import type { Panel, Prompt } from './interact';
import { seatFor } from './lifts';

export { HANDS_APART };

/** A blow as it travels between players: who, with what, how hard, which way, and what it does to their balance. */
export interface Struck { from: string; to: string; w: string; d: number; x: number; z: number; push: number; lift: number; stun: number }
/** What two people can do together if both want it. */
export type Greeting = 'hug' | 'kiss' | 'hands';
/** Where to stand for it, facing which way, and how many seconds to get there. */
interface Meeting { kind: 'hug' | 'kiss'; with: string; x: number; z: number; h: number; wait: number }
const KINDS: { kind: Greeting; label: string; note: string }[] = [{ kind: 'hug', label: 'Hug', note: 'A warm one' }, { kind: 'kiss', label: 'Kiss', note: 'A quick one' }, { kind: 'hands', label: 'Hold hands', note: 'You lead, they walk along beside you' }];
/** What someone can be doing and still be greeted. */
const FREE = new Set(['move', 'phone', 'talk']);
/** Sitting down, someone can only be offered food. */
const AT_TABLE = new Set(['lounge', 'recline']);
/** Someone walking at another one's side: which way that is, how far they fall in behind where it is narrow, and how far off they still are. */
interface Beside { h: number; k: number; ox: number; oz: number; face: number }
/** Whoever leads. */
interface Lead { x: number; y: number; z: number; heading: number; speed: number; rig: Rig }
/** Seconds two people count as fighting each other after the last blow. */
const GRUDGE = 12;
/** Players take less from each other than locals do, so a fight lasts longer than two punches. */
const FIST = 0.8, SHOT = 0.5;
export const BULLET = { push: 0, lift: 0, stun: 0, stop: 0 } as Blow;

/** Everything the player does to and with other players. The city has the last word on all of it. */
export class Company {
  private rivals = new Map<string, number>(); private told = 0; /** Who is knocking the player out at this very moment. */ felled = '';
  /** Whose hand the player was taken by, whose car they sit in, or which half of a bed they have: `hand:<id>`, `seat:<id>:<number>` or `bed:<half>`. */ tie = ''; /** Who the player leads by the hand. */ led = ''; private meeting: Meeting | null = null; private sides = new Map<string, Beside>(); private hearts = 0;
  /** Where the player was last taken to by the hand. */ spot: { x: number; z: number; h: number; speed: number; near: boolean } | null = null;
  constructor(private g: Game) {}
  /** Other players on foot in the street, close enough to touch or aim at. */
  near(m = 8) { const g = this.g; return g.net.on && !g.player.interior ? [...g.net.remotes.values()].filter((r) => this.open(r) && Math.abs(r.x - g.player.x) < m && Math.abs(r.z - g.player.z) < m) : []; }
  /** Out in the open and still standing. */
  open(r: Remote) { return !r.car && !r.tie.startsWith('seat:') && !this.g.lifts?.has(r.id) && r.hp !== 0 && r.inst === '' && this.g.net.here === ''; }
  foe(r: Remote) { return this.rivals.has(r.id); }
  /** Someone the player is fighting is within this many metres. */
  hot(m: number) { const p = this.g.player; return this.near(m).some((r) => this.foe(r) && Math.hypot(r.x - p.x, r.z - p.z) < m); }
  private peaceful(r: Remote) {
    const me = settings.getState().calm; if (!me && !this.g.net.people.get(r.id)?.calm) return false; if (this.told <= 0) { this.told = 6; this.g.hud.toast(me ? 'You keep out of fights with other players. You can change that in the settings.' : `${r.name} keeps out of fights`); } return true;
  }
  /** Hit another player. False when nothing comes of it. */
  strike(r: Remote, d: number, x: number, z: number, b: Pick<Blow, 'push' | 'stun'> & { lift?: number }, w: string) {
    if (this.peaceful(r)) return false; const gun = WEAPONS[w as 'fists'].mag > 0, n = d * (gun ? SHOT : FIST); this.rivals.set(r.id, GRUDGE); this.g.net.send({ t: 'hit', to: r.id, w, d: Math.round(n * 10) / 10, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, push: b.push, lift: b.lift || 0, stun: b.stun }); r.flinch(b.lift || 0, b.stun); return true;
  }
  /** Word of a blow: on the player, or on someone nearby. */
  hear(m: Struck) {
    const g = this.g, p = g.player, by = g.net.remotes.get(m.from), gun = WEAPONS[m.w as 'fists']?.mag > 0, big = m.lift > 0 || m.stun > 0.5; if (m.to !== g.net.me) { const r = g.net.remotes.get(m.to); if (r) { r.flinch(m.lift, m.stun); this.show(r.x, r.y, r.z, m, gun, big); } return; }
    if (!p.alive) return; this.rivals.set(m.from, GRUDGE); if (!gun && g.fight.safe) { g.fight.slipped(); g.audio.whoosh(); return; } this.show(p.x, p.y, p.z, m, gun, big); this.felled = g.net.nameOf(m.from); p.struck(m, by?.x ?? p.x - m.x, by?.z ?? p.z - m.z); this.felled = '';
  }
  private show(x: number, y: number, z: number, m: Struck, gun: boolean, big: boolean) { const g = this.g, hx = x - m.x * 0.25, hz = z - m.z * 0.25; if (gun) return g.fx.dust(hx, y + 1.25, hz, 4, [0.42, 0.08, 0.07], 1.2, 0.28); g.fx.impact(hx, y + 1.25, hz, [1, 0.85, 0.6], big ? 1.6 : 1); g.audio.strike(big, m.w !== 'fists', x, z); }
  // ------------------------------------------------------------ hugs, kisses and holding hands
  /** Being led by the hand. */
  get hand() { return this.tie.startsWith('hand:'); }
  /** Hand in hand, whoever leads. */
  get linked() { return this.hand || !!this.led; }
  /** The nearest other player who could be greeted. */
  private close(seated = false) {
    const g = this.g, p = g.player; if (!g.net.on || p.vehicle || p.stance !== 'ground' || p.busy || p.pin || p.carry || this.meeting) return null; let b: Remote | null = null, bd = 2.2;
    for (const r of g.net.remotes.values()) { const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < bd && !r.car && r.hp !== 0 && r.inst === g.net.here && (FREE.has(r.rig.stance) || (seated && AT_TABLE.has(r.rig.stance))) && !r.tie.startsWith('seat:') && !this.foe(r) && Math.abs(r.y - p.y) < 1.5) { bd = d; b = r; } } return b;
  }
  prompts(add: (key: Prompt['key'], text: string, act: () => void) => void, taken: (k: 'interact' | 'job') => boolean) {
    const g = this.g, key = !taken('interact') ? 'interact' : !taken('job') ? 'job' : null; if (!key) return; if (this.linked) return add(key, `Let go of ${g.net.nameOf(this.led || this.tie.slice(5))}`, () => this.loose()); const r = this.close(true); if (r) AT_TABLE.has(r.rig.stance) ? add(key, `Offer ${r.name} food`, () => g.menus.panel(g.treats.menu(r))) : add(key, `Greet ${r.name}`, () => g.menus.panel(this.options(r)));
  }
  private options(r: Remote): Panel { const g = this.g; return { title: `Greet ${r.name}`, sub: 'It only happens if they accept.', rows: () => KINDS.map((k) => ({ label: k.label, note: k.note, act: () => { g.net.send({ t: 'greet', to: r.id, kind: k.kind }); g.menus.close(); } })).concat({ label: 'Offer food', note: 'From your bag, or the plate in your hands', act: () => g.menus.panel(g.treats.menu(r)) }) }; }
  /** Both said yes: walk up to each other. */
  greet(m: Meeting) { const p = this.g.player; if (!p.alive || p.vehicle) return; this.g.tasks.cancel(); this.meeting = { ...m }; p.stroll = { x: m.x, z: m.z, h: m.h }; }
  private met(q: Meeting) {
    const g = this.g, p = g.player, r = g.net.remotes.get(q.with), off = (a: { x: number; z: number }) => Math.hypot(a.x - q.x, a.z - q.z) > 1.3; this.meeting = null; if (!p.stroll) return; p.stroll = null; if (!r || off(r) || off(p)) { g.hud.toast(`${g.net.nameOf(q.with)} did not make it`); return; } const end = () => { p.stroll = { x: q.x - Math.sin(q.h) * 0.38, z: q.z - Math.cos(q.h) * 0.38, h: q.h, brief: true, loose: true }; }; /* a step back, so nobody is left standing nose to nose */
    g.audio.rustle(1); this.hearts = 0.9; g.tasks.start({ label: q.kind === 'hug' ? `Hugging ${r.name}` : `Kissing ${r.name}`, secs: q.kind === 'hug' ? 3.2 : 2.6, pin: { x: q.x, z: q.z, h: q.h, stance: q.kind }, done: end, quit: end });
  }
  /** The city says who holds whose hand, or who sits where. */
  tied(m: { tie?: string; led?: string }) {
    const g = this.g, N = g.net; if (m.tie !== undefined && m.tie !== this.tie) { const was = this.tie; this.tie = m.tie; this.spot = null; this.sides.delete(''); if (was.startsWith('hand:') && !m.tie) g.hud.toast(`${N.nameOf(was.slice(5))} let go`); if (this.hand) { g.tasks.cancel(); g.hud.toast(`You are holding hands with ${N.nameOf(m.tie.slice(5))}`, 'good'); } if (m.tie.startsWith('seat:')) this.seated(m.tie); else if (was.startsWith('seat:')) g.player.alight(); if (m.tie.startsWith('bed:')) g.slumber.tied(was); }
    if (m.led !== undefined && m.led !== this.led) { const was = this.led; this.led = m.led; if (was && !m.led) g.hud.toast(`${N.nameOf(was)} let go`); if (m.led) g.hud.toast(`You are holding hands with ${N.nameOf(m.led)}. Lead the way`, 'good'); }
  }
  /** The city found the player a seat. */
  private seated(tie: string) { const g = this.g, p = g.player, [, of, n] = tie.split(':'), v = g.lifts.carOf(of); if (!v || p.vehicle || p.aboard || p.interior || !p.alive || !seatFor(v.spec.id, Number(n))) return this.loose(); p.climb(v, Number(n)); }
  /** Let go of whatever holds the player to someone else. */
  loose() { if (!this.tie && !this.led) return; this.tie = this.led = ''; this.spot = null; this.sides.delete(''); this.g.net.send({ t: 'loose' }); }
  /** Nobody is around any more. */
  reset() { this.tie = this.led = ''; this.spot = null; this.meeting = null; this.sides.clear(); this.rivals.clear(); this.g.player.stroll = null; }
  /** The place at someone's left side, or behind them where there is no room for two. */
  private beside(id: string, L: Lead, at: { x: number; z: number }, dt: number) {
    let s = this.sides.get(id); const fresh = !s; if (!s) this.sides.set(id, (s = { h: L.heading, k: 0, ox: 0, oz: 0, face: L.heading })); s.h = dampAngle(s.h, L.heading, 7, dt); const c = Math.cos(s.h), n = Math.sin(s.h); s.k = damp(s.k, this.g.phys.cast(L.x, L.y + 0.6, L.z, c, 0, -n, HANDS_APART + 0.3) >= 0 ? 1 : 0, 6, dt);
    const side = HANDS_APART * (1 - s.k), back = 0.8 * s.k, x = L.x + c * side - n * back, z = L.z - n * side - c * back; if (fresh) { s.ox = at.x - x; s.oz = at.z - z; } const far = Math.hypot(s.ox, s.oz), go = Math.min(8, far * 4.5), left = far > 1e-4 ? Math.max(0, far - go * dt) / far : 0; s.face = dampAngle(s.face, far > 0.5 ? Math.atan2(-s.ox, -s.oz) : s.h, 10, dt); s.ox *= left; s.oz *= left;
    return { x: x + s.ox, z: z + s.oz, h: s.face, speed: L.speed + go, near: far < 0.25 && s.k < 0.4 };
  }
  /** Fall into step with someone. */
  private instep(r: Rig, L: Lead, dt: number) { r.phase += wrapAngle(L.rig.phase - r.phase) * (1 - Math.exp(-8 * dt)); }
  private leader(id: string): Lead | null { const g = this.g, p = g.player; if (id === g.net.me) return { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading, speed: p.speed, rig: p.rig }; const r = g.net.remotes.get(id); return r ? { x: r.x, y: r.y, z: r.z, heading: r.heading, speed: r.rig.speed, rig: r.rig } : null; }
  /** Where the player is taken by the hand right now. */
  lead(dt: number) { const L = this.leader(this.tie.slice(5)), p = this.g.player; if (!L) return this.spot; this.spot = this.beside('', L, p.pos, dt); if (this.spot.near) this.instep(p.rig, L, dt); return this.spot; }
  /** Put another player at the side of whoever leads them, so that their hands meet however late their own news arrives. */
  place(r: Remote, dt: number) { const L = this.leader(r.tie.slice(5)); if (!L) return; const q = this.beside(r.id, L, r, dt); r.x = q.x; r.z = q.z; r.heading = q.h; r.rig.speed = q.speed; r.rig.clasp = q.near ? -1 : 0; if (q.near) { L.rig.clasp = 1; this.instep(r.rig, L, dt); } }
  /** After everyone has moved: whoever is led goes where they are taken. */
  arrange(dt: number) {
    const g = this.g, p = g.player, l = [...g.net.remotes.values()]; if (this.linked && (!p.alive || p.vehicle || p.stance === 'swim' || p.stance === 'down')) this.loose(); p.rig.clasp = this.hand && this.spot?.near ? -1 : 0; for (const r of l) if (!r.tie.startsWith('hand:')) r.rig.clasp = 0; if (this.hand && this.spot?.near) { const L = this.leader(this.tie.slice(5)); if (L) L.rig.clasp = 1; }
    for (const id of this.sides.keys()) if (id && !g.net.remotes.get(id)?.tie.startsWith('hand:')) this.sides.delete(id); for (const r of l) if (r.tie.startsWith('hand:') && !r.car) { this.place(r, dt); r.settle(dt); }
    const kissing = [{ x: p.pos.x, y: p.pos.y, z: p.pos.z, rig: p.rig, look: p.look }, ...l].filter((q) => q.rig.stance === 'kiss'), beat = kissing.length > 0 && (this.hearts -= dt) < 0; if (beat) this.hearts = 0.8;
    for (const q of kissing) { const o = kissing.find((k) => k !== q && Math.hypot(k.x - q.x, k.z - q.z) < 1); q.rig.tiptoe = o ? clamp01((o.look.scale - q.look.scale) / 0.045) : 0; if (beat && Math.hypot(q.x - p.x, q.z - p.z) < 25) g.hud.strikes.heart(q.x, q.y + 1.85, q.z); }
  }
  update(dt: number) { const q = this.meeting; if (q && (q.wait -= dt) <= 0) this.met(q); this.told -= dt; for (const [id, t] of this.rivals) if (t - dt <= 0 || !this.g.net.remotes.has(id)) this.rivals.delete(id); else this.rivals.set(id, t - dt); }
}
