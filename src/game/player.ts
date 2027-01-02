import * as THREE from 'three';
import { clamp, clamp01, damp, dampAngle, rand, wrapAngle } from '../core/math';
import { profile, settings, type WeaponId } from '../core/store';
import { heroLook } from '../render/herolook';
import { Rig, lookFrom, type CharView, type Look, type Stance } from '../render/characters';
import { REEL } from '../render/moves';
import { BOUNDS, WATER_Y, groundHeight } from '../world/citymap';
import { WEAPONS, WEAPON_ORDER } from './combat';
import { uncheated } from './commands';
import { tireRate, toughness } from './economy';
import type { Sighted } from './feats';
import type { Rival } from './fight';
import type { Game } from './game';
import { Npc } from './npc';
import { footing } from './footing';
import { G_CAR, G_FENCE, G_STATIC } from './physics';
import { Pedals, turnWheel } from './handling';
import { DASH, REST, SKIM, quicker, surge, type Level } from './flash';
import { POWERS } from './hero';
import { glide, hurried, paceOf, walkKey } from './stride';
import { Walker } from './walker';
import { PULL, hauled, spot, timing } from '../render/boarding';
import { astride, rigOf, seatOf } from '../render/vehicles';
import { around, besideOf, clearSide, perchIn } from './seating';
import { Guest, SLOW, astray, doorOf, seatFor } from './lifts';
import type { Brain, Vehicle } from './vehicle';
/** Ordinary legs, for heroes who dash without being runners. */ const LEGS: Level = { name: '', run: 7.2, jog: 4.6, push: 13, brake: 60, jump: 1, dash: 12 }, /** How high the hands are that hold a line. */ HANDS = 1.6;

/** Holds the player at a spot in a set pose: on a bench, a treadmill, a sofa, or at a workstation. */
export interface Pin { x: number; z: number; h: number; y?: number; stance: Stance; speed?: number; effort?: number }
/** The highest anyone can fly, in metres. */
const CEILING = 220;
export class Player implements CharView {
  /** What an admin changed about them. */ cheat = uncheated(); /** Coming down from flying, which does no harm. */ private soft = false; private flew = false; /** A press of the dash button that still counts. */ private wantDash = 0; /** In the middle of a dash: which way, and for how long. */ private bolt: { x: number; z: number; t: number } | null = null; /** Running up a wall, and which way it is. */ climbing = false; private wall = { x: 0, z: 1 }; private grip = 0; /** How far the body has leaned back to run up it. */ private slope = 0;
  pin: Pin | null = null; /** Walking up to someone: where to stand and which way to face. Moving away calls it off. */ stroll: { x: number; z: number; h: number; loose?: boolean; /** Done as soon as they are there. */ brief?: boolean } | null = null; /** Which room, and whose, the player is in. Players only see others in the same one. */ inst = ''; carry = false; /** Has the basketball in hand. */ ball = false; /** Playing basketball, so clicks do not throw punches. */ sport = false; /** Standing still to shoot. */ planted = false; private leap: { x: number; z: number; t: number } | null = null; /** Counts punches and shots so other players see them. */ acts = 0;
  x = 0; y = 0; z = 0; heading = 0; speed = 0; hp = 100; armor = 0; stamina = 100; /** Seconds left of having eaten well, which makes running easier. */ fed = 0; alive = true; crouch = false; aiming = false; stance: 'ground' | 'air' | 'swim' | 'down' = 'ground'; vehicle: Vehicle | null = null; interior: string | null = null; rig = new Rig(); /** Their own clothes, whatever they turn into. */ clothes: Look; visible = true; pos = new THREE.Vector3();
  private prev = new THREE.Vector3(); private vx = 0; private vy = 0; private vz = 0; private walk: Walker; private coyote = 0; private wantJump = 0; private downT = 0; /** Hurled through the air by a storm, until they land: nothing slows them down up there. */ private blown = false; private lastHit = 99; private cool = 0; private reloadT = 0; /** On the way to a vehicle's door. */ private bound: { v: Vehicle; side: 1 | -1; t: number; brain: Brain | null; loose: boolean; /** Seconds of walking without getting anywhere. */ jam?: number; /** On the way to a passenger seat, and which one. */ seat?: number } | null = null; /** Riding along in another player's vehicle, or getting into or out of it. */ guest: Guest | null = null; private leapT = 0; /** The vehicle the player is getting into or out of right now. */ aboard: Vehicle | null = null; /** Braking to a stop to get out. */ private leaving = false; private victim: Npc | null = null; private aimHold = 0; private jam = 0; /** Out of breath: a jog is all that is left until the runner lets go or recovers. */ private winded = false; /** How far a seat has lifted the body off the floor. */ private raise = 0; private heard = 0; private strolled = 0; /** Walking instead of jogging, until switched back. */ private strolling = false;
  constructor(private g: Game) {
    this.walk = new Walker(g.phys); this.clothes = lookFrom(profile.getState().look); this.refreshLook();
  }
  refreshLook() { const l = profile.getState().look, t = this.g.fitting?.trying ?? this.g.mirror?.bare; this.plain = !!t; this.clothes = lookFrom(t ? { ...l, ...t } : l); const f = profile.getState().fit.power; this.clothes.bulk = Math.max(this.clothes.bulk, f * 0.007); }
  /** Trying on clothes or making a face: that is done as yourself. */ private plain = false;
  /** What the player looks like now: as a hero, or as themselves. */
  get look(): Look { const g = this.g, n = g.hero?.now || null; if (g.fitting?.guise) return heroLook(this.clothes, g.fitting.guise); if (this.plain || g.mirror?.on || (!n && !g.changes?.busy)) return this.clothes; const s = g.changes?.shown('', n) ?? { who: n, pieces: 99 }; return s.who ? heroLook(this.clothes, s.who, s.pieces) : this.clothes; }
  get weapon(): WeaponId { return profile.getState().weapon; }
  /** Owns something to fight with besides their fists. */
  /** How fast they go, up and down included. */ get rush() { return Math.hypot(this.vx, this.vy, this.vz); }
  get armed() { return Object.keys(profile.getState().weapons).some((w) => w !== 'fists'); }
  /** Holding a gun that could take more bullets. The button that reloads does that first. */
  private get gunEmpty() { const w = WEAPONS[this.weapon], st = profile.getState().weapons[this.weapon]; return w.mag > 0 && !!st && st.mag < w.mag && st.ammo > 0; }
  get reloading() { return this.reloadT > 0 ? 1 - this.reloadT / WEAPONS[this.weapon].reload : 0; }
  get busy() { return !!this.bound || !!this.aboard || !!this.via; }
  /** On the way to a set spot, straight through whatever is there: a gate, or the door of a train. */ private via: { x: number; y: number; z: number; v: number; then?: () => void } | null = null;
  /** Put somewhere by what they stand in or bump into. */
  carried(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.walk.place(x, y, z); }
  /** Moved a little without the eye seeing a jump. */
  slide(x: number, y: number, z: number) { this.lag.set(this.pos.x - x, 0, this.pos.z - z); if (this.lag.lengthSq() > 9) this.lag.set(0, 0, 0); this.carried(x, y, z); this.prev.set(x, y, z); this.vy = 0; }
  /** Walk to a spot at this speed, then carry on. */
  go(x: number, y: number, z: number, v: number, then?: () => void) { this.callOff(); this.stroll = null; this.crouch = false; this.via = { x, y, z, v, then }; }
  private pass(dt: number) { const q = this.via!, dx = q.x - this.x, dz = q.z - this.z, d = Math.hypot(dx, dz), s = Math.min(d, q.v * dt); if (d > 1e-3) { this.x += (dx / d) * s; this.z += (dz / d) * s; this.heading = dampAngle(this.heading, Math.atan2(dx, dz), 12, dt); } this.y = damp(this.y, q.y, 12, dt); this.speed = q.v; this.vx = this.vy = this.vz = 0; this.stance = 'ground'; this.walk.place(this.x, this.y, this.z); if (d - s < 0.02) { this.via = null; q.then?.(); } }
  /** The vehicle the player drives. */
  get wheel() { return this.guest ? null : this.vehicle; }
  /** The vehicle the player is in, or half in. */
  get ride() { return this.vehicle || this.aboard || this.bound?.v || null; }
  place(x: number, z: number, heading = this.heading, y = x > 1500 ? 0 : groundHeight(x, z)) { this.via = null; this.g.rail?.drop(); this.x = x; this.y = y + 0.02; this.z = z; this.heading = heading; this.vx = this.vy = this.vz = 0; this.prev.set(x, this.y, z); this.pos.copy(this.prev); this.walk.place(x, this.y, z); this.rig.snap = true; }
  /** Get up from a seat and step to a free spot, without the jump that placing someone makes. */
  getUp(x: number, z: number, cut = false) { const r = this.raise, fx = this.pos.x, fz = this.pos.z; this.place(x, z, this.heading); if (cut) return; this.rig.snap = false; this.raise = r; this.lag.set(fx - x, 0, fz - z); }
  private lag = new THREE.Vector3();
  /** Take harm, from `fx`, `fz` if it comes from somewhere. `sure` is for what the city has judged already. */
  hurt(n: number, fx?: number, fz?: number, sure = false) {
    if (!this.alive || this.g.mode !== 'play' || this.g.god || (this.g.fight.safe && fx !== undefined) || (!sure && this.g.feats?.guards(n, fx, fz))) return; n *= toughness() * (this.g.hero?.guard ?? 1); this.g.tasks?.cancel(); const a = Math.min(this.armor, n * 0.7); this.armor -= a; this.hp -= n - a; this.lastHit = 0; this.rig.hit = 1; this.g.hud.hurt(n, fx, fz); this.g.cam.shake(clamp01(n / 45)); if (this.hp <= 0) { this.hp = 0; this.alive = false; this.g.downed(); }
  }
  /** Seconds of reeling from another player's blow, and until the next one can do that again. */ private reel = 0; private shaken = 0;
  /** Seconds in a net, in which nothing works. */ tied = 0;
  bind(s: number) { this.callOff(); this.stroll = null; this.g.company.loose(); this.g.fight.stop(); this.tied = Math.max(this.tied, s); this.rope = this.clung = this.leap = this.bolt = this.comet = null; this.aloft = false; }
  /** Take a blow from another player, who stands at `fx`, `fz`. */
  struck(m: { w: string; d: number; x: number; z: number; push: number; lift: number; stun: number }, fx: number, fz: number) {
    if (!this.alive || this.g.mode !== 'play' || this.vehicle || this.interior) return; this.hurt(m.d, fx, fz, true); if (!this.alive || this.aboard || this.g.rail.ride || !m.stun) return; this.g.fight.heat = Math.max(this.g.fight.heat, 4); if (this.shaken > 0 || this.stance === 'swim' || this.g.company.carried) return; // a bump does not knock someone out of another's arms
    this.callOff(); this.stroll = null; this.g.company.loose(); this.g.fight.stop(); this.comet = null; this.vx = m.x * m.push; this.vz = m.z * m.push; if (m.lift > 2.5 || this.stance === 'air') { this.tumble(0.9); this.vy = clamp(m.lift, 2.6, 11); this.shaken = 2.2; this.blown = m.w === 'gust'; return; } if (this.stance !== 'ground') return;
    this.reel = Math.min(0.6, m.stun); this.shaken = this.reel + 0.5; this.heading = Math.atan2(-m.x, -m.z); this.rig.play(REEL[Math.random() < 0.5 ? 0 : 1], 0.5 / Math.max(0.3, this.reel));
  }
  /** In a fight, or about to be: someone close is coming at them. */
  get threatened() { return this.g.fight.heat > 0 || this.g.company.hot(7) || this.g.npcs.some((n) => n.state === 'fight' && Math.hypot(n.x - this.x, n.z - this.z) < 7); }
  /** Hit within the last few seconds. */
  get sore() { return this.lastHit < 6; }
  heal(n: number) { this.hp = Math.min(100, this.hp + n); }
  revive() { this.alive = true; this.hp = 100; this.stance = 'ground'; this.rig.stance = 'move'; this.rig.pitch = 0; this.stamina = 100; this.stopBoarding(); this.reloadT = 0; this.pin = null; this.carry = false; }
  give(id: WeaponId, ammo: number) { const s = profile.getState(), w = s.weapons[id], d = WEAPONS[id]; profile.setState({ weapons: { ...s.weapons, [id]: w ? { mag: w.mag, ammo: w.ammo + ammo } : { mag: d.mag, ammo } } }); }
  select(id: WeaponId) { if (profile.getState().weapons[id] && id !== this.weapon) { profile.setState({ weapon: id }); this.reloadT = 0; this.cool = 0.25; this.g.audio.ui('move'); } }
  private cycle(d: number) { const own = WEAPON_ORDER.filter((w) => profile.getState().weapons[w]), i = own.indexOf(this.weapon); this.select(own[(i + d + own.length) % own.length]); }

