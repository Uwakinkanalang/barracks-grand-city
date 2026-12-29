import * as THREE from 'three';
import { clamp01, money, rand, wrapAngle } from '../core/math';
import { GiantRig, type Act } from '../render/giantRig';
import BOSS from './bulkan.json';
import type { Game } from './game';
import { shock } from './giant';

/** Where it is, as the city tells it: x, z, heading, speed, what it does, how many things it has done, and for how many milliseconds already. */
export type BossState = [number, number, number, number, string, number, number?];
/** Who hurt it, and how much. */ export type Top = [id: string, name: string, n: number];
export interface BossSettings { height: number; health: number; damage: number; steam: number; speed: number; level: string; reward: number; off: string[] }
/** What an admin's page hears about it. */ export interface BossPage { t?: string; set: BossSettings; here: { hp: number; max: number; x: number; z: number; phase: number; frozen: boolean; since: number; top: Top[] } | null }
export interface BossNews {
  t?: string; id?: number; hp?: number; max?: number; tall?: number; phase?: number; purse?: number; frozen?: boolean; s?: BossState; fresh?: boolean; /** Where a blow will land: x, height, z and how wide. */ hit?: [number, number, number, number]; /** How far steam reaches. */ r?: number;
  /** Something hurt this player. */ hurt?: number; k?: string; x?: number; z?: number; push?: number; /** A rock on its way: a number, where it comes down, after how many seconds and how wide it bursts. */ rock?: [number, number, number, number, number, number];
  gone?: 'fell' | 'left'; top?: Top[]; sum?: number; secs?: number; pay?: number; set?: BossSettings; here?: BossPage['here'];
}
export interface LavaRock { from: THREE.Vector3; to: THREE.Vector3; at: THREE.Vector3; t: number; dur: number; r: number }
export interface Boss {
  id: number; hp: number; max: number; tall: number; phase: number; purse: number; frozen: boolean; x: number; y: number; z: number; h: number; speed: number; rig: GiantRig; /** Seconds since it fell, or -1. */ fallen: number;
  to: BossState; age: number; n: number; landed: boolean; steps: number; hit: [number, number, number, number] | null; r: number; top: Top[]; end: BossNews | null;
}
const P = BOSS.pace, ONE = 13.65, NAME = BOSS.name, WARM = [1, 1.6, 2.5], ACT = Object.keys(BOSS.acts) as Act[], /** Until it lies in the street, and until it has crumbled, in seconds. */ DOWN = 3.4, GONE = 18;
/** The bar on top of the screen: how much of it is left, where it gets angrier, what it is like right now, and who hurt it most. */
export const foe = (b: Boss, me: string) => ({ left: clamp01(b.hp / b.max), marks: BOSS.phases.slice(1).map((p) => p.from), word: b.fallen >= 0 ? 'Beaten' : b.frozen ? 'Frozen' : BOSS.phases[b.phase]?.name || '', top: b.top.slice(0, 3).map(([id, name, n]) => ({ name: id === me ? 'You' : name, me: id === me, n })) });
export interface Finish { name: string; top: Top[]; sum: number; secs: number; pay: number; me: string }
/** What everyone reads once it is beaten. */
export const ranks = (e: Finish) => ({ title: `${e.name} is beaten`, time: `It took ${e.secs >= 60 ? `${Math.floor(e.secs / 60)} min ` : ''}${Math.round(e.secs % 60)} s`, rows: e.top.map(([id, name, n], i) => ({ place: i + 1, name: id === e.me ? 'You' : name, me: id === e.me, share: `${Math.round((n / Math.max(1, e.sum)) * 100)}%` })), pay: e.pay > 0 ? `Your share of the reward: ${money(e.pay)}` : '' });
type Deed = { t?: number; to?: number; dmg?: number }; const deed = (a: Act) => (BOSS.acts as Record<string, Deed>)[a];

/**
 * Bulkan as this player sees it. The city moves it, decides whom it hurts and counts what it loses. This page draws that, tells the city about
 * the player's own blows, and shakes the cars and people that this page looks after.
 */
export class Bulkan {
  /** The one on its feet, if any. */ here: Boss | null = null; /** Also once it has fallen, for as long as it lies there. */ body: Boss | null = null; rocks: LavaRock[] = [];
  /** How brightly its lava burns. */ heat = 1;
  private hits = 0; private hitT = 0; private din = 0; private bumpT = 0; private ringT = 0; private puffT = 0; private v = new THREE.Vector3();
  constructor(private g: Game) {}
  near(x: number, z: number, r = 200) { const b = this.body; return !!b && Math.hypot(b.x - x, b.z - z) < r; }
  /** How far away it is, as it would feel for something of the size of the Kapre. */ gap(x: number, z: number) { const b = this.here; return b ? Math.hypot(b.x - x, b.z - z) / b.rig.size : 1e9; }
  reset() { this.here = this.body = null; this.rocks = []; this.hits = 0; }

