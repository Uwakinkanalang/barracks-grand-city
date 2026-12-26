import * as THREE from 'three';
import { ARC, BALL, COURT, FENCE, HOOPS, RIM, SPOTS, WIN, aim, createCourt, free, step, type BallTold, type CourtEvent, type Flying, type Hit, type Hoop, type News, type Spot } from '../../server/hoops.mjs';
import { clamp, dampAngle } from '../core/math';
import { HOOP, LOW, PUSHED } from '../render/ballplay';
import { palmsOf, type CharView } from '../render/characters';
import { COURT_Y } from '../world/citymap';
import { CourtMesh, ballMesh } from '../world/court';
import { DELAY } from '../net/net';
import type { Game } from './game';

/** When to let go of a shot: the ideal moment, how far off still counts as perfect, the shortest wind-up, and when the ball leaves the hands by itself. */
export const IDEAL = 0.46, PERFECT = 0.045, SOONEST = 0.3, MAX = 0.72;
const LEAP = 0.2, REACH = 1.05, now = () => performance.now(), round = (n: number) => Math.round(n * 1e4) / 1e4;
/** How far past the hoop, and beside it, a shot goes that was let go after `t` seconds, from `d` metres, at `run` metres per second. */
export function miss(t: number, d: number, run: number, rnd = Math.random) {
  const e = t - IDEAL, bad = Math.sign(e) * Math.max(0, Math.abs(e) - PERFECT), loose = Math.max(0, d - ARC) * 0.065 + Math.max(0, run - 1) * 0.05; return { long: bad * (2.2 + d * 0.32) + (rnd() * 2 - 1) * loose, side: (rnd() * 2 - 1) * loose * 0.6 + (rnd() < 0.5 ? -1 : 1) * Math.abs(bad) * 1.2 };
}
/** The hoop someone standing at (x, z) faces, or nearly. */
export const target = (x: number, z: number, yaw: number) => { const at = (h: Hoop) => { const dx = h.x - x, dz = h.z - z; return (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / (Math.hypot(dx, dz) || 1); }; return at(HOOPS[0]) >= at(HOOPS[1]) ? HOOPS[0] : HOOPS[1]; };
/** Close enough to jump up and put it in by hand: right at the hoop, or running at it. */
export function dunkable(x: number, z: number, vx: number, vz: number, h: Hoop) { const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); return dx * h.s > -0.15 && (d < 1.4 || (d < 3.8 && (vx * dx + vz * dz) / d > 3)); }
/** Who a pass goes to: the closest person in the direction someone looks. */
export function pick<T extends { x: number; z: number }>(from: { x: number; z: number }, yaw: number, list: T[]): T | null { let best: T | null = null, top = -9; for (const q of list) { const dx = q.x - from.x, dz = q.z - from.z, d = Math.hypot(dx, dz), a = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / (d || 1); if (d < 0.8 || d > 18 || a < 0.55) continue; const s = a - d * 0.03; if (s > top) { top = s; best = q; } } return best; }

