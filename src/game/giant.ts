import * as THREE from 'three';
import { money, rand, wrapAngle } from '../core/math';
import { ACTS, GiantRig, type Act, type Blow } from '../render/giantRig';
import { specOf } from '../render/vehicleSpecs';
import { groundHeight } from '../world/citymap';
import type { Game } from './game';
import type { Pickups } from './pickups';
import type { Vehicle } from './vehicle';

/** Where it is, as told between games: x, z, heading, speed, what it does, how many things it has done, and how far it throws. */
export type GiantState = [number, number, number, number, string, number, number?];
export interface GiantNews { t?: string; id?: number; hp?: number; max?: number; host?: string; cash?: boolean; s?: GiantState; fresh?: boolean; gone?: 'fell' | 'left'; pay?: number; /** All the money it carries. */ purse?: number; /** Money that fell into the street, and what has been picked up. */ piles?: Pile[]; took?: number[] }
/** Its number, how much, where, and whether it is this player's share. */
export type Pile = [number, number, number, number, number];
/** A car it throws. */
export interface Load { id: string; color: string }
/** What it has in its hand for its `n`th deed: a car, or a rock if nothing. Worked out from the number, so that every game sees the same. */
export function load(n: number): Load | null { const h = (Math.imul(n + 7, 2654435761) ^ Math.imul(n + 3, 40503)) >>> 0; if ((h >>> 9) % 100 >= 64) return null; const id = CARS[(h >>> 17) % CARS.length], c = specOf(id).colors; return { id, color: c[(h >>> 4) % c.length] }; }
const CARS = ['marlowe', 'jeepney', 'taxi', 'pip', 'brawler', 'tricycle', 'ridgeback', 'cruiser', 'haulmark', 'parcel'];
export interface Rock { from: THREE.Vector3; to: THREE.Vector3; at: THREE.Vector3; t: number; dur: number; load: Load | null; quat: THREE.Quaternion; spin: THREE.Vector3; h: number }
interface Prey { x: number; y: number; z: number; d: number; me: boolean }
/** The giant as this player sees it. */
export interface Beast {
  id: number; hp: number; max: number; host: string; cash: boolean; x: number; y: number; z: number; h: number; speed: number; rig: GiantRig; /** Seconds since it fell, or -1. */ fallen: number; /** What it is owed to whoever helped. */ pay: number;
  to: GiantState; age: number; n: number; aim: number; landed: boolean; steps: number;
  /** Only in the game that moves it. */ mind: { wait: number; rock: number; roar: number; path: { x: number; z: number }[]; pathT: number; from: { x: number; z: number }; stuck: number; over: number; say: number; prey: string };
}
const TURN = new THREE.Quaternion(), /** Seconds until it lies on the ground. */ DOWN = 2.5, WALK = 4.7, HURRY = 6, SEES = 240, SHOVE = 1.7, ACT = Object.keys(ACTS) as Act[], NAME = 'Kapre';

/** The ground shakes: it throws around the cars and people that this page looks after. */
export function shock(g: Game, x: number, z: number, y: number, r: number, dmg: number, push: number) {
  const near = (q: { x: number; y: number; z: number }, wide = 0) => { const dx = q.x - x, dz = q.z - z, d = Math.max(0.01, Math.hypot(dx, dz)); return d > r + wide || Math.abs(q.y - y) > 3.2 ? null : { dx: dx / d, dz: dz / d, k: 1 - 0.55 * Math.min(1, d / r) }; };
  for (const v of g.vehicles as Vehicle[]) { if (v.remote) continue; const e = near(v, 0.6); if (!e) continue; v.hurt(dmg * 1.5 * e.k); const m = v.spec.mass * e.k * push; v.body.applyImpulse({ x: e.dx * m * 6, y: m * 4.5, z: e.dz * m * 6 }, true); }
  for (const n of [...g.npcs]) { if (n.ghost || n.state === 'dead') continue; const e = near(n); if (e) n.fling(g, dmg * 0.7 * e.k, e.dx * 7 * push, 2.5 + 3 * push, e.dz * 7 * push, null); }
  return near;
}

/**
 * The Kapre: a giant out of the old stories that comes down into the city. The city decides how strong it is, what money falls and who gets it; the game of
 * one player moves it, and every game works out for itself what its feet and fists do to its own player, cars and people.
 */