  // ------------------------------------------------------------ news from the city
  news(m: BossNews) {
    const g = this.g; if (m.set) return g.admin.boss(m as BossPage); if (m.gone) return this.over(m); if (m.hurt) return this.hurt(m); let b = this.here;
    if (m.id !== undefined && m.s && (!b || b.id !== m.id)) {
      const s = m.s, k = (m.tall || 36) / ONE; b = this.here = this.body = { id: m.id, hp: m.hp ?? 1, max: m.max ?? 1, tall: m.tall || 36, phase: m.phase || 0, purse: m.purse || 0, frozen: !!m.frozen, x: s[0], y: g.surface(s[0], s[1]), z: s[1], h: s[2], speed: 0, rig: new GiantRig(k, P), fallen: -1, to: s, age: 0, n: s[5], landed: true, steps: 0, hit: null, r: 0, top: [], end: null }; this.heat = WARM[b.phase] || 1; this.play(b, s, m); this.stand(b); b.rig.update(0);
      if (m.fresh) { g.hud.shout(`${NAME}, the volcano giant, rises out of the ground!${m.purse ? ` ${money(m.purse)} for those who beat it together` : ' Beat it together'}`); g.audio.giant('fall', b.x, b.z, k); this.shake(b.x, b.z, 0.9, 160); } return;
    }
    if (!b) return; if (m.hp !== undefined) b.hp = m.hp; if (m.max) b.max = m.max; if (m.top) b.top = m.top; if (m.purse !== undefined) b.purse = m.purse; if (m.tall) { b.tall = m.tall; b.rig.size = m.tall / ONE; } if (m.frozen !== undefined) b.frozen = m.frozen;
    if (m.phase !== undefined && m.phase !== b.phase) { const worse = m.phase > b.phase; b.phase = m.phase; if (worse) { g.hud.shout(m.phase > 1 ? `${NAME} rages!` : `${NAME} is burning hot`); for (let i = 0; i < 6; i++) g.fx.explode(b.x + rand(-3, 3), b.y + b.tall * rand(0.5, 0.95), b.z + rand(-3, 3)); g.flash(b.x, b.y + b.tall * 0.8, b.z, 160); } }
    if (m.rock) this.toss(b, m.rock); if (m.s) { b.to = m.s; b.age = 0; if (m.s[5] !== b.n) { b.n = m.s[5]; this.play(b, m.s, m); } }
  }
  /** It starts something, or stops in the middle of it. */
  private play(b: Boss, s: BossState, m: BossNews) {
    const a = s[4] as Act, R = b.rig; if (!ACT.includes(a) || a === 'fall') return; if (a === 'walk') { if (R.act !== 'walk') R.play('walk'); b.landed = true; b.hit = null; return; } const late = (s[6] || 0) / 1000; R.play(a, late); b.landed = !deed(a).t || late * P > deed(a).t!; b.hit = m.hit || null; b.r = m.r || 0; R.high = a === 'jab' && m.hit ? m.hit[1] : 0; this.ringT = 0;
    if (a === 'roar') this.g.after(0.5 / P, () => { if (this.body === b) this.g.audio.giant('roar', b.x, b.z, R.size); });
  }
  private over(m: BossNews) {
    const b = this.here, g = this.g; if (!b || (m.id !== undefined && m.id !== b.id)) return; this.here = null; this.hits = 0; if (m.gone === 'left') { this.crumble(b, 50, false); this.body = null; return; }
    b.hp = 0; b.fallen = 0; b.speed = b.rig.speed = 0; b.end = m; b.hit = null; b.rig.play('fall'); g.hud.shout(`${NAME} has fallen!`); g.audio.giant('roar', b.x, b.z, b.rig.size);
  }
  /** The city says that something hurt this player. A roll at the right moment still gets them out of the way of a fist. */
  private hurt(m: BossNews) {
    const g = this.g, p = g.player, b = this.body, n = m.hurt!, push = m.push ?? 1; if (!p.alive || p.interior || !(n > 0)) return; if (push > 0 && g.fight.safe) { g.fight.slipped(); g.audio.whoosh(); return; } g.doom = { by: NAME, t: g.time };
    if (push > 0 && n > 12 && !p.vehicle) p.knock((m.x || 0) * 9 * push, (m.z || 0) * 9 * push, n); else p.hurt(n, b?.x, b?.z); if (m.k === 'steam') { g.fx.steam(p.x, p.y + 1.2, p.z, 2); g.audio.hiss(p.x, p.z, 0.4); }
  }
  private toss(b: Boss, [, x, y, z, dur, r]: NonNullable<BossNews['rock']>) { const from = b.rig.where(9, new THREE.Vector3()); this.rocks.push({ from, to: new THREE.Vector3(x, Math.max(y, this.g.surface(x, z)), z), at: from.clone(), t: 0, dur, r }); this.g.audio.whoosh(); }

