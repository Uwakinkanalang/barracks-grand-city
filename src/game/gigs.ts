import * as THREE from 'three';
import { money, rand } from '../core/math';
import { saveGame, settings } from '../core/store';
import type { CharView } from '../render/characters';
import { benchesOf, type Bench } from '../render/vehicles';
import { groundHeight } from '../world/citymap';
import { earn, wageAt } from './economy';
import type { Game } from './game';
import { Npc } from './npc';
import { CUSHION } from './seats';
import { kerbSpot } from './spots';
import type { Vehicle } from './vehicle';

export type GigId = 'jeepney' | 'taxi' | 'tricycle' | 'food' | 'pandesal';
/** The work the phone offers. `rate` is the pay for one fare or sale, against what a cab fare pays. */
export const GIGS: Record<GigId, { title: string; text: string; rate: number; car?: [string, string]; seats?: number; cart?: { sign: string; color: string; food: string } }> = {
  jeepney: { title: 'Jeepney driver', text: 'Pick up three passengers, then take them to their stop.', rate: 0.5, car: ['jeepney', '#d8262c'], seats: 3 },
  taxi: { title: 'Taxi driver', text: 'Pick up a passenger and drive them where they want to go.', rate: 1, car: ['taxi', '#e8a91c'], seats: 1 },
  tricycle: { title: 'Tricycle driver', text: 'Short rides around the neighbourhood.', rate: 0.7, car: ['tricycle', '#2f6fd0'], seats: 1 },
  food: { title: 'Street food vendor', text: 'Set up your cart and serve fishball to whoever walks up.', rate: 0.25, cart: { sign: 'STREET FOOD', color: '#d8412c', food: '#e0a040' } },
  pandesal: { title: 'Malunggay Pandesal', text: 'Set up your cart and sell hot pandesal.', rate: 0.22, cart: { sign: 'MALUNGGAY HOT PANDESAL', color: '#2f8f46', food: '#d9a85a' } },
};
type Spot = { x: number; z: number };
type P3 = [number, number, number];
/** A passenger getting on, on board, or getting off. `at` and `path` are measured in the vehicle; `left` is where it stood when they got off. */
interface Fare { who: Npc; seat: Bench | null; at: P3; path: P3[]; face: number; left: { x: number; y: number; z: number; h: number } | null }
const UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), V = new THREE.Vector3(), STRIDE = 2.2;
interface Person { who: Npc; x: number; z: number; h: number }
interface Shift { fares: Fare[]; id: GigId; car: Vehicle | null; waiting: Person | null; aboard: number; dest: Spot | null; cart: THREE.Group | null; front: Spot; next: number; earned: number; away: number; serving: boolean }

function cartModel(c: { sign: string; color: string; food: string }) {
  const g = new THREE.Group(), box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.7 })); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  box(1.7, 0.75, 0.8, c.color, 0, 0.65, 0); box(1.8, 0.06, 0.95, '#e8e2d2', 0, 1.06, 0);
  for (const x of [-0.65, 0.65]) for (const z of [-0.42, 0.42]) box(0.08, 0.42, 0.42, '#222222', x, 0.22, z);
  for (const x of [-0.82, 0.82]) for (const z of [-0.38, 0.38]) box(0.05, 1.1, 0.05, '#c8ccd0', x, 1.62, z);
  for (let i = 0; i < 8; i++) box(0.24, 0.07, 1.15, i % 2 ? '#f4f1e8' : c.color, -0.84 + i * 0.24, 2.2, 0);
  for (let i = 0; i < 12; i++) box(0.18, 0.12, 0.18, c.food, -0.55 + (i % 4) * 0.25, 1.15, -0.22 + Math.floor(i / 4) * 0.22);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const t = cv.getContext('2d')!; t.fillStyle = '#fffdf2'; t.fillRect(0, 0, 512, 96); t.fillStyle = c.color; t.font = 'bold 40px sans-serif'; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillText(c.sign, 256, 50, 490);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.32), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.DoubleSide })); sign.position.set(0, 2.42, 0.56); g.add(sign);
  return g;
}

