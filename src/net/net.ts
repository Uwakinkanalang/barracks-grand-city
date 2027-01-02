import type { Pet } from '../../server/pets.mjs';
import { told as petsTold } from '../game/petcare';
import * as THREE from 'three';
import { carried, served } from '../game/food';
import { clock as cityClock } from '../core/forecast';
import { money, wrapAngle } from '../core/math';
import { account, mergeProfile, newProfile, playerToken, profile, saveGame, settings, type Profile, type Appearance, type HomeState, type WeaponId } from '../core/store';
import { WEAPONS } from '../game/combat';
import { PROPERTIES, hiringOf, pendingWires, receive } from '../game/economy';
import { footing } from '../game/footing';
import type { Game } from '../game/game';
import { SIT, type Wire } from '../game/rail';
import LIFE from '../game/life.json';
import type { Bet, Settled } from '../../server/wagers.mjs';
import { teller, type Answer, type Op } from '../game/teller';
import type { Vehicle } from '../game/vehicle';
import { packAct, unpackAct } from '../render/boarding';
import { hoopOf, hoopWord } from '../render/ballplay';
import { DODGE, MOVES, REEL, type Move } from '../render/moves';
import { REPOSE, Rig, lookFrom, comesAs, star, type Look, type Stance } from '../render/characters';
import { heroLook } from '../render/herolook';
import { VEHICLES } from '../render/vehicles';
import { vault } from '../render/avatars';
import { album } from '../world/pieces';
import { KEPT, spoken, type Said } from './chat';
import { mine, outdated } from './version';

export interface Biz { level: number; hiring: boolean; share: number; staff: number }
export interface Person { id: string; name: string; look: Appearance; homes: Record<string, HomeState>; biz: Record<string, Biz>; on: boolean; /** Keeps out of fights with other players. */ calm?: boolean; /** The hotel they stay in, and the number of their room. */ stay?: { id: string; no: number }; /** The animals they look after. */ pets?: Pet[] }
/** A key card for the hotel room of another player. */
export interface RoomKey { owner: string; id: string; no: number; plus: boolean }
export interface Contract { owner: string; biz: string; worker: string; share: number; jobs: number; earned: number; made: number; ownerName: string; workerName: string }
export interface Ask { id: string; kind: 'visit' | 'job' | 'apply' | 'meet' | 'hug' | 'kiss' | 'hands' | 'wave' | 'princess' | 'piggy' | 'askprincess' | 'askpiggy' | 'cuddle' | 'smooch' | 'bed' | 'treat' | 'room' | 'knock' | 'party'; from: string; name: string; home?: string; biz?: string; /** The food that is offered. */ k?: string; /** The hotel room it is about. */ hotel?: string; no?: number; share?: number; left: number }
/** One private message. */
export interface Text { from: string; text: string; at: number }
/** What the city remembers for this player's phone. */
export interface Book { friends: string[]; asked: string[]; sent: string[]; blocked: string[]; unread: Record<string, number>; last: Record<string, Text> }
/** Progress that could not be sent before the connection was gone. */
const UNSENT = 'barracks-grand-city/unsent';
const blank = (): Book => ({ friends: [], asked: [], sent: [], blocked: [], unread: {}, last: {} });
type CarState = [string, string, number, number, number, number, number, number, number, number, number, number, number?];
type State = [number, number, number, number, number, string, string, number, number, string, number, number, number, (CarState | null)?, (number | null)?, (string | null)?, Wire?];

