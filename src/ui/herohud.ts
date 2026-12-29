import * as THREE from 'three';
import { settings } from '../core/store';
import type { Game } from '../game/game';
import { kit } from './kit';
import type { Slot } from './pads';
import { art } from './powerart';

const mouse = (right: boolean) => `<svg class="mouse" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.500" width="12" height="19" rx="6"/><path d="M12 2.500V10M6 10h12"/><path class="full" d="${right ? 'M12 3h1a5 5 0 0 1 5 5v2h-6z' : 'M12 3h-1a5 5 0 0 0-5 5v2h6z'}"/></svg>`;
/** The key of each button on a keyboard and mouse, and in words for a gamepad. */
const KEY: Record<Slot, string> = { fire: mouse(false), aim: mouse(true), reload: 'R', power: 'G', sight: 'U', grab: 'J' }, WORD: Record<Slot, string> = { fire: 'left mouse button', aim: 'right mouse button', reload: 'R', power: 'G', sight: 'U', grab: 'J' };

/** What a hero sees of their powers: what is left of their energy, which power is ready, how fast and high they fly, and whom their rockets would follow. */
export class HeroHud {
  private energy: HTMLElement; private box: HTMLElement; private lock: HTMLElement; private made = new Map<string, HTMLElement>(); private order = ''; private v = new THREE.Vector3(); private look = 0; private prey: { q: { x: number; y: number; z: number }; up: number } | null = null;
  constructor(private g: Game, root: HTMLElement, bars: Element) {
    const el = (c: string, html: string, to: Element) => { const e = document.createElement('div'); e.className = c; e.innerHTML = html; to.append(e); return e; };
    this.energy = el('bar en', '<i></i>', bars); this.energy.setAttribute('aria-label', 'Energy'); this.energy.hidden = true; this.box = el('kit', '', root); this.lock = el('lock', '<i></i><i></i><i></i><i></i>', root); this.lock.hidden = true;
  }
  /** What stands in place of the weapon's name, for a hero with empty hands. */
  words(): string | null { const g = this.g, k = g.player.weapon === 'fists' && !g.feats?.load ? kit(g) : null; if (!k || !g.hero.now || !settings.getState().kit) return null; const far = [k.speed > 4 ? `${k.speed} km/h` : '', k.high > 1 ? `${k.high} m up` : ''].filter(Boolean); return `<em>${this.safe(g.hero.now.hero.name)}</em><b>${this.safe(k.mode)}</b>${far.length ? ` <span>${far.join(', ')}</span>` : ''}`; }
  private safe(t: string) { return t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`); }
  update(dt: number) {
    const g = this.g, k = kit(g), T = g.input.touch.on, on = !!k && settings.getState().kit && !T; if (this.energy.hidden === !!k) this.energy.hidden = !k; if (k) { (this.energy.firstChild as HTMLElement).style.transform = `scaleX(${k.energy})`; this.energy.classList.toggle('low', k.low); }
    const order = on ? k!.chips.map((c) => c.id).join() : ''; if (order !== this.order) { this.order = order; this.made.clear(); this.box.replaceChildren(); for (const c of on ? k!.chips : []) { const e = document.createElement('div'); e.innerHTML = `${art(c.id)}<b></b><kbd>${KEY[c.key]}</kbd>`; e.setAttribute('role', 'img'); this.made.set(c.id, e); this.box.append(e); } }
    if (on) for (const c of k!.chips) { const e = this.made.get(c.id)!, n = c.left >= 1 ? String(Math.ceil(c.left)) : ''; e.style.setProperty('--rest', c.part.toFixed(2)); const b = e.children[1]; if (b.textContent !== n) b.textContent = n; const cls = (c.asleep ? 'asleep ' : '') + (c.dry ? 'dry ' : '') + (c.on ? 'live' : ''); if (e.className !== cls) { e.className = cls; e.setAttribute('aria-label', `${c.name}, ${WORD[c.key]}`); } }
    this.aim(dt, !!k && settings.getState().kit && k.chips.some((c) => c.id === 'rocket' && !c.asleep && !c.dry && !c.left));
  }
  /** A frame around whoever the rockets would follow. Looking for them takes a while, so it is not done for every picture. */
  private aim(dt: number, on: boolean) {
    const g = this.g; if (!on || !g.feats.free) { this.prey = null; this.lock.hidden = true; return; } if ((this.look -= dt) <= 0) { this.look = 0.12; const h = g.player.sighted(106).hit; const q = h?.npc || h?.other; this.prey = q ? { q, up: 1 } : null; }
    const P = this.prey; if (!P) { this.lock.hidden = true; return; } this.v.set(P.q.x, P.q.y + P.up, P.q.z); const d = this.v.distanceTo(g.cam.cam.position); this.v.project(g.cam.cam); if (this.v.z > 1) { this.lock.hidden = true; return; } const s = Math.max(34, Math.min(190, (innerHeight * 1.15) / Math.max(d, 1))); this.lock.hidden = false; this.lock.style.width = this.lock.style.height = `${s.toFixed(0)}px`; this.lock.style.transform = `translate(-50%,-50%) translate(${(((this.v.x + 1) * innerWidth) / 2).toFixed(1)}px,${(((1 - this.v.y) * innerHeight) / 2).toFixed(1)}px)`;
  }
}
