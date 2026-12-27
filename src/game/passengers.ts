import * as THREE from 'three';
import { chance, seeded } from '../core/math';
import type { CharView } from '../render/characters';
import { benchesOf, type Bench } from '../render/vehicles';
import { Npc } from './npc';
import { CUSHION } from './seats';
import type { Vehicle } from './vehicle';

const UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), V = new THREE.Vector3();
/** How far away people on the benches are still drawn, and how many at once. */
const FAR = 34, MOST = 14;
/** The people who ride along in jeepneys and tricycles. */
export class Passengers {
  /** `word` tells who is at the wheel. With the same driver, everyone's game puts the same people in the back. */
  constructor(private word: (v: Vehicle) => string = () => '') {}
  private lists = new WeakMap<Vehicle, { who: Npc; seat: Bench }[]>(); private drawn = 0;
  /** Who is sitting where. Stays the same for as long as the vehicle exists. */
  on(v: Vehicle) {
    let l = this.lists.get(v); if (l) return l; l = []; const B = [...benchesOf(v.spec.id)]; if (B.length && (!v.remote || v.ghost) && v.driver === 'ai') { const list = l, fill = () => { const n = B.length > 2 ? 2 + Math.floor(chance() * (B.length - 3)) : chance() < 0.7 ? 1 : 0; for (let i = 0; i < n; i++) { const seat = B.splice(Math.floor(chance() * B.length), 1)[0], who = new Npc('ped', v.x, v.z); who.rig.stance = 'lounge'; who.rig.seat = seat.y + CUSHION - seat.floor; for (let k = 0; k < 40; k++) who.rig.update(0.05); /* sitting already, not on their way down */ list.push({ who, seat }); } }, code = this.word(v); if (code) seeded(Number(code.split(':')[1]) + 7, fill); else fill(); }
    if (v.driver === 'ai') this.lists.set(v, l); return l;
  }
  begin() { this.drawn = 0; }
  draw(v: Vehicle, eye: THREE.Vector3, dt: number, add: (c: CharView) => void) {
    if (v.driver !== 'ai' || v.dead || !benchesOf(v.spec.id).length || Math.hypot(v.pos.x - eye.x, v.pos.z - eye.z) > FAR) return;
    for (const { who, seat } of this.on(v)) { if (this.drawn >= MOST) return; this.drawn++; who.rig.update(dt); const p = v.point(seat.x, seat.y + CUSHION, seat.z, V); add({ x: p.x, y: p.y, z: p.z, heading: v.heading + seat.h, rig: who.rig, look: who.look, quat: new THREE.Quaternion().copy(v.quat).multiply(Q.setFromAxisAngle(UP, seat.h)) }); }
  }
  /** Something is wrong: everyone climbs out at the back and runs. Returns them as people on the street. */
  bail(v: Vehicle): Npc[] {
    const l = this.lists.get(v); this.lists.set(v, []); if (!l) return []; const long = benchesOf(v.spec.id).length > 2;
    return l.map(({ who }, i) => { const p = long ? v.point((i % 3 - 1) * 0.6, 0, -v.spec.len / 2 - 0.7 - Math.floor(i / 3) * 0.7) : v.point(-v.spec.wid / 2 - 0.6, 0, 0.1), n = new Npc('ped', p.x, p.z, who.look, v.y); n.heading = v.heading + Math.PI; n.scare(v.x, v.z); return n; });
  }
}