/** Everything another player can be seen doing. */ export const STANCES = new Set(['move', 'air', 'swim', 'sit', 'ride', 'dead', 'down', 'handsup', 'arrest', 'bench', 'squat', 'work', 'dance', 'lounge', 'recline', 'abed', 'asleep', 'reach', 'cook', 'hug', 'kiss', 'soar', 'swing', 'cling', 'pet']); export const DELAY = 0.16; const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), clock = () => performance.now() / 1000;
/** The hand-to-hand move another player is making, if their pose names one we know. */
const moveOf = (s: string) => (s === 'm:dodge' ? DODGE : s.startsWith('m:') && Object.hasOwn(MOVES, s.slice(2)) ? MOVES[s.slice(2)] : null);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The city players join unless they choose another: the server this page came from. */
export const usual = () => (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.host : 'localhost:5179');
/** "192.168.1.20:5179", a full web address, or nothing at all for the usual city. */
export function address(s: string): string {
  let t = s.trim().replace(/\/+$/, ''); const here = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location : null; if (!t) t = here ? here.origin : 'http://localhost:5179'; if (!/^[a-z]+:\/\//i.test(t)) t = (here?.protocol === 'https:' && !/^(localhost|127\.|\[::1\])/.test(t) ? 'https://' : 'http://') + t; const u = new URL(t); if (!/^(https?|wss?):$/.test(u.protocol)) throw new Error('protocol'); return (/^(https|wss):$/.test(u.protocol) ? 'wss://' : 'ws://') + u.host + '/play';
}

/** Another player in the city, shown slightly in the past so their movement stays smooth between updates. */
export class Remote {
  rig = new Rig(); /** Their own clothes, whatever they turn into. */ clothes: Look; car: Vehicle | null = null; x = 0; y = 0; z = 0; heading = 0; inst = ''; out = { x: 0, z: 0 }; quiet = 0; /** Health from 0 to 100, or -1 while their page does not say. */ hp = -1; /** Who leads them by the hand, or whose car they sit in, as in Company. */ tie = ''; /** Which train they ride in, and where they are in it. */ rail: Wire | null = null; private buf: { t: number; s: State }[] = []; private acts = -1; private move: Move | null = null; private arc = 0; private hot = 0; private act = 0;
  constructor(private g: Game, readonly id: string, public name: string, look: Appearance) { this.clothes = lookFrom(look); this.rig.snap = true; }
  /** What they look like now: as a hero, or as themselves. */
  get look(): Look { const g = this.g, h = g.hero?.of(this.id) || null; if (!h && !g.changes?.busy) return this.clothes; const s = g.changes?.shown(this.id, h) ?? { who: h, pieces: 99 }; return s.who ? heroLook(this.clothes, s.who, s.pieces) : this.clothes; }
  push(s: State) { const t = clock(), last = this.buf.at(-1); this.buf.push({ t: last ? Math.max(t, last.t + 0.001) : t, s }); if (this.buf.length > 24) this.buf.shift(); }
  wear(l: Appearance) { this.clothes = lookFrom(l); this.turned(); }
  /** They changed clothes, or turned into somebody else. */
  turned() { if (this.car) this.g.setCrew(this.car, this.look); }
  update(dt: number) {
    const B = this.buf, g = this.g; if (!B.length) return; const t = clock() - DELAY; while (B.length > 2 && B[1].t <= t) B.shift(); const a = B[0], b = B[1] || a, far = !a.s[13] !== !b.s[13] || Math.hypot(b.s[0] - a.s[0], b.s[2] - a.s[2]) > 25, /* on foot it is where the player is, in a car where the car is: nothing lies in between */ k = b === a || far ? (t >= b.t ? 1 : 0) : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), S = k > 0.5 ? b.s : a.s, over = Math.min(0.3, Math.max(0, t - b.t)); this.quiet = clock() - B.at(-1)!.t;
    this.x = mix(a.s[0], b.s[0], k); this.y = mix(a.s[1], b.s[1], k); this.z = mix(a.s[2], b.s[2], k); this.heading = a.s[3] + wrapAngle(b.s[3] - a.s[3]) * k; this.inst = S[9]; this.hp = S[14] ?? -1; this.tie = S[15] || ''; const W = S[16], wa = a.s[16], wb = b.s[16]; this.rail = W ? (wa && wb && wa[0] === wb[0] && wa[1] === wb[1] && wa[2] === wb[2] ? [W[0], W[1], W[2], mix(wa[3], wb[3], k), mix(wa[4], wb[4], k)] : W) : null; /* the train is where this player's own screen shows it, so they stand still in it */ if (this.rail) { const q = g.rail.seen(this.rail); this.x = q.x; this.y = q.y + (S[5] === 'railsit' ? SIT : 0); this.z = q.z; } this.out = { x: S[11], z: S[12] }; const C = S[13];
    if (C) {
      const spec = VEHICLES.find((v) => v.id === C[0]) || VEHICLES[0]; if (!this.car || this.car.spec !== spec || !g.vehicles.includes(this.car)) { this.dropCar(); const L = this.left; if (L && L.spec === spec && L.color === C[1] && g.vehicles.includes(L) && Math.hypot(L.x - this.x, L.z - this.z) < 9) { this.car = L; this.left = null; L.driver = 'ai'; } else { this.clearLeft(); this.car = g.streets?.hand(this.id, spec, C[1], this.x, this.z) || null; if (!this.car) { this.car = g.spawnVehicle(spec.id, C[1], this.x, this.z, this.heading); this.car.puppet(this.id); } } g.setCrew(this.car, this.look); } const v = this.car, ca = a.s[13] || C, cb = b.s[13] || C, sp = mix(ca[6], cb[6], k); if (v.color !== C[1]) { v.color = C[1]; v.paint.set(C[1]); }
      qa.set(ca[2], ca[3], ca[4], ca[5]).normalize(); qb.set(cb[2], cb[3], cb[4], cb[5]).normalize(); qa.slerp(qb, far ? Math.round(k) : k); this.x += Math.sin(this.heading) * sp * over; this.z += Math.cos(this.heading) * sp * over; v.follow(this.x, this.y, this.z, qa, sp, mix(ca[7], cb[7], k), dt); v.brake = C[9]; v.siren = C[10]; v.damage = C[11]; const ba = unpackAct(ca[12]), bb = unpackAct(cb[12]), now = k > 0.5 ? bb : ba; v.berth = now ? { ...now, t: ba && bb && ba.act === bb.act ? mix(ba.t, bb.t, k) : now.t, off: { x: 0, z: 0, yaw: 0 } } : null; return;
    }
    if (this.car) this.leave(); if (this.left && Math.hypot(this.left.x - this.x, this.left.z - this.z) > 140) this.clearLeft(); const r = this.rig, st = S[5] === 'crouch' || S[5] === 'eat' || S[5] === 'rail' || S[5] === 'hoist' ? 'move' : S[5] === 'dine' || S[5] === 'railsit' ? 'lounge' : S[5]; r.dish = served(S[6]); r.eating = S[5] === 'eat' || S[5] === 'dine'; r.speed = mix(a.s[4], b.s[4], k); r.crouch = S[5] === 'crouch'; const up = S[5] === 'hoist'; r.hoist = up ? Math.min(1, r.hoist + dt * 3) : 0; r.strafe = st === 'face'; r.held = st === 'phone' ? 1 : st === 'selfie' ? 2 : 0; const fm = moveOf(st), ho = hoopOf(st); if (ho !== this.act) { this.act = ho; r.hoop = ho; } r.stance = (fm || ho || up ? (this.x < 1500 && this.y > g.surface(this.x, this.z, this.y + 0.5) + 0.35 ? 'air' : 'move') : STANCES.has(st) ? st : 'move') as Stance; r.guard = (this.hot -= dt) > 0 ? 1 : 0; r.weapon = (S[6] in WEAPONS ? S[6] : 'fists') as WeaponId; r.aim = S[7]; r.aimPitch = S[8]; r.carry = false; if (r.stance === 'bench' || r.stance === 'squat') r.effort = 0.5 - 0.5 * Math.cos(clock() * 3);
    if (this.acts >= 0 && S[10] !== this.acts) { const w = WEAPONS[r.weapon]; if (fm) { r.play(fm); this.move = fm === DODGE ? null : (fm as Move); this.arc = 0; this.hot = 4; } else if (w.mag) { r.recoil = 1; if (this.near(60)) { const s = Math.sin(this.heading), c = Math.cos(this.heading); g.fx.muzzle(this.x + s * 0.75 - c * 0.15, this.y + 1.42, this.z + c * 0.75 + s * 0.15); g.audio.shot(w.id, this.x, this.z); } } else { r.punch = 1; r.punchSide = -r.punchSide; } } this.acts = S[10];
    if (!this.tie.startsWith('hand:') && !this.tie.startsWith('seat:') && !g.lifts?.has(this.id)) this.settle(dt);
  }
  /** Feet on the ground, wherever they ended up. */
  settle(dt: number) {
    const g = this.g, r = this.rig, floor = this.x > 1500 ? 0 : this.rail ? this.y - (r.stance === 'lounge' ? SIT : 0) : g.surface(this.x, this.z, this.y + 0.3); r.seat = this.y - floor; r.steep = 0; if ((this.x > 1500 && this.y > 0.1) || this.rail || REPOSE.has(r.stance)) r.under = [floor - this.y, floor - this.y]; else if (g.speedster?.of(this.id) && r.stance === 'move' && r.seat > 0.7 && r.speed > 8) { r.steep = 1; r.under = [0, 0]; } else if (this.near(30)) footing(r, this.x, this.y, this.z, this.heading, this.y > 6 ? g.footing : g.surface); r.update(dt);
    const m = this.move; if (m) { while (this.arc < m.blows.length && r.ct >= m.blows[this.arc].t - 0.05) { if (this.near(60)) g.slashes.swing(this.x, this.y, this.z, this.heading, m, this.arc); this.arc++; } if (r.clip !== m || this.arc >= m.blows.length) this.move = null; }
  }
  /** Take a blow, before their own game says how it went. */
  flinch(lift: number, stun: number) { const r = this.rig; if (this.car) return; r.hit = 1; if (lift < 2.5 && stun > 0 && r.stance === 'move') r.play(REEL[Math.random() < 0.5 ? 0 : 1], 0.5 / Math.max(0.3, stun)); this.hot = 4; this.move = null; }
  near(m: number) { return this.g.net.here === this.inst && Math.hypot(this.x - this.g.player.x, this.z - this.g.player.z) < m; }
  /** The car this player got out of last. It stays where they left it. */ private left: Vehicle | null = null;
  /** The car they left is one their game still looks after. */
  part(spec: string, color: string, x: number, z: number) { const v = this.left; if (!v || v.spec.id !== spec || v.color !== color || !this.g.vehicles.includes(v) || Math.hypot(v.x - x, v.z - z) > 9) return null; this.left = null; return v; }
  private clearLeft() { const v = this.left; this.left = null; if (v) this.discard(v); }
  /** Nobody can stay in a car that goes away. */
  private discard(v: Vehicle) { const p = this.g.player; if (p.ride === v) p.exit(true); v.remote = ''; this.g.removeVehicle(v); }
  private leave() { this.clearLeft(); const v = this.car!; this.car = null; this.left = v; v.driver = 'none'; v.berth = null; v.speed = v.vx = v.vz = 0; v.head = v.brake = v.siren = 0; this.rig.snap = true; }
  /** Gone from the city, and so is their car. */
  gone() { this.dropCar(); this.clearLeft(); }
  dropCar() { if (this.car) { const v = this.car; this.car = null; this.discard(v); this.rig.snap = true; } }
}

