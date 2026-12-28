import { Cabinet, H, W, bar, oval, shape, skyline, slab, speck, type Ctx, type Key } from './kit';

type Kind = 'bags' | 'block' | 'wire' | 'crates' | 'drone' | 'tag';
/** Something in the way, or worth taking. `y` is how far its lower edge is above the ground. */
export interface Thing { k: Kind; x: number; w: number; h: number; y: number; t: number }
const AT = 84, FLOOR = 238, WIDE = 20, TALL = 44, LOW = 25, JUMP = 500, PULL = 1500;
const SIZE: Record<Exclude<Kind, 'tag'>, [w: number, h: number, y: number]> = { bags: [36, 20, 0], block: [24, 30, 0], wire: [54, 18, 0], crates: [30, 40, 0], drone: [30, 22, 34] };
/** Run Soldier: run through the camp. Jump over what lies there, and get down when a drone comes. */
export class Run extends Cabinet {
  y = 0; vy = 0; things: Thing[] = []; private way = 0; private tags = 0; private held = false; private low = false; private want = 0; private fell = 0; private next = 420; private stride = 0; private dust: { x: number; y: number; t: number }[] = [];
  get speed() { return 232 + 218 * (1 - Math.exp(-this.time / 55)); }
  get duck() { return this.low && this.y === 0; }
  private add() {
    const k = this.rng.pick(this.time < 8 ? (['bags', 'block', 'wire'] as const) : (['bags', 'block', 'wire', 'crates', 'crates', 'drone', 'drone'] as const)), [w, h, y] = SIZE[k], x = W + 30; this.things.push({ k, x, w, h, y, t: 0 });
    if (this.rng.next() < 0.45) for (let i = 0; i < 3; i++) this.things.push({ k: 'tag', x: x + w / 2 + (i - 1) * 30, w: 12, h: 14, y: k === 'drone' ? 6 : 62 + (i === 1 ? 10 : 0), t: 0 }); this.next = this.speed * this.rng.range(1.02, 1.8) + w;
  }
  press(k: Key, down: boolean) { if (this.hit || this.over) return; if (k === 'down') { if (down && !this.low) this.say('duck'); this.low = down; if (down && this.y > 0) this.vy = Math.min(this.vy, -520); } else if (k === 'go' || k === 'up') { if (down && !this.held) this.want = 0.13; this.held = down; if (!down && this.vy > 230) this.vy = 230; } }
  protected tick(dt: number) {
    for (const d of this.dust) d.t += dt; if (this.dust.length && this.dust[0].t > 0.45) this.dust.shift();
    if (this.hit) { this.fell += dt; this.vy -= PULL * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.fell > 1) this.over = true; return; }
    this.want -= dt; if (this.want > 0 && this.y === 0) { this.want = 0; this.vy = this.held ? JUMP : 330; this.y = 0.01; this.say('hop'); } if (this.y > 0) { this.vy -= PULL * dt; this.y += this.vy * dt; if (this.y <= 0) { this.y = 0; this.vy = 0; this.dust.push({ x: AT, y: FLOOR, t: 0 }); } }
    const dx = this.speed * dt; this.way += dx; this.stride += dx / 26; this.next -= dx; if (this.next < 0) this.add(); for (const o of this.things) { o.x -= dx * (o.k === 'drone' ? 1.12 : 1); o.t += dt; } if (this.things.length && this.things[0].x < -90) this.things.shift();
    const top = this.y + (this.duck ? LOW : TALL), got: Thing[] = []; for (const o of this.things) { if (o.x > AT + WIDE / 2 - 2 || o.x + o.w < AT - WIDE / 2 + 2) continue; if (o.k === 'tag') { if (this.y < o.y + o.h + 4 && top > o.y - 4) got.push(o); } else if (this.y < o.y + o.h - 3 && top > o.y + 2) { this.hit = true; this.vy = 260; this.y += 0.01; this.say('crash'); } } if (got.length) { this.things = this.things.filter((o) => !got.includes(o)); this.tags += got.length; this.say('tag'); }
    const was = this.score; this.score = Math.floor(this.way / 20) + this.tags * 10; if (Math.floor(was / 500) < Math.floor(this.score / 500)) this.say('level');
  }
  auto() { if (this.y > 0 && this.vy > 0) return; const o = this.things.find((q) => q.k !== 'tag' && q.x + q.w > AT - WIDE / 2); this.press('go', false); if (!o) return this.press('down', false); const v = this.speed * (o.k === 'drone' ? 1.12 : 1), s = (o.x - AT - WIDE / 2) / v; if (o.k === 'drone') return this.press('down', s < 0.22 && this.y === 0); this.press('down', false); if (this.y > 0) return; const mid = (o.x + o.w / 2 - AT) / v; if (mid < JUMP / PULL + 0.03 && mid > 0) this.press('go', true); }
  draw(g: Ctx, t: number) {
    const s = g.createLinearGradient(0, 0, 0, FLOOR); s.addColorStop(0, '#5aa0b8'); s.addColorStop(1, '#f2dfae'); g.fillStyle = s; g.fillRect(0, 0, W, H); oval(g, 92, 58, 24, 24, '#fff3c8'); skyline(g, this.way * 0.08, FLOOR, 70, 84, '#8fb3ae', '#a9c6bd');
    for (let i = Math.floor((this.way * 0.35) / 210); i * 210 - this.way * 0.35 < W; i++) { const x = i * 210 - this.way * 0.35; shape(g, '#7f8a4c', x, FLOOR, x + 34, FLOOR - 46, x + 92, FLOOR - 46, x + 126, FLOOR); shape(g, '#697440', x + 44, FLOOR, x + 63, FLOOR - 40, x + 82, FLOOR); bar(g, '#5b4a34', 3, x + 160, FLOOR, x + 160, FLOOR - 78); shape(g, speck(i) > 0.5 ? '#e2b714' : '#c4452f', x + 161, FLOOR - 78, x + 190, FLOOR - 70 + Math.sin(t * 4 + i) * 2, x + 161, FLOOR - 60); }
    g.fillStyle = '#b08a58'; g.fillRect(0, FLOOR, W, H - FLOOR); g.fillStyle = '#8e6b40'; g.fillRect(0, FLOOR, W, 4); for (let i = Math.floor(this.way / 37); i * 37 - this.way < W; i++) { const r = speck(i); g.fillStyle = r > 0.5 ? '#9a7548' : '#c49d68'; g.fillRect(i * 37 - this.way, FLOOR + 10 + r * 32, 8 + r * 12, 3); }
    for (const o of this.things) this.thing(g, o); for (const d of this.dust) oval(g, d.x - d.t * 60, d.y - 2 - d.t * 10, 4 + d.t * 16, 3 + d.t * 8, `rgba(236,214,170,${0.7 - d.t * 1.5})`); this.man(g);
  }
  private thing(g: Ctx, o: Thing) {
    const { x, w, h } = o, y = FLOOR - o.y - h; if (o.k !== 'tag') oval(g, x + w / 2, FLOOR + 3, w * 0.55, 4, 'rgba(50,34,16,.35)');
    if (o.k === 'bags') for (const [a, b] of [[0, 10], [12, 10], [24, 10], [6, 0], [18, 0]]) { slab(g, x + a - 1, y + b, 14, 10, '#6d5b38', 5); slab(g, x + a, y + b, 12, 8, '#c9b27c', 4); }
    else if (o.k === 'block') { shape(g, '#5f5c60', x - 3, y + h, x + 5, y + 8, x + 6, y, x + w - 6, y, x + w - 5, y + 8, x + w + 3, y + h); shape(g, '#bdb8b2', x - 1, y + h - 1, x + 6, y + 9, x + 7, y + 1, x + 13, y + 1, x + 13, y + h - 1); shape(g, '#d8412c', x + 7, y + 6, x + w - 7, y + 6, x + w - 6, y + 12, x + 6, y + 12); }
    else if (o.k === 'wire') { for (const a of [4, w - 4]) { bar(g, '#4b3a26', 3, x + a - 6, y + h, x + a + 6, y); bar(g, '#4b3a26', 3, x + a + 6, y + h, x + a - 6, y); } g.strokeStyle = '#5d6168'; g.lineWidth = 1.600; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + 6 + k * 8.400, y + 9, 6, 8, 0.3, 0, 7); g.stroke(); } }
    else if (o.k === 'crates') for (const b of [0, 20]) { slab(g, x, y + b, w, 20, '#4f3a1f', 2); slab(g, x + 2, y + b + 2, w - 4, 16, '#8a7a3e', 1); bar(g, '#5f5426', 2, x + 4, y + b + 16, x + w - 4, y + b + 4); shape(g, '#e8dcae', x + w / 2 - 4, y + b + 12, x + w / 2, y + b + 5, x + w / 2 + 4, y + b + 12); }
    else if (o.k === 'drone') { const b = Math.sin(o.t * 14) * 1.500; bar(g, '#22252b', 3, x + 2, y + 6 + b, x + w - 2, y + 6 + b); slab(g, x + 7, y + 5 + b, w - 14, 13, '#3a3f49', 5); oval(g, x + 11, y + 14 + b, 3.500, 3.500, '#ff4a3a'); oval(g, x + 10, y + 13 + b, 1.200, 1.200, '#ffd0c0'); for (const a of [3, w - 3]) oval(g, x + a, y + 3 + b, 9 * Math.abs(Math.cos(o.t * 40)) + 2, 1.800, 'rgba(30,32,38,.75)'); }
    else { const k = Math.abs(Math.cos(o.t * 4)); bar(g, '#8b8f97', 1.200, x + 6, y - 3, x + 6, y + 3); oval(g, x + 6, y + 8, 5.500 * k + 1, 7, '#7a6a20'); oval(g, x + 6, y + 8, 4.500 * k + 0.6, 6, '#ffd84a'); }
  }
  private man(g: Ctx) {
    const y = FLOOR - this.y, air = this.y > 0, low = this.duck, s = this.stride, a = air ? 0.7 : Math.sin(s) * 0.95, b = air ? -0.5 : Math.sin(s + Math.PI) * 0.95, bob = air ? 0 : Math.abs(Math.cos(s)) * 2; if (!this.hit) oval(g, AT, FLOOR + 3, 13 - Math.min(6, this.y * 0.06), 3.500, 'rgba(50,34,16,.4)'); g.save(); g.translate(AT, y); if (this.hit) { g.translate(0, -10); g.rotate(-Math.min(1.5, this.fell * 6)); g.translate(0, 10); }
    const hip = low ? 11 : 19, top = low ? 19 : 35 + bob, leg = (q: number, c: string) => { const kx = Math.sin(q) * hip * 0.55 + 2, ky = -hip + Math.cos(q) * hip * 0.5, fx = kx + Math.sin(q - 0.75) * hip * 0.5, fy = low || air ? ky + hip * 0.42 : Math.min(-2, ky + hip * 0.52 - Math.max(0, -Math.cos(s + (q === a ? 0 : Math.PI))) * 5); bar(g, c, 6, 0, -hip, kx, ky, fx, fy); slab(g, fx - 3, fy - 2, 9, 4.500, '#241c14', 2); };
    leg(b, '#4a5328'); slab(g, -13, -top - 1, 9, low ? 12 : 17, '#49421f', 3); bar(g, low ? '#5d6a34' : '#5d6a34', 13, 0, -hip - 2, low ? 5 : 2, -top + 4); leg(a, '#626f37'); const hx = low ? 9 : 3, hy = -top - 6; oval(g, hx, hy, 6.500, 7, '#c98d62'); shape(g, '#c98d62', hx + 5, hy - 1, hx + 9, hy + 2, hx + 5, hy + 3); oval(g, hx + 3.500, hy - 0.5, 1.100, 1.500, '#1c140e'); g.fillStyle = '#6f7d3c'; g.beginPath(); g.arc(hx, hy - 1.500, 8.500, Math.PI, 0); g.lineTo(hx + 11, hy - 1); g.lineTo(hx - 9, hy); g.fill(); shape(g, '#ffd84a', hx - 1, hy - 8, hx + 2, hy - 4, hx - 4, hy - 4); const r = air ? -0.6 : Math.sin(s + 0.4) * 0.8, ax = 2 + Math.sin(r) * 8, ay = -top + 8 + Math.cos(r) * 6; bar(g, '#717f40', 5, 1, -top + 6, ax, ay, ax + 7, ay - 3); g.restore();
  }
}
