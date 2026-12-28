import { Cabinet, H, W, bar, oval, shape, skyline, slab, type Ctx, type Key } from './kit';

interface Post { x: number; y: number; h: number; got: boolean }
const AT = 128, WIDE = 46, GROUND = 264, SIZE = 10, PULL = 1150, LIFT = -322, APART = 200;
/** Fly Uwak: a crow over Manila Bay. Flap to stay up, and get through the gaps. */
export class Fly extends Cabinet {
  y = 128; v = -120; posts: Post[] = []; /** Gaps that are behind the crow and off the screen. */ gone = 0; private beat = 0; private way = 0; private down = false; private fell = 0; private last = 140;
  constructor(seed: number) { super(seed); for (let x = 420; x < W + APART; x += APART) this.add(x); }
  get speed() { return 136 + 74 * (1 - Math.exp(-this.score / 45)); }
  get gap() { return 80 + 40 * Math.exp(-this.score / 40); }
  private add(x: number) { const h = this.gap, far = 88, lo = 34 + h / 2, hi = GROUND - 26 - h / 2; this.last = Math.min(hi, Math.max(lo, this.last + this.rng.range(-far, far))); this.posts.push({ x, y: this.last, h, got: false }); }
  press(k: Key, down: boolean) { if (k !== 'go' && k !== 'up') return; if (down && !this.down && !this.hit && !this.over) { this.v = LIFT; this.beat = 1; this.say('wing'); } this.down = down; }
  protected tick(dt: number) {
    this.beat = Math.max(0, this.beat - dt * 4); this.v = Math.min(430, this.v + PULL * dt); this.y += this.v * dt; if (this.y < 8) { this.y = 8; this.v = Math.max(0, this.v); }
    if (this.hit) { this.fell += dt; if (this.y > GROUND - 8) { this.y = GROUND - 8; this.v = 0; } if (this.fell > 0.95) this.over = true; return; }
    const dx = this.speed * dt; this.way += dx; for (const p of this.posts) { p.x -= dx; if (!p.got && p.x + WIDE < AT - SIZE) { p.got = true; this.score++; this.say('point'); } }
    if (this.posts[0].x < -WIDE - 10) { this.posts.shift(); this.gone++; } const end = this.posts[this.posts.length - 1]; if (end.x < W + 20) this.add(end.x + APART);
    const touch = this.posts.some((p) => { const x = Math.max(p.x, Math.min(AT, p.x + WIDE)) - AT; if (Math.abs(x) >= SIZE) return false; const reach = Math.sqrt(SIZE * SIZE - x * x); return this.y - reach < p.y - p.h / 2 || this.y + reach > p.y + p.h / 2; }); if (touch || this.y > GROUND - SIZE) { this.hit = true; this.v = Math.min(this.v, -200); this.say('crash'); }
  }
  auto() { const p = this.posts.find((q) => q.x + WIDE > AT - SIZE - 2)!, near = p.x - AT < 150, aim = (near ? p.y : (p.y + this.y) / 2) + p.h * 0.2; this.press('go', false); if (this.y > aim && this.v > -40) this.press('go', true); }
  draw(g: Ctx, t: number) {
    const s = g.createLinearGradient(0, 0, 0, GROUND); s.addColorStop(0, '#2b2350'); s.addColorStop(0.55, '#c4506a'); s.addColorStop(1, '#ffb45e'); g.fillStyle = s; g.fillRect(0, 0, W, H); oval(g, 360, 206, 42, 42, '#ffe2a0'); skyline(g, this.way * 0.12, GROUND, 46, 92, '#6b3b62', '#ffb86a'); skyline(g, this.way * 0.3, GROUND, 62, 66, '#402848', '#ffd98a');
    for (const p of this.posts) for (const up of [true, false]) { const y0 = up ? -4 : p.y + p.h / 2, y1 = up ? p.y - p.h / 2 : GROUND, lip = up ? y1 - 16 : y0; slab(g, p.x + 3, y0, WIDE - 6, y1 - y0, '#8d8a92', 0); g.fillStyle = '#6c6974'; g.fillRect(p.x + WIDE - 13, y0, 10, y1 - y0); g.fillStyle = '#aaa7ae'; g.fillRect(p.x + 6, y0, 4, y1 - y0); slab(g, p.x, lip, WIDE, 16, '#f2b632', 2); g.save(); g.beginPath(); g.rect(p.x + 1, lip + 2, WIDE - 2, 12); g.clip(); for (let k = 0; k < 5; k++) shape(g, '#211c26', p.x - 6 + k * 14, lip + 16, p.x + 1 + k * 14, lip + 16, p.x + 11 + k * 14, lip, p.x + 4 + k * 14, lip); g.restore(); }
    g.fillStyle = '#2a4a58'; g.fillRect(0, GROUND, W, H - GROUND); g.fillStyle = '#e8d6a0'; g.fillRect(0, GROUND, W, 3); g.fillStyle = 'rgba(255,214,150,.45)'; for (let i = 0; i < 12; i++) { const x = ((i * 47 - this.way * 0.9) % (W + 40) + W + 40) % (W + 40) - 20; g.fillRect(x, GROUND + 8 + (i % 3) * 5, 20, 1.500); }
    g.save(); g.translate(AT, this.y); g.rotate(this.hit ? 1.3 + this.fell * 3 : Math.max(-0.45, Math.min(1.1, this.v / 480))); const w = this.hit ? 0.2 : this.beat > 0 ? Math.sin(this.beat * 9) * 0.9 : Math.sin(t * 9) * 0.25;
    shape(g, '#14151f', -8, -2, -25, -7, -22, 0, -26, 6, -8, 5); oval(g, 0, 0, 14, 10, '#1c1e2c'); oval(g, 9, -5, 8, 7.500, '#1c1e2c'); shape(g, '#f0a52c', 15, -8, 27, -3, 15, 0); shape(g, '#c97f18', 15, -3, 25, -2.500, 15, 0); oval(g, 11, -6.500, 3, 3, '#fff'); oval(g, 12, -6.300, 1.500, 1.500, '#14131a'); bar(g, '#e2b714', 4, 2, 2, 6, 3, 9, 1.500); g.save(); g.translate(-2, -2); g.rotate(w); shape(g, '#363a55', 6, 0, -4, -3, -19, 5, -15, 7, -17, 11, -9, 9, 2, 6); g.restore(); g.restore();
  }
}
