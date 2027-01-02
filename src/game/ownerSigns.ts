import * as THREE from 'three';
import { makeCanvas } from '../render/textures';
import { U } from '../render/shared';
import { account } from '../net/account';
import { profile, settings } from '../core/store';
import type { Game } from './game';

interface Plate { id: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; g: CanvasRenderingContext2D; text: string }

/** The name of whoever owns a home, on a small board under the sign of the house. No owner, no board. */
export class OwnerSigns {
  private plates: Plate[] = [];
  private wait = 0;
  constructor(private game: Game) {
    for (const q of game.city.pois) {
      if (q.type !== 'home') continue;
      const s = game.city.signs.find((d) => d.text === q.name.toUpperCase() && Math.hypot(d.x - q.x, d.z - q.z) < 1.5);
      if (!s) continue;
      const [c, g] = makeCanvas(512, 64), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const w = Math.max(2.2, Math.min(s.w, 3.6)), mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), new THREE.MeshBasicMaterial({ map }));
      mesh.position.set(s.x + Math.sin(s.rot) * 0.04, s.y - s.h / 2 - w / 16 - 0.02, s.z + Math.cos(s.rot) * 0.04); mesh.rotation.y = s.rot; mesh.visible = false;
      game.scene.add(mesh); this.plates.push({ id: q.id, mesh, g, text: '' });
    }
  }

  private owners(id: string): string {
    const net = this.game.net, mine = !!profile.getState().homes[id];
    const names = mine ? [account.name || settings.getState().name || 'You'] : [];
    if (net.on) for (const p of net.people.values()) if (p.id !== net.me && p.homes[id]) names.push(p.name);
    return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
  }

  update(dt: number) {
    const light = 0.35 + 0.65 * U.day.value;
    for (const p of this.plates) p.mesh.material.color.setScalar(light);
    if ((this.wait -= dt) > 0) return;
    this.wait = 1;
    for (const p of this.plates) {
      const text = this.owners(p.id);
      if (text === p.text) continue;
      p.text = text; p.mesh.visible = !!text;
      const g = p.g; let size = 44;
      g.fillStyle = '#2c2018'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#f3ead2'; g.fillRect(4, 4, 504, 56);
      g.fillStyle = '#2c2018'; g.textAlign = 'center'; g.textBaseline = 'middle';
      do g.font = `700 ${size}px "Barlow Condensed", sans-serif`; while (g.measureText(text).width > 480 && --size > 14);
      g.fillText(text, 256, 34, 480);
      p.mesh.material.map!.needsUpdate = true;
    }
  }
}