export class Net {
  on = false; me = ''; people = new Map<string, Person>(); remotes = new Map<string, Remote>(); staff: Contract[] = []; asks: Ask[] = []; /** Who is in the player's party, the leader first. */ party: string[] = []; /** Hotel rooms of others the player can go into, and who can come into theirs. */ keys: RoomKey[] = []; mates: string[] = []; status = ''; book = blank(); threads = new Map<string, Text[]>(); /** What has been said to everyone, also before the player joined. */ room: Said[] = []; /** The same, without the people the player has blocked. */ get spoken() { return spoken(this.room, this.book.blocked); }
  private ws: WebSocket | null = null; private url = ''; private sendT = 0; private meT = 0; private told = ''; private tries = 0; private retry = 0; private lastSent = ''; private fresh = false; private held: object | null = null; private keptAt = 0; private capped = 0;
  constructor(private g: Game) { setInterval(() => { if (this.on && document.hidden) this.state(); }, 1500); const away = () => { if (account.keep && this.on && g.mode !== 'title' && g.mode !== 'creator') { g.persist(); saveGame(); this.flush(); } }; addEventListener('pagehide', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); }); }
  /** The room the player is in, named the way every player's game names it. */
  get here() { return this.g.player.inst.replace(/:me$/, ':' + (this.me || 'me')); }
  /** The address of the city, which also says where a transfer belongs. */
  get city() { try { return new URL(this.url).host; } catch { return ''; } }
  nameOf(id: string) { return id === this.me ? 'You' : this.people.get(id)?.name || 'Someone'; }
  get others() { return [...this.people.values()].filter((p) => p.on && p.id !== this.me).sort((a, b) => a.name.localeCompare(b.name)); }
  /** Who employs the player at a business. */
  bosses(biz: string) { return this.on ? this.staff.filter((c) => c.worker === this.me && c.biz === biz) : []; }
  team(biz: string) { return this.on ? this.staff.filter((c) => c.owner === this.me && c.biz === biz) : []; }

  /** Join a city. Resolves with an empty string, or with the reason it did not work. */
  join(name: string, server: string, fresh = false): Promise<string> { this.leave(); this.fresh = fresh; try { this.url = address(server); } catch { return Promise.resolve('That address does not look right.'); } settings.setState({ name, server: server.trim() }); this.tries = 0; return this.open(); }
  private open(): Promise<string> {
    return new Promise((res) => {
      let ws: WebSocket; try { ws = new WebSocket(this.url); } catch { return res('That address does not look right.'); } this.ws = ws; this.status = 'Connecting'; const again = this.tries > 0, slow = setTimeout(() => ws.close(), 7000);
      ws.onopen = () => { const s = profile.getState(); this.told = ''; ws.send(JSON.stringify({ t: 'hello', v: LIFE.protocol, name: settings.getState().name, ...(account.on ? {} : { token: playerToken() }), ...(account.on && !again && !this.fresh ? {} : { look: s.look, homes: s.homes, biz: this.biz(), stay: this.g.hotel?.card ?? null, pets: petsTold() }) })); };
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (this.ws !== ws || !m) return; if (m.t === 'welcome') { clearTimeout(slow); this.on = true; this.tries = 0; this.status = ''; if (m.acct) this.unpack(m, again); star.mine = m.star === true; { const was = profile.getState().look, look = comesAs(was, star.mine, !!m.acct); if (look !== was) { profile.setState({ look }); this.g.player.refreshLook(); } } this.handle(m); res(''); } else if (this.on) this.handle(m); };
      ws.onclose = (e) => { clearTimeout(slow); if (this.ws !== ws) return res('Stopped.'); this.ws = null; const was = this.on; this.clear(); if (!was && !this.tries) { this.status = ''; return res(e.reason || 'No answer. Check the address and that the server is running.'); } res('lost'); if (e.code >= 4000 && e.code < 5000) { this.status = ''; this.tries = 0; this.g.lostCity(e.reason || 'The city closed your connection.'); return; } if (this.tries++ >= 10) { this.status = ''; this.tries = 0; this.g.lostCity('The connection to the city was lost.'); return; } if (this.tries === 1) this.g.hud.toast('Connection lost. Trying to reconnect', 'warn'); this.status = 'Reconnecting'; this.retry = Math.min(12, 1.5 * 2 ** (this.tries - 1)); };
    });
  }
  /** The city handed over the player's progress and money. After a short interruption the game carries on with what it has. */
  private unpack(m: any, again: boolean) {
    const key = `${m.you}@${this.city}`; let save = m.acct.save as Partial<Profile> | null; try { const u = JSON.parse(localStorage.getItem(UNSENT) || 'null'); if (u?.key === key && u.at > (m.acct.at || 0)) { save = u.s; this.held = u.s; } localStorage.removeItem(UNSENT); } catch { /* nothing was left over */ }
    this.me = m.you; this.party = []; account.named = m.acct.named === true; if (!again) profile.setState(save ? mergeProfile(save) : { ...newProfile(), look: profile.getState().look }, true); teller.open(key, m.acct, (op) => this.send({ t: 'op', op }), (o, a) => this.heard(o, a)); account.keep = (p) => this.keep(p); this.told = ' '; if (again) saveGame();
  }
  /** Progress goes to the city, at most every two seconds. Money and property are left out: the city already knows. */
  private keep(p: Profile) { const { cash: _c, bank: _b, properties: _p, paid: _d, wires: _w, ...s } = p; this.held = s; if (!this.on) { try { localStorage.setItem(UNSENT, JSON.stringify({ key: `${this.me}@${this.city}`, at: Date.now() + cityClock.skew, s })); } catch { /* storage blocked */ } } else if (clock() - this.keptAt > 2) this.flush(); }
  private flush() { if (!this.held || !this.on) return; this.send({ t: 'save', s: this.held }); this.held = null; this.keptAt = clock(); }
  private heard(o: Op, a: Answer) {
    const g = this.g; if (o.k === 'wire') return g.phone.settled(a); if (!a.ok) { g.hud.toast(a.why, 'warn'); g.audio.ui('bad'); return; }
    if (o.k === 'earn' && a.n < o.n && clock() - this.capped > 300) { this.capped = clock(); g.hud.toast('You have earned about as much as this city pays in an hour. It pays again soon.', 'warn'); }
  }
  /** Money another player's game earned or sent. The city has already added it. */
  private credited(m: any) {
    const g = this.g, H = g.hud, n = money(m.amount), biz = PROPERTIES.find((p) => p.id === m.biz)?.name || 'your business'; g.audio.ui('buy');
    if (m.kind === 'gift') { H.toast(`${m.why} sent you ${n}`, 'cash'); g.phone.received(`${n} from ${m.why}`, 'You have it now.'); } else if (m.kind === 'wage') { profile.setState((s) => ({ stats: { ...s.stats, wages: s.stats.wages + m.amount } })); H.toast(`${m.why} paid you ${n}`, 'cash'); g.jobs.paid(m.amount); } else if (m.kind === 'prize') H.toast(`${m.why === 'Bulkan' ? 'Reward for beating Bulkan' : 'Money of the Kapre'}: ${n}`, 'cash'); else H.toast(m.n > 1 ? `Your staff finished ${m.n} jobs at ${biz} and brought you ${n}` : `${m.why} earned you ${n} at ${biz}`, 'cash');
  }
  leave() { this.g.admin?.reset(); this.g.speedster?.reset(); this.g.hero?.reset(); this.flush(); const ws = this.ws; this.ws = null; this.tries = 0; this.retry = 0; this.status = ''; ws?.close(); this.clear(); teller.close(); account.keep = null; }
  private clear() { this.on = false; for (const r of this.remotes.values()) r.gone(); this.remotes.clear(); this.people.clear(); this.staff = []; this.asks = []; this.keys = []; this.mates = []; this.book = blank(); this.threads.clear(); this.lastSent = ''; this.g.company?.reset(); this.g.hosts?.reset(); this.g.streets?.reset(); }
  /** The version of the game that is out now, when this page was opened before it. */ newer = '';
  /** The city says which version it hands out. That only counts for a page that came from the same place. */
  private version(id: unknown) { if (typeof location === 'undefined' || this.newer || !outdated(mine, id) || new URL(this.url).host !== location.host) return; this.newer = id as string; this.g.hud.renew(); }
  /** When the player last heard that pay has to wait. */
  private waits = -999;
  private bets = new Map<string, (a: Settled | null) => void>();
  /** Ask the city to settle a bet. Nothing comes back when it stays silent, and then the same bet can be asked for again. */
  wager(q: Bet, ms = 9000): Promise<Settled | null> { return new Promise((r) => { const done = (a: Settled | null) => { clearTimeout(t); this.bets.delete(q.id); r(a); }, t = setTimeout(() => done(null), ms); this.bets.set(q.id, done); this.send({ t: 'wager', q }); }); }
  send(m: object) { if (this.on && this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private biz() { const s = profile.getState(), o: Record<string, object> = {}; for (const p of PROPERTIES) { const q = s.properties[p.id]; if (q) { const h = hiringOf(p.id); o[p.id] = { level: q.level, hiring: h.on, share: h.share }; } } return o; }
  private who(p: Person) { this.people.set(p.id, p); if (p.id === this.me) { if (account.in) account.name = p.name; return; } const r = this.remotes.get(p.id); if (!p.on) { r?.gone(); this.remotes.delete(p.id); } else if (r) { r.name = p.name; r.wear(p.look); } }
  private saw(id: string, s: State) { const p = this.people.get(id); if (!p || id === this.me) return; let r = this.remotes.get(id); if (!r) this.remotes.set(id, (r = new Remote(this.g, id, p.name, p.look))); r.push(s); }
  private handle(m: any) {
    const g = this.g, H = g.hud; switch (m.t) {
      case 'welcome': album.from(this.url); vault.from(this.url); this.me = m.you; this.party = []; this.room = m.room || []; for (const p of m.people) this.who(p); for (const [id, s] of m.states) this.saw(id, s); g.streets.slots(m.slots || []); g.tv.again(); g.syncClock(m.hour, true); this.tell(m.now); this.version(m.build); g.admin.welcome(m.rank || ''); g.speedster.welcome(m.flash); g.hero.welcome(m.cast); g.admin.sets(m.world); if (settings.getState().calm) this.send({ t: 'calm', on: true }); if (!teller.live) for (const w of pendingWires(this.city)) this.send({ t: 'wire', id: w.id, to: w.to, amount: w.amount }); break;
      case 'person': { const old = this.people.get(m.p.id); this.who(m.p); g.life.repaint(m.p.id); if (m.p.id !== this.me && !!old?.on !== m.p.on) H.toast(m.p.on ? `${m.p.name} joined the city` : `${m.p.name} left the city`); break; }
      case 'party': this.party = m.members; break; case 'hit': g.company.hear(m); break; case 'greet': g.company.greet(m); break; case 'tie': g.company.tied(m); break; case 'bed': g.slumber.refused(); break; case 'treat': g.treats.heard(m); break; case 'passed': g.treats.passed(m); break; case 'pantry': g.hosts.asked(m); break; case 'served': g.hosts.served(m); break;
      case 's': for (const [id, s] of m.s) this.saw(id, s); break;
      case 'taken': if (m.home) g.flats.taken(m.home); else g.streets.hear(m); break;
      case 'w': case 'blow': case 'din': case 'anew': case 'slot': g.streets.hear(m); break;
      case 'hoop': g.hoops.hear(m); break;
      case 'clock': g.syncClock(m.hour, !!m.set); this.tell(m.now); this.version(m.build); break;
      case 'order': g.admin.order(m); break; case 'flash': g.speedster.heard(m); break; case 'hero': g.hero.heard(m); break; case 'cast': g.hero.cast(m); break; case 'heroes': g.admin.heroes(m); break; case 'library': g.admin.answered(m); break; case 'used': g.hero.used(m); break; case 'beam': g.feats.beamed(m); break; case 'charge': g.feats.charged(m); break; case 'iced': g.feats.iced(m); break; case 'lifted': g.feats.lifted(m); break; case 'tossed': g.feats.tossed(m); break; case 'flashes': g.admin.flashes(m); break; case 'world': g.admin.sets(m); break; case 'giant': g.giant.news(m); break; case 'bulkan': g.bulkan.news(m); break; case 'shout': H.shout(m.text); g.audio.ui('star'); break;
      case 'rank': if (g.admin.ranked(m.rank)) { H.toast(`${m.by || 'Whoever runs the city'} made you an admin. Type / in the chat, or open Admin in the menu`, 'good'); g.audio.ui('star'); } else if (!m.rank) H.toast('You are no longer an admin', 'warn'); break;
      case 'chat': this.room = [...this.room.slice(1 - KEPT), { from: m.from, name: m.name, text: m.text, at: m.at || Date.now() + cityClock.skew }]; H.social.line(m.name, m.text, m.from === this.me); g.phone.ui.draw(); break;
      case 'book': this.book = { ...blank(), ...m }; g.phone.ui.draw(); break;
      case 'thread': this.threads.set(m.with, m.list); g.phone.ui.draw(); break;
      case 'dm': { const l = this.threads.get(m.with), B = this.book; if (l) l.push(m.m); B.last[m.with] = m.m; if (m.m.from !== this.me) B.unread[m.with] = (B.unread[m.with] || 0) + 1; g.phone.texted(m.with, m.m); break; }
      case 'buzz': g.phone.buzz({ app: 'contacts', arg: m.from, title: m.name, text: 'Wants to be your friend' }); break;
      case 'meet': g.phone.meet(m.with); break; case 'wired': g.phone.settled(m); break;
      case 'note': H.toast(m.text, m.kind); if (m.kind === 'good') g.audio.ui('check'); break;
      case 'staff': this.staff = m.list; break;
      case 'ask': this.asks.push({ ...m, left: 45 }); g.audio.ui('star'); break;
      case 'unask': this.asks = this.asks.filter((a) => a.id !== m.id); break;
      case 'visit': { const o = this.people.get(m.owner); if (o?.homes[m.home]) g.life.enterHome(m.home, m.owner, { ...o.homes[m.home], plan: m.plan }); break; }
      case 'photo': g.decor.post.heard(m); break; case 'plan': g.life.moved(m.home, m.owner, m.plan); break;
      case 'out': if (g.life.guest) { g.leaveRoom(); H.toast(m.text, 'warn'); } break;
      case 'tv': g.tv.heard(m); break; case 'keys': g.hotel.heard(m); break;
      case 'wager': this.bets.get(m.a?.id)?.(m.a); break;
      case 'money': { const had = teller.held; teller.settle(m); if (teller.held > 0 && !had && clock() - this.waits > 300) { this.waits = clock(); H.toast('You earned all the Bcash an hour allows. The rest is paid later, and shops already take it.', 'warn'); } } g.menus.redraw?.(); g.phone.ui.draw(); break;
      case 'pay': if (m.kept) { this.credited(m); this.send({ t: 'got', id: m.id }); break; } if (m.kind === 'prize') { if (receive(m.id, m.amount, true, m.why === 'Bulkan' ? m.why : 'The Kapre')) { H.toast(`${m.why === 'Bulkan' ? 'Reward for beating Bulkan' : 'Money of the Kapre'}: ${money(m.amount)}`, 'cash'); g.audio.ui('buy'); saveGame(); } this.send({ t: 'got', id: m.id }); break; } if (m.kind === 'gift') { if (receive(m.id, m.amount, true, 'From ' + m.why)) { H.toast(`${m.why} sent you ${money(m.amount)}`, 'cash'); g.phone.received(`${money(m.amount)} from ${m.why}`, 'You have it now.'); g.audio.ui('buy'); saveGame(); } this.send({ t: 'got', id: m.id }); break; } else { const biz = PROPERTIES.find((p) => p.id === m.biz)?.name || 'your business'; if (receive(m.id, m.amount, m.kind === 'staff', biz)) { if (m.kind === 'wage') { profile.setState((s) => ({ stats: { ...s.stats, wages: s.stats.wages + m.amount } })); H.toast(`${m.why} paid you ${money(m.amount)}`, 'cash'); g.jobs.paid(m.amount); } else H.toast(m.n > 1 ? `Your staff finished ${m.n} jobs at ${biz}: ${money(m.amount)} banked` : `${m.why} earned you ${money(m.amount)} at ${biz}`, 'cash'); g.audio.ui('buy'); saveGame(); } this.send({ t: 'got', id: m.id }); break; }
    }
  }
  /** Weather and message times follow the city's clock, whatever this computer's says. */
  private tell(now: unknown) { if (typeof now === 'number' && Number.isFinite(now)) cityClock.skew = now - Date.now(); }
  answer(a: Ask, yes: boolean) { this.asks = this.asks.filter((q) => q !== a); this.send({ t: 'answer', id: a.id, yes }); this.g.audio.ui(yes ? 'ok' : 'back'); }
  private state() {
    const g = this.g, p = g.player, F = g.fight, v = p.guest ? null : p.vehicle || p.aboard, r = p.rig, n = (x: number, d = 100) => Math.round(x * d) / d, out = p.interior ? this.g.returnTo : p, s: State = [n(p.x), n(v ? v.pos.y : p.pos.y, 1000), n(p.z), n(p.heading, 1000), n(v ? Math.abs(v.speed) : r.speed), g.rail.ride ? (g.rail.ride.seat >= 0 ? 'railsit' : 'rail') : F.move ? 'm:' + F.move.id : F.dodging ? 'm:dodge' : r.hoop && (r.stance === 'move' || r.stance === 'air') ? hoopWord(r.hoop) : r.eating && r.dish && (r.stance === 'move' || r.stance === 'lounge') ? (r.stance === 'move' ? 'eat' : 'dine') : r.hoist > 0.5 && (r.stance === 'move' || r.stance === 'air') ? 'hoist' : r.stance === 'move' && r.held ? (r.held === 2 ? 'selfie' : 'phone') : r.stance === 'move' && r.crouch ? 'crouch' : r.stance === 'move' && r.strafe && r.aim < 0.5 ? 'face' : r.stance, r.dish ? carried(r.dish) : r.weapon, r.aim > 0.5 ? 1 : 0, n(r.aimPitch), this.here, p.acts & 255, n(out.x), n(out.z)];
    if (v) { const q = v.quat; s[0] = n(v.pos.x); s[2] = n(v.pos.z); s.push([v.spec.id, v.color, n(q.x, 1e4), n(q.y, 1e4), n(q.z, 1e4), n(q.w, 1e4), n(v.speed), n(v.wheel), v.head ? 1 : 0, v.brake ? 1 : 0, v.siren ? 1 : 0, n(v.damage), packAct(v.berth)]); } else s.push(null); s.push(Math.ceil(p.hp)); const w = g.rail.wire; if (w && !v) s.push(null, w); const j = JSON.stringify(s); if (j === this.lastSent && this.idle++ < 18) return; this.idle = 0; this.lastSent = j; this.send({ t: 'state', s });
  }
  private idle = 0;
  update(dt: number) {
    if (!this.on) { if (this.retry > 0 && (this.retry -= dt) <= 0) void this.open(); return; }
    teller.update(dt); if (this.held && clock() - this.keptAt > 2) this.flush(); if ((this.sendT -= dt) < 0) { this.sendT = 0.08; this.state(); } if ((this.meT -= dt) < 0) { this.meT = 0.5; const s = profile.getState(), m = { look: s.look, homes: s.homes, biz: this.biz(), stay: this.g.hotel?.card ?? null, pets: petsTold() }, j = JSON.stringify(m); if (this.told && j !== this.told) this.send({ t: 'me', ...m }); this.told = j; }
    for (const a of [...this.asks]) if ((a.left -= dt) < 0) this.asks.splice(this.asks.indexOf(a), 1); for (const r of this.remotes.values()) r.update(dt); this.g.streets.update(dt);
  }
  /** Everyone on foot in the same place as the player. */
  draw(seen: (x: number, z: number, r: number, m: number) => boolean) { if (!this.on) return; const here = this.here; for (const r of this.remotes.values()) if (!r.car && r.inst === here && !r.tie.startsWith('seat:') && !this.g.lifts.has(r.id) && seen(r.x, r.z, 2, 150)) this.g.chars.add({ x: r.x, y: r.y, z: r.z, heading: r.heading, rig: r.rig, look: r.look }); }
}
