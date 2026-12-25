import * as THREE from 'three';
import { clamp, clamp01, damp, dampAngle, rand, wrapAngle } from '../core/math';
import { profile, type WeaponId } from '../core/store';
import { Rig, lookFrom, type CharView, type Look, type Stance } from '../render/characters';
import { WATER_Y, groundHeight } from '../world/citymap';
import { WEAPONS, WEAPON_ORDER } from './combat';
import { tireRate, toughness } from './economy';
import type { Game } from './game';
import { Npc } from './npc';
import { footing } from './footing';
import { G_CAR, G_STATIC } from './physics';
import { glide, hurried, paceOf } from './stride';
import { Walker } from './walker';
import type { Vehicle } from './vehicle';

/** Holds the player at a spot in a set pose: on a bench, a treadmill, a sofa, or at a workstation. */
export interface Pin { x: number; z: number; h: number; y?: number; stance: Stance; speed?: number; effort?: number }
export class Player implements CharView {
  pin: Pin | null = null; /** Which room, and whose, the player is in. Players only see others in the same one. */ inst = ''; carry = false; /** Counts punches and shots so other players see them. */ acts = 0;
  x = 0; y = 0; z = 0; heading = 0; speed = 0; hp = 100; armor = 0; stamina = 100; alive = true; crouch = false; aiming = false; stance: 'ground' | 'air' | 'swim' | 'down' = 'ground'; vehicle: Vehicle | null = null; interior: string | null = null; rig = new Rig(); look: Look; visible = true; pos = new THREE.Vector3();
  private prev = new THREE.Vector3(); private vx = 0; private vy = 0; private vz = 0; private walk: Walker; private coyote = 0; private wantJump = 0; private downT = 0; private lastHit = 99; private cool = 0; private reloadT = 0; private entering: { v: Vehicle; t: number; x: number; z: number } | null = null; private aimHold = 0; private jam = 0; /** Out of breath: a jog is all that is left until the runner lets go or recovers. */ private winded = false; /** How far a seat has lifted the body off the floor. */ private raise = 0; private heard = 0; private strolled = 0;
  constructor(private g: Game) {
    this.walk = new Walker(g.phys); this.look = lookFrom(profile.getState().look); this.refreshLook();
  }
  refreshLook() { this.look = lookFrom(profile.getState().look); const f = profile.getState().fit.power; this.look.bulk = Math.max(this.look.bulk, f * 0.007); }
  get weapon(): WeaponId { return profile.getState().weapon; }
  get reloading() { return this.reloadT > 0 ? 1 - this.reloadT / WEAPONS[this.weapon].reload : 0; }
  get busy() { return !!this.entering; }
  place(x: number, z: number, heading = this.heading, y = x > 1500 ? 0 : groundHeight(x, z)) { this.x = x; this.y = y + 0.02; this.z = z; this.heading = heading; this.vx = this.vy = this.vz = 0; this.prev.set(x, this.y, z); this.pos.copy(this.prev); this.walk.place(x, this.y, z); this.rig.snap = true; }
  /** Get up from a seat and step to a free spot, without the jump that placing someone makes. */
  getUp(x: number, z: number) { const r = this.raise, fx = this.pos.x, fz = this.pos.z; this.place(x, z, this.heading); this.rig.snap = false; this.raise = r; this.lag.set(fx - x, 0, fz - z); }
  private lag = new THREE.Vector3();
  hurt(n: number, fx?: number, fz?: number) {
    if (!this.alive || this.g.mode !== 'play' || this.g.god || (this.g.fight.safe && fx !== undefined)) return; n *= toughness(); this.g.tasks?.cancel(); const a = Math.min(this.armor, n * 0.7); this.armor -= a; this.hp -= n - a; this.lastHit = 0; this.rig.hit = 1; this.g.hud.hurt(n, fx, fz); this.g.cam.shake(clamp01(n / 45)); if (this.hp <= 0) { this.hp = 0; this.alive = false; this.g.downed(); }
  }
  /** Hit within the last few seconds. */
  get sore() { return this.lastHit < 6; }
  heal(n: number) { this.hp = Math.min(100, this.hp + n); }
  revive() { this.alive = true; this.hp = 100; this.stance = 'ground'; this.rig.stance = 'move'; this.rig.pitch = 0; this.stamina = 100; this.entering = null; this.reloadT = 0; this.pin = null; this.carry = false; }
  give(id: WeaponId, ammo: number) { const s = profile.getState(), w = s.weapons[id], d = WEAPONS[id]; profile.setState({ weapons: { ...s.weapons, [id]: w ? { mag: w.mag, ammo: w.ammo + ammo } : { mag: d.mag, ammo } } }); }
  select(id: WeaponId) { if (profile.getState().weapons[id] && id !== this.weapon) { profile.setState({ weapon: id }); this.reloadT = 0; this.cool = 0.25; this.g.audio.ui('move'); } }
  private cycle(d: number) { const own = WEAPON_ORDER.filter((w) => profile.getState().weapons[w]), i = own.indexOf(this.weapon); this.select(own[(i + d + own.length) % own.length]); }

