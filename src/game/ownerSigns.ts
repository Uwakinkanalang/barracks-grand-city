import * as THREE from 'three';
import { makeCanvas } from '../render/textures';
import { U } from '../render/shared';
import { account, profile, settings } from '../core/store';
import type { Game } from './game';

interface Plate { id: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; g: CanvasRenderingContext2D; text: string }

/** The name of whoever owns a home, on a small board under the sign of the house. No owner, no board. */
export class OwnerSigns {
  private plates: Plate[] = [];
  private wait = 0;
  constructor(private game: Game) {
    for (const q of game.city.pois) {
      if (q.type !== 'home') continue;
      /* village houses carry a short name on a small plate, without "House" or "Bungalow" */
      const full = q.name.toUpperCase(), short = full.replace(/ (HOUSE|BUNGALOW)$/, '');
      const s = game.city.signs.find((d) => (d.text === full || d.text === short) && Math.hypot(d.x - q.x, d.z - q.z) < 1.8);
      if (!s) continue;
      const small = s.w < 2, [c, g] = makeCanvas(small ? 256 : 512, 64), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const w = small ? s.w : Math.max(2.2, Math.min(s.w, 3.6)), tall = small ? w / 4 : w / 8, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, tall), new THREE.MeshBasicMaterial({ map }));
      mesh.position.set(s.x + Math.sin(s.rot) * 0.04, s.y - s.h / 2 - tall / 2 - 0.02, s.z + Math.cos(s.rot) * 0.04); mesh.rotation.y = s.rot; mesh.visible = false;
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
      const g = p.g, W = g.canvas.width; let size = 44;
      g.fillStyle = '#2c2018'; g.fillRect(0, 0, W, 64); g.fillStyle = '#f3ead2'; g.fillRect(4, 4, W - 8, 56);
      g.fillStyle = '#2c2018'; g.textAlign = 'center'; g.textBaseline = 'middle';
      do g.font = `700 ${size}px "Barlow Condensed", sans-serif`; while (g.measureText(text).width > W - 24 && --size > 14);
      g.fillText(text, W / 2, 34, W - 24);
      p.mesh.material.map!.needsUpdate = true;
    }
  }
}
