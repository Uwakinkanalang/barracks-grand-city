import * as THREE from 'three';
import { money } from '../core/math';
import { profile, type WeaponId } from '../core/store';
import { MeshBuilder, patch } from '../render/shared';
import { groundHeight } from '../world/citymap';
import { WEAPONS } from './combat';
import { earn } from './economy';
import type { Game } from './game';

export type PickupType = 'cash' | 'ammo' | 'medkit' | 'armor' | 'tag' | 'item';
interface Pickup { type: PickupType; x: number; y: number; z: number; n: number; t: number; w?: WeaponId; id?: number; take?: () => void; cool: number; fixed: boolean }
export class Pickups {
  list: Pickup[] = []; readonly group = new THREE.Group(); private meshes: Record<PickupType, THREE.InstancedMesh>;
  constructor(private g: Game) {
    const mk = (f: (m: MeshBuilder) => void, metal = 0) => { const b = new MeshBuilder(); f(b); const m = new THREE.InstancedMesh(b.geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: metal }), { key: 'pick', fragEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.35;' }), 48); m.frustumCulled = false; m.castShadow = true; m.count = 0; this.group.add(m); return m; };
    this.meshes = { cash: mk((b) => { for (let i = 0; i < 3; i++) b.box((i - 1) * 0.02, i * 0.07, 0, 0.3, 0.06, 0.15, i % 2 ? '#6fae6a' : '#83c07c', { bottom: true }); b.box(0, 0, 0, 0.07, 0.22, 0.16, '#efe6c8'); }), ammo: mk((b) => { b.box(0, 0, 0, 0.34, 0.22, 0.2, '#5d6b42', { bottom: true }); b.box(0, 0.2, 0, 0.36, 0.04, 0.22, '#d8a23c'); }), medkit: mk((b) => { b.box(0, 0, 0, 0.42, 0.3, 0.16, '#f0efe9', { bottom: true }); b.box(0, 0.05, 0, 0.08, 0.2, 0.18, '#d8322a'); b.box(0, 0.11, 0, 0.2, 0.08, 0.18, '#d8322a'); }), armor: mk((b) => { b.box(0, 0, 0, 0.42, 0.44, 0.15, '#33507a', { bottom: true }); b.box(0, 0.18, 0, 0.3, 0.14, 0.17, '#5aa2ff'); }), tag: mk((b) => { b.box(0, 0, 0, 0.26, 0.42, 0.035, '#f3cf6a', { bottom: true }); b.box(0, 0.42, 0, 0.13, 0.05, 0.035, '#f3cf6a'); b.box(0, 0.12, 0, 0.16, 0.03, 0.045, '#8a6a22'); b.box(0, 0.2, 0, 0.16, 0.03, 0.045, '#8a6a22'); }, 0.7), item: mk((b) => { b.box(0, 0, 0, 0.5, 0.36, 0.16, '#ffb020', { bottom: true }); b.box(0, 0.36, 0, 0.18, 0.06, 0.05, '#2a2520'); b.box(0, 0.15, 0, 0.52, 0.05, 0.18, '#2a2520'); }) };
    const own = new Set(profile.getState().tags); g.city.tags.forEach((t, id) => { if (!own.has(id)) this.list.push({ type: 'tag', x: t.x, y: t.y - 0.4, z: t.z, n: 1, t: 0, id, cool: 0, fixed: true }); }); for (const [type, x, z] of [['medkit', 153, 24], ['medkit', -30, 338], ['medkit', -262, -170], ['armor', 45, 112], ['armor', 200, -200], ['medkit', 230, 120], ['armor', 104, 640], ['medkit', 74, 640]] as [PickupType, number, number][]) { const p = { x, z }; g.nav.pushOut(p, 0.7); this.list.push({ type, x: p.x, y: groundHeight(p.x, p.z) + 0.5, z: p.z, n: 50, t: 0, cool: 0, fixed: true }); }
  }
  resetTags() { this.list = this.list.filter((p) => p.type !== 'tag'); this.g.city.tags.forEach((t, id) => this.list.push({ type: 'tag', x: t.x, y: t.y - 0.4, z: t.z, n: 1, t: 0, id, cool: 0, fixed: true })); }
  drop(type: PickupType, x: number, z: number, n: number, y = groundHeight(x, z), w?: WeaponId, take?: () => void) { const p: Pickup = { type, x, y: y + 0.35, z, n, t: 0, w, take, cool: 0, fixed: false }; this.list.push(p); return p; }
  remove(p: Pickup) { this.list = this.list.filter((q) => q !== p); }
  update(dt: number) {
    const g = this.g, p = g.player, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1); for (const m of Object.values(this.meshes)) m.count = 0;
    for (const k of [...this.list]) {
      k.t += dt; if (!k.fixed && !k.take && k.t > 75) { this.remove(k); continue; } if (k.cool > 0) { k.cool -= dt; continue; } const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < (p.vehicle && k.take ? 4 : 1.15) && Math.abs(k.y - p.y) < 2.2 && p.alive && k.t > 0.3 && (!p.vehicle || k.take) && this.take(k)) continue; if (d > 140) continue; const m = this.meshes[k.type]; if (m.count < 48) { const s = k.type === 'tag' ? 1.4 : 1; m.setMatrixAt(m.count++, M.compose(up.clone().set(k.x, k.y + Math.sin(g.time * 2.4 + k.x) * 0.07, k.z), Q.setFromAxisAngle(up, g.time * 1.7 + k.z), one.clone().multiplyScalar(s))); } if (k.type === 'tag') g.glow.add(k.x, k.y + 0.3, k.z, 0.8, 1, 0.78, 0.25, 0.7); else if (k.type === 'cash' && k.n > 2000) g.glow.add(k.x, k.y + 0.3, k.z, 1.1, 0.35, 1, 0.4, 0.8); else if (k.type === 'item') g.glow.add(k.x, k.y + 0.3, k.z, 1.3, 1, 0.6, 0.12, 1);
    }
    for (const m of Object.values(this.meshes)) m.instanceMatrix.needsUpdate = true;
  }
  private take(k: Pickup): boolean {
    const g = this.g, p = g.player; if (k.take) { this.remove(k); g.audio.ui('check'); k.take(); return true; } if (k.type === 'medkit') { if (p.hp >= 100) return false; p.heal(k.n); g.hud.toast('Patched up', 'good'); } else if (k.type === 'armor') { if (p.armor >= 100) return false; p.armor = Math.min(100, p.armor + k.n); g.hud.toast('Body armor +' + k.n, 'good'); } else if (k.type === 'cash') { earn(k.n); g.hud.toast('+$' + k.n, 'cash'); }
    else if (k.type === 'ammo' && k.w) { if (profile.getState().weapons[k.w]) p.give(k.w, k.n); else { p.give(k.w, k.n); g.hud.toast('Picked up ' + WEAPONS[k.w].name, 'good'); } } else if (k.type === 'tag') { const tags = [...profile.getState().tags, k.id!], total = g.city.tags.length; profile.setState({ tags }); const all = tags.length === total, cash = all ? 10000 : 150 + tags.length * 25; earn(cash); g.hud.banner(all ? 'Every dog tag found' : `Dog tag ${tags.length} of ${total}`, '+' + money(cash)); g.audio.ui('pass'); this.remove(k); return true; }
    g.audio.ui('pick'); if (k.fixed) k.cool = 60; else this.remove(k); return true;
  }
}
