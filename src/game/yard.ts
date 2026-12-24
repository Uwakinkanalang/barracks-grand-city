import * as THREE from 'three';
import { lookFrom } from '../render/characters';
import type { Game } from './game';
import { Npc } from './npc';

/** Where the training mat lies, measured from the door of the Barracks, and where the partners stand on it. */
export const MAT = { x: 15, z: 11.6, r: 5 }, SPOTS = [[0, 0], [2.9, 1.7], [-2.7, 2.1]] as const;
/** The sparring mat in front of the Barracks: partners who never stay down and never call the police. */
export class Yard {
  readonly x: number; readonly z: number; private crew: Npc[] = []; private t = 0; private told = false;
  constructor(private g: Game) {
    const q = g.city.pois.find((p) => p.type === 'hq')!; this.x = q.x + MAT.x; this.z = q.z + MAT.z; const y = g.surface(this.x, this.z) + 0.03;
    const m = new THREE.Mesh(new THREE.CircleGeometry(MAT.r, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a5240', roughness: 0.95 })), line = (r: number, w: number, c: string) => { const o = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); o.position.set(this.x, y + 0.006, this.z); o.receiveShadow = true; g.outdoors.add(o); };
    m.position.set(this.x, y, this.z); m.receiveShadow = true; g.outdoors.add(m); line(MAT.r - 0.12, 0.14, '#ffb020'); line(1.5, 0.08, '#e8e4da');
  }
  update(dt: number) {
    const g = this.g, p = g.player, d = p.interior ? 999 : Math.hypot(p.x - this.x, p.z - this.z); if (d < MAT.r + 1.5 && !this.told && !p.vehicle && g.mode === 'play') { this.told = true; const pad = g.input.device === 'pad', touch = g.input.touch.on; g.hud.toast('Sparring yard: they get back up, so practise freely'); g.hud.toast(touch ? 'Tap fire to chain hits, aim to launch, reload to dodge' : pad ? 'RT chains hits, LT launches, B dodges' : 'Left click chains hits, right click launches, R dodges'); }
    if ((this.t -= dt) > 0) return; this.t = 0.8; this.crew = this.crew.filter((n) => g.npcs.includes(n) && !n.gone);
    if (d > 130) { for (const n of this.crew) n.gone = true; this.crew = []; return; } if (d > 100 || this.crew.length) return;
    SPOTS.forEach(([x, z], i) => { const n = new Npc('spar', this.x + x, this.z + z, lookFrom({ gender: i === 1 ? 1 : 0, skin: ['#8a5a3c', '#c98f68', '#5b3a28'][i], hair: [2, 4, 1][i], hairColor: '#1b1512', outfit: 'fatigue', accessory: 0 })); n.persistent = true; n.cash = 0; n.heading = Math.PI; g.npcs.push(n); this.crew.push(n); });
  }
}
