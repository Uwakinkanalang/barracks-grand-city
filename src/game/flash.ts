import { clamp, wrapAngle } from '../core/math';
import FLASH from './flashlevels.json';
import type { Game } from './game';

/** One of the speeds someone can run at with Flash. All in metres and seconds. */
export interface Level { name: string; /** Top speed. */ run: number; jog: number; push: number; brake: number; /** How many times as high they jump. */ jump: number; /** How far a dash goes. */ dash: number }
export const LEVELS: readonly Level[] = FLASH.levels;
/** How long a dash takes, and how long until the next one. */
export const DASH = 0.16, REST = 0.7;
/** From this speed on, water carries someone. */
export const SKIM = 8;

/** Someone can run with Flash and be a hero who runs: the quicker legs count. */
export const quicker = (a?: Level | null, b?: Level | null): Level | null => (a && b ? (b.run > a.run ? b : a) : a || b || null);
/** Speed up, slow down and turn like someone who runs on lightning: hard on the gas and the brakes, but always along a curve and never at once. */
export function surge(v: { x: number; z: number }, tx: number, tz: number, L: Pick<Level, 'push' | 'brake'>, dt: number) {
  const s = Math.hypot(v.x, v.z), t = Math.hypot(tx, tz); if (t < 0.05) { const k = s > 1e-4 ? Math.max(0, s - L.brake * dt) / s : 0; v.x *= k; v.z *= k; return; } if (s < 2) { const n = Math.min(t, s + L.push * dt); v.x = (tx / t) * n; v.z = (tz / t) * n; return; }
  const a = Math.atan2(v.x, v.z), d = wrapAngle(Math.atan2(tx, tz) - a); if (Math.abs(d) > 2.2) { const k = Math.max(0, s - L.brake * 1.3 * dt) / s; v.x *= k; v.z *= k; return; }
  const turn = (13 / (1 + s * 0.045)) * dt, h = a + clamp(d, -turn, turn), top = t * (1 - 0.35 * Math.min(1, Math.abs(d) / 1.2)), n = s < top ? Math.min(top, s + L.push * dt) : Math.max(top, s - L.brake * dt); v.x = Math.sin(h) * n; v.z = Math.cos(h) * n;
}

/**
 * What the city says about Flash: whether this player may use it, whether it is on, and who else runs with it.
 * Nothing here switches it on. That is up to the city, which also watches how fast everyone moves.
 */
export class Flash {
  may = false; on = 0; level = FLASH.usual; max = FLASH.most; /** Seconds until the next dash. */ wait = 0; /** Counts dashes, and the moments it went on. */ dashes = 0; private others = new Map<string, number>();
  constructor(private g: Game) {}
  /** The speeds to run at right now, or null without Flash. */
  get legs(): Level | null { return this.on ? LEVELS[this.on - 1] : null; }
  /** The level another player runs at, or 0. */
  of(id: string) { return this.others.get(id) || 0; }
  private take(m: any) { const n = m?.on, l = m?.level; this.may = m?.may === true; this.on = this.may && Number.isInteger(n) && n >= 1 && n <= LEVELS.length ? n : 0; if (Number.isInteger(l) && l >= 1 && l <= LEVELS.length) this.level = l; if (Number.isInteger(m?.max)) this.max = clamp(m.max, 1, LEVELS.length); }
  /** Coming into the city, or back into it. */
  welcome(m: any) { this.take(m); this.others.clear(); if (m?.others && typeof m.others === 'object') for (const [id, n] of Object.entries(m.others)) if (typeof n === 'number' && n > 0) this.others.set(id, Math.min(LEVELS.length, n)); }
  heard(m: any) {
    const g = this.g, H = g.hud; if (m.id !== undefined) { if (m.on > 0) this.others.set(String(m.id), Math.min(LEVELS.length, m.on)); else this.others.delete(String(m.id)); return; }
    const had = this.may, was = this.on, touch = g.input.touch.on; this.take(m); const n = this.on;
    if (n && !was) { H.toast(`Flash: ${LEVELS[n - 1].name}. ${touch ? 'Push the stick all the way out to run' : 'Hold Shift to run, press R to dash'}`, 'good'); g.audio.zap(1); } else if (n && n !== was) { H.toast(`Flash: ${LEVELS[n - 1].name}`, 'good'); g.audio.zap(0.6); } else if (was && !n) H.toast(this.may ? 'Flash is off' : 'Flash is off, and you can no longer use it', this.may ? '' : 'warn');
    if (this.may && !had && !n && !g.admin.on) { H.toast(touch ? 'You can use Flash now. Switch it on in the menu' : 'You can use Flash now. Type /flash in the chat, or switch it on in the menu', 'good'); g.audio.ui('star'); } else if (had && !this.may && !was) H.toast('You can no longer use Flash', 'warn'); g.menus.redraw?.();
  }
  /** The player has left the city. */
  reset() { this.may = false; this.on = 0; this.wait = 0; this.others.clear(); }
}
