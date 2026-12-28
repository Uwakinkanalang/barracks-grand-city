import type { Quality } from './store';

/** What a device says about itself. */
export interface Device { gpu: string; cores: number; memory: number; touch: boolean }
export const LEVELS: Quality[] = ['lite', 'low', 'medium', 'high', 'ultra'];
/** Which graphics to start with, before the game has run for a while. */
export function guess(d: Device): Quality {
  const g = d.gpu, num = (r: RegExp) => +(r.exec(g)?.[1] || 0); if (/swiftshader|llvmpipe|softpipe|basic render/i.test(g)) return 'lite';
  if (d.touch) { if (d.memory <= 2 || d.cores <= 4 && !/apple/i.test(g)) return 'lite'; const adreno = num(/adreno\D*(\d{3})/i), mali = num(/mali-g(\d+)/i); if (/mali-[t4]|powervr/i.test(g) || adreno && adreno < 600) return 'lite'; return /apple|immortalis|xclipse/i.test(g) || adreno >= 640 || mali >= 600 || (mali >= 76 && mali < 100) ? 'medium' : 'low'; }
  if (/intel.*\b(hd|uhd|gma)\b|intel.*graphics family|geforce (8|9|[2-7])\d{2}m?\b|geforce gt [2-7]\d\d|radeon hd|radeon r[2-5]\b|mali|adreno|videocore/i.test(g) || d.cores <= 2 || d.memory <= 2) return 'low';
  return /rtx|gtx (1660|1070|1080)|radeon rx [5-9]\d{3}|arc.*[ab][57]\d0|apple m\d/i.test(g) ? 'high' : 'medium';
}
/** Watches how long pictures take. When the game keeps running slowly it asks for a step down, and for a step back if that did not help. */
export class Pace {
  private avg = 16; private slow = 0; private from = 0; private wait = 0; private done = false; private good = false;
  /** -1: go a step lower, 1: go back up, 0: leave it. */
  tick(ms: number, dt: number): -1 | 0 | 1 {
    if (this.done || ms > 250) return 0; this.avg += (ms - this.avg) * (1 - Math.exp(-dt / 1.5));
    if (this.from) { if ((this.wait += dt) < 10) return 0; const helped = this.avg < this.from * 0.93; this.from = 0; this.slow = 0; if (helped) { this.good = true; return 0; } this.done = true; return 1; }
    this.slow = this.avg > 26 ? this.slow + dt : Math.max(0, this.slow - dt * 2); if (this.slow < 10) return 0; this.slow = 0; return -1;
  }
  /** True once after a step down that made the game run better. */
  helped() { const g = this.good; this.good = false; return g; }
  /** The step down was taken. */
  moved() { this.from = this.avg; this.wait = 0; }
}