  // ------------------------------------------------------------ every moment
  update(dt: number) {
    const b = this.body, g = this.g; this.fly(dt); if (!b) return; this.heat += ((b.frozen ? 0.25 : b.fallen > DOWN ? Math.max(0, 1 - (b.fallen - DOWN) / 6) : WARM[b.phase] || 1) - this.heat) * (1 - Math.exp(-1.6 * dt)); if (b.fallen >= 0) return this.lie(b, dt); b.age += dt; this.follow(b, dt); b.y += (g.surface(b.x, b.z) - b.y) * (1 - Math.exp(-5 * dt));
    const R = b.rig, rising = R.act === 'rise'; R.speed = b.speed; R.update(dt); this.stand(b); if (R.steps !== b.steps) { b.steps = R.steps; this.step(b, R.foot ? 15 : 12); } const a = deed(R.act), k = R.size;
    if (rising && R.busy) { if ((this.ringT -= dt) <= 0) { this.ringT = 0.16; const t = rand(0, 6.28), r = rand(0.5, 3.4) * k; g.fx.dust(b.x + Math.sin(t) * r, b.y + 0.4, b.z + Math.cos(t) * r, 8, [0.34, 0.3, 0.28], 6, 1.6); g.fx.fire(b.x + Math.cos(t) * r * 0.6, b.y + 0.3, b.z + Math.sin(t) * r * 0.6, 2.2); this.shake(b.x, b.z, 0.22, 110); } }
    else if (!b.landed && a.t) { if (b.hit && (this.ringT -= dt) <= 0) { this.ringT = 0.34; const [x, y, z, r] = b.hit; if (R.act !== 'jab') g.fx.ring(x, g.surface(x, z), z, r, [1, 0.32, 0.08]); else g.fx.sparks(x, y, z, 5, 5); } if (R.at >= a.t) { b.landed = true; if (R.act === 'steam') g.audio.hiss(b.x, b.z, (a.to! - a.t) / P, 1); else if (R.act !== 'throw') this.land(b); } }
    if (R.act === 'steam' && a.to && R.at >= a.t! && R.at < a.to) this.vent(b, dt); this.puff(b, dt); this.ram(b, dt);
    if ((this.din -= dt) <= 0) { this.din = 1.4; g.alarm(b.x, b.z, 70, 'other'); } if ((this.hitT -= dt) <= 0 && this.hits >= 0.5) { this.hitT = 0.15; g.net.send({ t: 'bulkan', hit: Math.round(this.hits * 10) / 10 }); this.hits = 0; }
  }
  private stand(b: Boss) { const R = b.rig; R.root.position.set(b.x, b.y - R.sunk, b.z); R.root.rotation.y = b.h; }
  private follow(b: Boss, dt: number) {
    const [x, z, h, v] = b.to, late = Math.min(0.4, b.age), k = 1 - Math.exp(-7 * dt), tx = x + Math.sin(h) * v * late, tz = z + Math.cos(h) * v * late; if (Math.hypot(tx - b.x, tz - b.z) > 40) { b.x = tx; b.z = tz; } b.speed = v; b.x += Math.sin(h) * v * dt; b.z += Math.cos(h) * v * dt; b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.h += wrapAngle(h - b.h) * k;
  }
  private shake(x: number, z: number, n: number, far: number) { const p = this.g.player, d = Math.hypot(p.x - x, p.z - z); if (d < far && !p.interior) this.g.cam.shake(n * (1 - d / far) ** 1.5); }
  private step(b: Boss, bone: number) { const g = this.g, f = b.rig.where(bone, this.v), x = f.x, z = f.z, k = b.rig.size; g.audio.giant('step', x, z, k); this.shake(x, z, 0.42, 45 * k); g.fx.dust(x, b.y + 0.3, z, 12, [0.42, 0.38, 0.34], 3.4, 1.6); shock(g, x, z, b.y, 1.5 * k, 14, 0.4); }
  private land(b: Boss) {
    const g = this.g, h = b.hit; if (!h) return; const [x, y, z, r] = h, air = b.rig.act === 'jab', w = deed(b.rig.act); if (air) { g.audio.whoosh(); g.fx.sparks(x, y, z, 24, 14); g.flash(x, y, z, 60); return; } const s = g.surface(x, z); g.audio.giant('blow', x, z, b.rig.size);
    g.fx.dust(x, s + 0.3, z, 34, [0.42, 0.38, 0.34], 13, 4.2); for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.28, far = i % 2 ? 0.75 : 0.4; g.fx.fire(x + Math.sin(t) * r * 0.4, s + 0.4, z + Math.cos(t) * r * 0.4, 3.2); g.fx.smoke(x + Math.sin(t) * r * far, s + 1.2, z + Math.cos(t) * r * far, 7.5, 0.36, 2.2, 0.55); } g.fx.sparks(x, s + 0.6, z, 30, 16); g.fx.ring(x, s, z, r, [1, 0.6, 0.25]); g.flash(x, s + 2, z, 110); this.shake(x, z, 1, 150); g.props.smash(x, z, r * 0.6, 0, 5); shock(g, x, z, s, r, w.dmg || 0, 1.1);
  }
  /** Steam pours out of every crack. */
  private vent(b: Boss, dt: number) { const g = this.g, n = Math.max(1, Math.round(dt * 90 * g.preset.fine)); for (let i = 0; i < n; i++) { const t = rand(0, 6.28), r = b.r * Math.sqrt(rand(0, 1)), y = Math.random() < 0.3 ? b.tall * rand(0.3, 0.9) : rand(0.5, 6); g.fx.smoke(b.x + Math.sin(t) * r * (y > 7 ? 0.3 : 1), b.y + y, b.z + Math.cos(t) * r * (y > 7 ? 0.3 : 1), 8.5, 0.95, 1.5, 0.55); } if ((this.ringT -= dt) <= 0) { this.ringT = 0.5; g.fx.ring(b.x, b.y, b.z, b.r, [1, 0.95, 0.9]); this.shake(b.x, b.z, 0.25, 70); } }
  /** Where smoke comes out of the mountain on its back. */
  crater(b: Boss, to: THREE.Vector3) { b.rig.root.updateMatrixWorld(true); return to.set(0, 0.68, -0.185).applyMatrix4(b.rig.bones[2].matrixWorld); }
  private puff(b: Boss, dt: number) { if ((this.puffT -= dt) > 0 || b.frozen) return; const g = this.g, c = this.crater(b, this.v), k = b.rig.size; if (c.y < b.y) return; this.puffT = [0.24, 0.15, 0.09][b.phase] / Math.max(0.4, g.preset.fine); g.fx.smoke(c.x, c.y, c.z, 1.5 * k, 0.26, 3, 0.5); if (b.phase && Math.random() < 0.6) g.fx.fire(c.x, c.y, c.z, 0.9 * k); if (b.phase > 1) g.fx.sparks(c.x, c.y, c.z, 3, 7); }
  private fly(dt: number) {
    const g = this.g; for (const r of this.rocks) { r.t += dt; const k = Math.min(1, r.t / r.dur); r.at.lerpVectors(r.from, r.to, k); r.at.y += Math.sin(Math.PI * k) * (3 + r.dur * 5); if (Math.random() < dt * 40) { g.fx.fire(r.at.x, r.at.y, r.at.z, 1.8); g.fx.smoke(r.at.x, r.at.y, r.at.z, 1.8, 0.25, 1.2, 0.45); } if (r.t > r.dur - 1 && r.t - dt <= r.dur - 1 && r.to.y < g.surface(r.to.x, r.to.z) + 3) g.fx.ring(r.to.x, r.to.y, r.to.z, r.r, [1, 0.32, 0.08]);
      if (k < 1) continue; const { x, y, z } = r.to; g.fx.explode(x, y + 0.6, z); g.fx.dust(x, y + 0.3, z, 20, [0.3, 0.27, 0.25], 8, 1.7); g.fx.ring(x, y, z, r.r, [1, 0.6, 0.25]); g.audio.boom(x, z); g.flash(x, y + 1.6, z, 90); this.shake(x, z, 0.7, 70); shock(g, x, z, y, r.r, BOSS.acts.throw.dmg, 1); }
    this.rocks = this.rocks.filter((r) => r.t < r.dur);
  }
  /** Driving into its feet hurts it, and the car even more. */
  private ram(b: Boss, dt: number) {
    this.bumpT -= dt; const g = this.g, v = g.player.wheel, sp = v ? Math.hypot(v.vx, v.vz) : 0, k = b.rig.size; if (!v || v.dead || this.bumpT > 0 || sp < 5 || Math.hypot(v.x - b.x, v.z - b.z) > 9 * k) return;
    for (const bone of [12, 15]) { const f = b.rig.where(bone, this.v); if (f.y > b.y + 2 * k || !v.touch(f.x, f.z, 0.8 * k)) continue; this.bumpT = 0.9; this.strike(sp * 9, f.x, b.y + 1.2, f.z, false); v.hurt(sp * 1.6); v.body.applyImpulse({ x: -v.vx * v.spec.mass * 1.25, y: v.spec.mass * 1.5, z: -v.vz * v.spec.mass * 1.25 }, true); g.audio.crash(sp, f.x, f.z); g.cam.shake(0.4); return; }
  }

  // ------------------------------------------------------------ hurting it
  /** The first part of it on a line, for shots and blows. Nothing reaches it while it is still climbing out. */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) { const b = this.here; return b && b.rig.act !== 'rise' ? b.rig.ray(x, y, z, dx, dy, dz, far) : null; }
  /** Something the player does hurts it. The city counts, so this only says how much. */
  strike(n: number, x: number, y: number, z: number, head: boolean) { const b = this.here, g = this.g; if (!b || !(n > 0) || b.rig.act === 'rise') return; this.hits += n; g.hud.hitmark(head); g.hud.strikes.number(x + rand(-0.4, 0.4), y + 0.4, z + rand(-0.4, 0.4), Math.max(1, Math.round(n)), head); g.fx.sparks(x, y, z, 3, 3); }
  /** An explosion next to it. */
  blast(x: number, y: number, z: number, r: number, most: number) { const b = this.here; if (!b) return; const k = b.rig.size, d = Math.max(0, Math.hypot(b.x - x, b.z - z, Math.max(0, y - b.y - b.tall * 0.85)) - 2 * k); if (d < r) this.strike(most * (1 - d / r), x, y + 1, z, false); }
  private lie(b: Boss, dt: number) {
    const g = this.g, was = b.fallen, k = b.rig.size, s = Math.sin(b.h), c = Math.cos(b.h); b.fallen += dt; b.rig.speed = 0; b.rig.update(dt); this.stand(b); const past = (t: number) => was < t && b.fallen >= t;
    if (past(2.1 / P)) { const x = b.x - s * 6 * k, z = b.z - c * 6 * k; g.audio.giant('fall', x, z, k); this.shake(x, z, 1, 200); for (let i = 0; i < 10; i++) { g.fx.dust(b.x - s * i * 1.3 * k, b.y + 0.4, b.z - c * i * 1.3 * k, 12, [0.42, 0.38, 0.34], 9, 2.6); if (i % 3 === 0) g.fx.explode(b.x - s * i * 1.3 * k, b.y + 1, b.z - c * i * 1.3 * k); } shock(g, x, z, b.y, 5 * k, 30, 1); }
    if (past(DOWN + 1) && b.end) g.hud.board({ name: NAME, top: b.end.top || [], sum: b.end.sum || 0, secs: b.end.secs || 0, pay: b.end.pay || 0, me: g.net.me }); if (past(GONE)) { this.crumble(b, 50, true); this.body = null; } else if (b.fallen > DOWN && Math.random() < dt * 9) g.fx.smoke(b.x - s * rand(0, 11) * k, b.y + rand(1, 3), b.z - c * rand(0, 11) * k, 3, 0.3, 2.6, 0.45);
  }
  /** It falls apart into dust and smoke. */
  private crumble(b: Boss, n: number, flat: boolean) { const { fx } = this.g, k = b.rig.size, s = Math.sin(b.h), c = Math.cos(b.h); for (let i = 0; i < n; i++) { const t = i / n, back = flat ? t * 11 * k : 0, x = b.x - s * back + rand(-2, 2) * k, y = b.y + (flat ? rand(0.3, 2) * k : clamp01(t) * b.tall), z = b.z - c * back + rand(-2, 2) * k; fx.smoke(x, y, z, 1.6 * k, 0.32, 2, 0.5); if (i % 3 === 0) fx.dust(x, y, z, 5, [0.3, 0.27, 0.25], 4, 0.7); } this.g.audio.giant('blow', b.x, b.z, k); }
}
