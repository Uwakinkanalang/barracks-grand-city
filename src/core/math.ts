export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing toward a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const dampAngle = (a: number, b: number, rate: number, dt: number) =>
  a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** Small deterministic generator so the city is identical on every device. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  chance(p: number) { return this.next() < p; }
}
let fixed: Rng | null = null;
/** A number from 0 to 1, by chance. Inside `seeded` it is the same row of numbers every time. */
export const chance = () => (fixed ? fixed.next() : Math.random());
/** Run `f` with chance fixed by a number, so that every player's game comes up with the same thing. */
export function seeded<T>(seed: number, f: () => T): T { const was = fixed; fixed = new Rng(seed); try { return f(); } finally { fixed = was; } }
export const rand = (a: number, b: number) => a + chance() * (b - a);
export const pick = <T,>(a: readonly T[]): T => a[Math.floor(chance() * a.length)];
/** Make text from elsewhere, such as another player's name, safe to place in the page. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** The sign in front of amounts. Bcash and game money are both counted in pesos. */
export const coin = { sign: '₱' };
export const money = (n: number) => (n < 0 ? '-' : '') + coin.sign + Math.floor(Math.abs(n)).toLocaleString('en-US');
/** The hour of the day in the Philippines (UTC+8, no summer time), whatever the player's own clock is set to. */
export const phHour = (now: number) => (((now / 3600000 + 8) % 24) + 24) % 24;
/** The same time the way people say it: 3:25 AM. */
export const clock12 = (h: number) => { const [hh, mm] = clockText(h).split(':'); return `${+hh % 12 || 12}:${mm} ${+hh < 12 ? 'AM' : 'PM'}`; };
export const clockText = (h: number) => {
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