  /** Which way the player is really moving, in metres per second. */
  get moving() { return { x: this.vx, z: this.vz }; }
  /** Jump up at a given speed, and if asked along a set path for a while. */
  /** Flying as a hero. */ aloft = false; private aloftT = 0;
  launch(up: number, along?: { x: number; z: number; t: number }) { this.vy = up; this.coyote = 0; this.crouch = false; this.leap = along ? { ...along } : null; }
  /** Stand somewhere at once, as after being carried. */
  setDownAt(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.prev.set(x, y, z); this.walk.place(x, y, z); }
  /** Fixed-rate movement through the character controller. */
  step(dt: number) {
    this.prev.set(this.x, this.y, this.z); this.reel = Math.max(0, this.reel - dt); this.shaken -= dt; this.tied = Math.max(0, this.tied - dt); const g = this.g, i = g.input, active = g.mode === 'play' && this.alive && !this.cheat.held && !this.tied && !g.feats?.rooted; if (g.feats?.rooted) this.wantJump = 0; if (this.vehicle) { const v = this.vehicle; this.x = v.x; this.y = v.y; this.z = v.z; this.speed = Math.abs(v.speed); this.prev.set(this.x, this.y, this.z); this.walk.park(v.x, v.y, v.z); return; }
    if (this.via && !this.alive) this.via = null; if (this.via) return this.pass(dt); if (g.rail.ride) { this.vx = this.vy = this.vz = 0; this.stance = 'ground'; this.wantJump = 0; return; }
    if (this.pin) { const q = this.pin; this.vx = this.vy = this.vz = 0; const soft = q.stance === 'lounge' || q.stance === 'recline' || q.stance === 'hug' || q.stance === 'kiss'; this.x = soft ? damp(this.x, q.x, 5.5, dt) : q.x; this.z = soft ? damp(this.z, q.z, 5.5, dt) : q.z; this.y = 0.02 + (this.x > 1500 ? 0 : groundHeight(this.x, this.z)); this.prev.set(this.x, this.y, this.z); this.walk.place(this.x, this.y, this.z); this.stance = 'ground'; this.speed = q.speed || 0; return; }
    const C = g.company.carried; if (C) { this.x = C.x; this.y = C.y; this.z = C.z; this.heading = C.h; this.vx = this.vy = this.vz = this.speed = 0; this.wantJump = 0; this.stance = 'ground'; this.prev.set(this.x, this.y, this.z); this.walk.park(this.x, this.y, this.z); return; }
    const H = g.company.hand ? g.company.spot : null; if (H) { this.x = H.x; this.z = H.z; this.y = damp(this.y, 0.02 + g.surface(H.x, H.z, this.y + 0.5), 18, dt); this.vx = this.vy = this.vz = 0; this.speed = H.speed; this.stance = 'ground'; this.prev.set(this.x, this.y, this.z); this.walk.place(this.x, this.y, this.z); return; }
    if (this.aboard) { const v = this.aboard, s = this.rig.place, q = v.point(s.x, 0, s.z); this.x = q.x; this.z = q.z; this.y = q.y + (this.rig.perch?.floor(s.x, s.z) ?? 0); this.vx = this.vz = this.vy = this.speed = 0; this.prev.set(this.x, this.y, this.z); this.walk.park(this.x, this.y, this.z); return; } const gy = this.x > 1500 ? 0 : groundHeight(this.x, this.z, this.y + 1), wet = this.x < 1500 && gy < WATER_Y - 1.0 && this.y < WATER_Y - 0.7;
    if (this.comet && this.streak(dt, gy)) return; const wings = !!g.hero?.flight && !this.interior && this.alive && !this.carry; if (wings && !this.aloft && active && this.wantJump > 0 && this.coyote <= 0 && this.stance === 'air' && !this.climbing) this.takeOff(); if (!wings) this.aloft = false;
    if ((this.cheat.fly || this.aloft) && !this.interior && this.alive && !this.bound && !this.stroll) return this.soar(dt, active, gy); if (this.sway(dt, active, gy)) return; if (this.flew) this.touchDown();
    if (wet && this.stance !== 'swim') { this.stance = 'swim'; g.audio.splash(); g.fx.splash(this.x, WATER_Y, this.z); this.vy *= 0.2; } if (this.stance === 'swim' && (!wet && (gy > WATER_Y - 0.95 || this.y > WATER_Y + 0.4))) this.stance = 'ground';
    let mx = 0, mz = 0; if (active && this.stance !== 'down' && !this.reel) { const f = g.cam.yaw, s = Math.sin(f), c = Math.cos(f); mx = s * i.moveY - c * i.moveX; mz = c * i.moveY + s * i.moveX; } const to = this.bound ? this.toDoor(dt, mx, mz) : this.stroll ? this.amble(mx, mz) : null; if (this.aboard) return; if (to) { mx = to.x; mz = to.z; } const mag = Math.min(1, Math.hypot(mx, mz)), push = active && !to && i.down('sprint') && mag > 0.3 && !(g.cam.first && i.moveY < 0.3), L = this.interior || to || this.carry || g.company.led ? null : quicker(g.speedster?.legs, g.hero?.legs); this.winded = push && !L && (this.stamina < 1 || (this.winded && this.stamina < 60)); const led = !!g.company.led, sprint = push && !led && !this.winded && !this.aiming && !this.carry && !this.interior; let top = this.stance === 'swim' ? (sprint ? 3.4 : 2.3) : paceOf({ crouch: this.crouch, aim: this.aiming, sprint, walk: (this.strolling || led || g.phone.hold === 1) && !push }); if (mag > 0.3 && i.device !== 'pad' && !this.aiming && !this.crouch && !this.interior && this.strolled >= 0 && (this.strolled += dt) > 3) { this.strolled = -1; g.hud.toast(i.device === 'touch' ? 'Push the stick all the way out to sprint' : 'Hold Shift to sprint, press R to walk'); } if (L && !this.aiming && !this.crouch && this.stance !== 'swim' && (push || !(this.strolling || g.phone.hold === 1))) top = sprint ? L.run : L.jog; if (to) top = to.top; if (push) this.strolled = -1; if (this.interior) top = Math.min(top, 3.4); if (this.carry) top = Math.min(top, 3); if (this.ball) top = Math.min(top, 6.2); if (this.planted && this.stance === 'ground') top = Math.min(top, 0.4);
    if (sprint && !L && this.stance !== 'air') this.stamina = Math.max(0, this.stamina - dt * 11 * tireRate() * (this.fed > 0 ? 0.6 : 1)); else this.stamina = Math.min(100, this.stamina + dt * (push ? 6 : mag > 0.3 ? 11 : 20)); const acc = this.stance === 'air' ? (L ? 1.5 : 2.6) : this.blown ? 0.3 : 3.5, tvx = (mag > 0.05 ? mx : 0) * top, tvz = (mag > 0.05 ? mz : 0) * top; if (this.stance === 'ground') { const q = { x: this.vx, z: this.vz }; if (L) surge(q, tvx, tvz, L, dt); else if (Math.hypot(q.x, q.z) > 9) surge(q, tvx, tvz, { push: 13, brake: 60 }, dt); /* Flash went off in the middle of a run */ else glide(q, tvx, tvz, dt); this.vx = q.x; this.vz = q.z; } else { this.vx = damp(this.vx, tvx, acc, dt); this.vz = damp(this.vz, tvz, acc, dt); } const F = g.fight; if (F.busy) { this.vx = F.vx; this.vz = F.vz; } if (this.leap) { this.vx = this.leap.x; this.vz = this.leap.z; if ((this.leap.t -= dt) <= 0) { this.leap = null; this.vx *= 0.2; this.vz *= 0.2; } } const wade = this.charge(dt, L, mx, mz, mag, sprint, gy); this.scale(dt, active, mx, mz, mag);
    if (this.stance === 'swim') { const t = WATER_Y - 1.32; this.vy = damp(this.vy, clamp((t - this.y) * 3, -3, 3), 5, dt); this.stamina = Math.max(this.stamina, 5); } else this.vy = Math.max(-38, this.vy - 21 * g.phys.pull * dt); this.wantJump = Math.max(0, this.wantJump - dt); if (this.wantJump > 0 && this.coyote > 0 && this.stance !== 'down' && !this.interior && !F.busy) { this.vy = this.carry ? 4 : g.hero?.has('jump') ? this.vault(mx, mz, mag, active && i.down('sprint')) : 7.4 * Math.sqrt(2 * Math.max(this.cheat.jump, L?.jump || 1) - 1); this.wantJump = this.coyote = 0; this.crouch = false; this.stamina = Math.max(0, this.stamina - 5); }
    if (F.hang > 0 && this.stance !== 'swim') this.vy = F.vy; if (this.climbing || (this.bolt && this.vy < 0)) this.vy = this.climbing ? this.grip : 0; if (this.clung) this.vy = this.grip; if (L || g.hero?.safe) this.soft = true; this.squeezeOut(dt); const W = this.walk; W.x = this.x; W.y = this.y; W.z = this.z; const m = W.move(this.vx, this.vy, this.vz, dt, wade, this.stance === 'swim'), grounded = W.grounded, land = this.vy; this.x += m.x; this.y += m.y; this.z += m.z; if (grounded && this.vy <= 0) { if (this.stance === 'air' && land < -14 && !F.move && !this.soft && this.cheat.jump === 1) { this.hurt((-land - 14) * 6); this.tumble(1.2); } this.vy = -1.5; this.coyote = 0.12; this.soft = false; if (this.stance === 'air') { this.stance = 'ground'; g.audio.step(true, true); if (g.hero?.safe) { this.leap = null; this.impact(-land); } } } else { this.coyote -= dt; if (this.coyote < 0 && this.stance === 'ground') this.stance = 'air'; }
    if (this.y < gy - 1.5 && this.stance !== 'swim') this.y = gy + 0.05; const av = Math.hypot(m.x, m.z) / dt; this.jam = mag > 0.3 && av < 0.4 && this.stance === 'ground' ? this.jam + dt : 0;
    if (this.jam > 0.9) { this.jam = 0; if (W.squeezed && W.free((x, z) => (x > 1500 ? 0 : groundHeight(x, z, this.y + 1)))) { this.x = W.x; this.y = W.y; this.z = W.z; this.prev.set(this.x, this.y, this.z); return; } } this.speed = damp(this.speed, av, 24, dt); if (Math.abs(m.x) < Math.abs(this.vx * dt) * 0.4) this.vx *= 0.7; if (Math.abs(m.z) < Math.abs(this.vz * dt) * 0.4) this.vz *= 0.7;
    if (this.blown && (this.stance !== 'down' || (grounded && this.vy <= 0))) { this.blown = false; this.downT = Math.max(this.downT, 0.6); } if (this.stance === 'down' && !this.blown && (this.downT -= dt) < 0) this.stance = 'ground'; if (!active || this.aiming || F.busy || this.planted) return; if (to?.face !== undefined) this.heading = dampAngle(this.heading, to.face, 11, dt); else if (mag > 0.1 && !g.cam.first && !this.clung) this.heading += clamp(wrapAngle(Math.atan2(mx, mz) - this.heading) * (1 - Math.exp(-10 * dt)), -9.5 * dt, 9.5 * dt);
  }
  /**
   * What Flash adds to a step: the dash, running up walls, leaping over what is in the way, and water that carries.
   * Gives back the height of the ground, which is the top of the water for someone fast enough.
   */
  private charge(dt: number, L: Level | null, mx: number, mz: number, mag: number, sprint: boolean, gy: number) {
    const g = this.g, was = this.climbing; this.climbing = false; this.wantDash = Math.max(0, this.wantDash - dt); if (g.speedster) g.speedster.wait = Math.max(0, g.speedster.wait - dt); const own = !!g.hero?.has('dash'), D = L ?? (own ? LEGS : null); if (!D || this.stance === 'down' || g.fight.busy || this.planted || this.ball) { this.bolt = null; return gy; }
    const way = mag > 0.2 ? { x: mx / mag, z: mz / mag } : { x: Math.sin(this.heading), z: Math.cos(this.heading) }, chest = this.y + 0.9, out = this.x < 1500; let v = Math.hypot(this.vx, this.vz);
    if (this.stance === 'swim') { if (sprint && this.y > WATER_Y - 1.7) { this.stance = 'ground'; this.y = WATER_Y + 0.05; this.vx = way.x * 13; this.vz = way.z * 13; this.vy = 0; v = 13; } }
    else if (this.wantDash > 0 && !this.aiming && (own ? g.hero.spend('dash') : g.speedster.wait <= 0)) { this.wantDash = 0; if (!own) g.speedster.wait = REST; g.speedster.dashes++; this.leap = null; this.crouch = false; this.bolt = { ...way, t: DASH }; this.heading = Math.atan2(way.x, way.z); g.audio.zap(0.8); }
    const B = this.bolt; if (B) { const k = D.dash / DASH; if (v < k * 0.3 && B.t < DASH - 0.03) this.bolt = null; /* into something solid */ else { this.vx = B.x * k; this.vz = B.z * k; if ((B.t -= dt) <= 0) { this.bolt = null; const n = sprint ? D.run * 0.8 : mag > 0.2 ? D.jog : 2; this.vx = B.x * n; this.vz = B.z * n; } } return this.floats(k, gy, out); } if (!L) return gy;
    if (sprint && this.stance !== 'swim') {
      const f = g.phys.face(this.x, chest, this.z, way.x, 0, way.z, 0.8); if (f && Math.abs(f.ny) < 0.35 && -(way.x * f.nx + way.z * f.nz) > 0.72) { this.climbing = true; this.wall.x = -f.nx; this.wall.z = -f.nz; this.grip = L.jog * 1.15; this.coyote = -1; this.stance = 'air'; this.vx = way.x * 3; this.vz = way.z * 3; return gy; }
      if (was) { this.vy = 5.5; this.vx = way.x * L.jog * 0.6; this.vz = way.z * L.jog * 0.6; } // over the edge and onto the roof
      else if (v > 9 && this.stance === 'ground') { const dx = this.vx / v, dz = this.vz / v, d = v * 0.3 + 0.9, hit = (h: number) => g.phys.cast(this.x, this.y + h, this.z, dx, 0, dz, d + (h > 1 ? 1.5 : 0), G_STATIC | G_CAR | G_FENCE) >= 0; if (hit(0.55)) { const up = !hit(2.2) ? 9 : !hit(3.7) ? 12 : 0; if (up) { this.vy = up; this.coyote = this.wantJump = 0; } } }
      else if (v > 9 && this.stance === 'air' && this.vy < 0) { const s = this.vx / v, c = this.vz / v; for (const k of [1, -1]) { const w = g.phys.cast(this.x, chest, this.z, c * k, 0, -s * k, 0.85); if (w >= 0) { this.vy = Math.max(this.vy, -0.6); break; } } } // along a wall
    } else if (was) this.vy = 0;
    return this.floats(v, gy, out);
  }
  /** Water is as good as ground for someone this fast. */
  private floats(v: number, gy: number, out: boolean) { return out && v > SKIM && this.stance !== 'swim' && gy < WATER_Y && this.y > WATER_Y - 0.6 ? WATER_Y + 0.02 : gy; }
  /** Running at a speed no legs could reach. */
  get blazing() { return !!this.g.speedster?.on && !this.vehicle && !this.interior && (this.speed > 11 || !!this.bolt || this.climbing); }
  /** Up into the sky with a push off the air. */
  takeOff() { const g = this.g; this.aloft = true; this.aloftT = 0; this.wantJump = 0; this.leap = null; this.vy = Math.max(this.vy, 10); g.audio.whoosh(); g.fx.ring(this.x, this.y, this.z, 3, [0.9, 0.95, 1]); }
  /** The leap of a hero: over a house from a run, highest from standing still. Gives back how fast they go up. */
  private vault(mx: number, mz: number, mag: number, far: boolean) { this.g.audio.whoosh(); if (!far) return 16; if (mag <= 0.3) return 38; this.leap = { x: (mx / mag) * 34, z: (mz / mag) * 34, t: 6 }; return 26; }
  /** Coming down hard: the ground feels it, the hero does not. */
  private impact(v: number) { if (v < 14) return; const g = this.g, k = Math.min(1, v / 40); g.fx.ring(this.x, this.y, this.z, 2 + k * 5, [0.9, 0.86, 0.78]); g.fx.dust(this.x, this.y + 0.1, this.z, Math.round(6 + k * 14), [0.6, 0.56, 0.5], 3 + k * 4, 1 + k); g.audio.slam(this.x, this.z); g.cam.shake(0.25 + k * 0.45); }
  /** Flying goes where the player looks. Walls and roofs stop it, and it never leaves the city. */
  private soar(dt: number, active: boolean, gy: number) {
    const g = this.g, i = g.input, on = active && !this.reel, f = g.cam.yaw, s = Math.sin(f), c = Math.cos(f), k = Math.cos(g.cam.pitch), my = on ? i.moveY : 0, mx = on ? i.moveX : 0, up = on ? +i.down('jump') - +i.down('crouch') : 0, v = this.aloft ? g.hero.flight * (on && i.down('sprint') ? 1 : 0.34) : Math.min(75, (on && i.down('sprint') ? 38 : 13) * (1 + (g.speedster?.on || 0) * 0.4)), a = 1 - Math.exp(-7 * dt); this.vx += ((s * k * my - c * mx) * v - this.vx) * a; this.vz += ((c * k * my + s * mx) * v - this.vz) * a; this.vy += ((Math.sin(g.cam.pitch) * my + up) * v - this.vy) * a; const F = g.fight; if (F.busy) { this.vx = F.vx; this.vy = F.climb; this.vz = F.vz; }
    const fall = -this.vy, low = this.sail(dt, gy);
    this.speed = Math.hypot(this.vx, this.vz); this.stance = low > 0.3 ? 'air' : 'ground'; this.coyote = this.stance === 'air' ? -1 : 0.12; if (this.aloft && (this.aloftT += dt) > 0.35 && this.stance === 'ground' && up <= 0) { this.aloft = false; this.impact(fall); } this.wantJump = 0; this.jam = 0; this.crouch = false; this.soft = this.flew = true; if (!this.aiming && !F.busy && !g.cam.first && Math.hypot(mx, my) > 0.1) this.heading = dampAngle(this.heading, Math.atan2(s * my - c * mx, c * my + s * mx), 8, dt);
  }
  /** Shooting forward with the whole body: which way, how far still, how fast, and how long until it begins. */
  comet: { d: readonly number[]; l: number; v: number; wait: number; hop: number } | null = null;
  hurl(d: readonly number[], l: number, v: number, wait: number) { this.comet = { d, l, v, wait, hop: this.aloft ? 0 : 0.09 }; this.leap = this.rope = this.clung = this.bolt = null; this.crouch = false; this.g.fight.stop(); }
  /** One step of that: drawn back for a moment, then straight ahead until it is over or something solid is in the way. */
  private streak(dt: number, gy: number) {
    const C = this.comet!, g = this.g; if (g.mode !== 'play' || !this.alive || this.tied || this.reel || this.interior || this.carry || this.stance === 'down' || this.stance === 'swim') { this.comet = null; return false; }
    const go = C.wait <= 0, k = Math.exp(-16 * dt); if (go) { const v = Math.min(C.v, C.l / dt); this.vx = C.d[0] * v; this.vy = C.d[1] * v + (C.hop > 0 ? 3.5 : 0); this.vz = C.d[2] * v; C.l -= v * dt; C.hop -= dt; } else { C.wait -= dt; this.vx *= k; this.vy = this.stance === 'air' ? this.vy * k : 0; this.vz *= k; }
    const want = Math.hypot(this.vx, this.vy, this.vz) * dt, x = this.x, y = this.y, z = this.z, low = this.sail(dt, gy), hit = go && want > 0.05 && Math.hypot(this.x - x, this.y - y, this.z - z) < want * 0.35; this.speed = go ? C.v : Math.hypot(this.vx, this.vz); this.stance = go || low > 0.3 ? 'air' : 'ground'; this.coyote = this.stance === 'air' ? -1 : 0.12; this.wantJump = this.jam = 0; this.soft = this.flew = true; if (Math.hypot(C.d[0], C.d[2]) > 0.1) this.heading = Math.atan2(C.d[0], C.d[2]);
    if (hit) { this.vx = -C.d[0] * 6; this.vy = this.aloft ? -C.d[1] * 6 : 3.5; this.vz = -C.d[2] * 6; g.fx.ring(this.x, this.y + 0.8, this.z, 2.4, [0.9, 0.86, 0.78]); g.fx.dust(this.x, this.y + 0.8, this.z, 12, [0.6, 0.56, 0.5], 4, 1); g.audio.slam(this.x, this.z); g.cam.shake(0.45); } else if (go && C.l <= 0.01) { const v = this.aloft ? 16 : 9; this.vx = C.d[0] * v; this.vy = C.d[1] * v; this.vz = C.d[2] * v; } if (hit || (go && C.l <= 0.01)) this.comet = null; return true;
  }
  /** Through the air at the speed they have. Walls, roofs and the city's limits stop them. Gives back how high above anything solid they are. */
  private sail(dt: number, gy: number) {
    const W = this.walk, under = (x: number, z: number) => Math.max(this.y < gy - 0.5 ? groundHeight(x, z) : groundHeight(x, z, this.y + 1), WATER_Y) + 0.02, ox = this.x, oz = this.z; W.x = this.x; W.y = this.y; W.z = this.z;
    const m = W.fly(clamp(this.vx * dt, BOUNDS.minX - ox, BOUNDS.maxX - ox) / dt, Math.min(this.vy, (CEILING - this.y) / dt), clamp(this.vz * dt, BOUNDS.minZ - oz, BOUNDS.maxZ - oz) / dt, dt, under), slow = (v: number, d: number) => (Math.abs(d) < Math.abs(v * dt) * 0.4 ? v * 0.5 : v); this.x = W.x; this.y = W.y; this.z = W.z; this.vx = slow(this.vx, m.x); this.vy = slow(this.vy, m.y); this.vz = slow(this.vz, m.z); return Math.min(this.y - under(this.x, this.z), this.y - W.under(this.x, this.z, 0.1));
  }
  /** The line a hero swings on: where it holds, and how long it still is. */ rope: { x: number; y: number; z: number; l: number } | null = null; private gripped = false;
  /** Somewhere to throw the line: what the camera points at, or else the nearest thing high enough ahead. */
  private hook() {
    const g = this.g, c = g.cam, y = this.y + HANDS, most = POWERS.get('line')!.reach!; for (const p of [c.pitch, 0.95, 0.75, 0.55, 0.4]) for (const a of [0, 0.3, -0.3, 0.65, -0.65, 1, -1]) { const k = Math.cos(p), dx = Math.sin(c.yaw + a) * k, dy = Math.sin(p), dz = Math.cos(c.yaw + a) * k, t = g.phys.cast(this.x, y, this.z, dx, dy, dz, most); if (t > 5 && dy * t > 4) return { x: this.x + dx * t, y: y + dy * t, z: this.z + dz * t }; } return null;
  }
  /** Swinging on a line, for as long as the button is held. Gives back whether that is what happened in this step. */
  private sway(dt: number, active: boolean, gy: number) {
    const g = this.g, i = g.input, hold = active && !!g.hero?.has('line') && i.down('aim') && !WEAPONS[this.weapon].mag && !this.interior && !this.reel && !this.carry && !this.ball && !this.busy && this.stance !== 'down' && !g.fight.busy;
    if (hold && !this.gripped && !this.rope) { const a = this.hook(); if (!a) { if (!this.unhooked) { this.unhooked = true; g.hud.toast('Nothing to swing from here. Look for tall buildings'); } } else if (g.hero.spend('line', a)) { this.rope = { ...a, l: Math.hypot(a.x - this.x, a.y - this.y - HANDS, a.z - this.z) }; this.leap = null; this.clung = null; this.crouch = false; g.audio.whoosh(); if (this.stance !== 'air') this.vy = 7; } }
    this.gripped = hold; const R = this.rope; if (!R) return false;
    if (!hold || (this.wantJump > 0 && this.stance === 'air')) { this.rope = null; this.vy += this.wantJump > 0 ? 9 : 3; this.wantJump = 0; this.stance = 'air'; this.coyote = -1; this.leap = { x: this.vx, z: this.vz, t: 6 }; return false; }
    const s = Math.sin(g.cam.yaw), c = Math.cos(g.cam.yaw), my = i.moveY, mx = i.moveX; this.vy -= 21 * g.phys.pull * dt; this.vx += (s * my - c * mx) * 11 * dt; this.vz += (c * my + s * mx) * 11 * dt; R.l = Math.max(6, R.l - (i.down('sprint') ? 16 : 2.5) * dt);
    const hy = this.y + HANDS, x = this.x + this.vx * dt - R.x, y = hy + this.vy * dt - R.y, z = this.z + this.vz * dt - R.z, d = Math.hypot(x, y, z); if (d > R.l) { const k = R.l / d; this.vx = (R.x + x * k - this.x) / dt; this.vy = (R.y + y * k - hy) / dt; this.vz = (R.z + z * k - this.z) / dt; } const v = Math.hypot(this.vx, this.vy, this.vz); if (v > 48) { this.vx *= 48 / v; this.vy *= 48 / v; this.vz *= 48 / v; }
    const low = this.sail(dt, gy); this.speed = Math.hypot(this.vx, this.vz); this.stance = low > 0.3 ? 'air' : 'ground'; this.coyote = -1; this.wantJump = 0; this.jam = 0; this.crouch = false; this.soft = this.flew = true; if (this.speed > 1.5) this.heading = dampAngle(this.heading, Math.atan2(this.vx, this.vz), 6, dt); return true;
  }
  private unhooked = false; /** Holding on to a wall, and which way it is. */ clung: { x: number; z: number } | null = null; private unhand = 0;
  /** Getting around something that sticks out of the wall, like an awning: how far out its edge is, how high its top is, where the way around it began, and for how long already. */ private ledge: { out: number; top: number; t: number; x: number; z: number } | null = null;
  /** Something is right above the head. Where its edge is, if that can be reached by hand. */
  private edge(wx: number, wz: number) {
    const P = this.g.phys, h = this.y + 1.5; if (P.cast(this.x, h, this.z, 0, 1, 0, 0.75) < 0) return null; const free = P.cast(this.x, h - 0.5, this.z, -wx, 0, -wz, 4); let last = 0;
    for (let d = 0.3; d <= 3.3 && (free < 0 || d + 0.4 < free); d += 0.3) { const x = this.x - wx * d, z = this.z - wz * d; if (P.cast(x, h, z, 0, 1, 0, 0.9) >= 0) { last = d; continue; } if (P.cast(x - wx * 0.3, h, z - wz * 0.3, 0, 1, 0, 3) >= 0) return null; const ix = this.x - wx * last, iz = this.z - wz * last, down = P.cast(ix, h + 3.2, iz, 0, -1, 0, 3.2), top = down > 0.05 ? h + 3.2 - down : 0; return top > h ? { out: d + 0.38, top, t: 0, x: this.x, z: this.z } : null; }
    return null;
  }
  /** Hand over hand to the edge, up past it, and back to the wall. Crouch lets go and jump leaps off, as on a wall. */
  private round(dt: number, w: { x: number; z: number }, L: NonNullable<Player['ledge']>) {
    const drop = this.g.input.down('crouch'); if ((L.t += dt) > 5 || drop || this.wantJump > 0) { this.unhand = 0.5; this.vy = -2; this.vx = this.vz = 0; if (!drop && this.wantJump > 0) { this.wantJump = 0; this.vy = 9; this.leap = { x: -w.x * 9, z: -w.z * 9, t: 0.6 }; this.vx = this.leap.x; this.vz = this.leap.z; this.g.audio.whoosh(); } return; } const go = this.g.input.moveY > 0.3 ? 1 : 0, off = (this.x - L.x) * -w.x + (this.z - L.z) * -w.z, over = this.y > L.top + 0.12;
    if (over) { this.unhand = 0.12; this.vy = 1.5; this.leap = { x: w.x * 5, z: w.z * 5, t: 0.35 }; this.vx = this.leap.x; this.vz = this.leap.z; this.stance = 'air'; this.coyote = -1; this.jam = 0; return; }
    const v = off < L.out - 0.04 ? go * Math.min(4, (L.out - off) * 14) : 0; this.vx = -w.x * v; this.vz = -w.z * v; this.grip = v ? 0 : go * 4.5; this.clung = w; this.ledge = L; this.leap = null; this.stance = 'air'; this.coyote = -1; this.wantJump = 0; this.jam = 0;
  }
  /** Climbing like nobody should be able to: up, down and along a wall, or still. Jump leaps off it and crouch lets go. */
  private scale(dt: number, active: boolean, mx: number, mz: number, mag: number) {
    const g = this.g, i = g.input, was = this.clung, ledge = this.ledge; this.clung = this.ledge = null; this.unhand = Math.max(0, this.unhand - dt); if (!g.hero?.has('climb') || !active || this.interior || this.aiming || this.unhand > 0 || this.bolt || this.carry || this.planted || this.ball || this.busy || this.stance === 'swim' || this.stance === 'down' || g.fight.busy) return;
    if (was && ledge) return this.round(dt, was, ledge);
    const to = was ?? (mag > 0.4 ? { x: mx / mag, z: mz / mag } : null); if (!to) return; const f = g.phys.face(this.x, this.y + 0.9, this.z, to.x, 0, to.z, was ? 1.1 : 0.75);
    if (!f || Math.abs(f.ny) > 0.35 || -(to.x * f.nx + to.z * f.nz) < 0.6) { if (was && this.grip > 0.5) { this.vy = 7.5; this.leap = { x: was.x * 4.5, z: was.z * 4.5, t: 0.5 }; this.vx = this.leap.x; this.vz = this.leap.z; this.unhand = 0.3; } return; } // over the edge
    if (was && this.wantJump > 0) { this.wantJump = 0; this.unhand = 0.4; this.vy = 12; this.leap = { x: -was.x * 9, z: -was.z * 9, t: 0.7 }; this.vx = this.leap.x; this.vz = this.leap.z; g.audio.whoosh(); return; } if (was && i.down('crouch')) { this.unhand = 0.5; this.vy = -2; return; }
    const up = was ? i.moveY : 1; if (this.stance === 'ground' && up <= 0) return; const n = Math.hypot(f.nx, f.nz) || 1, wx = -f.nx / n, wz = -f.nz / n, v = i.down('sprint') ? 10 : 5, side = was ? (-Math.cos(g.cam.yaw) * wz - Math.sin(g.cam.yaw) * wx) * i.moveX * v : 0;
    if (was && up > 0.3 && (this.ledge = this.edge(wx, wz))) { this.clung = was; this.grip = this.vx = this.vz = 0; return; }
    this.clung = { x: wx, z: wz }; this.grip = up * v; this.vx = wx * 2.5 + wz * side; this.vz = wz * 2.5 - wx * side; this.leap = null; this.stance = 'air'; this.coyote = -1; this.wantJump = 0; this.jam = 0;
  }
  /** Vanish here and appear where the camera points, once the city has agreed. */
  blink() {
    const g = this.g, c = g.cam, k = Math.cos(c.pitch), dx = Math.sin(c.yaw) * k, dy = Math.sin(c.pitch), dz = Math.cos(c.yaw) * k, ey = this.y + 1.5, most = POWERS.get('blink')!.reach! - 1, h = g.phys.cast(this.x, ey, this.z, dx, dy, dz, most), t = h < 0 ? most : Math.max(0, h - 0.9); if (!this.alive || this.vehicle || this.interior || this.busy || this.pin || this.carry || this.stance === 'down') return;
    const x = clamp(this.x + dx * t, BOUNDS.minX, BOUNDS.maxX), z = clamp(this.z + dz * t, BOUNDS.minZ, BOUNDS.maxZ), y = Math.min(CEILING, Math.max(ey + dy * t, groundHeight(x, z, ey + dy * t + 0.5) + 0.3)); if (g.hero.spend('blink', { x, y, z })) { g.fx.ring(this.x, this.y + 0.9, this.z, 2.2, [0.9, 0.95, 1]); g.audio.whoosh(); }
  }
  /** The city's answer to a blink: the spot, or nothing if it said no. */
  appear(m: { x: number; y: number; z: number } | null) {
    if (!m || !this.alive || this.vehicle || this.interior) return; const g = this.g, d = g.phys.cast(m.x, m.y + 0.2, m.z, 0, -1, 0, 1.9), y = d < 0 ? Math.max(m.y - 1.2, groundHeight(m.x, m.z, m.y) + 0.02) : m.y + 0.2 - d + 0.02; this.rope = null; this.clung = null; this.leap = null; this.carried(m.x, y, m.z); this.prev.set(m.x, y, m.z); this.vx = this.vz = 0; this.vy = Math.min(0, this.vy); this.soft = this.flew = true; g.fx.ring(m.x, y + 0.9, m.z, 2.8, [0.9, 0.95, 1]); g.audio.zap(0.7); g.cam.shake(0.15);
  }
  /** Flying is over. Anyone inside a wall is put outside it. */
  private touchDown() { this.flew = false; const g = this.g; if (this.x > 1500 || !g.nav.inside(this.x, this.z, 0.3)) return; const top = 400 - g.phys.cast(this.x, 400, this.z, 0, -1, 0, 400, G_STATIC); if (this.y > top - 0.4) return; const q = { x: this.x, z: this.z }; g.nav.pushOut(q, 0.5); this.carried(q.x, groundHeight(q.x, q.z) + 0.02, q.z); this.prev.set(this.x, this.y, this.z); this.vx = this.vy = this.vz = 0; }
  /** A car that ends up overlapping the player slides them out of its nearest side instead of pinning them. */
  private squeezeOut(dt: number) {
    for (const v of this.g.vehicles) {
      if (Math.abs(v.x - this.x) > 5 || Math.abs(v.z - this.z) > 5 || this.y > v.y + 0.5 || this.y < v.y - 1.4) continue; const h = v.touch(this.x, this.z, 0.26); if (!h) continue;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), side = v.spec.wid / 2 + 0.3 - Math.abs(h.l), end = v.spec.len / 2 + 0.3 - Math.abs(h.f), k = Math.min(1, dt * 9), q = { x: this.x, z: this.z };
      if (side < end) { const d = (Math.sign(h.l) || 1) * side * k; q.x += c * d; q.z -= s * d; } else { const d = (Math.sign(h.f) || 1) * end * k; q.x += s * d; q.z += c * d; }
      if (!this.g.nav.inside(q.x, q.z, 0.3)) { this.x = q.x; this.z = q.z; }
    }
  }
  tumble(t: number) { this.stance = 'down'; this.downT = t; }
  knock(vx: number, vz: number, dmg: number) { if (this.stance === 'down' || !this.alive) return; this.tumble(1.5); this.vx = vx; this.vz = vz; this.vy = 4; this.stance = 'down'; this.hurt(dmg); }

  frame(dt: number, alpha: number) {
    const g = this.g, i = g.input, r = this.rig; let v = this.vehicle; this.lastHit += dt; if (this.alive && this.lastHit > 7 && this.hp < 50) this.hp = Math.min(50, this.hp + dt * 4); if (v) this.pos.copy(v.pos); else this.pos.set(this.prev.x + (this.x - this.prev.x) * alpha, this.prev.y + (this.y - this.prev.y) * alpha, this.prev.z + (this.z - this.prev.z) * alpha);
    const ride = !v && g.rail.ride ? g.rail.at(alpha) : null; if (ride) { this.pos.set(ride.x, ride.y, ride.z); this.heading = ride.h; } const H = !v && g.company.hand ? g.company.lead(dt) : null; if (H) { this.pos.set(H.x, this.y, H.z); this.heading = H.h; this.speed = H.speed; }
    this.cool -= dt; r.weapon = this.ball ? 'fists' : this.weapon; r.crouch = this.crouch; r.speed = v ? 0 : this.climbing ? 11 : this.clung ? Math.hypot(this.grip, this.speed) : Math.min(this.speed, this.aloft || this.rope || this.comet ? 60 : g.speedster?.on || g.hero?.sprint ? 14 : 9); /* legs only go so fast */ r.steep = this.climbing && !v ? 1 : 0; r.lean = 0; this.visible = true; const play = g.mode === 'play' && this.alive && !this.cheat.held && !this.tied; g.feats?.press(dt, play && !v && !ride && !H && !this.guest);
    const spare = g.hero?.slot('reload') || (g.speedster?.on ? 'dash' : ''); if (play && !v && spare === 'dash' && i.hit('reload') && !this.gunEmpty) this.wantDash = 0.14; if (play && !v && i.hit('sight') && g.hero?.slot('sight') === 'blink') this.blink(); g.hero?.tick(dt); if (play) { if (i.hit('enter')) v ? this.exit() : this.guest || ride ? 0 : this.tryEnter(); if (i.hit('next')) this.cycle(1); if (i.hit('prev')) this.cycle(-1); WEAPON_ORDER.forEach((w, k) => { if (i.hit(('w' + (k + 1)) as 'w1')) this.select(w); }); const w = WEAPONS[this.weapon], st = profile.getState().weapons[this.weapon]; if (!v && !this.busy && !this.pin && (i.hit('walk') || (i.hit('reload') && !spare && this.reloadT <= 0 && walkKey({ gun: w.mag > 0, full: !st || st.mag >= w.mag, spare: st?.ammo || 0, fighting: this.threatened, aiming: this.aiming })))) { this.strolling = !this.strolling; this.strolled = -1; g.hud.toast(this.strolling ? 'Walking' : 'Jogging'); } }
    if (this.guest) return this.along(dt);
    if (this.aboard || v?.berth) { this.board(dt, play); v = this.vehicle; if (v) this.pos.copy(v.pos); }
    if (v) { this.drive(v, dt, play); g.fight.update(dt, false, 0, 0); v = this.vehicle; } else { if (play && i.hit('jump')) this.wantJump = 0.14; if (play && i.hit('crouch') && !this.interior && !ride && !g.feats?.load && !(g.fight.heat > 0 && WEAPONS[this.weapon].mag === 0)) this.crouch = !this.crouch; this.arms(dt, play); }
    r.strafe = g.cam.first && !this.pin && !this.busy && !v && !H; if (r.strafe && !g.fight.busy && this.alive && (this.stance === 'ground' || this.stance === 'air')) this.heading = dampAngle(this.heading, g.cam.yaw, 20, dt); r.carry = this.carry && !v; const pin = this.pin ?? g.rail.pose; r.held = v || pin || this.ball || this.stance !== 'ground' ? 0 : g.phone.hold; r.filming = !!g.phone.lens; if (r.held === 2 && Math.abs(this.speed) < 1) this.heading = dampAngle(this.heading, g.cam.yaw, 14, dt);
    const seat = v || this.aboard; r.perch = seat ? perchIn(seat, this.look.scale, r.perch) : null; r.stance = !this.alive ? 'dead' : this.aboard ? 'board' : pin && !v ? pin.stance : v ? (astride(v.spec) ? 'ride' : 'sit') : this.rope && this.stance === 'air' ? 'swing' : this.clung ? 'cling' : (this.aloft || (this.comet && this.comet.wait <= 0)) && this.stance === 'air' ? 'soar' : this.stance === 'air' && !this.climbing && (this.vy < 6.9 || !!g.speedster?.on) && this.coyote < -0.05 ? 'air' : this.stance === 'swim' ? 'swim' : this.stance === 'down' ? 'down' : g.arresting ? 'arrest' : 'move'; if (this.stance === 'down') r.flail = 0.6; if (this.clung) this.heading = dampAngle(this.heading, Math.atan2(this.clung.x, this.clung.z), 16, dt); if (pin && !v) { r.speed = pin.speed || 0; r.effort = pin.effort || 0; r.crouch = false; this.heading = dampAngle(this.heading, pin.h, 14, dt); r.seat = pin.y || 0.56; } if (this.climbing && !v) { this.heading = dampAngle(this.heading, Math.atan2(this.wall.x, this.wall.z), 16, dt); this.slope = damp(this.slope, 1, 12, dt); } else this.slope = damp(this.slope, 0, 9, dt); if (this.slope > 0.01 && !v) { this.pos.x -= this.wall.x * 0.55 * this.slope; this.pos.z -= this.wall.z * 0.55 * this.slope; } const lift = pin && !v ? pin.y || 0 : 0; this.raise = v || (pin && pin.stance !== 'lounge' && pin.stance !== 'recline') ? lift : damp(this.raise, lift, 6, dt); if (!v) { this.pos.y += this.raise; if (this.lag.lengthSq() > 1e-5) { this.lag.multiplyScalar(Math.exp(-5.5 * dt)); this.pos.x += this.lag.x; this.pos.z += this.lag.z; } } if (v) { this.heading = v.heading; this.visible = astride(v.spec); } else if (this.aboard) { const o = r.place, q = this.aboard.point(o.x, 0, o.z); this.heading = wrapAngle(this.aboard.heading + o.yaw); this.pos.set(q.x, q.y + (r.perch?.floor(o.x, o.z) ?? 0), q.z); r.under = [0, 0]; } else if (pin?.y || this.raise > 0.03) r.under = [-this.raise, -this.raise]; else if (ride) r.under = [0, 0]; else footing(r, this.pos.x, this.pos.y, this.pos.z, this.heading, g.footing); r.update(dt); if (seat?.berth) this.holdDoor(seat); if (v) r.pitch = 0; else if (r.steps !== this.heard) { this.heard = r.steps; if (!pin && !this.crouch && this.stance === 'ground') g.audio.step(this.z < 345, this.speed > 3); } // heard as each foot lands
  }
  private arms(dt: number, play: boolean) {
    const g = this.g, i = g.input, id = this.weapon, w = WEAPONS[id], gun = w.mag > 0, r = this.rig, can = play && (this.stance === 'ground' || ((this.cheat.fly || this.aloft) && this.stance === 'air')) && !this.interior && !this.busy && !g.rail.ride && !this.pin && !this.carry && !this.ball && !g.company.linked; this.aimHold = Math.max(0, this.aimHold - dt); this.brawl(dt, play && !gun); const fire = can && (w.auto ? i.down('fire') || i.hit('fire') : i.hit('fire')); if (fire && gun) this.aimHold = 0.9; this.aiming = can && gun && (i.down('aim') || this.aimHold > 0); r.aim = this.aiming ? 1 : 0; r.aimPitch = g.cam.pitch + 0.03; if (this.aiming) this.heading = dampAngle(this.heading, g.cam.yaw, 22, dt);
    const st = profile.getState().weapons[id]; if (gun && st) {
      if (this.reloadT > 0) { this.reloadT -= dt; r.reload = 1; if (this.reloadT <= 0) { const n = Math.min(w.mag - st.mag, st.ammo); profile.setState((s) => ({ weapons: { ...s.weapons, [id]: { mag: st.mag + n, ammo: st.ammo - n } } })); } } else r.reload = 0; const need = st.mag < w.mag && st.ammo > 0 && this.reloadT <= 0; if (can && need && (i.hit('reload') || (fire && st.mag === 0))) { this.reloadT = w.reload; g.audio.reload(); return; } if (fire && this.cool <= 0 && this.reloadT <= 0) { if (st.mag <= 0) { g.audio.dry(); this.cool = 0.3; return; } if (Math.abs(wrapAngle(g.cam.yaw - this.heading)) > 0.6) return; this.cool = w.rate; this.shoot(w.id, 1.42); }
    } else r.reload = 0;
  }
  /** Fists, bat and saber: hand the buttons to the fighting system. */
  private brawl(dt: number, play: boolean) {
    const g = this.g, i = g.input, F = g.fight, can = play && (this.stance === 'ground' || this.stance === 'air') && !this.interior && !this.busy && !g.rail.ride && !this.pin && !this.carry && !this.sport && !g.arresting && !g.company.linked, stuck = this.reel > 0, s = Math.sin(g.cam.yaw), c = Math.cos(g.cam.yaw), mx = s * i.moveY - c * i.moveX, mz = c * i.moveY + s * i.moveX;
    if (can) { if (i.hit('fire') && !stuck && !g.feats?.hands) F.press('light'); if (i.hit('aim') && !stuck && !g.hero?.slot('aim')) F.press('heavy'); if (((i.hit('reload') && this.threatened && !g.speedster?.on && !g.hero?.slot('reload')) || (F.heat > 0 && i.hit('crouch'))) && this.stamina > 8 && F.dodge(mx, mz)) this.stamina -= 8; } F.update(dt, can, mx, mz);
  }
  /** What the crosshair covers: how far to look, how far away to aim when nothing is there, and how far off thumbs and sticks get a little help. */
  sighted(far: number, miss = far, help = far): Sighted {
    const g = this.g, c = g.cam, cp = Math.cos(c.pitch), dx = Math.sin(c.yaw) * cp, dy = Math.sin(c.pitch), dz = Math.cos(c.yaw) * cp, s0 = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z) * 0.9, ox = c.pos.x + dx * s0, oy = c.pos.y + dy * s0, oz = c.pos.z + dz * s0, h = g.combat.hitscan(ox, oy, oz, dx, dy, dz, far, 'player', this.vehicle), t = h ? h.t : miss, out: Sighted = { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, dx, dy, dz, hit: h ? { npc: h.npc, other: h.other, vehicle: h.vehicle } : null };
    if (g.input.device === 'mouse') return out; let best = 0.985, n0: Rival | null = null; for (const n of [...g.npcs.filter((q) => q.hostile), ...g.company.near(help).filter((r) => g.company.foe(r))]) { const x = n.x - ox, y = n.y + 1.15 - oy, z = n.z - oz, l = Math.hypot(x, y, z), d = (x * dx + y * dy + z * dz) / l; if (l < help && d > best && g.nav.clear(this.x, this.z, n.x, n.z)) { best = d; n0 = n; } } if (n0) { out.x = n0.x; out.y = n0.y + 1.15; out.z = n0.z; out.hit = n0 instanceof Npc ? { npc: n0 } : { other: n0 }; } return out;
  }
  /** Shots leave the muzzle toward whatever the crosshair covers. */
  private shoot(id: WeaponId, height: number) {
    const g = this.g, w = WEAPONS[id], c = g.cam, { x: ax, y: ay, z: az } = this.sighted(160, 120, w.range);
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), mx = this.pos.x + sy * 0.7 - cy * 0.16, my = this.pos.y + (this.crouch ? height - 0.45 : height), mz = this.pos.z + cy * 0.7 + sy * 0.16, dx = ax - mx, dy = ay - my, dz = az - mz, l = Math.hypot(dx, dy, dz) || 1; const st = profile.getState().weapons[id]!; profile.setState((s) => ({ weapons: { ...s.weapons, [id]: { ...st, mag: st.mag - 1 } } })); this.rig.recoil = 1; this.acts++; c.pitch += w.kick * rand(0.6, 1.1); c.yaw += w.kick * rand(-0.45, 0.45); c.shake(w.kick * 5); g.combat.fire('player', w, mx, my, mz, dx / l, dy / l, dz / l, w.spread * (g.input.down('aim') ? 0.6 : 1.7) * (1 + Math.min(this.speed, 6) * 0.15), 1, this.vehicle); g.crime('gunfire', 0.55, this.x, this.z);
  }
  readonly pedals = new Pedals(); private hints = 0; private waitT = 0;
  /** Say once how the brake works, and once why the car slowed down by itself. */
  private hint(dt: number, brake: number) { const P = this.pedals, H = this.g.hud; this.waitT = P.waiting && brake > 0.05 ? this.waitT + dt : 0; if (this.waitT > 1.5 && !(this.hints & 1)) { this.hints |= 1; H.toast('Let go and press again to drive backwards'); } if (P.helping && !(this.hints & 2)) { this.hints |= 2; H.toast('Your car brakes for others. Turn this off in Settings'); } }
  private drive(v: Vehicle, dt: number, play: boolean) {
    const g = this.g, i = g.input; this.aiming = false; this.rig.aim = 0; if (this.leaving) { v.throttle = 0; v.brakeIn = 1; v.steer = damp(v.steer, 0, 8, dt); v.hand = Math.abs(v.speed) < 3; if (Math.abs(v.speed) < 0.7) this.stepOut(v); return; } if (!play) { v.throttle = 0; v.brakeIn = g.mode === 'over' ? 0 : 1; v.steer = 0; v.hand = false; return; } const gas = i.gas, br = i.brake; const keys = i.device === 'mouse', hand = i.down('jump'); v.steer = turnWheel(v.steer, keys ? (Math.abs(i.moveX) > 0.3 ? -Math.sign(i.moveX) : 0) : -i.moveX, v.speed, dt, !keys); v.hand = hand; /* no help for someone on the run */ this.pedals.press(v, gas, br, settings.getState().assist && !hand && !g.wanted.stars ? g.drive?.obstacles : undefined); this.hint(dt, br); if (v.siren && v.spec.role !== 'police') v.siren = 0;
    if (v.grounded === 0 && v.body) { const a = v.body.angvel(), k = 2.6 * dt; v.body.setAngvel({ x: a.x + Math.cos(v.heading) * (gas - br) * k, y: a.y - i.moveX * k * 0.8, z: a.z - Math.sin(v.heading) * (gas - br) * k }, true); } if (i.hit('lights')) { g.lights = g.lights === 'auto' ? 'on' : g.lights === 'on' ? 'off' : 'auto'; g.hud.toast('Headlights: ' + g.lights); } if (v.spec.role === 'police' && i.hit('horn')) { v.siren = v.siren ? 0 : 1; }
    if (v.flipped > 1.4) { v.teleport(v.x, v.z, v.heading, v.y + 0.6); v.flipped = 0; } if (v.dead) this.exit(true); const w = WEAPONS[this.weapon], st = profile.getState().weapons[this.weapon]; if (st && this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const n = Math.min(w.mag - st.mag, st.ammo); profile.setState((s) => ({ weapons: { ...s.weapons, [w.id]: { mag: st.mag + n, ammo: st.ammo - n } } })); } return; }
    if ((w.id === 'pistol' || w.id === 'smg') && st && i.device !== 'pad' && this.cool <= 0 && (w.auto ? i.down('fire') : i.hit('fire'))) { if (!st.mag) { if (st.ammo) { this.reloadT = w.reload; g.audio.reload(); } return; } this.cool = w.rate; this.shoot(w.id, v.spec.ht * 0.85); }
  }
  /** Sitting in somebody else's vehicle, or on the way in or out: they do the driving. */
  private along(dt: number) {
    const G = this.guest!, g = this.g, v = G.v, r = this.rig; this.leapT -= dt; this.aiming = false; r.strafe = r.carry = r.filming = false; g.fight.update(dt, false, 0, 0); if (v.dead || v.sunk || !g.vehicles.includes(v)) return this.exit(true); G.haste = hurried(g) ? 1.3 : 1; G.update(dt, r, this.look.scale); if (G.gone) return this.landed(); r.update(dt); G.after(r);
    if (!G.act && this.aboard) { this.aboard = null; this.vehicle = v; g.onEnter(v); } this.stance = 'ground'; r.pitch = 0; const c = G.view(r, this.look); if (this.vehicle) { this.pos.copy(v.pos); this.heading = v.heading; this.visible = false; } else { const o = G.place, q = v.point(o.x, 0, o.z); this.heading = wrapAngle(c.heading); this.pos.set(q.x, q.y, q.z); }
  }
  /** The city gave the player seat `n` beside another player. */
  climb(v: Vehicle, n: number) { this.callOff(); this.stroll = null; this.crouch = false; this.g.tasks.cancel(); const G = new Guest(v, n), o = astray(v, G.seat, this.x, this.z, this.heading); this.g.lifts.hear(G); this.guest = G; this.aboard = v; this.leapT = 0; if (Math.hypot(o.x, o.z) < 1.8) { G.enter(o); this.rig.snap = false; } else this.rig.snap = true; }
  /** Time to get out of somebody else's vehicle: the driver left, or asked for it. */
  alight(): void { const G = this.guest; if (!G) return; if (Math.abs(G.v.speed) > SLOW) return this.exit(true); const was = this.vehicle; if (!G.leave()) return this.landed(); this.vehicle = null; this.aboard = G.v; if (was) this.g.onExit(was); }
  /** On the street again beside it. */
  private landed() {
    const G = this.guest; if (!G) return; const g = this.g, v = G.v, r = this.rig, s = G.seat, d = doorOf(v.spec, s), o = G.gone && !G.act && this.aboard ? G.place : d, was = this.vehicle, room = (q: { x: number; z: number }) => { const w = v.point(q.x, 0, q.z); return !g.nav.inside(w.x, w.z, 0.3); }, at = [o, d, { ...d, x: -d.x || v.spec.wid / 2 + 0.6 }, { x: 0, z: -v.spec.len / 2 - 0.7, yaw: 0 }].find(room) || o, q = v.point(at.x, 0, at.z).clone(); this.guest = null; this.vehicle = this.aboard = null; this.place(q.x, q.z, wrapAngle(v.heading + at.yaw), Math.min(Math.max(groundHeight(q.x, q.z, v.y + 1), v.y - 0.4), v.y + 0.6)); r.perch = null; r.snap = at !== o; r.y = -0.03; if (was) g.onExit(was);
  }
  nearestCar(r = 3.4): Vehicle | null { let b: Vehicle | null = null, bd = 1e9; for (const v of this.g.vehicles) { if (v.dead || v.sunk || Math.abs(v.x - this.x) > 8 || Math.abs(v.z - this.z) > 8 || Math.abs(v.y - this.y) > 2) continue; const h = v.touch(this.x, this.z, r - 1.4); if (!h) continue; const d = Math.hypot(h.f - 0.2, Math.max(0, Math.abs(h.l) - v.spec.wid / 2)); if (d < bd) { bd = d; b = v; } } return b; }
  private tryEnter() {
    if (this.bound) return this.callOff(); this.stroll = null; this.g.company.loose(); if (this.pin || this.carry || this.aboard || this.interior || this.stance === 'swim' || this.stance === 'down') return; const g = this.g, v = this.nearestCar(); if (!v || v.berth) return; if (v.remote && !v.ghost?.free) { const n = g.lifts.offer(v), who = g.net.nameOf(v.remote); if (n) { if (g.missions.active || g.jobs.now) { g.hud.toast(g.missions.active ? 'Finish your mission first' : 'Finish your shift first'); return; } this.crouch = false; this.bound = { v, side: 1, t: 0, brain: null, loose: false, seat: n }; return; } g.hud.toast(v.driver !== 'none' ? (Math.abs(v.speed) > SLOW ? `Wait until ${who} stops` : `There is no room beside ${who}`) : 'That belongs to another player'); return; } if (v.locked) { g.hud.toast('This vehicle is locked down'); return; } const ai = v.driver === 'ai'; if (ai && Math.abs(v.speed) > 5) return; if (v.ghost && !g.streets.claim(v)) return; const d = v.touch(this.x, this.z, 9), moto = astride(v.spec), far = !!d && d.l < -v.spec.wid / 2, side = v.spec.off ? 1 : moto ? (d && d.l < 0 ? -1 : 1) : ai ? (clearSide(g, v, 1) ? 1 : 0) : far && clearSide(g, v, -1) ? -1 : clearSide(g, v, 1) ? 1 : clearSide(g, v, -1) ? -1 : 0; /* the nearest door, except to pull someone out */ this.crouch = false; v.stand();
    if (!side) { this.take(v); return this.seat(v); } this.bound = { v, side, t: 0, brain: v.brain, loose: false }; if (ai) { v.brain = null; v.throttle = 0; v.brakeIn = 1; }
  }
  /** The last few steps up to someone who is waiting. */
  private amble(mx: number, mz: number) { const q = this.stroll!, pushed = Math.hypot(mx, mz) > 0.3; if (!pushed) q.loose = true; if ((pushed && q.loose) || !this.alive || this.stance !== 'ground') { this.stroll = null; return null; } const dx = q.x - this.x, dz = q.z - this.z, l = Math.hypot(dx, dz) || 1; if (q.brief && l < 0.06) { this.stroll = null; return null; } return { x: dx / l, z: dz / l, top: clamp(l * 5, 0, 2.8), face: l < 0.6 ? q.h : undefined }; }
  /** Changed their mind on the way to the door. */
  private callOff() { const b = this.bound; if (!b) return; this.bound = null; if (b.v.driver === 'ai' && !b.v.remote) { b.v.brain = b.brain; b.v.brakeIn = 0; } }
  /** Which way to walk to get to the door, around the car if need be. Starts getting in once there. */
  private toDoor(dt: number, mx: number, mz: number): { x: number; z: number; top: number; face?: number } | null {
    const b = this.bound!, v = b.v, g = this.g, moto = astride(v.spec), ride = b.seat ? seatFor(v.spec.id, b.seat) : null, to = ride ? doorOf(v.spec, ride) : besideOf(v.spec, b.side), s = Math.sin(v.heading), c = Math.cos(v.heading), dx = this.x - v.x, dz = this.z - v.z, at = { x: dx * c - dz * s, z: dx * s + dz * c }; b.t += dt; const pushed = Math.hypot(mx, mz) > 0.3; if (!pushed) b.loose = true;
    if ((pushed && b.loose) || !this.alive || v.dead || v.sunk || (ride ? !g.lifts.offer(v) : v.remote) || v.flipped > 0.3 || !g.vehicles.includes(v) || Math.hypot(dx, dz) > 12 || this.stance === 'swim' || this.stance === 'down') { this.callOff(); return null; }
    const slim = moto && !v.spec.off, n = around(at, to, slim ? 0.36 : v.spec.wid / 2 + 0.29, v.spec.len / 2 + (slim ? 0.05 : 0.29)), still = Math.abs(v.speed) < 0.8; if (ride && n.left < 0.13) { this.bound = null; this.vx = this.vz = 0; g.net.send({ t: 'ride', of: v.remote }); return null; } b.jam = this.speed < 0.35 && b.t > 0.35 ? (b.jam || 0) + dt : 0; const held = b.jam > 0.6 || b.t > 3.6; if (!ride && still && (n.left < 0.13 || (held && n.left < 1))) { this.start(v, b.side); return null; } if (!ride && still && held) { this.bound = null; this.take(v); this.seat(v); return null; } /* something is in the way: a pole, a wall, the next one in the row */ if (b.t > (ride ? 7 : 4.5)) { this.callOff(); return null; }
    const lx = n.x - at.x, lz = n.z - at.z, l = Math.hypot(lx, lz) || 1, k = 1 / l; return { x: (lx * c + lz * s) * k, z: (lz * c - lx * s) * k, top: clamp(n.left * 5, 0.7, hurried(g) || n.left > 2.6 ? 4.6 : 3.3), face: n.left < 0.55 ? v.heading + to.yaw : undefined };
  }
  /** At the door: from here the hands and feet follow the car. */
  private start(v: Vehicle, side: 1 | -1) {
    const to = spot(rigOf(v.spec.id), side, v.spec.off), s = Math.sin(v.heading), c = Math.cos(v.heading), dx = this.x - v.x, dz = this.z - v.z, ai = v.driver === 'ai', moto = astride(v.spec); this.bound = null; this.aboard = v; if (!ai) this.take(v); else if (moto) this.pull(v);
    v.berth = { act: moto ? 'mount' : ai ? 'jack' : 'in', t: 0, side, off: { x: (dx * c - dz * s - to.x) * side, z: dx * s + dz * c - to.z, yaw: wrapAngle(this.heading - v.heading - to.yaw) * side } }; this.rig.snap = false;
  }
  /** Taking what belongs to someone else does not go unnoticed. */
  private take(v: Vehicle) { const g = this.g; if (v.driver === 'ai') this.pull(v); else if (!v.stolen && !v.persistent) { g.stat('stolen'); g.crime('theft', 0.75, v.x, v.z); } v.stolen = true; }
  /** The driver has to get out. */
  private pull(v: Vehicle) {
    const g = this.g, cop = v.spec.role === 'police' || v.spec.role === 'swat', o = v.point(v.spec.wid / 2 + 0.9, 0, 0.2), n = new Npc(cop ? 'cop' : 'ped', o.x, o.z, g.crew(v), v.y); if (cop) { n.weapon = 'pistol'; n.cash = 0; } n.state = 'down'; n.t = 1.3; g.npcs.push(n, ...g.riding.bail(v)); v.driver = 'none'; v.brain = null; v.throttle = 0; v.stolen = true; g.crime(cop ? 'officer' : 'hijack', cop ? 2.4 : 1.1, v.x, v.z); g.stat('stolen'); if (Math.random() < 0.8) g.audio.yelp(v.x, v.z, n.female); return n;
  }
  /** Carry on getting in or out, and act on what happens along the way. */
  private board(dt: number, play: boolean) {
    const v = (this.aboard || this.vehicle)!, b = v.berth, g = this.g; if (!b) { this.aboard = null; return; } if (this.aboard && (v.dead || v.sunk || v.up < 0.4 || !this.alive)) return this.letGo(); const was = b.t, A = timing(b.act, rigOf(v.spec.id), seatOf(v.spec.id) || [0, 0, 0, 0]), at = (q: number) => was < q && b.t >= q; b.t += dt * (hurried(g) ? 1.5 : 1.18) * (this.vehicle && Math.abs(v.speed) > 2 ? 1.6 : 1); const J = b.act === 'jack' ? PULL.dur : 0;
    switch (b.act) {
      case 'in': case 'jack': if (at(0.28)) g.audio.carDoor(false, v.x, v.z); if (at(A.shut)) g.audio.carDoor(true, v.x, v.z); if (J && at(PULL.from)) { const was = g.poseIn(v); this.victim = this.pull(v); this.victim.state = 'hauled'; const r = this.victim.rig; r.a.set(was); r.y = -0.95; r.snap = false; } if (this.victim) this.haul(v, (b.t - PULL.from) / PULL.dur); if (b.side > 0) { if (at(A.free)) this.seat(v); } else if (b.t > 2) { b.act = 'over'; b.t = 0; break; } if (b.t >= A.dur) v.berth = null; break;
      case 'over': case 'mount': if (at(A.free)) this.seat(v); if (b.t >= A.dur) v.berth = null; break;
      case 'back': if (b.t >= A.dur) { b.act = 'out'; b.t = 0; } break;
      default: if (b.act === 'out') { if (at(0.22)) g.audio.carDoor(false, v.x, v.z); if (at(A.shut)) g.audio.carDoor(true, v.x, v.z); } if (b.t >= A.dur || (b.t >= A.free && play && Math.hypot(g.input.moveX, g.input.moveY) > 0.3)) this.letGo();
    }
  }
  private haul(v: Vehicle, u: number) {
    const n = this.victim!, p = this.rig.perch; if (!p) return; const h = hauled(p, clamp01(u)), q = v.point(h.x * p.side, h.y, h.z), r = n.rig; n.heading = v.heading + h.yaw * p.side; r.stance = 'haul'; r.effort = h.over; n.x = q.x; n.z = q.z; n.y = q.y; if (u < 1) return;
    const s = Math.sin(n.heading), c = Math.cos(n.heading); this.victim = null; n.state = 'down'; n.t = 1.3; n.y = q.y - 0.2; n.x = q.x + s * 0.93; n.z = q.z + c * 0.93; r.stance = 'down'; r.y = 0.13; r.pitch = -1.45; r.flail = 1; this.g.nav.pushOut(n, 0.4);
  }
  /** The door someone is using stands as far open as their hand has it. */
  private holdDoor(v: Vehicle) { const b = v.berth!; if (b.act !== 'over' && b.act !== 'back' && b.act !== 'mount' && b.act !== 'off') v.doors[b.side > 0 ? 0 : 1] = this.rig.place.door; }
  /** Back on their own feet, right where they are. */
  private letGo() { const v = this.aboard; if (!v) return; const o = this.rig.place, b = v.berth, q = v.point(o.x, 0, o.z).clone(), y = q.y + (this.rig.perch?.floor(o.x, o.z) ?? 0), out = Math.abs(o.x) < v.spec.wid / 2 + (v.spec.off ? 0.05 : 0.2) ? v.point((b?.side ?? 1) * (v.spec.wid / 2 + 0.6), 0, o.z).clone() : q; this.stopBoarding(); this.place(out.x, out.z, wrapAngle(v.heading + o.yaw), y); this.rig.snap = false; this.rig.perch = null; this.rig.y = -0.03; if (out !== q) this.lag.set(q.x - out.x, 0, q.z - out.z); }
  private stopBoarding() { this.callOff(); if (this.guest) this.exit(true); const v = this.aboard; this.aboard = null; this.leaving = false; if (v) v.berth = null; const n = this.victim; this.victim = null; if (n) { n.state = 'down'; n.t = 1; n.y = v ? v.y : n.y; } }
  /** Standing still: open the door and get out, on whichever side there is room. */
  private stepOut(v: Vehicle) {
    this.leaving = false; const g = this.g, moto = astride(v.spec), side = clearSide(g, v, 1) ? 1 : clearSide(g, v, -1) ? -1 : 0; if (!side) return this.exit(true); this.vehicle = null; this.aboard = v; v.driver = 'none'; v.throttle = v.steer = 0; v.brakeIn = 1; v.hand = false; v.persistent = v === g.lastOwned; v.berth = { act: moto ? 'off' : side > 0 ? 'out' : 'back', t: 0, side, off: { x: 0, z: 0, yaw: 0 } }; g.onExit(v);
  }
  seat(v: Vehicle) { this.bound = null; this.aboard = null; this.leaving = false; this.vehicle = v; v.driver = 'player'; v.brain = null; v.stolen = true; v.persistent = true; v.hand = false; v.brakeIn = 0; this.stance = 'ground'; this.g.onEnter(v); }
  /** Come off a bike that has gone down. */
  thrown() { const v = this.vehicle; if (!v) return; const vx = v.vx * 0.6 || 0, vz = v.vz * 0.6, sp = Math.hypot(v.vx, v.vz); this.exit(true); v.brakeIn = 0; this.vx = vx; this.vz = vz; this.vy = 2.5; this.tumble(1.5); this.hurt(4 + sp * 0.8); }
  exit(force = false): void {
    const G = this.guest; if (G) { const g = this.g, sp = Math.abs(G.v.speed), fast = sp > SLOW, vx = G.v.vx, vz = G.v.vz; if (force) { g.company.loose(); return this.landed(); } if (!this.vehicle) return; if (!fast) { g.company.loose(); return this.alight(); } if (this.leapT <= 0) { this.leapT = 4; g.hud.toast('Wait until it stops, or press again to jump out'); return; } g.company.loose(); this.landed(); this.vx = vx * 0.8; this.vz = vz * 0.8; this.tumble(1.5); this.hurt(Math.max(3, (sp - 7) * 1.5)); return; }
    const v = this.vehicle; if (!v) { if (force) { this.callOff(); this.letGo(); } return; } const g = this.g, sp = Math.abs(v.speed); if (!force && sp <= 6 && v.up > 0.8 && !v.sunk && !v.dead) { this.leaving = true; return; } this.leaving = false; v.berth = null; v.swing(0); this.vehicle = null; v.driver = 'none'; v.throttle = v.steer = 0; v.brakeIn = sp > 6 ? 0 : 1; v.hand = false; v.persistent = v === g.lastOwned; let q = v.point(v.spec.wid / 2 + 0.65, 0, 0.2).clone(); if (g.nav.inside(q.x, q.z, 0.35)) q = v.point(-v.spec.wid / 2 - 0.65, 0, 0.2).clone(); const y = Math.max(groundHeight(q.x, q.z, v.y + 1), v.y); this.place(q.x, q.z, v.heading, Math.min(y, v.y + 0.6)); g.audio.door(); g.onExit(v); if (sp > 8 && !force) { this.vx = v.vx * 0.8; this.vz = v.vz * 0.8; this.tumble(1.5); this.hurt((sp - 7) * 1.5); }
  }
}
