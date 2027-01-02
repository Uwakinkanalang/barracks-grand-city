import { damp, dampAngle, wrapAngle } from '../core/math';
import { settings } from '../core/store';
import type { Remote } from '../net/net';
import type { Blow } from '../render/moves';
import type { Look, Rig } from '../render/characters';
import { HANDS_APART, RIDE } from '../render/embrace';
import { legsFor, standoff, together, type Hips } from '../render/kiss';
import { WEAPONS } from './combat';
import type { Game } from './game';
import type { Panel, Prompt } from './interact';
import { seatFor } from './lifts';
import type { Pin } from './player';

export { HANDS_APART };

/** A blow as it travels between players: who, with what, how hard, which way, and what it does to their balance. */
export interface Struck { from: string; to: string; w: string; d: number; x: number; z: number; push: number; lift: number; stun: number }
/** What two people can do together if both want it. */
export type Greeting = 'hug' | 'kiss' | 'hands' | 'wave' | 'princess' | 'piggy' | 'askprincess' | 'askpiggy';
export type Carry = 'princess' | 'piggy';
/** Carrying, being carried, or waving, and with whom. */
const bondOf = (tie: string) => { const m = /^(?:(carry|held)-(princess|piggy)|(wave)):(.+)$/.exec(tie); return m && { role: (m[1] || m[3]) as 'carry' | 'held' | 'wave', style: m[2] as Carry, with: m[4] }; };
/** Where to stand for it, facing which way, and how many seconds that takes at least. `mx` and `mz` are the point halfway between them, and `sit` says who is sitting down, if anyone. */
interface Meeting { kind: 'hug' | 'kiss'; with: string; x: number; z: number; h: number; mx?: number; mz?: number; sit?: 'me' | 'them' | 'both'; wait: number }
/** The same, once it is known where exactly both of them will stand. */
interface Spot extends Meeting { t: number; ox: number; oz: number }
/** Whom someone is hugging or kissing, according to the city. */
const pairOf = (tie: string) => (/^(hug|kiss):/.test(tie) ? { kind: tie.slice(0, tie.indexOf(':')) as 'hug' | 'kiss', with: tie.slice(tie.indexOf(':') + 1) } : null);
/** Someone who hugs or kisses, whether that is the player or anyone else. */
interface Held { x: number; y: number; z: number; heading: number; rig: Rig; look: Look; tie: string }
/** Half the distance between two people who hug. */
const HUG = 0.15;
/** How far off, in metres and radians, someone may still be when it starts. */
const THERE = { mine: 0.12, theirs: 0.3, turn: 0.4, /** Next to a chair, which keeps feet further off than someone who bends over needs to be. */ chair: 0.34 };
/** Seconds to wait for someone whose device is slow before giving up. */
const PATIENCE = 6;
const KINDS: { kind: Greeting; label: string; note: string }[] = [{ kind: 'wave', label: 'Wave', note: 'A friendly hello' }, { kind: 'princess', label: 'Carry in your arms', note: 'Princess carry' }, { kind: 'piggy', label: 'Give a piggyback', note: 'They ride on your back' }, { kind: 'askprincess', label: 'Ask to be carried', note: 'Princess carry' }, { kind: 'askpiggy', label: 'Ask for a piggyback', note: 'You ride on their back' }, { kind: 'hug', label: 'Hug', note: 'A warm one' }, { kind: 'kiss', label: 'Kiss', note: 'A quick one' }, { kind: 'hands', label: 'Hold hands', note: 'You lead, they walk along beside you' }];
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
  /** Whose hand the player was taken by, whose car they sit in, or which half of a bed they have: `hand:<id>`, `seat:<id>:<number>` or `bed:<half>`. */ tie = ''; /** Who the player leads by the hand. */ led = ''; private meeting: Spot | null = null; /** In the middle of a hug or a kiss that keeps the player in place. */ private holding = false; private alone = 0; private sides = new Map<string, Beside>(); private hearts = 0;
  /** Where the player was last taken to by the hand. */ spot: { x: number; z: number; h: number; speed: number; near: boolean } | null = null;
  constructor(private g: Game) {}
  /** Other players on foot in the street, close enough to touch or aim at. */
  near(m = 8) { const g = this.g; return g.net.on && !g.player.interior ? [...g.net.remotes.values()].filter((r) => this.open(r) && !r.rail && Math.abs(r.x - g.player.x) < m && Math.abs(r.z - g.player.z) < m) : []; }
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
  private show(x: number, y: number, z: number, m: Struck, gun: boolean, big: boolean) { const g = this.g, hx = x - m.x * 0.25, hz = z - m.z * 0.25; g.gore?.wound(hx, y + 1.25, hz, m.x, m.z, gun ? 9 : m.w === 'blade' ? 10 : big ? 7 : 3, y); if (gun) return; g.fx.impact(hx, y + 1.25, hz, [1, 0.85, 0.6], big ? 1.6 : 1); g.audio.strike(big, m.w !== 'fists', x, z); }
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
    const g = this.g, key = !taken('interact') ? 'interact' : !taken('job') ? 'job' : null; if (!key) return; const bond = bondOf(this.tie); if (bond && bond.role !== 'wave') return add(key, bond.role === 'carry' ? `Put ${g.net.nameOf(bond.with)} down` : 'Get down', () => this.loose()); if (this.linked) return add(key, `Let go of ${g.net.nameOf(this.led || this.tie.slice(5))}`, () => this.loose()); const r = this.close(true); if (r) r.rig.stance === 'recline' || (AT_TABLE.has(r.rig.stance) && r.rig.eating) ? add(key, `Offer ${r.name} food`, () => g.menus.panel(g.treats.menu(r))) : add(key, `Greet ${r.name}`, () => g.menus.panel(this.options(r)));
  }
  private options(r: Remote): Panel { const g = this.g; return { title: `Greet ${r.name}`, sub: 'It only happens if they accept.', rows: () => (g.net.party.includes(r.id) ? [] : [{ label: 'Invite to party', note: 'Party members cannot hurt each other', act: () => { g.net.send({ t: 'party', to: r.id }); g.menus.close(); } }]).concat(KINDS.filter((k) => k.kind === 'kiss' || !AT_TABLE.has(r.rig.stance)).map((k) => ({ label: k.label, note: k.note, act: () => { g.net.send({ t: 'greet', to: r.id, kind: k.kind }); g.menus.close(); } }))).concat({ label: 'Offer food', note: 'From your bag, or the plate in your hands', act: () => g.menus.panel(g.treats.menu(r)) }) }; }
  /** Both said yes: walk up to each other. */
  greet(m: Meeting) {
    const g = this.g, p = g.player, r = g.net.remotes.get(m.with); if (!p.alive || p.vehicle || !r) return this.loose(); if (m.sit === 'me' || m.sit === 'both') return; /* already where they need to be */ g.tasks.cancel(); const q: Spot = { ...m, t: 0, ox: r.x, oz: r.z }, mine = p.look?.scale || 1, theirs = r.look.scale;
    if (m.sit === 'them') { const [a, b] = standoff({ s: mine }, { s: theirs, sits: r.rig.seat }), s = g.seats.beside({ x: r.x, z: r.z, h: r.heading }, r.y - r.rig.seat, a + b, p); if (!s) { g.hud.toast(`There is no room to stand next to ${r.name}`); return this.loose(); } Object.assign(q, s); }
    else if (m.mx !== undefined && m.mz !== undefined) { const [a, b] = m.kind === 'hug' ? [HUG, HUG] : standoff({ s: mine }, { s: theirs }), s = Math.sin(m.h), c = Math.cos(m.h); q.x = m.mx - s * a; q.z = m.mz - c * a; q.ox = m.mx + s * b; q.oz = m.mz + c * b; } else { q.ox = m.x + Math.sin(m.h) * 0.4; q.oz = m.z + Math.cos(m.h) * 0.4; }
    this.meeting = q; p.stroll = { x: q.x, z: q.z, h: q.h };
  }
  /** Both are in place and facing each other. Until then the player stands there and waits, however long the other one's device takes. */
  private ready(q: Spot, r: Remote) { const p = this.g.player, turn = (a: number, b: number) => Math.abs(wrapAngle(a - b)) < THERE.turn; return Math.hypot(p.x - q.x, p.z - q.z) < (q.sit ? THERE.chair : THERE.mine) && turn(p.heading, q.h) && (q.sit ? r.rig.stance === 'lounge' : Math.hypot(r.x - q.ox, r.z - q.oz) < THERE.theirs && turn(r.heading, q.h + Math.PI)); }
  private walk(dt: number) {
    const q = this.meeting; if (!q) return; const g = this.g, p = g.player, r = g.net.remotes.get(q.with); q.t += dt; if (!p.stroll || !r) { this.meeting = null; p.stroll = null; return this.loose(); } if (q.t >= q.wait && this.ready(q, r)) return this.met(q); if (q.t < q.wait + PATIENCE) return;
    this.meeting = null; p.stroll = null; g.hud.toast(`${g.net.nameOf(q.with)} did not make it`); this.loose();
  }
  private met(q: Spot) {
    const g = this.g, p = g.player, name = g.net.nameOf(q.with), stays = !!q.sit; this.meeting = null; p.stroll = null; const end = () => { this.holding = false; if (pairOf(this.tie)) this.loose(); p.stroll = { x: q.x - Math.sin(q.h) * 0.38, z: q.z - Math.cos(q.h) * 0.38, h: q.h, brief: true, loose: true }; }; /* a step back, so nobody is left standing nose to nose */
    g.audio.rustle(1); this.hearts = 0.9; this.holding = true; const pin: Pin = { x: q.x, z: q.z, h: q.h, stance: q.kind }; g.tasks.start({ label: stays ? 'Stop kissing' : `${q.kind === 'hug' ? 'Hugging' : 'Kissing'} ${name}`, secs: stays ? undefined : 3.4, view: 1.25, pin, done: end, quit: end }); if (g.tasks.now && g.tasks.now.pin !== pin) { this.holding = false; this.loose(); }
  }
  /** The city says who holds whose hand, or who sits where. */
  tied(m: { tie?: string; led?: string }) {
    const g = this.g, N = g.net; if (m.tie !== undefined && m.tie !== this.tie) { const was = this.tie; if (bondOf(was)?.role === 'held') this.setDown(bondOf(was)!.with); this.tie = m.tie; this.spot = null; this.sides.delete(''); if (was.startsWith('hand:') && !m.tie) g.hud.toast(`${N.nameOf(was.slice(5))} let go`); if (this.hand) { g.tasks.cancel(); g.hud.toast(`You are holding hands with ${N.nameOf(m.tie.slice(5))}`, 'good'); } if (m.tie.startsWith('seat:')) this.seated(m.tie); else if (was.startsWith('seat:')) g.player.alight(); if (m.tie.startsWith('bed:')) g.slumber.tied(was); const old = pairOf(was), now = pairOf(m.tie); if (old && !now) { this.meeting = null; if (this.holding) g.tasks.cancel(); else if (g.player.rig.stance === 'lounge') g.hud.toast(`${N.nameOf(old.with)} let go`); } if (now && g.player.rig.stance === 'lounge') g.hud.toast(`${N.nameOf(now.with)} is kissing you`, 'good'); }
    if (m.led !== undefined && m.led !== this.led) { const was = this.led; this.led = m.led; if (was && !m.led) g.hud.toast(`${N.nameOf(was)} let go`); if (m.led) g.hud.toast(`You are holding hands with ${N.nameOf(m.led)}. Lead the way`, 'good'); }
  }
  /** The city found the player a seat. */
  private seated(tie: string) { const g = this.g, p = g.player, [, of, n] = tie.split(':'), v = g.lifts.carOf(of); if (!v || p.vehicle || p.aboard || p.interior || !p.alive || !seatFor(v.spec.id, Number(n))) return this.loose(); p.climb(v, Number(n)); }
  /** Something to do from a seat: kiss whoever sits right next to the player, or stop. */
  get cosy(): { text: string; act: () => void } | null {
    const g = this.g, p = g.player, N = g.net; if (!N.on || p.rig.stance !== 'lounge') return null; if (pairOf(this.tie)) return { text: 'Stop kissing', act: () => this.loose() }; if (this.tie || this.led) return null; let b: Remote | null = null, bd = 0.95;
    for (const r of N.remotes.values()) { const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < bd && r.inst === N.here && !r.car && !r.tie && r.rig.stance === 'lounge') { b = r; bd = d; } } const r = b; return r && { text: `Kiss ${r.name}`, act: () => N.send({ t: 'greet', to: r.id, kind: 'kiss' }) };
  }
  /** Let go of whatever holds the player to someone else. */
  loose() { if (!this.tie && !this.led) return; const b = bondOf(this.tie); if (b?.role === 'held') this.setDown(b.with); this.tie = this.led = ''; this.spot = null; this.sides.delete(''); this.g.net.send({ t: 'loose' }); }
  /** Nobody is around any more. */
  reset() { this.tie = this.led = ''; this.spot = null; this.meeting = null; this.holding = false; this.sides.clear(); this.rivals.clear(); this.g.player.stroll = null; }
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
    this.couples(dt, l); this.carrying(dt, l);
  }
  private waved = 0;
  private scaleOf(id: string) { const g = this.g; return (id === g.net.me ? g.player.look?.scale : g.net.remotes.get(id)?.look.scale) || 1; }
  /** Where the player is while someone carries them. */
  get carried() { const b = bondOf(this.tie); if (b?.role !== 'held') return null; const L = this.leader(b.with); if (!L) return null; const s = RIDE[b.style]; this.g.player.rig.lift = s.up * this.scaleOf(b.with) / (this.g.player.look?.scale || 1); return { x: L.x + Math.sin(L.heading) * s.ahead, y: L.y, z: L.z + Math.cos(L.heading) * s.ahead, h: L.heading + s.turn }; }
  /** Pose carriers, riders and wavers. Every screen works this out from the ties. */
  private carrying(dt: number, l: Remote[]) {
    const g = this.g, p = g.player, mine = bondOf(this.tie); if (mine && (!p.alive || p.vehicle || p.stance === 'swim' || p.stance === 'down')) this.loose();
    const pose = (rig: Rig, tie: string) => { const b = bondOf(tie); rig.bear = b?.role === 'carry' ? b.style : null; rig.ride = b?.role === 'held' ? b.style : null; rig.waving = b?.role === 'wave'; return b; };
    const me = pose(p.rig, this.tie); if (me?.role === 'wave') { const r = g.net.remotes.get(me.with); if (r && p.speed < 0.2) p.heading = dampAngle(p.heading, Math.atan2(r.x - p.x, r.z - p.z), 10, dt); if ((this.waved += dt) > 2.5) this.loose(); } else this.waved = 0;
    for (const r of l) { const b = pose(r.rig, r.tie); if (b?.role !== 'held') continue; const L = this.leader(b.with); if (!L) continue; const s = RIDE[b.style]; r.x = L.x + Math.sin(L.heading) * s.ahead; r.y = L.y; r.z = L.z + Math.cos(L.heading) * s.ahead; r.heading = L.heading + s.turn; r.rig.speed = 0; r.rig.lift = s.up * this.scaleOf(b.with) / r.look.scale; r.settle(dt); }
  }
  /** Step off to one side, whichever has room. */
  private setDown(id: string) { const g = this.g, p = g.player, L = this.leader(id); if (!L) return; const c = Math.cos(L.heading), s = Math.sin(L.heading), side = g.phys.cast(L.x, L.y + 0.6, L.z, c, 0, -s, 1) >= 0 ? -0.8 : 0.8; p.setDownAt(L.x + c * side, L.y, L.z - s * side); }
  /** Line up everyone who hugs or kisses, from where they both really are. Every screen works this out for itself, so all of them show the same, however late the news comes in. */
  private couples(dt: number, l: Remote[]) {
    const g = this.g, p = g.player, me = g.net.me, all = new Map<string, Held>([[me, { x: p.pos?.x ?? p.x, y: p.pos?.y ?? p.y, z: p.pos?.z ?? p.z, heading: p.heading, rig: p.rig, look: p.look, tie: this.tie }]]); for (const r of l) if (!r.car && r.inst === g.net.here) all.set(r.id, r); const beat = (this.hearts -= dt) < 0; if (beat) this.hearts = 0.95;
    for (const [id, a] of all) {
      const q = pairOf(a.tie), b = q && all.get(q.with), back = b && pairOf(b.tie), ok = (c: Held) => c.rig.stance === q!.kind || (q!.kind === 'kiss' && c.rig.stance === 'lounge'); if (!q || !b || back?.with !== id || back.kind !== q.kind || !ok(a) || !ok(b) || Math.hypot(a.x - b.x, a.z - b.z) > 1.35) { a.rig.meet = null; a.rig.tiptoe = 0; continue; } if (id !== me && (q.with === me || id > q.with)) continue; /* once for both */
      const sits = (c: Held) => c.rig.stance === 'lounge', stand = !sits(a) && !sits(b); if (stand) { const [m, n] = q.kind === 'hug' ? [HUG, HUG] : standoff({ s: a.look.scale }, { s: b.look.scale }); this.face(a, b, m + n); } else if (!sits(b) && b.rig !== p.rig) this.face(a, b, 0); else if (!sits(a) && a.rig !== p.rig) this.face(b, a, 0); if (q.kind === 'hug') continue;
      const up = (a.look.scale - b.look.scale) * 1.58; a.rig.tiptoe = stand ? legsFor(up).toes : 0; b.rig.tiptoe = stand ? legsFor(-up).toes : 0; const hips = (c: Held): Hips => ({ x: c.x, y: c.y + (0.95 + c.rig.y) * c.look.scale, z: c.z, h: c.heading, s: c.look.scale, floor: c.y, seated: sits(c) }), [u, v] = together(hips(a), hips(b)); a.rig.meet = u; b.rig.meet = v;
      if (beat && Math.hypot(a.x - p.x, a.z - p.z) < 25) g.hud.strikes.heart((a.x + b.x) / 2, Math.min(a.y, b.y) + (stand ? 1.8 : 1.45), (a.z + b.z) / 2);
    }
  }
  /** Put `b` right in front of `a`, `d` metres away and facing them, where they are meant to be already. With no distance they only turn. */
  private face(a: Held, b: Held, d: number) { const l = Math.hypot(b.x - a.x, b.z - a.z), k = b.rig.near, h = l > 0.05 ? Math.atan2(b.x - a.x, b.z - a.z) : a.heading; b.heading += wrapAngle(h + Math.PI - b.heading) * k; if (d) { const s = l + (d - l) * k; b.x = a.x + Math.sin(h) * s; b.z = a.z + Math.cos(h) * s; } }
  update(dt: number) { this.walk(dt); this.alone = pairOf(this.tie) && !this.meeting && !this.holding && this.g.player.rig.stance !== 'lounge' ? this.alone + dt : 0; if (this.alone > 0.6) this.loose(); this.told -= dt; for (const [id, t] of this.rivals) if (t - dt <= 0 || !this.g.net.remotes.has(id)) this.rivals.delete(id); else this.rivals.set(id, t - dt); }
}
