import * as THREE from 'three';
import { clamp, clamp01, damp, dampAngle, pick, rand } from '../core/math';
import { MeshBuilder, patch } from '../render/shared';
import type { CityData } from '../world/citymap';
import { WEAPONS } from './combat';
import { ChaseBrain, TrafficBrain } from './drivers';
import type { Game } from './game';
import { Npc } from './npc';
import { laneSpot } from './spots';
import type { Vehicle } from './vehicle';

/** A helicopter with its turning blades and its searchlight. */
export interface Craft { frame: THREE.Group; rotor: THREE.Object3D; beam: THREE.Mesh }
interface Unit { v: Vehicle; crew: number; swat: boolean; out: number }
/** Everything a helicopter has to climb over, inside EDSA and outside. */
export function tallest(city: Pick<CityData, 'buildings' | 'houses'>) {
  const out: { x: number; z: number; rx: number; rz: number; top: number }[] = []; for (const b of city.buildings) if (b.y + b.h > 20) out.push({ x: b.x, z: b.z, rx: b.w / 2, rz: b.d / 2, top: b.y + b.h });
  for (const h of city.houses) if (h.y + h.h > 20) { const c = Math.abs(Math.cos(h.rot)), s = Math.abs(Math.sin(h.rot)); out.push({ x: h.x, z: h.z, rx: (h.w * c + h.d * s) / 2, rz: (h.w * s + h.d * c) / 2, top: h.y + h.h }); } return out;
}
/** Dispatch, pursuit, foot officers, roadblocks and air support. */
export class Police {
  private tall?: ReturnType<typeof tallest>;
  units: Unit[] = []; provoked = 0; detain = 0; seen = false; private spawnT = 0; private blockT = 12; heli: { x: number; y: number; z: number; h: number; a: number; cd: number; out: boolean; /** What the searchlight is on. */ tx: number; ty: number; tz: number } | null = null; readonly heliMesh: THREE.Group; private rotor: THREE.Mesh; private beam: THREE.Mesh; private losT = 0;
  constructor(private g: Game) {
    const m = new MeshBuilder(), dark = '#1b2230', white = '#e6eaee', B = (x: number, y: number, z: number, w: number, h: number, d: number, c: string) => m.box(x, y, z, w, h, d, c, { bottom: true }); B(0, 0.4, 0.4, 1.7, 1.5, 3, dark); B(0, 0.6, 2, 1.4, 1, 0.9, '#0b1014'); B(0, 1.9, 0.1, 0.7, 0.4, 1.6, white); B(0, 1.2, -3.4, 0.36, 0.42, 5, white); B(0, 1.4, -5.8, 0.12, 1.5, 0.7, dark); B(0, 1.5, -5.6, 1.7, 0.08, 0.5, dark); for (const s of [-1, 1]) { B(s * 0.95, 0, 0.4, 0.1, 0.1, 3.4, '#5b6066'); B(s * 0.9, 0.05, 1.2, 0.07, 0.5, 0.07, '#5b6066'); B(s * 0.9, 0.05, -0.4, 0.07, 0.5, 0.07, '#5b6066'); } B(0, 0.95, 0.4, 1.74, 0.22, 2.6, '#d6a52c');
    this.heliMesh = new THREE.Group(); const body = new THREE.Mesh(m.geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 }), { key: 'heli' })); body.castShadow = true; const r = new MeshBuilder(); r.box(0, 0, 0, 0.26, 0.05, 9.6, '#23272c', { bottom: true }); r.box(0, 0, 0, 9.6, 0.05, 0.26, '#23272c', { bottom: true }); this.rotor = new THREE.Mesh(r.geometry(), body.material); this.rotor.position.y = 2.45;
    const cone = new THREE.CylinderGeometry(0.3, 5.5, 1, 24, 1, true).translate(0, -0.5, 0); this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; varying vec3 n; varying vec3 e; void main(){ h=-position.y; n=normalize(normalMatrix*normal); vec4 p=modelViewMatrix*vec4(position,1.0); e=normalize(-p.xyz); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float h; varying vec3 n; varying vec3 e; void main(){ float f=pow(abs(dot(normalize(n),e)),1.6); gl_FragColor=vec4(vec3(.8,.9,1.0)*f*(1.0-h*.75)*.28,1.0); }' })); this.heliMesh.add(body, this.rotor); this.heliMesh.visible = false; g.scene.add(this.heliMesh, this.beam); this.beam.visible = false; this.beam.frustumCulled = false;
  }
  /** Is any officer close enough to witness something at this spot? */
  witness(x: number, z: number, r = 55) { const g = this.g; return g.vehicles.some((v) => v.spec.role === 'police' && v.driver === 'ai' && !v.dead && Math.hypot(v.x - x, v.z - z) < r && g.nav.clear(v.x, v.z, x, z)) || g.npcs.some((n) => n.police && n.state !== 'dead' && Math.hypot(n.x - x, n.z - z) < r && g.nav.clear(n.x, n.z, x, z)); }
  update(dt: number) {
    const g = this.g, p = g.player, W = g.wanted; this.provoked = Math.max(0, this.provoked - dt); if ((this.losT -= dt) < 0) { this.losT = 0.2; this.seen = W.stars > 0 && p.alive && !p.interior && (this.witness(p.x, p.z, p.crouch ? 32 : 62) || this.airSight()); }
    const before = W.stars; W.update(dt, this.seen, p.x, p.z); if (before && !W.stars) g.onEvaded(); this.units = this.units.filter((u) => g.vehicles.includes(u.v) && !u.v.dead); const S = W.stars;
    if (S && p.alive) { for (const v of g.vehicles) if (v.spec.role === 'police' && this.units.length < S + 1 && Math.hypot(v.x - p.x, v.z - p.z) < 130) { if (v.ghost?.free && v.driver === 'ai' && !v.siren) g.streets.claim(v); /* a patrol car another player's game looked after */ if (v.brain instanceof TrafficBrain) this.recruit(v, 2); } if ((this.spawnT -= dt) < 0 && this.units.length < [0, 1, 2, 4, 5, 6][S]) { this.spawnT = [0, 5, 3.4, 2.4, 1.8, 1.4][S]; this.dispatch(S); } if (S >= 4 && p.vehicle && p.vehicle.speed > 12 && (this.blockT -= dt) < 0) { this.blockT = 26; this.roadblock(); } }
    for (const u of this.units) this.unit(u, dt, S); this.air(dt, S); this.arrest(dt, S);
    if (!S) for (const n of g.npcs) if (n.police && !n.ghost && n.state === 'fight' && !n.persistent) { n.state = n.car && !n.car.dead ? 'board' : 'leave'; n.alerted = false; n.t = 0; }
  }
  private recruit(v: Vehicle, crew: number, swat = false) { const g = this.g; v.siren = 1; v.driver = 'ai'; v.brain = new ChaseBrain(g.drive, () => { const p = g.player, W = g.wanted, c = p.vehicle; if (!this.seen && W.stars) { const a = v.id * 2.4 + g.time * 0.12, r = W.searchRadius * 0.55; return { x: W.lastX + Math.sin(a) * r, z: W.lastZ + Math.cos(a) * r, vx: 0, vz: 0, stop: 6 }; } return { x: p.x, z: p.z, vx: c?.vx || 0, vz: c?.vz || 0, stop: c ? (Math.abs(c.speed) < 3 ? 8 : W.stars >= 3 ? 0 : 7) : W.stars >= 3 ? 17 : 9 }; }); (v.brain as ChaseBrain).skill = 0.8 + g.wanted.stars * 0.07; this.units.push({ v, crew, swat, out: 0 }); }
  private dispatch(S: number) {
    const g = this.g, p = g.player; for (let k = 0; k < 14; k++) { const q = laneSpot(g.nav, p.x, p.z, 80, 165); if (!q) return; if (Math.sin(q.heading) * (p.x - q.x) + Math.cos(q.heading) * (p.z - q.z) < 0) { const o = TrafficBrain.lanePoint(q.edge, -q.dir as 1, 0, q.edge.len - q.t); q.x = o.x; q.z = o.z; q.heading = o.heading; } if (!g.traffic.hidden(q.x, q.z, 80, 170) || g.vehicles.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 9)) continue; const swat = S >= 5 ? Math.random() < 0.5 : S === 4 && Math.random() < 0.25, v = g.spawnVehicle(swat ? 'bulwark' : 'cruiser', swat ? '#23272d' : '#e9ebee', q.x, q.z, q.heading); v.setSpeed(12); this.recruit(v, swat ? 4 : 2, swat); return; }
  }
  private unit(u: Unit, dt: number, S: number) {
    const g = this.g, p = g.player, v = u.v, d = Math.hypot(v.x - p.x, v.z - p.z); if (!S) { v.siren = 0; if (v.driver === 'ai' && v.brain instanceof ChaseBrain) v.brain = TrafficBrain.join(g.drive, v); this.units = this.units.filter((q) => q !== u); return; }
    if (d > 270 || v.sunk || v.flipped > 4) { if (d > 60 || v.sunk) { g.removeVehicle(v); return; } if (u.crew) this.exit(u); return; }
    if (v.driver === 'ai') { const slow = Math.abs(v.speed) < 3.5; if (u.crew && this.seen && slow && ((!p.vehicle && d < 26) || (p.vehicle && Math.abs(p.vehicle.speed) < 2.5 && d < 13))) this.exit(u); }
    else if (v.driver === 'none') { u.out += dt; const mine = g.npcs.filter((n) => n.car === v && n.state !== 'dead'); if (!mine.length) { if (u.crew > 0) { v.driver = 'ai'; v.siren = 1; } else { v.siren = 0; this.units = this.units.filter((q) => q !== u); } } else if (p.vehicle && Math.abs(p.vehicle.speed) > 7 && d > 24 && u.out > 3) for (const n of mine) if (n.state === 'fight') n.state = 'board'; for (const n of g.npcs) if (n.car === v && n.gone && n.state === 'board') u.crew++; }
  }
  private exit(u: Unit) { const g = this.g, v = u.v, n = Math.min(u.crew, u.swat ? 4 : 2); v.driver = 'none'; v.throttle = 0; v.brakeIn = 1; v.hand = true; u.out = 0; for (let i = 0; i < n; i++) { const s = i % 2 ? -1 : 1; if (i < 2) { v.swing(s > 0 ? 0 : 1); g.audio.carDoor(false, v.x, v.z); } const q = v.point(s * (v.spec.wid / 2 + 0.7), 0, 0.3 - Math.floor(i / 2) * 1.6), c = new Npc(u.swat ? 'swat' : 'cop', q.x, q.z, undefined, v.y); c.weapon = u.swat ? pick(['smg', 'rifle', 'shotgun'] as const) : g.wanted.stars >= 4 && Math.random() < 0.4 ? 'shotgun' : 'pistol'; c.car = v; c.heading = v.heading; c.cash = 0; g.nav.pushOut(c, 0.4); g.npcs.push(c); } u.crew -= n; g.audio.door(); }
  private roadblock() { const g = this.g, c = g.player.vehicle!, d = 105, x = c.x + Math.sin(c.heading) * d, z = c.z + Math.cos(c.heading) * d, n = g.nav.nearestEdge(x, z, (e) => e.traffic); if (n.dist > 14 || Math.hypot(n.x - c.x, n.z - c.z) < 65) return; const e = n.edge, h = Math.atan2(e.dx, e.dz) + Math.PI / 2; for (const s of [-1, 1]) { const px = n.x - e.dz * s * 3.4, pz = n.z + e.dx * s * 3.4; if (g.vehicles.some((v) => Math.hypot(v.x - px, v.z - pz) < 5)) continue; const v = g.spawnVehicle('cruiser', '#e9ebee', px, pz, h + rand(-0.2, 0.2)); v.siren = 1; const u: Unit = { v, crew: 2, swat: false, out: 0 }; this.units.push(u); this.exit(u); } g.hud.toast('Roadblock ahead', 'warn'); }
  private arrest(dt: number, S: number) {
    const g = this.g, p = g.player; let near = 99; for (const n of g.npcs) if (n.police && !n.ghost && n.state === 'fight') near = Math.min(near, Math.hypot(n.x - p.x, n.z - p.z)); const slow = p.vehicle ? Math.abs(p.vehicle.speed) < 1.6 && near < 4.2 : p.speed < 2.2 && near < 2.1 && !p.aiming, ok = S > 0 && p.alive && slow && !p.interior && (S <= 2 || p.stance === 'down'); this.detain = clamp(this.detain + (ok ? dt / (p.vehicle ? 2.6 : 1.7) : -dt * 1.5), 0, 1); if (this.detain >= 1) { this.detain = 0; g.detained(); }
  }
  private air(dt: number, S: number) {
    const g = this.g, p = g.player; if (S >= 4 && !this.heli && !p.interior) { const a = rand(0, 6.28); this.heli = { x: p.x + Math.sin(a) * 210, y: 60, z: p.z + Math.cos(a) * 210, h: a + Math.PI, a, cd: 3, out: false, tx: p.x, ty: p.y, tz: p.z }; } const h = this.heli; this.heliMesh.visible = this.beam.visible = !!h; if (!h) return; h.out = S < 4 || !!p.interior;
    const tx = this.seen ? p.x : g.wanted.lastX, tz = this.seen ? p.z : g.wanted.lastZ; h.a += dt * 0.22; const R = h.out ? 420 : 24, gx = tx + Math.sin(h.a) * R, gz = tz + Math.cos(h.a) * R, k = h.out ? 0.35 : 0.75, ox = h.x, oz = h.z; h.x = damp(h.x, gx, k, dt); h.z = damp(h.z, gz, k, dt); let roof = 0; for (const b of (this.tall ||= tallest(g.city))) if (Math.abs(b.x - h.x) < b.rx + 14 && Math.abs(b.z - h.z) < b.rz + 14) roof = Math.max(roof, b.top); h.y = damp(h.y, Math.max(34, roof + 12), 0.9, dt); h.h = dampAngle(h.h, Math.atan2(tx - h.x, tz - h.z), 1.6, dt); if (h.out && Math.hypot(h.x - p.x, h.z - p.z) > 330) { this.heli = null; return; }
    h.tx = tx; h.ty = p.y; h.tz = tz; this.hover({ frame: this.heliMesh, rotor: this.rotor, beam: this.beam }, [h.x, h.y, h.z, h.h, tx, p.y, tz], Math.hypot(h.x - ox, h.z - oz) / Math.max(dt, 1e-3), dt); const L = Math.hypot(tx - h.x, h.y - p.y, tz - h.z);
    if (S >= 5 && this.seen && (h.cd -= dt) < 0 && L < 75) { h.cd = Math.random() < 0.75 ? 0.13 : rand(1.4, 2.8); const dx = p.x - h.x, dy = p.y + 1 - h.y, dz = p.z - h.z; g.combat.fire(new Npc('swat', h.x, h.z, undefined, h.y), WEAPONS.rifle, h.x + dx / L, h.y + dy / L, h.z + dz / L, dx / L, dy / L, dz / L, 0.075, 0.22); }
  }
  /** Put a helicopter in the air: where it is, which way it faces and what its light is on. */
  hover(m: Craft, [x, y, z, h, tx, ty, tz]: number[], speed: number, dt: number) {
    const g = this.g, L = Math.max(1, Math.hypot(tx - x, y - ty, tz - z)), w = clamp(L / 45, 0.6, 1.4); m.frame.visible = true; m.frame.position.set(x, y, z); m.frame.rotation.set(clamp(speed * 0.012, 0, 0.3), h, Math.sin(g.time) * 0.04, 'YXZ'); m.rotor.rotation.y += dt * 34;
    m.beam.position.set(x, y + 0.3, z); m.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(tx - x, ty - y, tz - z).normalize()); m.beam.scale.set(w, L, w); m.beam.visible = g.sky.sunDir.y < 0.35 || g.isNight; g.glow.add(x, y, z, 1.4, 1, 0.1, 0.1, Math.sin(g.time * 8) > 0 ? 1 : 0);
  }
  /** One more helicopter, for a chase in another player's game. */
  airframe(): Craft { const frame = this.heliMesh.clone(), beam = this.beam.clone(); this.g.scene.add(frame, beam); return { frame, rotor: frame.children[1], beam }; }
  ground(m: Craft) { this.g.scene.remove(m.frame, m.beam); }
  private airSight() { const h = this.heli, p = this.g.player; if (!h) return false; const d = Math.hypot(h.x - p.x, h.z - p.z); return d < 16 || (d < 60 && this.g.nav.clear(h.x, h.z, p.x, p.z)); }
  get rotorVolume() { const h = this.heli, p = this.g.player; let v = h ? clamp01(1 - Math.hypot(h.x - p.x, h.z - p.z) / 160) : 0; for (const q of this.g.streets.helis.values()) { const o = q.path.at(-1)!.h; v = Math.max(v, clamp01(1 - Math.hypot(o[0] - p.x, o[2] - p.z) / 160)); } return v; }
  reset(removeAll = false) { const g = this.g; for (const u of this.units) { u.v.siren = 0; if (removeAll) g.removeVehicle(u.v); } this.units = []; for (const n of g.npcs) if (n.police && !n.persistent && !n.ghost) n.gone = true; this.heli = null; this.heliMesh.visible = this.beam.visible = false; this.detain = 0; this.provoked = 0; this.seen = false; }
}