export class Giant {
  /** The one on its feet, if any. */ here: Beast | null = null; /** Also once it has fallen, for as long as it lies there. */ body: Beast | null = null; rocks: Rock[] = [];
  private hits = 0; private hitT = 0; private din = 0; private bumpT = 0; private v = new THREE.Vector3();
  constructor(private g: Game) {}
  get host() { return !!this.here && this.here.host === this.g.net.me; }
  /** Is it fighting time around here? Nobody calls the police about a shot at a giant. */
  near(x: number, z: number, r = 160) { const b = this.body; return !!b && Math.hypot(b.x - x, b.z - z) < r; }
  reset() { this.here = this.body = null; this.rocks = []; this.hits = 0; for (const p of this.piles.values()) this.g.pickups.remove(p); this.piles.clear(); }

  // ------------------------------------------------------------ news from the city
  /** The money in the street, by its number. */ private piles = new Map<number, ReturnType<Pickups['drop']>>();
  /** Money falls where the city says, next to a house if that is inside one. The share of whoever beat it only shows once it lies there. */
  private lay([id, n, x, z, own]: Pile) {
    if (this.piles.has(id)) return; const g = this.g, b = this.body, q = { x, z }; g.nav.pushOut(q, 0.6); const p = g.pickups.drop('cash', q.x, q.z, n, undefined, undefined, () => { this.piles.delete(id); g.net.send({ t: 'giant', take: id }); }); if (own && b && b.fallen >= 0) p.cool = Math.max(0, DOWN - b.fallen); this.piles.set(id, p);
  }
  news(m: GiantNews) {
    if (m.piles) for (const p of m.piles) this.lay(p); for (const id of m.took || []) { const p = this.piles.get(id); if (p) { this.g.pickups.remove(p); this.piles.delete(id); } } if (m.gone) return this.over(m); const g = this.g; let b = this.here;
    if (m.id !== undefined && m.s && (!b || b.id !== m.id)) {
      b = this.here = this.body = { id: m.id, hp: m.hp ?? 1, max: m.max ?? 1, host: m.host || '', cash: !!m.cash, x: m.s[0], y: 0, z: m.s[1], h: m.s[2], speed: 0, rig: new GiantRig(), fallen: -1, pay: 0, to: m.s, age: 0, n: m.s[5], aim: 0, landed: true, steps: 0, mind: this.mind() };
      if (m.fresh && this.host) this.arrive(b, m.s); b.y = g.surface(b.x, b.z); b.rig.root.position.set(b.x, b.y, b.z); b.rig.root.rotation.y = b.h; b.rig.update(0);
      if (m.fresh) { this.cloud(b, 46); this.act(b, 'roar'); g.hud.shout(`A ${NAME} walks the city!${m.purse ? ` It carries ${money(m.purse)}` : ''}`); }
      return;
    }
    if (!b) return; if (m.hp !== undefined) b.hp = m.hp; if (m.max) b.max = m.max; if (m.cash !== undefined) b.cash = m.cash;
    if (m.host !== undefined && m.host !== b.host) { b.host = m.host; b.mind = this.mind(); if (m.s) b.to = m.s; if (this.host) { b.n = b.to[5]; const q = b.to; if (Math.hypot(q[0] - b.x, q[1] - b.z) > 30) { b.x = q[0]; b.z = q[1]; } } b.age = 0; return; }
    if (m.s && !this.host) { b.to = m.s; b.age = 0; if (m.s[5] !== b.n) { b.n = m.s[5]; b.aim = m.s[6] || 0; const a = m.s[4] as Act; if (ACT.includes(a) && a !== 'fall') this.act(b, a); } }
  }
  private mind(): Beast['mind'] { return { wait: 1.2, rock: 5, roar: 16, path: [], pathT: 0, from: { x: 1e9, z: 0 }, stuck: 0, over: 0, say: 0, prey: '' }; }
  private over(m: GiantNews) {
    const b = this.here, g = this.g; if (!b || (m.id !== undefined && m.id !== b.id)) return; this.here = null; this.hits = 0;
    if (m.gone === 'left') { this.cloud(b, 46); this.body = null; return; } b.hp = 0; b.fallen = 0; b.pay = Math.max(0, Math.round(m.pay || 0)); b.speed = b.rig.speed = 0; this.act(b, 'fall'); g.hud.shout(`The ${NAME} has fallen!`);
  }
  /** It comes out of nowhere, on a street in front of the player who sees it first. */
  private arrive(b: Beast, s: GiantState) {
    const { nav, cam } = this.g; let best = { x: s[0], z: s[1], w: -1e9 }; for (const r of [36, 30, 44, 26]) for (let i = 0; i < 12; i++) { const a = cam.yaw + (i / 12) * Math.PI * 2, e = nav.nearestEdge(s[0] + Math.sin(a) * r, s[1] + Math.cos(a) * r), d = Math.hypot(e.x - s[0], e.z - s[1]); if (d < 22 || d > 56 || nav.inside(e.x, e.z, SHOVE)) continue; const ahead = Math.cos(wrapAngle(Math.atan2(e.x - s[0], e.z - s[1]) - cam.yaw)), w = ahead * 1.5 + (nav.clear(e.x, e.z, s[0], s[1], 0.5) ? 2.5 : 0) - Math.abs(d - 36) / 20; if (w > best.w) best = { x: e.x, z: e.z, w }; }
    if (best.w < -1e8) { nav.pushOut(best, SHOVE); } b.x = best.x; b.z = best.z; b.h = Math.atan2(s[0] - b.x, s[1] - b.z); b.to = [b.x, b.z, b.h, 0, 'walk', b.n];
  }
  private act(b: Beast, a: Act) { b.rig.play(a); b.landed = !ACTS[a].hit; if (a === 'roar') this.g.after(0.5, () => { if (this.body === b) this.g.audio.giant('roar', b.x, b.z); }); }