  /** Fixed-rate movement through the character controller. */
  step(dt: number) {
    this.prev.set(this.x, this.y, this.z); const g = this.g, i = g.input, active = g.mode === 'play' && this.alive; if (this.vehicle) { const v = this.vehicle; this.x = v.x; this.y = v.y; this.z = v.z; this.speed = Math.abs(v.speed); this.prev.set(this.x, this.y, this.z); this.walk.park(v.x, v.y, v.z); return; }
    if (this.pin) { const q = this.pin; this.vx = this.vy = this.vz = 0; const soft = q.stance === 'lounge' || q.stance === 'recline'; this.x = soft ? damp(this.x, q.x, 5.5, dt) : q.x; this.z = soft ? damp(this.z, q.z, 5.5, dt) : q.z; this.y = 0.02 + (this.x > 1500 ? 0 : groundHeight(this.x, this.z)); this.prev.set(this.x, this.y, this.z); this.walk.place(this.x, this.y, this.z); this.stance = 'ground'; this.speed = q.speed || 0; return; }
    if (this.entering) { this.vx = this.vz = 0; return; } const gy = this.x > 1500 ? 0 : groundHeight(this.x, this.z, this.y + 1), wet = this.x < 1500 && gy < WATER_Y - 1.0 && this.y < WATER_Y - 0.7;
    if (wet && this.stance !== 'swim') { this.stance = 'swim'; g.audio.splash(); g.fx.splash(this.x, WATER_Y, this.z); this.vy *= 0.2; } if (this.stance === 'swim' && (!wet && (gy > WATER_Y - 0.95 || this.y > WATER_Y + 0.4))) this.stance = 'ground';
    let mx = 0, mz = 0; if (active && this.stance !== 'down') { const f = g.cam.yaw, s = Math.sin(f), c = Math.cos(f); mx = s * i.moveY - c * i.moveX; mz = c * i.moveY + s * i.moveX; } const mag = Math.min(1, Math.hypot(mx, mz)), push = active && i.down('sprint') && mag > 0.3; this.winded = push && (this.stamina < 1 || (this.winded && this.stamina < 60)); const sprint = push && !this.winded && !this.aiming && !this.carry && !this.interior; let top = this.stance === 'swim' ? (sprint ? 3.4 : 2.3) : paceOf({ crouch: this.crouch, aim: this.aiming, sprint, push, stick: i.device !== 'mouse', hurry: hurried(g) }); if (mag > 0.3 && top < 2 && !this.crouch && !this.interior && this.strolled >= 0 && (this.strolled += dt) > 2.5) { this.strolled = -1; g.hud.toast('Hold Shift to run'); } if (push) this.strolled = -1; if (this.interior) top = Math.min(top, 3.4); if (this.carry) top = Math.min(top, 3);
    if (sprint && this.stance !== 'air') this.stamina = Math.max(0, this.stamina - dt * 11 * tireRate()); else this.stamina = Math.min(100, this.stamina + dt * (push ? 6 : mag > 0.3 ? 11 : 20)); const acc = this.stance === 'air' ? 2.6 : 3.5, tvx = (mag > 0.05 ? mx : 0) * top, tvz = (mag > 0.05 ? mz : 0) * top; if (this.stance === 'ground') { const q = { x: this.vx, z: this.vz }; glide(q, tvx, tvz, dt); this.vx = q.x; this.vz = q.z; } else { this.vx = damp(this.vx, tvx, acc, dt); this.vz = damp(this.vz, tvz, acc, dt); } const F = g.fight; if (F.busy) { this.vx = F.vx; this.vz = F.vz; }
    if (this.stance === 'swim') { const t = WATER_Y - 1.32; this.vy = damp(this.vy, clamp((t - this.y) * 3, -3, 3), 5, dt); this.stamina = Math.max(this.stamina, 5); } else this.vy = Math.max(-38, this.vy - 21 * dt); this.wantJump = Math.max(0, this.wantJump - dt); if (this.wantJump > 0 && this.coyote > 0 && this.stance !== 'down' && !this.interior && !F.busy) { this.vy = this.carry ? 4 : 7.4; this.wantJump = this.coyote = 0; this.crouch = false; this.stamina = Math.max(0, this.stamina - 5); }
    if (F.hang > 0 && this.stance !== 'swim') this.vy = F.vy; this.squeezeOut(dt); const W = this.walk; W.x = this.x; W.y = this.y; W.z = this.z; const m = W.move(this.vx, this.vy, this.vz, dt, gy, this.stance === 'swim'), grounded = W.grounded, land = this.vy; this.x += m.x; this.y += m.y; this.z += m.z; if (grounded && this.vy <= 0) { if (this.stance === 'air' && land < -14 && !F.move) { this.hurt((-land - 14) * 6); this.tumble(1.2); } this.vy = -1.5; this.coyote = 0.12; if (this.stance === 'air') { this.stance = 'ground'; g.audio.step(true, true); } } else { this.coyote -= dt; if (this.coyote < 0 && this.stance === 'ground') this.stance = 'air'; }
    if (this.y < gy - 1.5 && this.stance !== 'swim') this.y = gy + 0.05; const av = Math.hypot(m.x, m.z) / dt; this.jam = mag > 0.3 && av < 0.4 && this.stance === 'ground' ? this.jam + dt : 0;
    if (this.jam > 0.9) { this.jam = 0; if (W.squeezed && W.free((x, z) => (x > 1500 ? 0 : groundHeight(x, z, this.y + 1)))) { this.x = W.x; this.y = W.y; this.z = W.z; this.prev.set(this.x, this.y, this.z); return; } } this.speed = damp(this.speed, av, 24, dt); if (Math.abs(m.x) < Math.abs(this.vx * dt) * 0.4) this.vx *= 0.7; if (Math.abs(m.z) < Math.abs(this.vz * dt) * 0.4) this.vz *= 0.7;
    if (this.stance === 'down' && (this.downT -= dt) < 0) this.stance = 'ground'; if (!active || this.aiming || F.busy) return; if (mag > 0.1) this.heading += clamp(wrapAngle(Math.atan2(mx, mz) - this.heading) * (1 - Math.exp(-10 * dt)), -9.5 * dt, 9.5 * dt);
  }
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
    const g = this.g, i = g.input, r = this.rig, v = this.vehicle; this.lastHit += dt; if (this.alive && this.lastHit > 7 && this.hp < 50) this.hp = Math.min(50, this.hp + dt * 4); if (v) this.pos.copy(v.pos); else this.pos.set(this.prev.x + (this.x - this.prev.x) * alpha, this.prev.y + (this.y - this.prev.y) * alpha, this.prev.z + (this.z - this.prev.z) * alpha);
    this.cool -= dt; r.weapon = this.weapon; r.crouch = this.crouch; r.speed = v ? 0 : this.speed; r.lean = 0; this.visible = true; const play = g.mode === 'play' && this.alive;
    if (play) { if (i.hit('enter')) v ? this.exit() : this.tryEnter(); if (i.hit('next')) this.cycle(1); if (i.hit('prev')) this.cycle(-1); WEAPON_ORDER.forEach((w, k) => { if (i.hit(('w' + (k + 1)) as 'w1')) this.select(w); }); }
    if (this.entering) { const e = this.entering; e.t += dt; const u = clamp01(e.t / 0.42); this.x = damp(this.x, e.x, 12, dt); this.z = damp(this.z, e.z, 12, dt); this.pos.x = this.x; this.pos.z = this.z; this.heading = dampAngle(this.heading, e.v.heading, 12, dt); r.speed = 2 * (1 - u); if (u >= 1) this.seat(e.v); }
    if (v) { this.drive(v, dt, play); g.fight.update(dt, false, 0, 0); } else { if (play && i.hit('jump')) this.wantJump = 0.14; if (play && i.hit('crouch') && !this.interior && !(g.fight.heat > 0 && WEAPONS[this.weapon].mag === 0)) this.crouch = !this.crouch; this.arms(dt, play); }
    r.carry = this.carry && !v; const pin = this.pin; r.held = v || pin || this.stance !== 'ground' ? 0 : g.phone.hold; r.filming = !!g.phone.lens; if (r.held === 2 && Math.abs(this.speed) < 1) this.heading = dampAngle(this.heading, g.cam.yaw, 14, dt);
    r.stance = !this.alive ? 'dead' : pin && !v ? pin.stance : v ? (v.spec.kind === 'moto' ? 'ride' : 'sit') : this.stance === 'air' && this.vy < 6.9 && this.coyote < -0.05 ? 'air' : this.stance === 'swim' ? 'swim' : this.stance === 'down' ? 'down' : g.arresting ? 'arrest' : 'move'; if (this.stance === 'down') r.flail = 0.6; if (pin && !v) { r.speed = pin.speed || 0; r.effort = pin.effort || 0; r.crouch = false; this.heading = dampAngle(this.heading, pin.h, 14, dt); r.seat = pin.y || 0.56; } const lift = pin && !v ? pin.y || 0 : 0; this.raise = v || (pin && pin.stance !== 'lounge' && pin.stance !== 'recline') ? lift : damp(this.raise, lift, 6, dt); if (!v) { this.pos.y += this.raise; if (this.lag.lengthSq() > 1e-5) { this.lag.multiplyScalar(Math.exp(-5.5 * dt)); this.pos.x += this.lag.x; this.pos.z += this.lag.z; } } if (v) { this.heading = v.heading; this.visible = v.spec.kind === 'moto'; } else if (pin?.y || this.raise > 0.03) r.under = [-this.raise, -this.raise]; else footing(r, this.pos.x, this.pos.y, this.pos.z, this.heading, (x, z, y) => { const t = g.phys.cast(x, y, z, 0, -1, 0, 0.8, G_STATIC | G_CAR), h = g.surface(x, z, y); return t > 0.02 ? Math.max(y - t, h) : h; }); r.update(dt); if (v) r.pitch = 0; else if (r.steps !== this.heard) { this.heard = r.steps; if (!pin && !this.crouch && this.stance === 'ground') g.audio.step(this.z < 345, this.speed > 3); } // heard as each foot lands
  }
  private arms(dt: number, play: boolean) {
    const g = this.g, i = g.input, id = this.weapon, w = WEAPONS[id], gun = w.mag > 0, r = this.rig, can = play && this.stance === 'ground' && !this.interior && !this.entering && !this.pin && !this.carry; this.aimHold = Math.max(0, this.aimHold - dt); this.brawl(dt, play && !gun); const fire = can && (w.auto ? i.down('fire') || i.hit('fire') : i.hit('fire')); if (fire && gun) this.aimHold = 0.9; this.aiming = can && gun && (i.down('aim') || this.aimHold > 0); r.aim = this.aiming ? 1 : 0; r.aimPitch = g.cam.pitch + 0.03; if (this.aiming) this.heading = dampAngle(this.heading, g.cam.yaw, 22, dt);
    const st = profile.getState().weapons[id]; if (gun && st) {
      if (this.reloadT > 0) { this.reloadT -= dt; r.reload = 1; if (this.reloadT <= 0) { const n = Math.min(w.mag - st.mag, st.ammo); profile.setState((s) => ({ weapons: { ...s.weapons, [id]: { mag: st.mag + n, ammo: st.ammo - n } } })); } } else r.reload = 0; const need = st.mag < w.mag && st.ammo > 0 && this.reloadT <= 0; if (can && need && (i.hit('reload') || (fire && st.mag === 0))) { this.reloadT = w.reload; g.audio.reload(); return; } if (fire && this.cool <= 0 && this.reloadT <= 0) { if (st.mag <= 0) { g.audio.dry(); this.cool = 0.3; return; } if (Math.abs(wrapAngle(g.cam.yaw - this.heading)) > 0.6) return; this.cool = w.rate; this.shoot(w.id, 1.42); }
    } else r.reload = 0;
  }
  /** Fists, bat and saber: hand the buttons to the fighting system. */
  private brawl(dt: number, play: boolean) {
    const g = this.g, i = g.input, F = g.fight, can = play && (this.stance === 'ground' || this.stance === 'air') && !this.interior && !this.entering && !this.pin && !this.carry && !g.arresting, s = Math.sin(g.cam.yaw), c = Math.cos(g.cam.yaw), mx = s * i.moveY - c * i.moveX, mz = c * i.moveY + s * i.moveX;
    if (can) { if (i.hit('fire')) F.press('light'); if (i.hit('aim')) F.press('heavy'); if ((i.hit('reload') || (F.heat > 0 && i.hit('crouch'))) && this.stamina > 8 && F.dodge(mx, mz)) this.stamina -= 8; } F.update(dt, can, mx, mz);
  }
  /** Shots leave the muzzle toward whatever the crosshair covers. */
  private shoot(id: WeaponId, height: number) {
    const g = this.g, w = WEAPONS[id], c = g.cam, cp = Math.cos(c.pitch), fx = Math.sin(c.yaw) * cp, fy = Math.sin(c.pitch), fz = Math.cos(c.yaw) * cp, back = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z), s0 = back * 0.9, ox = c.pos.x + fx * s0, oy = c.pos.y + fy * s0, oz = c.pos.z + fz * s0; let T = 120; const h = g.combat.hitscan(ox, oy, oz, fx, fy, fz, 160, 'player', this.vehicle); if (h) T = h.t; let ax = ox + fx * T, ay = oy + fy * T, az = oz + fz * T;
    if (g.input.device !== 'mouse') { let best = 0.985, n0: Npc | null = null; for (const n of g.npcs) { if (!n.hostile) continue; const dx = n.x - ox, dy = n.y + 1.15 - oy, dz = n.z - oz, l = Math.hypot(dx, dy, dz), d = (dx * fx + dy * fy + dz * fz) / l; if (l < w.range && d > best && g.nav.clear(this.x, this.z, n.x, n.z)) { best = d; n0 = n; } } if (n0) { ax = n0.x; ay = n0.y + 1.15; az = n0.z; } }
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), mx = this.pos.x + sy * 0.7 - cy * 0.16, my = this.pos.y + (this.crouch ? height - 0.45 : height), mz = this.pos.z + cy * 0.7 + sy * 0.16, dx = ax - mx, dy = ay - my, dz = az - mz, l = Math.hypot(dx, dy, dz) || 1; const st = profile.getState().weapons[id]!; profile.setState((s) => ({ weapons: { ...s.weapons, [id]: { ...st, mag: st.mag - 1 } } })); this.rig.recoil = 1; this.acts++; c.pitch += w.kick * rand(0.6, 1.1); c.yaw += w.kick * rand(-0.45, 0.45); c.shake(w.kick * 5); g.combat.fire('player', w, mx, my, mz, dx / l, dy / l, dz / l, w.spread * (g.input.down('aim') ? 0.6 : 1.7) * (1 + this.speed * 0.15), 1, this.vehicle); g.crime('gunfire', 0.55, this.x, this.z);
  }
  private drive(v: Vehicle, dt: number, play: boolean) {
    const g = this.g, i = g.input; this.aiming = false; this.rig.aim = 0; if (!play) { v.throttle = 0; v.brakeIn = g.mode === 'over' ? 0 : 1; v.steer = 0; v.hand = false; return; } const gas = i.gas, br = i.brake; v.throttle = gas > 0.05 ? gas : br > 0.05 ? -br : 0; v.brakeIn = gas > 0.05 && v.speed < -1.5 ? 1 : 0; v.steer = damp(v.steer, -i.moveX, 10, dt); v.hand = i.down('jump'); if (v.siren && v.spec.role !== 'police') v.siren = 0;
    if (v.grounded === 0 && v.body) { const a = v.body.angvel(), k = 2.6 * dt; v.body.setAngvel({ x: a.x + Math.cos(v.heading) * (gas - br) * k, y: a.y - i.moveX * k * 0.8, z: a.z - Math.sin(v.heading) * (gas - br) * k }, true); } if (i.hit('lights')) { g.lights = g.lights === 'auto' ? 'on' : g.lights === 'on' ? 'off' : 'auto'; g.hud.toast('Headlights: ' + g.lights); } if (v.spec.role === 'police' && i.hit('horn')) { v.siren = v.siren ? 0 : 1; }
    if (v.flipped > 1.4) { v.teleport(v.x, v.z, v.heading, v.y + 0.6); v.flipped = 0; } if (v.dead) this.exit(true); const w = WEAPONS[this.weapon], st = profile.getState().weapons[this.weapon]; if (st && this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const n = Math.min(w.mag - st.mag, st.ammo); profile.setState((s) => ({ weapons: { ...s.weapons, [w.id]: { mag: st.mag + n, ammo: st.ammo - n } } })); } return; }
    if ((w.id === 'pistol' || w.id === 'smg') && st && i.device !== 'pad' && this.cool <= 0 && (w.auto ? i.down('fire') : i.hit('fire'))) { if (!st.mag) { if (st.ammo) { this.reloadT = w.reload; g.audio.reload(); } return; } this.cool = w.rate; this.shoot(w.id, v.spec.ht * 0.85); }
  }
  nearestCar(r = 3.4): Vehicle | null { let b: Vehicle | null = null, bd = 1e9; for (const v of this.g.vehicles) { if (v.dead || v.sunk || Math.abs(v.x - this.x) > 8 || Math.abs(v.z - this.z) > 8 || Math.abs(v.y - this.y) > 2) continue; const h = v.touch(this.x, this.z, r - 1.4); if (!h) continue; const d = Math.hypot(h.f - 0.2, Math.max(0, Math.abs(h.l) - v.spec.wid / 2)); if (d < bd) { bd = d; b = v; } } return b; }
  private tryEnter() {
    if (this.pin || this.carry || this.entering || this.interior || this.stance === 'swim' || this.stance === 'down') return; const g = this.g, v = this.nearestCar(); if (!v) return; if (v.remote) { g.hud.toast('Another player is driving that'); return; } if (v.locked) { g.hud.toast('This vehicle is locked down'); return; } const ai = v.driver === 'ai'; if (ai && Math.abs(v.speed) > 5) return;
    if (ai) { const cop = v.spec.role === 'police' || v.spec.role === 'swat', o = v.point(v.spec.wid / 2 + 0.9, 0, 0.2), n = new Npc(cop ? 'cop' : 'ped', o.x, o.z, g.crew(v), v.y); if (cop) { n.weapon = 'pistol'; n.cash = 0; } else { n.state = 'down'; n.t = 1.2; } g.nav.pushOut(n, 0.4); g.npcs.push(n); v.driver = 'none'; v.brain = null; v.throttle = 0; g.crime(cop ? 'officer' : 'hijack', cop ? 2.4 : 1.1, v.x, v.z); g.stat('stolen'); }
    else if (!v.stolen && !v.persistent) { g.stat('stolen'); g.crime('theft', 0.75, v.x, v.z); } v.stolen = true; const d = v.point(v.spec.wid / 2 + 0.35, 0, 0.25); v.stand(); this.entering = { v, t: 0, x: d.x, z: d.z }; this.crouch = false; g.audio.door();
  }
  seat(v: Vehicle) { this.entering = null; this.vehicle = v; v.driver = 'player'; v.brain = null; v.stolen = true; v.persistent = true; v.hand = false; v.brakeIn = 0; this.stance = 'ground'; this.g.onEnter(v); }
  /** Come off a bike that has gone down. */
  thrown() { const v = this.vehicle; if (!v) return; const vx = v.vx * 0.6 || 0, vz = v.vz * 0.6, sp = Math.hypot(v.vx, v.vz); this.exit(true); v.brakeIn = 0; this.vx = vx; this.vz = vz; this.vy = 2.5; this.tumble(1.5); this.hurt(4 + sp * 0.8); }
  exit(force = false) {
    const v = this.vehicle; if (!v) return; const g = this.g, sp = Math.abs(v.speed); this.vehicle = null; v.driver = 'none'; v.throttle = v.steer = 0; v.brakeIn = sp > 6 ? 0 : 1; v.hand = false; v.persistent = v === g.lastOwned; let q = v.point(v.spec.wid / 2 + 0.65, 0, 0.2).clone(); if (g.nav.inside(q.x, q.z, 0.35)) q = v.point(-v.spec.wid / 2 - 0.65, 0, 0.2).clone(); const y = Math.max(groundHeight(q.x, q.z, v.y + 1), v.y); this.place(q.x, q.z, v.heading, Math.min(y, v.y + 0.6)); g.audio.door(); g.onExit(v); if (sp > 8 && !force) { this.vx = v.vx * 0.8; this.vz = v.vz * 0.8; this.tumble(1.5); this.hurt((sp - 7) * 1.5); }
  }
}
