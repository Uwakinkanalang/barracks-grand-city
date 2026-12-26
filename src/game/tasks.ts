import { clamp01, rand } from '../core/math';
import { focusBand } from './economy';
import type { Game } from './game';
import type { Prompt } from './interact';
import type { Pin } from './player';

/** Something the player does on the spot: wait it out (`secs`), hit the beat (`taps`), or neither, to simply stay there until they press again. */
export interface Drill { label: string; secs?: number; taps?: number; pace?: number; pin: Pin; /** Which side the camera moves to, measured from the way the player faces. */ view?: number; lift?: boolean; beat?: (good: boolean) => void; tick?: (dt: number) => void; done: (form: number) => void; quit?: () => void; /** Something else to do without getting up, on T, and maybe a second thing on F. */ also?: () => Extra | Extra[] | null }
interface Extra { text: string; act: () => void }
interface Live extends Drill { t: number; n: number; sum: number; zone: number; at: number; flash: number; good: boolean }
export const ZONE = 0.12;
/** Half the width of the timing band. Focus makes it wider. */
export const band = () => ZONE * focusBand();

export class Tasks {
  now: Live | null = null; private push = 0;
  constructor(private g: Game) {}
  start(d: Drill) { const p = this.g.player; if (this.now || p.vehicle || !p.alive) return; this.now = { ...d, t: 0, n: 0, sum: 0, zone: 0.72, at: 0, flash: 0, good: true }; this.push = 0; p.crouch = false; p.pin = d.pin; if (d.view !== undefined) { this.g.cam.yaw = d.pin.h + d.view; this.g.cam.pitch = -0.2; } this.g.interact.prompts = []; this.g.audio.ui('ok'); }
  private end() { const d = this.now; this.now = null; this.g.player.pin = null; return d; }
  cancel() { if (this.now) this.end()!.quit?.(); }
  /** One press of the action button. */
  tap() {
    const d = this.now, g = this.g; if (!d || d.t < 0.25) return; if (!d.taps) { if (!d.secs) { this.end(); d.done(1); } return; }
    const off = Math.abs(d.at - d.zone) / band(), good = off <= 1; d.sum += good ? 1 - off * 0.35 : 0; d.n++; d.flash = 1; d.good = good; g.audio.ui(good ? 'check' : 'bad'); d.beat?.(good); if (d.n >= d.taps) { this.end(); d.done(d.sum / d.taps); } else d.zone = d.lift ? 0.86 : rand(0.3, 0.86);
  }
  update(dt: number) {
    const d = this.now, g = this.g, i = g.input; if (!d) return; if (g.mode !== 'play' || !g.player.alive) { if (g.mode !== 'menu') this.cancel(); return; } d.t += dt; d.flash = Math.max(0, d.flash - dt * 4); if (d.taps) { d.at = 0.5 - 0.5 * Math.cos(d.t * (d.pace || 0.62) * 6.2832); if (d.lift) d.pin.effort = d.at; } d.tick?.(dt); for (const q of this.extras) if (i.hit(q.key)) { q.act(); return; }
    if (i.hit('interact') || i.hit('jump') || i.hit('fire')) this.tap(); if (this.now !== d) return; if (d.secs && d.t >= d.secs) { this.end(); d.done(1); return; }
    this.push = Math.hypot(i.moveX, i.moveY) > 0.5 ? this.push + dt : 0; if (this.push > 0.35 || i.hit('enter') || i.hit('crouch')) this.cancel();
  }
  get extras(): Prompt[] { const q = this.now?.also?.(); return !q ? [] : (Array.isArray(q) ? q : [q]).map((e, i) => ({ key: i ? 'enter' : 'job', ...e })); }
  /** What the on-screen meter should show. */
  get meter() { const d = this.now; return d ? { label: d.label, secs: d.secs ? clamp01(d.t / d.secs) : -1, at: d.taps ? d.at : -1, zone: d.zone, n: d.n, of: d.taps || 0, flash: d.flash, good: d.good } : null; }
}
