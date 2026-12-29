import * as THREE from 'three';
import { clamp01, wrapAngle } from '../core/math';
import { WEAPONS } from '../game/combat';
import { ChaseBrain, RaceBrain, TrafficBrain } from '../game/drivers';
import { footing } from '../game/footing';
import type { Game } from '../game/game';
import type { Craft } from '../game/police';
import { Npc, type NpcKind, type NpcState } from '../game/npc';
import type { Vehicle } from '../game/vehicle';
import { REPOSE, mint, type Stance } from '../render/characters';
import type { WeaponId } from '../core/store';

/** One line about a car or a person. What the numbers mean is written down in server/streets.mjs. */
type Line = any[];
const CAR = 12, MAN = 13, LAG = 0.24, SHOWN = 300, clock = () => performance.now() / 1000, n1 = (v: number) => Math.round(v * 10) / 10, n2 = (v: number) => Math.round(v * 100) / 100, n3 = (v: number) => Math.round(v * 1000) / 1000, mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** What is wrong or switched on with a car, packed into one number. */
const F = { head: 1, brake: 2, siren: 4, dead: 8, sunk: 16, fallen: 32, driven: 128 };
const KINDS = new Set(['ped', 'cop', 'swat', 'gang', 'boss', 'thief', 'actor']), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

/** A car or a person that another player's game looks after. It is shown a moment late, so that it moves smoothly between two messages. */
export class Ghost {
  car: Vehicle | null = null; man: Npc | null = null; host = ''; /** Part of a chase, a mission or somebody's garage, so not to be taken over. */ keep = false; what: Line = []; private path: { t: number; e: Line }[] = []; shots = -1; hp = -1; /** Until when it waits for a player who may be getting into it. */ until = 0;
  /** When it was first heard of. */ readonly born = clock();
  constructor(readonly tag: string) {}
  get human() { return this.tag[0] === 'p'; }
  get free() { return !this.keep; }
  push(e: Line) { this.until = 0; const n = this.human ? MAN : CAR; if (e.length > n) { this.what = e.slice(n); this.keep = !!e[15]; if (e[16]) this.host = e[16]; } const t = clock(), last = this.path.at(-1); this.path.push({ t: last ? Math.max(t, last.t + 0.001) : t, e }); if (this.path.length > 20) this.path.shift(); }
  /** The two lines around this moment, and how far between them it is. */
  at() { const P = this.path, t = clock() - LAG; if (!P.length) return null; while (P.length > 2 && P[1].t <= t) P.shift(); const a = P[0], b = P[1] || a, gap = b.t - a.t, from = gap > 0.6 ? b.t - 0.3 : a.t, /* it stood still and only now moves again */ k = b === a ? 1 : clamp01((t - from) / Math.max(1e-3, b.t - from)), far = Math.hypot(b.e[1] - a.e[1], b.e[3] - a.e[3]) > 25; return { a: a.e, b: b.e, k: far ? Math.round(k) : k, S: k > 0.5 ? b.e : a.e, over: Math.min(0.3, Math.max(0, t - b.t)) }; }
}

