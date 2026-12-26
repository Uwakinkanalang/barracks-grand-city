import * as THREE from 'three';
import type { Game } from '../game/game';

interface N { e: HTMLElement; x: number; y: number; z: number; t: number; side: number }
/** Damage numbers over whoever was hit, and the running combo with the name of the last move. */
export class Strikes {
  private box: HTMLElement; private tally: HTMLElement; private pool: N[] = []; private next = 0; private v = new THREE.Vector3(); private gone = 0;
  constructor(private g: Game, root: HTMLElement) { this.box = document.createElement('div'); this.box.className = 'strikes'; this.tally = document.createElement('div'); this.tally.className = 'combo'; this.tally.innerHTML = '<b></b><span></span>'; root.append(this.box, this.tally); for (let i = 0; i < 18; i++) { const e = document.createElement('div'); e.style.display = 'none'; this.box.append(e); this.pool.push({ e, x: 0, y: 0, z: 0, t: 9, side: 0 }); } }
  number(x: number, y: number, z: number, n: number, big: boolean) { const q = this.pool[this.next++ % this.pool.length]; q.x = x; q.y = y; q.z = z; q.t = 0; q.side = Math.random() - 0.5; q.e.className = big ? 'big' : ''; q.e.innerHTML = big ? `${n}<small>Critical</small>` : String(n); q.e.style.display = ''; }
  /** A small heart that floats up. */
  heart(x: number, y: number, z: number) { this.number(x, y, z, 0, false); const q = this.pool[(this.next - 1) % this.pool.length]; q.e.className = 'heart'; q.e.textContent = '\u2665'; }
  combo(n: number, name: string) { if (n < 2) { if (!n) this.gone = Math.min(this.gone, 0.25); return; } this.tally.children[0].textContent = `${n} hits`; this.tally.children[1].textContent = name; this.pop(2.6); }
  shout(text: string) { this.tally.children[0].textContent = text; this.tally.children[1].textContent = ''; this.pop(1.1); }
  private pop(t: number) { this.gone = t; this.tally.classList.add('on'); const b = this.tally.children[0] as HTMLElement; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
  update(dt: number) {
    if (this.gone > 0 && (this.gone -= dt) <= 0) this.tally.classList.remove('on'); const c = this.g.cam.cam, W = innerWidth, H = innerHeight;
    for (const q of this.pool) { if (q.t > 0.9) continue; q.t += dt; if (q.t > 0.9) { q.e.style.display = 'none'; continue; } this.v.set(q.x, q.y + q.t * 0.7, q.z).project(c); if (this.v.z > 1) { q.e.style.opacity = '0'; continue; } const s = q.t < 0.08 ? 1.7 - q.t * 8.75 : 1; q.e.style.opacity = String(Math.min(1, (0.9 - q.t) * 3.5)); q.e.style.transform = `translate(-50%,-50%) translate(${((this.v.x + 1) * W) / 2 + q.side * q.t * 90}px,${((1 - this.v.y) * H) / 2}px) scale(${s.toFixed(3)})`; }
  }
}