/** A ball as this player's game knows it. In the air it follows the same steps as on the server. */
export class Ball {
  who = ''; by = ''; sim: Flying; /** It has touched something since it was thrown. */ touched = false; private at = 0; private steps = 0; private sent = ''; private lag = 0;
  constructor(readonly i: number) { this.sim = { ...free({ x: SPOTS[i][0], y: BALL, z: SPOTS[i][1] }, { x: 0, y: 0, z: 0 }), rest: true }; }
  /** News from the city. A throw of one's own is already on its way and carries on undisturbed. */
  hear([, who, p, v, ms, by]: BallTold, t: number, me: string, lag = 0) { const same = !who && by === me && this.sent === p.join() + v.join(); this.sent = ''; this.who = who; if (who || same) return; this.start(p, v, by, t - ms); if (by !== me) this.lag = lag; this.run(t); }
  /** Who is seen holding it. Other players are drawn a moment behind, so the ball stays with a thrower until their arms have let go. */
  get shown() { return this.who || (this.lag && !this.steps ? this.by : ''); }
  /** Let go of the ball. Returns what to tell the city. */
  throw(p: Spot, v: Spot, t: number, me: string) { const P = [p.x, p.y, p.z].map(round), V = [v.x, v.y, v.z].map(round); this.who = ''; this.start(P, V, me, t); this.sent = P.join() + V.join(); return { k: 'throw', i: this.i, p: P, v: V }; }
  private start(p: number[], v: number[], by: string, at: number) { this.sim = free({ x: p[0], y: p[1], z: p[2] }, { x: v[0], y: v[1], z: v[2] }); this.by = by; this.at = at; this.steps = this.lag = 0; this.touched = false; }
  /** How long it has been flying on this screen: that moment behind at first, and level with the city a third of a second later. */
  private flown(t: number) { const a = t - this.at, L = this.lag; return L ? Math.max(0, a - L * clamp(1 - (a - L) / 350, 0, 1)) : a; }
  /** Fly on to this moment. Says what the ball ran into on the way. */
  run(t: number): Hit[] { const hits: Hit[] = []; if (this.who) return hits; for (const to = Math.min(this.steps + 6000, Math.floor(this.flown(t) * 0.12)); this.steps < to && !this.sim.rest; this.steps++) { const h = step(this.sim); if (h) { hits.push(h); if (h !== 'in') this.touched = true; } } return hits; }
}

const R = new THREE.Vector3(), L = new THREE.Vector3(), nR = new THREE.Vector3(), nL = new THREE.Vector3(), mix = (a: number, b: number, k: number) => a + (b - a) * k, soft = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** Where the ball is while someone has it: under the hand and off to the ground and back, between both hands, or in one. */
export function held(c: CharView, at: THREE.Vector3, hand = new THREE.Vector3()) {
  const r = c.rig; palmsOf(c, R, L, nR, nL); hand.copy(R); if (r.hoop !== HOOP.dribble) { at.copy(R).add(L).multiplyScalar(0.5); at.y += 0.02; if (r.hoop === HOOP.dunk) { const k = soft(0.1, 0.26, r.ht); at.lerp(R.addScaledVector(nR, BALL * 0.95), k); } return at; }
  const u = r.beat % 1, top = R.y - BALL - 0.012, floor = c.y + BALL, out = 0.06 + r.speed * 0.035; let y = top, k = 0; if (u < PUSHED) r.drop = top - c.y; else if (u < LOW) { k = (u - PUSHED) / (LOW - PUSHED); y = mix(c.y + r.drop, floor, k ** 1.12); } else { const w = (u - LOW) / (1 - LOW); k = 1 - w; y = Math.min(top, mix(floor, top, 1 - (1 - w) ** 2)); }
  return at.set(R.x + Math.sin(c.heading) * out * k, y, R.z + Math.cos(c.heading) * out * k);
}