  // ------------------------------------------------------------ every moment
  update(dt: number) {
    const b = this.body, g = this.g; this.fly(dt); if (!b) return; if (b.fallen >= 0) return this.lie(b, dt); b.age += dt; if (this.host) this.think(b, dt); else this.follow(b, dt); b.y += (g.surface(b.x, b.z) - b.y) * (1 - Math.exp(-6 * dt));
    const R = b.rig; R.root.position.set(b.x, b.y, b.z); R.root.rotation.y = b.h; R.speed = b.speed; R.update(dt); if (R.steps !== b.steps) { b.steps = R.steps; this.step(b, R.foot ? 15 : 12); }
    const hit = ACTS[R.act].hit; if (hit && !b.landed && R.at >= hit.t) { b.landed = true; if (R.act === 'throw') this.toss(b); else this.land(b, hit); } this.ram(b, dt);
    if ((this.din -= dt) <= 0) { this.din = 1.4; g.alarm(b.x, b.z, 46, 'other'); } if ((this.hitT -= dt) <= 0 && this.hits >= 0.5) { this.hitT = 0.15; g.net.send({ t: 'giant', hit: Math.round(this.hits * 10) / 10 }); this.hits = 0; }
  }
  private follow(b: Beast, dt: number) {
    const [x, z, h, v] = b.to, late = Math.min(0.5, b.age), k = 1 - Math.exp(-7 * dt), tx = x + Math.sin(h) * v * late, tz = z + Math.cos(h) * v * late; if (Math.hypot(tx - b.x, tz - b.z) > 40) { b.x = tx; b.z = tz; } b.speed = v; b.x += Math.sin(h) * v * dt; b.z += Math.cos(h) * v * dt; b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.h += wrapAngle(h - b.h) * k;
  }
  /** Whoever it goes for: the closest player out in the street, though it does not change its mind over a few steps. */
  private prey(b: Beast): Prey | null {
    const g = this.g, p = g.player, M = b.mind; let best: Prey | null = null, least = SEES, who = ''; const see = (id: string, x: number, y: number, z: number) => { const d = Math.hypot(x - b.x, z - b.z), w = d - (id === M.prey ? 14 : 0); if (w < least) { least = w; best = { x, y, z, d, me: id === g.net.me }; who = id; } };
    if (p.alive && !p.interior && !g.admin.unseen) see(g.net.me, p.x, p.y, p.z); for (const r of g.net.remotes.values()) if (!r.inst && r.hp !== 0 && r.x < 1500) see(r.id, r.x, r.y, r.z); M.prey = who; return best;
  }
  private think(b: Beast, dt: number) {
    const g = this.g, M = b.mind, R = b.rig, q = this.prey(b); M.wait -= dt; M.rock -= dt; M.roar -= dt; M.over -= dt; const turn = (to: number, rate: number) => { const d = wrapAngle(to - b.h); b.h += Math.sign(d) * Math.min(Math.abs(d), rate * dt); return Math.abs(d); }; let want = 0;
    if (R.busy) { const hit = ACTS[R.act].hit; if (q && (R.act === 'roar' || (hit && R.at < hit.t * 0.6))) turn(Math.atan2(q.x - b.x, q.z - b.z), 0.8); }
    else if (q) {
      const at = Math.atan2(q.x - b.x, q.z - b.z), off = Math.abs(wrapAngle(at - b.h)), high = q.y > b.y + 4.5; R.look = wrapAngle(at - b.h) * 0.6;
      if (M.wait <= 0 && !high && q.d < 9.4 && off < 0.7) this.choose(b, q.d < 3.4 ? 'stomp' : (['smash', 'sweep', 'stomp'] as Act[])[Math.floor(rand(0, 3)) % 3], 1.3 + rand(0, 1.1));
      else if (M.rock <= 0 && off < 0.5 && q.d > (high ? 4 : 15) && q.d < 66 && (high || g.nav.clear(b.x, b.z, q.x, q.z))) { b.aim = Math.round(q.d * 10) / 10; this.choose(b, 'throw', 1); M.rock = high ? rand(3, 5) : rand(6, 11); }
      else if (M.roar <= 0 && q.d < 60) { this.choose(b, 'roar', 0.4); M.roar = rand(24, 36); }
      else if (q.d > (high ? 14 : 6.2)) { const w = this.way(b, q, dt), e = turn(Math.atan2(w.x - b.x, w.z - b.z), 1.5); want = (q.d > 45 ? HURRY : WALK) * Math.max(0, 1 - e / 1.3); } else turn(at, 1.4);
    } else { R.look = Math.sin(g.time * 0.4) * 0.6; if (M.roar <= 0) { this.choose(b, 'roar', 0.4); M.roar = rand(18, 30); } }
    b.speed += (want - b.speed) * (1 - Math.exp(-3 * dt)); if (b.speed > 0.05) { const o = { x: b.x + Math.sin(b.h) * b.speed * dt, z: b.z + Math.cos(b.h) * b.speed * dt }; if (M.over <= 0) g.nav.pushOut(o, SHOVE); if (groundHeight(o.x, o.z) > -0.6) { b.x = o.x; b.z = o.z; } }
    if ((M.stuck += dt) > 2.4) { if (want > 2 && Math.hypot(b.x - M.from.x, b.z - M.from.z) < 1.6) { M.over = 3.5; M.pathT = 0; } M.stuck = 0; M.from = { x: b.x, z: b.z }; } // nothing in a city this size holds up a giant for long: it steps over
    if ((M.say -= dt) <= 0) { M.say = 0.12; const r = (n: number) => Math.round(n * 100) / 100, s: GiantState = [r(b.x), r(b.z), r(wrapAngle(b.h)), r(b.speed), R.act, b.n]; if (R.act === 'throw') s.push(b.aim); g.net.send({ t: 'giant', s }); }
  }
  private choose(b: Beast, a: Act, wait: number) { b.n = (b.n + 1) % 60000; b.mind.wait = wait + ACTS[a].dur; b.mind.say = 0; this.act(b, a); }
  /** The next point on the way: straight on where nothing stands in between, and along the streets otherwise. */
  private way(b: Beast, q: Prey, dt: number) {
    const { nav } = this.g, M = b.mind; if ((M.pathT -= dt) <= 0) { M.pathT = 1.6; M.path = nav.clear(b.x, b.z, q.x, q.z, SHOVE * 0.9) ? [] : nav.route(b.x, b.z, q.x, q.z); while (M.path.length > 1 && Math.hypot(M.path[0].x - b.x, M.path[0].z - b.z) < 12 && nav.clear(b.x, b.z, M.path[1].x, M.path[1].z, SHOVE * 0.9)) M.path.shift(); }
    while (M.path.length && Math.hypot(M.path[0].x - b.x, M.path[0].z - b.z) < 4) M.path.shift(); return M.path[0] || q;
  }

