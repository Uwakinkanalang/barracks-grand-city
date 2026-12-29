/**
 * When the light that the sky throws on everything has to be made anew. That takes a weak graphics card long enough to be felt as a hitch, so it is only
 * done when the sky has come to look different, however slowly.
 */
export class Relight {
  private age = 1e9; private hour = -99; private was: number[] = [];
  /** `look` is everything the light depends on, each from 0 to 1. */
  due(dt: number, hour: number, look: number[]) {
    this.age += dt; const jump = Math.abs(hour - this.hour) > 0.25; if (this.age < 9 && !jump) return false; let far = this.was.length ? 0 : 1; for (let i = 0; i < this.was.length; i++) far = Math.max(far, Math.abs(look[i] - this.was[i]));
    if (jump) this.hour = hour; if (far < 0.025) return false; this.age = 0; this.hour = hour; this.was = [...look]; return true;
  }
}