interface Shot { t: number; hoop: Hoop; run: number; /** When the button was let go. */ let: number; dunk: number; up: boolean }
/** The basketball court: two balls, the hoops, and what the player does with them. */
export class Hoops {
  readonly mesh = new CourtMesh(); balls = SPOTS.map((_, i) => new Ball(i)); score: [string, number][] = [];
  private looks = SPOTS.map(() => ballMesh()); private spins = SPOTS.map(() => new THREE.Quaternion()); private beats = [0, 0]; private shot: Shot | null = null; private mine = -1; private gun = ''; private played = -1e9; private asked = 0; private online = false; private told = false; private at = new THREE.Vector3(); private verdict = { text: '', t: 0 };
  private alone = createCourt({ now, where: () => { const p = this.g.player; return p.interior || p.vehicle || p.aboard ? null : { x: p.x - COURT.x, y: p.y - COURT_Y, z: p.z - COURT.z }; } });
  constructor(private g: Game) { g.outdoors.add(this.mesh.group); this.looks.forEach((m, i) => { m.position.set(SPOTS[i][0], BALL, SPOTS[i][1]); this.mesh.group.add(m); }); }
  get me() { return this.g.net.on ? this.g.net.me : 'me'; }
  /** Has the ball, or is in the middle of a shot. */
  get holding() { return this.mine >= 0; }
  /** How far through a shot the player is, for the meter: 0 to 1, or nothing. */
  get meter() { const s = this.shot; return s && !s.dunk ? (s.let || s.t) / MAX : 0; }
  get word() { return this.verdict.t > 0 ? this.verdict.text : ''; }
  /** How far the player is from the middle of the court. */
  get away() { const p = this.g.player; return p.interior ? 999 : Math.hypot(p.x - COURT.x, p.z - COURT.z); }
  private get inside() { const p = this.g.player; return !p.interior && Math.abs(p.x - COURT.x) < FENCE.x + 0.4 && Math.abs(p.z - COURT.z) < FENCE.z + 0.4; }
  private get free() { const p = this.g.player; return p.alive && !p.interior && !p.vehicle && !p.busy && !p.pin && !p.carry && !this.g.arresting && p.stance !== 'swim' && p.stance !== 'down'; }
  private ask(m: object) { if (this.g.net.on) this.g.net.send({ t: 'hoop', ...m }); else { if (!this.alone.ask('me', m)) this.hear({ ...this.alone.view(), e: [] }); this.hear(this.alone.news()); } }
  /** What the city, or the court on this computer, says has happened. */
  hear(m: News | null) { if (!m) return; const t = now(); for (const b of m.b) { const q = this.balls[b[0]]; if (!q) continue; const r = q.who && q.who !== b[1] && this.g.net.remotes.get(q.who)?.rig; if (r && r.hoop === HOOP.dribble) r.hoop = HOOP.none; q.hear(b, t, this.me, DELAY * 1000); } this.score = m.s; for (const e of m.e || []) this.event(e); }
  private event(e: CourtEvent) {
    const g = this.g, H = g.hud, mine = e.by === this.me, name = mine ? 'You' : g.net.nameOf(e.by); if (this.away > 60) return;
    if (e.k === 'in') { if (mine) { H.big('+' + e.pts); g.audio.ui('pick'); } else H.toast(`${name} scored ${e.pts}`); } else if (e.k === 'win') { H.banner(mine ? 'You win' : `${name} wins`, `First to ${WIN}. A new game starts now`); g.audio.ui(mine ? 'pass' : 'check'); }
    else if (e.k === 'steal') { if (mine) H.toast('You stole the ball', 'good'); else if (e.of === this.me) H.toast(`${name} stole the ball`, 'warn'); } else if (mine) H.toast('They held on to the ball');
  }
  /** Someone holding a ball, as they are drawn. */
  private view(id: string): CharView | null { const g = this.g; if (id === this.me) return g.player.interior ? null : g.me(); const r = g.net.remotes.get(id); return r && !r.car && !r.inst ? { x: r.x, y: r.y, z: r.z, heading: r.heading, rig: r.rig, look: r.look } : null; }
  prompts(add: (key: 'interact', text: string, act: () => void) => void) {
    if (this.holding || !this.free || !this.inside) return; const p = this.g.player, x = p.x - COURT.x, z = p.z - COURT.z; let near = 1.9, text = '', k = '', n = 0;
    for (const b of this.balls) { if (b.who === this.me) return; const v = b.who ? this.view(b.who) : null, q = v ? { x: v.x - COURT.x, z: v.z - COURT.z } : b.who ? null : b.sim, d = q ? Math.hypot(q.x - x, q.z - z) : 9; if (d > near || (!b.who && b.sim.y > 1.7)) continue; near = d; n = b.i; k = b.who ? 'steal' : 'take'; text = b.who ? 'Steal the ball' : 'Pick up the ball'; }
    if (text) add('interact', text, () => { this.played = now(); this.ask({ k, i: n }); });
  }
  update(dt: number) {
    const g = this.g, t = now(); if (g.net.on !== this.online) { this.online = g.net.on; if (!this.online) this.hear({ ...this.alone.view(), e: [] }); } if (!g.net.on) { this.alone.tick(); this.hear(this.alone.news()); }
    this.play(dt, t); this.verdict.t -= dt; this.mesh.update(dt); const near = Math.hypot(g.cam.pos.x - COURT.x, g.cam.pos.z - COURT.z) < 260; this.mesh.group.visible = near;
    this.balls.forEach((b, i) => {
      const m = this.looks[i], s = b.sim, spin = this.spins[i]; for (const h of b.run(t)) { g.audio.ball(h, s.hard, COURT.x + s.x, COURT.z + s.z); if (h === 'in') this.mesh.swish(s.x > 0 ? 0 : 1); } if (!near) return; const was = this.at.copy(m.position);
      const by = b.shown; if (by) { const c = this.view(by); m.visible = !!c; if (!c) return; const r = c.rig; if (b.who && by !== this.me && r.hoop === HOOP.none) r.hoop = HOOP.dribble; held(c, m.position); m.position.x -= COURT.x; m.position.y -= COURT_Y; m.position.z -= COURT.z; if (r.hoop === HOOP.dribble) { const n = Math.floor(r.beat + 1 - LOW); if (n !== this.beats[i]) { if (n > this.beats[i]) g.audio.ball('floor', 4.2, c.x, c.z); this.beats[i] = n; } } }
      else { m.visible = true; m.position.set(s.x, s.y, s.z); } const dx = m.position.x - was.x, dz = m.position.z - was.z, d = Math.hypot(dx, dz); if (d > 1e-4 && d < 2) { const air = !by && s.y > BALL + 0.03; spin.setFromAxisAngle(R.set(dz / d, 0, -dx / d), (air && !b.touched ? -0.5 : by ? 0.4 : 1) * (d / BALL)); m.quaternion.premultiply(spin); }
    });
  }
  // ------------------------------------------------------------ the player
  private play(dt: number, t: number) {
    const g = this.g, p = g.player, r = p.rig, i = g.input, live = g.mode === 'play', k = this.balls.findIndex((b) => b.who === this.me);
    if (k !== this.mine) { if (k >= 0) { this.gun = p.weapon; this.played = t; this.shot = null; r.hoop = HOOP.dribble; g.audio.ball('hands', 3, p.x, p.z); if (!this.told) { this.told = true; const D = g.input.device; g.hud.toast(D === 'touch' ? 'Hold fire to jump, let go at the top to shoot' : D === 'pad' ? 'Hold RT to jump, let go at the top to shoot' : 'Hold left click to jump, let go at the top to shoot'); g.hud.toast(D === 'touch' ? 'Aim passes. Run at the hoop and tap fire to dunk' : D === 'pad' ? 'LT passes. Run at the hoop and press RT to dunk' : 'Right click passes. Run at the hoop and click to dunk'); } } else if (this.mine >= 0) this.let(); this.mine = k; }
    const own = k >= 0; p.ball = own; p.sport = own || (this.inside && t - this.played < 30000 && !p.threatened); p.planted = !!this.shot; if (!own) { if (live && this.free && this.inside) this.reach(t); return; }
    if (!this.free || p.weapon !== this.gun) { this.played = -1e9; return this.toss(0.6, 0.4); } this.played = t; const s = this.shot, x = p.x - COURT.x, z = p.z - COURT.z; if (!s) { if (r.hoop !== HOOP.dribble) r.hoop = HOOP.dribble; if (!live) return; if (i.hit('fire')) return this.wind(x, z); if (i.hit('aim')) this.pass(x, z); return; }
    s.t += dt; const h = s.hoop; if (!g.cam.first) p.heading = dampAngle(p.heading, Math.atan2(h.x - x, h.z - z), 14, dt); if (s.dunk) { if (s.t >= s.dunk) this.slam(x, z); return; }
    if (!s.up && s.t >= LEAP) { s.up = true; if (p.stance === 'ground') p.launch(4.6); } if (!s.let && (!i.down('fire') || s.t >= MAX)) s.let = s.t; if (s.let && s.t >= SOONEST) this.fire(x, z);
  }
  /** Start a shot, or a dunk when the hoop is close enough. */
  private wind(x: number, z: number) {
    const g = this.g, p = g.player, h = target(x, z, g.cam.yaw), v = p.moving, d = Math.hypot(h.x - x, h.z - z); this.shot = { t: 0, hoop: h, run: Math.hypot(v.x, v.z), let: 0, dunk: 0, up: false }; p.rig.hoop = HOOP.shoot; if (!dunkable(x, z, v.x, v.z, h) || p.stance !== 'ground') return;
    const T = clamp(d / 6.5, 0.44, 0.58), off = Math.min(d, 0.5), tx = h.x - ((h.x - x) / (d || 1)) * off, tz = h.z - ((h.z - z) / (d || 1)) * off, rise = RIM.h + 0.2 - 1.98 * p.look.scale; this.shot.dunk = T; p.rig.hoop = HOOP.dunk; p.launch(clamp((rise + 10.5 * T * T) / T, 4, 8.8), { x: (tx - x) / T, z: (tz - z) / T, t: T });
  }
  private slam(x: number, z: number) {
    const g = this.g, h = this.shot!.hoop; if (Math.hypot(h.x - x, h.z - z) > 1.3) return this.toss(2, 1); this.release({ x: h.x - h.s * 0.02, y: RIM.h + 0.16, z: h.z }, { x: 0, y: -4.5, z: 0 }, HOOP.dunk); g.audio.ball('dunk', 7, COURT.x + h.x, COURT.z); g.cam.shake(0.22);
  }
  private fire(x: number, z: number) {
    const s = this.shot!, h = s.hoop, d = Math.hypot(h.x - x, h.z - z), e = s.let - IDEAL, from = this.hand(); this.verdict = { text: Math.abs(e) <= PERFECT ? 'Perfect' : e < 0 ? 'Early' : 'Late', t: 0.9 }; this.release(from, aim(from, h, miss(s.let, d, s.run)), HOOP.follow);
  }
  private pass(x: number, z: number) {
    const g = this.g, to = pick({ x, z }, g.cam.yaw, [...g.net.remotes.values()].filter((r) => !r.car && !r.inst && Math.abs(r.x - COURT.x) < FENCE.x && Math.abs(r.z - COURT.z) < FENCE.z).map((r) => ({ x: r.x - COURT.x, z: r.z - COURT.z, r }))); if (!to) return this.toss(5.5, 2.6); const from = this.hand(), lead = to.r.rig.speed, d0 = Math.hypot(to.x - x, to.z - z), T = clamp(d0 / 10, 0.22, 1.1), dx = to.x + Math.sin(to.r.heading) * lead * T - from.x, dz = to.z + Math.cos(to.r.heading) * lead * T - from.z; this.release(from, { x: dx / T, y: (1.25 - from.y + 4.905 * T * T) / T, z: dz / T }, HOOP.follow);
  }
  /** Let the ball go ahead, or simply drop it. */
  private toss(f: number, up: number) { const a = this.g.player.heading; this.release(this.hand(), { x: Math.sin(a) * f, y: up, z: Math.cos(a) * f }); }
  /** The ball leaves the hands; the arms finish what they were doing. */
  private release(from: Spot, v: Spot, act: 0 | 3 | 4 = 0) { const b = this.balls[this.mine]; this.mine = -1; this.let(act); this.ask(b.throw(from, v, now(), this.me)); }
  /** Where the ball is in the player's hands, measured from the middle of the court and kept inside the fence. */
  private hand(): Spot { const q = held(this.g.me(), this.at); return { x: clamp(q.x - COURT.x, 0.2 - FENCE.x, FENCE.x - 0.2), y: clamp(q.y - COURT_Y, BALL, 4.6), z: clamp(q.z - COURT.z, 0.2 - FENCE.z, FENCE.z - 0.2) }; }
  private let(act: 0 | 3 | 4 = 0) { const p = this.g.player; this.shot = null; if (act !== HOOP.dunk || p.rig.hoop !== HOOP.dunk) p.rig.hoop = act; p.planted = p.ball = false; }
  /** While playing, a ball that comes close enough is caught: rebounds, passes and blocked shots alike. */
  private reach(t: number) {
    const p = this.g.player, x = p.x - COURT.x, z = p.z - COURT.z, y = p.y - COURT_Y; if (t - this.asked < 250) return; for (const b of this.balls) { const s = b.sim, quick = Math.hypot(s.vx, s.vz) > 3.5 && b.by !== this.me && !b.touched; if (b.shown || (t - this.played > 90000 && !quick) || (b.by === this.me && !b.touched) || Math.hypot(s.x - x, s.z - z) > REACH || s.y - y < -0.1 || s.y - y > 2.45) continue; this.asked = t; this.ask({ k: 'take', i: b.i }); return; }
  }
}
