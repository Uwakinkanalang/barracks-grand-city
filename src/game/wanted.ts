import { clamp } from '../core/math';

/** Pure wanted-level rules. Heat turns into stars; staying unseen burns them off one at a time. */
export const HEAT = [0, 1, 2.6, 5.5, 10, 16];
export const EVADE = [0, 12, 15, 18, 21, 25];
export const starsFor = (heat: number) => { let s = 0; while (s < 5 && heat >= HEAT[s + 1]) s++; return s; };
export class Wanted {
  heat = 0; stars = 0; unseen = 0; lastX = 0; lastZ = 0; evading = false; peak = 0;
  onChange: (stars: number, prev: number) => void = () => {};
  private set(s: number) { if (s === this.stars) return; const p = this.stars; this.stars = s; this.peak = s === 0 ? 0 : Math.max(this.peak, s); this.onChange(s, p); }
  add(heat: number, x: number, z: number) { this.heat = Math.min(20, this.heat + heat); this.lastX = x; this.lastZ = z; this.unseen = 0; this.set(Math.max(this.stars, starsFor(this.heat))); }
  atLeast(s: number, x: number, z: number) { this.heat = Math.max(this.heat, HEAT[s]); this.lastX = x; this.lastZ = z; this.unseen = 0; this.set(Math.max(this.stars, s)); }
  get searchRadius() { return 45 + this.stars * 18; }
  /** Fraction of the current star already burned off. */
  get progress() { return this.stars ? clamp(this.unseen / EVADE[this.stars], 0, 1) : 0; }
  update(dt: number, seen: boolean, x: number, z: number) {
    if (!this.stars) { this.heat = Math.max(0, this.heat - dt * 0.03); this.evading = false; return; }
    if (seen) { this.unseen = 0; this.lastX = x; this.lastZ = z; this.evading = false; return; }
    this.evading = true; const out = Math.hypot(x - this.lastX, z - this.lastZ) > this.searchRadius; this.unseen += dt * (out ? 1.6 : 0.75);
    if (this.unseen >= EVADE[this.stars]) { const s = this.stars - 1; this.unseen = EVADE[s] * 0.35; this.heat = s ? HEAT[s] + 0.2 : 0; this.set(s); }
  }
  clear() { this.heat = 0; this.unseen = 0; this.evading = false; this.set(0); }
}