/** The cars and people of the city, shared between the games of everyone who is near. Each is moved by one game, and the others show that same one. */
export class Streets {
  readonly ghosts = new Map<string, Ghost>(); /** Helicopters that follow other players. */ readonly helis = new Map<string, { path: { t: number; h: number[] }[]; mesh: Craft | null }>();
  private base = Math.random().toString(36).slice(2, 6).padEnd(4, 'x'); private count = 0; private told = new Map<string, string>(); private wounds = new Map<string, number[]>(); private t = 0; private turn = 0; private beat = 0; private quiet = 0; private flew = false; private shoves = new Map<string, number>();
  constructor(private g: Game) { if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.hidden && this.told.size) this.send({ t: 'drop', l: [...this.told.keys()] }); }); }
  private send(m: object) { this.g.net.send(m); }
  private name(o: { tag: string }, kind: 'c' | 'p') { return (o.tag ||= kind + this.base + (++this.count).toString(36)); }
  /** Where the player is, or the door they went in by. */
  private get spot() { const p = this.g.player; return p.interior ? this.g.returnTo : p; }
  /** Other players out in the city. */
  private others() { const l: { x: number; z: number }[] = []; for (const r of this.g.net.remotes.values()) if (!r.inst && r.x < 1500) l.push(r); return l; }
  /** Is another player this close? Used to keep things from appearing in front of them. */
  watched(x: number, z: number, r: number) { if (!this.g.net.on) return false; for (const o of this.others()) if (Math.hypot(o.x - x, o.z - z) < r) return true; return false; }

  // ------------------------------------------------------------ telling the others
  private bound(v: Vehicle) { return v.persistent || v.locked || v === this.g.lastOwned || v.brain instanceof ChaseBrain || v.brain instanceof RaceBrain || this.g.police.units.some((u) => u.v === v); }
  private car(v: Vehicle, full: boolean): Line {
    const q = v.quat, on = v.driver !== 'none', e: Line = [this.name(v, 'c'), n2(v.x), n2(v.y), n2(v.z), n3(q.x), n3(q.y), n3(q.z), n3(q.w), n1(v.speed), n2(v.wheel), (v.head ? F.head : 0) | (v.brake ? F.brake : 0) | (v.siren ? F.siren : 0) | (v.dead ? F.dead : 0) | (v.sunk ? F.sunk : 0) | (v.fallen ? F.fallen : 0) | (on ? F.driven : 0), Math.ceil(v.health * 100)];
    if (full) e.push(v.spec.id, v.color, on ? this.g.crew(v).code || '' : '', this.bound(v) ? 1 : 0); return e;
  }
  private man(n: Npc, full: boolean): Line {
    const r = n.rig, e: Line = [this.name(n, 'p'), n2(n.x), n2(n.y), n2(n.z), n2(n.heading), n1(r.speed), n.state, r.stance, r.weapon, r.aim > 0.5 ? 1 : 0, n2(r.aimPitch), n.shots & 255, Math.max(0, Math.ceil(n.hp))];
    if (full) e.push(n.kind, n.look.code || `${n.kind}:${n.id}`, !n.loose && (n.persistent || n.kind !== 'ped') ? 1 : 0); return e;
  }
  private shown: { v: Vehicle; until: number } | null = null;
  /** Have the city know a car at once, whether or not anybody is around to see it. Gives back its name. */
  announce(v: Vehicle) { if (!v.remote) { const l = this.car(v, true); this.shown = { v, until: clock() + 1 }; this.told.set(l[0], (this.bound(v) ? '1' : '0') + (v.driver === 'none' ? '' : 'd') + JSON.stringify(l.slice(0, 12))); this.send({ t: 'w', e: [l] }); } return v.tag; }
  /** Everything this game looks after that somebody else can see. */
  private tell() {
    const g = this.g, me = this.spot, eyes = this.others().filter((o) => Math.hypot(o.x - me.x, o.z - me.z) < 580), e: Line[] = [], x: string[] = [], near = (q: { x: number; z: number }) => q.x < 1500 && Math.hypot(q.x - me.x, q.z - me.z) < 325 && eyes.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < SHOWN), people = ++this.turn % 2 === 0, still = new Set<string>(), held = g.feats?.load || (this.shown && clock() < this.shown.until ? this.shown.v : null);
    const add = (o: Vehicle | Npc, line: (full: boolean) => Line) => { const had = o.tag ? this.told.get(o.tag) : undefined, l = line(false), j = JSON.stringify(l), keep = l[0][0] === 'c' ? (this.bound(o as Vehicle) ? '1' : '0') + ((o as Vehicle).driver === 'none' ? '' : 'd') : (o as Npc).persistent ? '1' : '0', s = keep + j; still.add(l[0]); if (had === s) return; e.push(had && had.slice(0, had.indexOf('[')) === keep ? l : line(true)); this.told.set(l[0], s); };
    if (eyes.length) {
      const p = g.player, mine = p.guest ? null : p.vehicle || p.aboard; for (const v of g.vehicles) if (!v.remote && v !== mine && (v === held || !g.traffic.still(v)) && near(v)) add(v, (full) => this.car(v, full));
      if (people) { for (const n of g.npcs) if (!n.ghost && !n.gone && !n.name && KINDS.has(n.kind) && near(n)) add(n, (full) => this.man(n, full)); } else for (const k of this.told.keys()) if (k[0] === 'p') still.add(k);
    }
    if (held?.tag && !held.remote && this.told.has(held.tag)) still.add(held.tag); for (const k of this.told.keys()) if (!still.has(k)) { x.push(k); this.told.delete(k); }
    const b = [...this.wounds].map(([k, w]) => [k, ...w.map(n1)]); this.wounds.clear(); const h = g.police.heli, fly = !!h && eyes.length > 0, up = fly && this.turn % 2 === 0 ? { h: [n1(h!.x), n1(h!.y), n1(h!.z), n2(h!.h), n1(h!.tx), n1(h!.ty), n1(h!.tz)] } : !fly && this.flew ? { h: 0 } : null; this.flew = fly;
    if (e.length || x.length || b.length || up || this.beat <= 0) { this.beat = 1; this.send({ t: 'w', ...(e.length ? { e } : {}), ...(x.length ? { x } : {}), ...(b.length ? { b } : {}), ...up }); }
  }
  /** Nobody is near any more to look after this. Somebody else may be: they get a moment to take it over. True while it should stay. */
  pass(o: Vehicle | Npc) {
    if (!this.g.net.on || !o.tag || !this.watched(o.x, o.z, o.tag[0] === 'c' ? 220 : 105)) { o.parting = 0; return false; }
    if (!o.parting) { o.parting = clock(); this.send({ t: 'drop', l: [o.tag] }); } return clock() - o.parting < 4;
  }
  /** Shots and bangs frighten people in everyone's game. */
  din(x: number, z: number, r: number) { if (!this.g.net.on || clock() - this.quiet < 0.5 || !this.ghosts.size) return; this.quiet = clock(); this.send({ t: 'din', x: n1(x), z: n1(z), r }); }
  /** Something hit a car or a person that has to stay with the other player. */
  wound(tag: string, n: number, vx: number, vz: number, vy = 0) { const w = this.wounds.get(tag), up = vy ? [vy] : []; this.wounds.set(tag, w ? [w[0] + n, vx, vz, ...up] : [n, vx, vz, ...up]); }
  /** The player damages a car. Afterwards it is theirs to look after, unless it has to stay where it is. */
  strike(v: Vehicle, n: number, vx = 0, vz = 0, vy = 0) { if (v.ghost && !this.claim(v)) this.wound(v.tag, n, vx, vz, vy); }

  // ------------------------------------------------------------ taking over
  /** From now on this game looks after it. The city has the last word: if somebody else was first, it goes to them. */
  claim(o: Vehicle | Npc) { const q = o.ghost; if (!q) return !(o as Vehicle).remote; if (q.keep) return false; this.own(q); this.send({ t: 'take', id: q.tag }); return true; }
  private mine(tag: string) { const g = this.g; return this.told.has(tag) || g.vehicles.some((v) => v.tag === tag && !v.remote) || g.npcs.some((n) => n.tag === tag && !n.ghost); }
  private own(q: Ghost) { this.ghosts.delete(q.tag); this.told.set(q.tag, ''); const v = q.car, n = q.man; if (v) { v.wake(); v.parting = 0; if (v.driver === 'ai' && !v.dead) v.brain = TrafficBrain.join(this.g.drive, v); } if (n) { n.persistent = false; n.loose = n.kind !== 'ped'; n.parting = 0; n.wake(this.g); } }
  /** Somebody else looks after it from now on. */
  private yield_(tag: string, by: string) {
    const g = this.g, v = tag[0] === 'c' ? g.vehicles.find((c) => c.tag === tag && !c.remote) : null, n = tag[0] === 'p' ? g.npcs.find((c) => c.tag === tag && !c.ghost) : null; this.told.delete(tag); if (!v && !n) return; const q = new Ghost(tag);
    if (v) { if (g.player.ride === v) g.player.exit(true); g.traffic.lose(v); q.push([...this.car(v, true), by]); q.car = v; v.puppet(by); v.locked = false; v.ghost = q; } else if (n) { q.push([...this.man(n, true), by]); q.man = n; n.ghost = q; n.persistent = true; } q.host = by; q.keep = false; this.ghosts.set(tag, q);
  }
  /** Another player gets into a car their game was looking after: it goes on as the car they drive. */
  hand(host: string, spec: Vehicle['spec'], color: string, x: number, z: number): Vehicle | null { for (const q of this.ghosts.values()) { const v = q.car; if (!v || q.host !== host || v.spec !== spec || v.color !== color || Math.hypot(v.x - x, v.z - z) > 9) continue; this.ghosts.delete(q.tag); v.ghost = null; v.driver = 'ai'; v.locked = v.persistent = true; return v; } return null; }

  // ------------------------------------------------------------ hearing from the others
  hear(m: any) {
    const g = this.g; switch (m.t) {
      case 'w':
        for (const e of m.n || []) { if (this.mine(e[0])) continue; let q = this.ghosts.get(e[0]); if (!q) this.ghosts.set(e[0], (q = new Ghost(e[0]))); q.push(e); } for (const e of m.m || []) this.ghosts.get(e[0])?.push(e); for (const k of m.x || []) { const q = this.ghosts.get(k), v = q?.car, r = q && g.net.remotes.get(q.host); if (q && v && r && !v.dead && Math.hypot(r.x - v.x, r.z - v.z) < 9) q.until = clock() + 0.8; else this.drop(k); }
        for (const [id, ...h] of m.h || []) { const q = this.helis.get(id); if (!h.length) { if (q?.mesh) g.police.ground(q.mesh); this.helis.delete(id); } else if (q) { q.path.push({ t: clock(), h }); if (q.path.length > 12) q.path.shift(); } else this.helis.set(id, { path: [{ t: clock(), h }], mesh: null }); } break;
      case 'taken': { const q = this.ghosts.get(m.id); if (q && m.by === g.net.me) this.own(q); else if (q) q.host = m.by; else if (m.by !== g.net.me) this.yield_(m.id, m.by); else if (!this.mine(m.id)) this.send({ t: 'w', x: [m.id] }); break; }
      case 'blow': {
        const v = m.id[0] === '@' ? (g.player.vehicle && !g.player.vehicle.remote ? g.player.vehicle : null) : m.id[0] === 'c' ? g.vehicles.find((c) => c.tag === m.id && !c.remote) : null, n = m.id[0] === 'p' ? g.npcs.find((c) => c.tag === m.id && !c.ghost) : null, s = Math.hypot(m.vx, m.vz);
        if (v) { v.hurt(m.n); if (s > 0.5) v.body.applyImpulse({ x: m.vx * v.spec.mass, y: (m.vy || 0) * v.spec.mass, z: m.vz * v.spec.mass }, true); if (v.brain instanceof TrafficBrain) v.brain.panic = 9; } if (n) { if (s > 3) n.fling(g, m.n, m.vx, m.vy || 2 + s * 0.2, m.vz, null); else n.hurt(g, m.n, null, s ? m.vx / s : 0, s ? m.vz / s : 0); } break;
      }
      case 'din': g.alarm(m.x, m.z, m.r, 'other'); break;
      case 'anew': this.told.clear(); break;
      case 'slot': g.traffic.emptied(m.i, m.by === g.net.me, m.left); break;
    }
  }
  /** It is no longer there. */
  private drop(tag: string) { const q = this.ghosts.get(tag), g = this.g; if (!q) return; this.ghosts.delete(tag); if (q.car) { const v = q.car; if (g.player.ride === v) g.player.exit(true); v.ghost = null; v.remote = ''; g.removeVehicle(v); } if (q.man) q.man.gone = true; }
  reset() { for (const k of [...this.ghosts.keys()]) this.drop(k); this.ghosts.clear(); this.told.clear(); this.wounds.clear(); for (const q of this.helis.values()) if (q.mesh) this.g.police.ground(q.mesh); this.helis.clear(); }
  slots(l: [number, number][]) { for (const [i, left] of l) this.g.traffic.emptied(i, false, left); }

  // ------------------------------------------------------------ showing them
  update(dt: number) {
    const g = this.g; if (!g.net.on) return; for (const q of [...this.ghosts.values()]) if (q.until && clock() > q.until) this.drop(q.tag); else if (q.human) this.person(q, dt); else this.vehicle(q, dt); this.bump(); this.fly(dt);
    this.beat -= dt; if ((this.t -= dt) < 0) { this.t = 0.12; if (g.mode !== 'title' && g.mode !== 'creator') this.tell(); }
  }
  private vehicle(q: Ghost, dt: number) {
    const g = this.g, T = q.at(); if (!T || q.what.length < 4) return; const { a, b, k, S, over } = T, x = mix(a[1], b[1], k), z = mix(a[3], b[3], k), sp = mix(a[8], b[8], k), f = S[10]; let v = q.car, fresh = false;
    if (!v || !g.vehicles.includes(v)) { const r = g.net.remotes.get(q.host), c = r?.car; if (c && c.spec.id === q.what[0] && c.color === q.what[1] && Math.hypot(c.x - x, c.z - z) < 9 && clock() - q.born < 1.2) return; /* they are only just getting out of it */ fresh = true; v = r?.part(q.what[0], q.what[1], x, z) || null; if (!v) { v = g.spawnVehicle(q.what[0], q.what[1], x, z, 0); v.puppet(q.host); } v.locked = false; v.persistent = true; v.ghost = q; v.tag = q.tag; q.car = v; if (q.what[2]) g.setCrew(v, mint(q.what[2])); }
    v.remote = q.host || '?'; v.driver = f & F.driven ? 'ai' : 'none'; qa.set(a[4], a[5], a[6], a[7]).normalize(); qb.set(b[4], b[5], b[6], b[7]).normalize(); qa.slerp(qb, k); const h = Math.atan2(2 * (qa.x * qa.z + qa.w * qa.y), 1 - 2 * (qa.x * qa.x + qa.y * qa.y));
    v.follow(x + Math.sin(h) * sp * over, mix(a[2], b[2], k), z + Math.cos(h) * sp * over, qa, sp, mix(a[9], b[9], k), dt); v.head = f & F.head ? 1 : 0; v.brake = f & F.brake ? 1 : 0; v.siren = f & F.siren ? 1 : 0; v.sunk = !!(f & F.sunk); v.fallen = !!(f & F.fallen); v.hp = (S[11] / 100) * v.maxHp; v.damage = 1 - S[11] / 100;
    if (f & F.dead && !v.dead) { v.dead = true; v.fire = fresh ? -9 : 0; if (fresh) v.burnt = 1; else g.combat.explode(v.x, v.y + 0.5, v.z, 'other', v); }
  }
  private person(q: Ghost, dt: number) {
    const g = this.g, T = q.at(); if (!T || q.what.length < 3) return; const { a, b, k, S } = T, x = mix(a[1], b[1], k), y = mix(a[2], b[2], k), z = mix(a[3], b[3], k); let n = q.man;
    if (!n) { n = new Npc(q.what[0] as NpcKind, x, z, mint(q.what[1] || 'ped:1'), y); n.ghost = q; n.tag = q.tag; n.persistent = true; q.man = n; g.npcs.push(n); } n.x = x; n.y = y; n.z = z; n.heading = a[4] + wrapAngle(b[4] - a[4]) * k; n.state = S[6] as NpcState; n.weapon = (S[8] in WEAPONS ? S[8] : 'fists') as WeaponId;
    const r = n.rig, near = Math.hypot(x - g.player.x, z - g.player.z), floor = g.surface(x, z, y + 0.4); r.stance = S[7] as Stance; r.speed = mix(a[5], b[5], k); r.weapon = n.weapon; r.aim = S[9]; r.aimPitch = mix(a[10], b[10], k); r.flail = (r.stance === 'down' || r.stance === 'dead') && y > floor + 0.1 ? 1 : 0; r.guard = n.state === 'reel' || n.state === 'fight' && !WEAPONS[n.weapon].mag ? 1 : 0;
    if (q.hp >= 0 && S[12] < q.hp) { r.hit = 1; if (near < 60 && Math.random() < 0.6) g.audio.yelp(x, z, n.female); } q.hp = n.hp = S[12]; if (q.shots >= 0 && S[11] !== q.shots && near < 130) this.shoot(n); q.shots = S[11];
    if (near > 130) return; r.seat = y - floor; if (REPOSE.has(r.stance)) r.under = [floor - y, floor - y]; else if (near < 30) footing(r, x, y, z, n.heading, g.surface); r.update(dt);
  }
  /** Someone in another player's game pulls the trigger. */
  private shoot(n: Npc) { const g = this.g, w = WEAPONS[n.weapon], r = n.rig; if (!w.mag) { r.punch = 1; r.punchSide = -r.punchSide; return; } const s = Math.sin(n.heading), c = Math.cos(n.heading), x = n.x + s * 0.75 - c * 0.14, y = n.y + 1.42, z = n.z + c * 0.75 + s * 0.14, l = Math.cos(r.aimPitch), d = Math.min(w.range, 45); r.recoil = 1; g.fx.muzzle(x, y, z); g.audio.shot(w.id, x, z); g.flash(x, y, z); g.fx.tracer(x, y, z, x + s * l * d, y + Math.sin(r.aimPitch) * d, z + c * l * d); }
  private fly(dt: number) { for (const q of this.helis.values()) { const P = q.path, t = clock() - LAG * 1.5; while (P.length > 2 && P[1].t <= t) P.shift(); const a = P[0], b = P[1] || a, k = b === a ? 1 : clamp01((t - a.t) / Math.max(1e-3, b.t - a.t)), h = a.h.map((v, i) => (i === 3 ? v + wrapAngle(b.h[3] - v) * k : mix(v, b.h[i], k))); q.mesh ||= this.g.police.airframe(); this.g.police.hover(q.mesh, h, Math.hypot(b.h[0] - a.h[0], b.h[2] - a.h[2]) / Math.max(0.05, b.t - a.t), dt); } }
  /** Driving into a car: a moment before the two touch it becomes this game's own, so that both feel the blow at once. */
  private bump() {
    const g = this.g, v = g.player.wheel; if (!v || v.dead || Math.abs(v.speed) < 1.2 || g.player.interior) return; const s = Math.sin(v.heading), c = Math.cos(v.heading), W = v.spec.wid / 2, L = v.spec.len / 2, pts = [[W, L], [-W, L], [0, L], [W, 0], [-W, 0], [W, -L], [-W, -L], [0, -L]].map(([l, f]) => ({ x: v.x + s * f + c * l, z: v.z + c * f - s * l }));
    for (const q of [...this.ghosts.values()]) { const o = q.car; if (!o || Math.abs(o.x - v.x) > 18 || Math.abs(o.z - v.z) > 18 || Math.abs(o.y - v.y) > 2) continue; const vx = v.vx - o.vx, vz = v.vz - o.vz, hit = (t: number) => pts.some((p) => o.touch(p.x + vx * t, p.z + vz * t, 0.18)) || [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => { const S = Math.sin(o.heading), C = Math.cos(o.heading), l = (a * o.spec.wid) / 2, f = (b * o.spec.len) / 2; return v.touch(o.x + S * f + C * l - vx * t, o.z + C * f - S * l - vz * t, 0.18); });
      if (q.free ? [0, 0.08, 0.16, 0.24].some(hit) : hit(0)) { if (this.claim(o)) continue; const at = clock(), sp = Math.hypot(vx, vz); if (sp < 3 || at - (this.shoves.get(q.tag) || -9) < 0.5) continue; this.shoves.set(q.tag, at); this.wound(q.tag, Math.max(1, (sp - 1.6) * 2.3), vx * 0.45, vz * 0.45); if (o.spec.role === 'police') g.crime('officer', 1, o.x, o.z); } }
  }
}