  // ------------------------------------------------------------ what it does to the street
  private step(b: Beast, bone: number) { const g = this.g, f = b.rig.where(bone, this.v), x = f.x, z = f.z; g.audio.giant('step', x, z); this.shake(x, z, 0.34, 60); g.fx.dust(x, b.y + 0.25, z, 7, [0.58, 0.54, 0.47], 2.6, 1); this.quake(x, z, b.y, 2.4, 16, 0.4); }
  private land(b: Beast, w: Blow) {
    const g = this.g, s = Math.sin(b.h), c = Math.cos(b.h), x = b.x + w.x * c + w.z * s, z = b.z - w.x * s + w.z * c; if (b.rig.act === 'sweep') g.audio.whoosh(); else { g.audio.giant('blow', x, z); g.fx.dust(x, b.y + 0.3, z, 26, [0.6, 0.55, 0.48], 7, 1.7); for (let i = 0; i < 5; i++) g.fx.smoke(x + rand(-2, 2), b.y + 0.4, z + rand(-2, 2), 2.2, 0.55, 1.6, 0.4); this.shake(x, z, 0.8, 70); g.fx.ring(x, b.y, z, w.r, [0.9, 0.85, 0.75]); } this.quake(x, z, b.y, w.r, w.dmg, 1);
  }
  private shake(x: number, z: number, k: number, far: number) { const p = this.g.player, d = Math.hypot(p.x - x, p.z - z); if (d < far && !p.interior) this.g.cam.shake(k * (1 - d / far) ** 1.5); }
  /** A blow on the ground: whoever is close is hurt and thrown, each game looking after its own. */
  private quake(x: number, z: number, y: number, r: number, dmg: number, push: number) {
    const g = this.g, p = g.player, near = shock(g, x, z, y, r, dmg, push);
    if (!p.alive || p.interior || p.vehicle) return; const e = near(p); if (!e || g.fight.safe) return; g.doom = { by: `a ${NAME}`, t: g.time }; if (push > 0.6) p.knock(e.dx * 8, e.dz * 8, dmg * e.k); else p.hurt(dmg * e.k, x, z);
  }
  private toss(b: Beast) {
    const g = this.g, from = b.rig.where(9, new THREE.Vector3()), x = b.x + Math.sin(b.h) * b.aim, z = b.z + Math.cos(b.h) * b.aim, street = g.surface(x, z), drop = g.phys.cast(x, street + 70, z, 0, -1, 0, 80), y = drop > 0 ? Math.max(street, street + 70 - drop) : street; from.y -= 0.4; this.rocks.push({ from, to: new THREE.Vector3(x, y, z), at: from.clone(), t: 0, dur: 0.55 + b.aim / 42, load: load(b.n), quat: this.grip(b, new THREE.Quaternion()), spin: new THREE.Vector3(3.4 + (b.n % 3), 1.1 - (b.n % 5) * 0.5, 0.7).normalize(), h: b.h }); g.audio.whoosh();
  }
  /** How a car lies in its hand: across the palm, nose up. */
  grip(b: Beast, q: THREE.Quaternion) { return q.setFromEuler(new THREE.Euler(-0.55, b.h + 1.2, 0.35, 'YXZ')); }
  /** A car comes down: it blows up, and one game leaves the wreck in the street for everyone. */
  private wreck(r: Rock, l: Load) {
    const g = this.g, { x, y, z } = r.to; g.fx.explode(x, y + 0.6, z); g.fx.ring(x, y, z, 8, [1, 0.8, 0.55]); g.audio.boom(x, z); g.audio.crash(16, x, z); g.flash(x, y + 1.6, z, 90); g.props.smash(x, z, 5, Math.sin(r.h) * 5, Math.cos(r.h) * 5); this.shake(x, z, 0.9, 60); this.quake(x, z, y, 6.4, 44, 1.1); if (!this.host) return;
    const v = g.spawnVehicle(l.id, l.color, x, z, r.h); v.hp = 0; v.dead = true; v.fire = 0; v.burnt = 0.5; const s = Math.sin(r.h), c = Math.cos(r.h), m = 5; v.body.setTranslation({ x, y: y + 1, z }, true); v.body.setRotation({ x: r.quat.x, y: r.quat.y, z: r.quat.z, w: r.quat.w }, true); v.body.setLinvel({ x: s * m, y: 3.4, z: c * m }, true); v.body.setAngvel({ x: c * 3, y: 0.6, z: -s * 3 }, true);
  }
  /** Rocks and cars in the air, and where they come down. */
  private fly(dt: number) {
    const g = this.g; for (const r of this.rocks) { r.t += dt; const k = Math.min(1, r.t / r.dur); r.at.lerpVectors(r.from, r.to, k); r.at.y += Math.sin(Math.PI * k) * (2 + r.dur * 3.4); if (r.load) { r.quat.premultiply(TURN.setFromAxisAngle(r.spin, dt * 5.2)); if (Math.random() < dt * 30) g.fx.smoke(r.at.x, r.at.y, r.at.z, 0.9, 0.3, 0.9, 0.35); } if (k < 1) continue; if (r.load) { this.wreck(r, r.load); continue; } const { x, y, z } = r.to; g.audio.giant('blow', x, z); g.fx.dust(x, y + 0.3, z, 24, [0.55, 0.52, 0.47], 6, 1.4); g.fx.sparks(x, y + 0.4, z, 10, 6); this.shake(x, z, 0.6, 45); const w = ACTS.throw.hit!; this.quake(x, z, y, w.r, w.dmg, 1); }
    this.rocks = this.rocks.filter((r) => r.t < r.dur);
  }
  /** Driving into its feet hurts it, and the car even more. */
  private ram(b: Beast, dt: number) {
    this.bumpT -= dt; const g = this.g, v = g.player.wheel, sp = v ? Math.hypot(v.vx, v.vz) : 0; if (!v || v.dead || this.bumpT > 0 || sp < 5 || Math.hypot(v.x - b.x, v.z - b.z) > 9) return;
    for (const bone of [12, 15]) { const f = b.rig.where(bone, this.v); if (f.y > b.y + 2 || !v.touch(f.x, f.z, 0.8)) continue; this.bumpT = 0.9; this.strike(sp * 9, f.x, b.y + 1.2, f.z, false); v.hurt(sp * 1.6); v.body.applyImpulse({ x: -v.vx * v.spec.mass * 1.25, y: v.spec.mass * 1.5, z: -v.vz * v.spec.mass * 1.25 }, true); g.audio.crash(sp, f.x, f.z); g.cam.shake(0.4); return; }
  }

