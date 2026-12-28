import { Rng } from '../core/math';

/** Every game is drawn on a board this size, and shown as large as the screen allows. */
export const W = 480, H = 288;
export type Key = 'up' | 'down' | 'left' | 'right' | 'go';
export type Ctx = CanvasRenderingContext2D;
const BEAT = 1 / 120;

/** One of the games that are played for the score. It knows nothing of the page: keys go in, and it can be drawn at any moment. */
export abstract class Cabinet {
  score = 0; over = false; /** The player made a mistake. The last moments are still shown. */ hit = false; time = 0; /** What can be heard since the page last looked. */ heard: string[] = [];
  protected rng: Rng; protected gone = 0; private rest = 0;
  constructor(readonly seed: number) { this.rng = new Rng(seed * 7919 + 13); }
  /** Goes on in small equal steps, so that it plays the same on every screen. After a pause it does not catch up. */
  step(dt: number) { this.rest += Math.min(dt, 0.1); while (this.rest > BEAT - 1e-9) { this.rest -= BEAT; if (this.over) return; this.time += BEAT; this.tick(BEAT); } }
  protected say(s: string) { if (this.heard.length < 24) this.heard.push(s); }
  abstract press(k: Key, down: boolean): void;
  protected abstract tick(dt: number): void;
  /** Press the keys like someone who knows the game: for the picture while nobody plays, and to be sure that it can be played. */
  abstract auto(): void;
  abstract draw(g: Ctx, t: number): void;
}

export const oval = (g: Ctx, x: number, y: number, a: number, b: number, color: string, turn = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, a, b, turn, 0, 7); g.fill(); };
export const slab = (g: Ctx, x: number, y: number, w: number, h: number, color: string, r = 3) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
export const shape = (g: Ctx, color: string, ...p: number[]) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
export const bar = (g: Ctx, color: string, w: number, ...p: number[]) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
/** Words with a dark edge, so they can be read on anything. */
export const words = (g: Ctx, s: string, x: number, y: number, size: number, color = '#fff6df', align: CanvasTextAlign = 'left') => { g.font = `800 ${size}px "Big Shoulders Stencil Display","Arial Narrow",sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size * 0.2; g.strokeStyle = 'rgba(16,13,20,.85)'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y); };
/** The same number every time for the same place, for things that only decorate. */
export const speck = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** A row of buildings that moves past slowly, so it looks far away. */
export const skyline = (g: Ctx, off: number, base: number, wide: number, tall: number, color: string, lit: string) => { const first = Math.floor(off / wide); for (let i = first; i * wide - off < W; i++) { const x = i * wide - off, h = tall * (0.4 + speck(i + tall) * 0.6), w = wide * (0.72 + speck(i * 3 + 1) * 0.3); g.fillStyle = color; g.fillRect(x, base - h, w, h); if (speck(i * 5 + 2) > 0.6) g.fillRect(x + w * 0.45, base - h - 12, 2, 12); g.fillStyle = lit; for (let k = 0; k < 9; k++) if (speck(i * 11 + k) > 0.52) g.fillRect(x + 5 + (k % 3) * (w / 3.4), base - h + 8 + Math.floor(k / 3) * 13, 4, 5); } };