/** Say a line out loud with the device's own voice, Filipino where it has one, and show it on screen. */
function speak(g: Game, who: string, line: string) {
  g.hud.say(who, line);
  const S = typeof speechSynthesis === 'undefined' ? null : speechSynthesis, o = settings.getState(), volume = o.master * o.sfx; if (!S || volume <= 0) return;
  const u = new SpeechSynthesisUtterance(line), voice = S.getVoices().find((v) => /^(fil|tl)\b/i.test(v.lang.replace('_', '-')));
  u.lang = 'fil-PH'; if (voice) u.voice = voice; u.volume = Math.min(1, volume); u.pitch = rand(0.9, 1.2); S.speak(u);
}

export class Gigs {
  now: Shift | null = null;
  constructor(private g: Game) {}
  start(id: GigId) {
    const g = this.g, p = g.player, def = GIGS[id];
    const no = g.missions.active ? 'Finish your mission first' : g.wanted.stars ? 'Lose the police first' : p.interior || p.vehicle ? 'Go outside and stand on your own feet first' : '';
    if (no) { g.hud.toast(no, 'warn'); return false; }
    g.jobs.stop(true); this.stop(true); g.waypoint = null;
    const s: Shift = { fares: [], id, car: null, waiting: null, aboard: 0, dest: null, cart: null, front: { x: p.x, z: p.z }, next: 2, earned: 0, away: 0, serving: false };
    if (def.car) {
      const q = kerbSpot(g.nav, p.x, p.z, 4, 45); if (!q) { g.hud.toast('Get nearer to a road first', 'warn'); return false; }
      const e = q.edge, side = Math.sign((q.x - e.x1) * -e.dz + (q.z - e.z1) * e.dx) || 1, x = q.x + e.dz * side * 2.4, z = q.z - e.dx * side * 2.4;
      s.car = g.spawnVehicle(def.car[0], def.car[1], x, z, Math.atan2(e.dx, e.dz) + (side > 0 ? Math.PI : 0)); s.car.persistent = s.car.stolen = true;
    } else {
      const f = { x: Math.sin(p.heading), z: Math.cos(p.heading) }, x = p.x + f.x * 1.5, z = p.z + f.z * 1.5;
      s.cart = cartModel(def.cart!); s.cart.position.set(x, groundHeight(x, z), z); s.cart.rotation.y = p.heading; g.scene.add(s.cart);
      s.front = { x: x + f.x * 1.1, z: z + f.z * 1.1 }; g.setObjective({ text: 'Wait for a customer', at: { x, z }, r: 2, ring: false, timer: -1 });
    }
    this.now = s; g.hud.banner(def.title, def.car ? 'Your ride is on the road nearby' : 'Your cart is open'); return true;
  }
  stop(quiet = false) {
    const g = this.g, s = this.now; if (!s) return; this.now = null; g.setObjective(null); if (s.serving) g.tasks.cancel();
    if (s.cart) { g.scene.remove(s.cart); s.cart.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); const t = m.material as THREE.MeshStandardMaterial; t.map?.dispose(); t.dispose(); } }); }
    if (s.car) { s.car.persistent = false; if (s.car !== g.player.vehicle) g.removeVehicle(s.car); }
    saveGame(); if (!quiet) g.hud.toast(s.earned ? `Work finished. ${money(s.earned)} earned` : 'Work finished. No fare or sale was completed, so there is no pay', 'cash');
  }
  private pay(n = 1) { const s = this.now!, v = Math.max(1, Math.round(wageAt('depot', 1, false) * GIGS[s.id].rate * rand(0.85, 1.15) * n)); earn(v); s.earned += v; this.g.audio.ui('buy'); this.g.hud.toast(`${money(v)} earned`, 'cash'); }
  private person(at: Spot, h = 0): Person { const who = new Npc('ped', at.x, at.z); who.rig.stance = 'move'; return { who, x: at.x, z: at.z, h }; }
  /** The way from the pavement to a seat: in at the back of a jeepney, in at the side of anything else. */
  private way(v: Vehicle, seat: Bench | null, side: number): P3[] {
    const W = v.spec.wid / 2 + 0.5, back = -v.spec.len / 2 - 0.5;
    if (v.spec.id === 'jeepney' && seat) return [[side * W, 0, back], [0, 0, back], [0, seat.floor, back + 0.8], [0, seat.floor, seat.z], [seat.x, seat.floor, seat.z]];
    return [[side * W, 0, seat ? seat.z : 0], seat ? [seat.x, seat.floor, seat.z] : [(side * v.spec.wid) / 2, 0, 0]];
  }
  private board(v: Vehicle, who: Npc, from: Spot) {
    const s = this.now!, sn = Math.sin(v.heading), cs = Math.cos(v.heading), dx = from.x - v.x, dz = from.z - v.z, x = dx * cs - dz * sn, z = dx * sn + dz * cs;
    const seat = [...benchesOf(v.spec.id)].sort((a, b) => b.z - a.z).find((b) => !s.fares.some((f) => f.seat === b)) || null;
    s.fares.push({ who, seat, at: [x, 0, z], path: this.way(v, seat, Math.sign(x) || 1), face: 0, left: null });
  }
  /** Everyone gets up, walks out and goes a few steps from the vehicle. */
  private alight(v: Vehicle) {
    for (const f of this.now!.fares) {
      const side = -1, back = this.way(v, f.seat, side).reverse(), last = back[back.length - 1];
      if (!f.seat) f.at = [(side * v.spec.wid) / 2, 0, 0];
      f.path = [...back, [last[0] + side * (2 + rand(0, 1)), 0, last[2] - rand(0, 2)]]; f.left = { x: v.x, y: v.pos.y, z: v.z, h: v.heading };
    }
  }
  private move(dt: number) {
    const s = this.now!, v = s.car!;
    for (const f of [...s.fares]) {
      // drive off while someone is still climbing in and they are simply in their seat
      if (!f.left && f.path.length && Math.abs(v.speed) > 3) { f.at = f.path[f.path.length - 1]; f.path = []; }
      let step = STRIDE * dt;
      while (f.path.length && step > 0) { const to = f.path[0], dx = to[0] - f.at[0], dy = to[1] - f.at[1], dz = to[2] - f.at[2], d = Math.hypot(dx, dy, dz); if (Math.hypot(dx, dz) > 0.02) f.face = Math.atan2(dx, dz); if (d <= step) { f.at = [...to]; f.path.shift(); step -= d; } else { f.at = [f.at[0] + (dx / d) * step, f.at[1] + (dy / d) * step, f.at[2] + (dz / d) * step]; step = 0; } }
      const r = f.who.rig, sitting = !f.path.length && !f.left && !!f.seat;
      r.stance = sitting ? 'lounge' : 'move'; r.speed = f.path.length ? STRIDE : 0; if (sitting) r.seat = f.seat!.y + CUSHION - f.seat!.floor;
      if (!f.path.length && (f.left || !f.seat)) s.fares.splice(s.fares.indexOf(f), 1);
    }
  }
  prompts(add: (k: 'interact' | 'job', t: string, a: () => void) => void) {
    const g = this.g, s = this.now, p = g.player; if (!s) return; add('job', 'Finish work', () => this.stop());
    const c = s.waiting; if (!s.cart || !c || s.serving || p.vehicle || Math.hypot(c.x - s.front.x, c.z - s.front.z) > 0.2 || Math.hypot(p.x - s.cart.position.x, p.z - s.cart.position.z) > 2.6) return;
    add('interact', 'Serve the customer', () => { s.serving = true; g.tasks.start({ label: s.id === 'food' ? 'Fry and skewer in time' : 'Bag the pandesal in time', taps: 3, view: 0.75, pin: { x: p.x, z: p.z, h: Math.atan2(c.x - p.x, c.z - p.z), stance: 'work' }, done: () => { if (this.now !== s) return; s.serving = false; s.waiting = null; s.next = rand(3, 8); speak(g, 'Customer', 'Bayad po!'); this.pay(); saveGame(); } }); });
  }
  update(dt: number) {
    const g = this.g, s = this.now, p = g.player; if (!s) return;
    if (g.missions.active || g.jobs.now || !p.alive) return this.stop();
    if (s.serving && !g.tasks.now) s.serving = false;
    if (s.cart) {
      const at = s.cart.position; if (Math.hypot(p.x - at.x, p.z - at.z) > 60) return this.stop();
      const c = s.waiting;
      if (!c) { s.next -= dt; if (s.next <= 0) { const a = rand(-0.9, 0.9) + Math.atan2(s.front.x - at.x, s.front.z - at.z); s.waiting = this.person({ x: s.front.x + Math.sin(a) * 9, z: s.front.z + Math.cos(a) * 9 }); g.setObjective({ text: 'Serve your customer', at: { x: at.x, z: at.z }, r: 2, ring: false, timer: -1 }); } return; }
      const dx = s.front.x - c.x, dz = s.front.z - c.z, d = Math.hypot(dx, dz), step = 1.4 * dt;
      if (d > step) { c.x += (dx / d) * step; c.z += (dz / d) * step; c.h = Math.atan2(dx, dz); c.who.rig.speed = 1.4; } else { c.x = s.front.x; c.z = s.front.z; c.h = Math.atan2(at.x - c.x, at.z - c.z); c.who.rig.speed = 0; }
      return;
    }
    const v = s.car!, def = GIGS[s.id]; if (v.dead || !g.vehicles.includes(v)) { g.hud.toast('Your ride is wrecked', 'warn'); return this.stop(); }
    s.away = p.vehicle === v ? 0 : s.away + dt; if (s.away > 90) return this.stop();
    this.move(dt);
    if (p.vehicle !== v) { g.setObjective({ text: `Get in your ${s.id}`, at: { x: v.x, z: v.z }, r: 2, ring: false, timer: -1 }); return; }
    const full = s.aboard >= def.seats!;
    if (!full && !s.waiting) { const q = kerbSpot(g.nav, v.x, v.z, 35, s.id === 'tricycle' ? 90 : 140, 2); if (q) s.waiting = this.person(q, rand(0, 6)); else return; }
    if (full && !s.dest) { const q = kerbSpot(g.nav, v.x, v.z, s.id === 'tricycle' ? 80 : 140, s.id === 'tricycle' ? 200 : 380, 2); if (!q) return; s.dest = q; }
    const at: Spot = full ? s.dest! : s.waiting!;
    g.setObjective({ text: full ? `Drop off your ${s.aboard > 1 ? 'passengers' : 'passenger'}` : `Pick up a passenger${def.seats! > 1 ? ` (${s.aboard}/${def.seats})` : ''}`, at: { x: at.x, z: at.z }, r: 7, ring: true, timer: -1 });
    if (s.fares.some((f) => f.left)) return;
    if (Math.hypot(v.x - at.x, v.z - at.z) > 7.5 || Math.abs(v.speed) > 1.6) return;
    g.audio.door();
    if (full) { this.alight(v); speak(g, 'Passenger', s.id === 'jeepney' ? 'Para po!' : 'Para po! Bayad po.'); if (s.id !== 'jeepney') this.pay(s.aboard); s.aboard = 0; s.dest = null; saveGame(); } else { this.board(v, s.waiting!.who, s.waiting!); if (s.id === 'jeepney') this.pay(); s.aboard++; s.waiting = null; speak(g, 'Passenger', 'Bayad po!'); }
  }
  draw(dt: number, add: (v: CharView) => void) {
    const s = this.now; if (!s) return;
    const v = s.car;
    if (v) for (const f of s.fares) {
      f.who.rig.update(dt);
      if (f.left) { const sn = Math.sin(f.left.h), cs = Math.cos(f.left.h); add({ x: f.left.x + f.at[0] * cs + f.at[2] * sn, y: f.left.y + f.at[1], z: f.left.z - f.at[0] * sn + f.at[2] * cs, heading: f.left.h + f.face, rig: f.who.rig, look: f.who.look }); continue; }
      const sat = !f.path.length && f.seat, q = sat ? v.point(f.seat!.x, f.seat!.y + CUSHION, f.seat!.z, V) : v.point(f.at[0], f.at[1], f.at[2], V), turn = sat ? f.seat!.h : f.face;
      add({ x: q.x, y: q.y, z: q.z, heading: v.heading + turn, rig: f.who.rig, look: f.who.look, quat: new THREE.Quaternion().copy(v.quat).multiply(Q.setFromAxisAngle(UP, turn)) });
    }
    const c = s.waiting; if (!c) return; c.who.rig.update(dt); add({ x: c.x, y: groundHeight(c.x, c.z), z: c.z, heading: c.h, rig: c.who.rig, look: c.who.look });
  }
}