  // ------------------------------------------------------------ hurting it
  /** The first part of it on a line, for shots and blows. */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) { const a = this.here ? this.here.rig.ray(x, y, z, dx, dy, dz, far) : null, b = this.g.bulkan?.ray(x, y, z, dx, dy, dz, far); return b && (!a || b.t < a.t) ? b : a; }
  /** Something the player does hurts it, or Bulkan if that one is closer. The city counts, so this only says how much. */
  strike(n: number, x: number, y: number, z: number, head: boolean) {
    const b = this.here, g = this.g, o = g.bulkan; if (o?.here && (!b || o.gap(x, z) < Math.hypot(b.x - x, b.z - z))) return o.strike(n, x, y, z, head); if (!b || !(n > 0)) return; this.hits += n; g.hud.hitmark(head); g.hud.strikes.number(x + rand(-0.4, 0.4), y + 0.4, z + rand(-0.4, 0.4), Math.max(1, Math.round(n)), head);
  }
  /** An explosion next to it. */
  blast(x: number, y: number, z: number, r: number, most: number) { this.g.bulkan?.blast(x, y, z, r, most); const b = this.here; if (!b) return; const d = Math.max(0, Math.hypot(b.x - x, b.z - z, Math.max(0, y - b.y - 9)) - 1.8); if (d < r) this.strike(most * (1 - d / r), x, y + 1, z, false); }
  private lie(b: Beast, dt: number) {
    const g = this.g, was = b.fallen; b.fallen += dt; b.rig.speed = 0; b.rig.update(dt); const past = (t: number) => was < t && b.fallen >= t; const s = Math.sin(b.h), c = Math.cos(b.h);
    if (past(2.1)) { const x = b.x - s * 6, z = b.z - c * 6; g.audio.giant('fall', x, z); this.shake(x, z, 1, 90); for (let i = 0; i < 6; i++) g.fx.dust(b.x - s * i * 2, b.y + 0.4, b.z - c * i * 2, 9, [0.6, 0.55, 0.48], 6, 1.8); this.quake(x, z, b.y, 5, 30, 1); }
    if (past(DOWN) && b.pay) g.hud.toast(`Your share lies around it: ${money(b.pay)}`, 'cash'); if (past(13)) { this.cloud(b, 40, true); this.body = null; }
  }
  /** Leaves and smoke, as it comes and goes. */
  private cloud(b: Beast, n: number, flat = false) { const { fx } = this.g, s = Math.sin(b.h), c = Math.cos(b.h); for (let i = 0; i < n; i++) { const k = i / n, back = flat ? k * 11 : 0, x = b.x - s * back + rand(-2, 2), y = b.y + (flat ? rand(0.3, 2) : k * 12), z = b.z - c * back + rand(-2, 2); fx.smoke(x, y, z, 2.6, 0.42, 1.7, 0.5); if (i % 3 === 0) fx.dust(x, y, z, 4, i % 2 ? [0.32, 0.5, 0.18] : [0.5, 0.58, 0.24], 3, 0.32); } }
}
