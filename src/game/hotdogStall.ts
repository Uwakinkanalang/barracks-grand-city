import { earn } from './economy';
import { GIGS } from './gigs';
import type { Game } from './game';

/** The Street food vendor job, played at the counter: cook, build the order, serve it. */
type Item = 'dog' | 'dogk' | 'bun' | 'kwek' | 'kikiam' | 'drink';
type Slot = { food: 'dog' | 'kwek' | 'kikiam'; t: number } | null;
const PRICE: Record<Item, number> = { dog: 25, dogk: 30, bun: 0, kwek: 20, kikiam: 15, drink: 15 }, COOK = { dog: 4, kwek: 5, kikiam: 4 }, BURN = 7, SHIFT = 90, GOAL = 150, W = 800, H = 540;
type C = CanvasRenderingContext2D;
const box = (c: C, x: number, y: number, w: number, h: number, fill: string, r = 6) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };
const oval = (c: C, x: number, y: number, rx: number, ry: number, fill: string, turn = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, 7); c.fillStyle = fill; c.fill(); };
const text = (c: C, s: string, x: number, y: number, size = 18, fill = '#fff') => { c.font = `700 ${size}px "Barlow Condensed",sans-serif`; c.textAlign = 'center'; c.fillStyle = fill; c.fillText(s, x, y); };

function food(c: C, f: Item, x: number, y: number, done = 1) {
  const burnt = done > 1;
  if (f === 'bun' || f === 'dog' || f === 'dogk') {
    oval(c, x, y + 4, 34, 13, '#b9742c'); oval(c, x, y, 34, 12, '#eeb458'); oval(c, x, y - 1, 28, 5, '#f8d999');
    if (f !== 'bun') oval(c, x, y - 4, 37, 7, '#b4452f');
    if (f === 'dogk') { c.beginPath(); for (let i = -30; i <= 30; i += 10) c.lineTo(x + i, y - 4 + ((i / 10) % 2 ? 4 : -4)); c.strokeStyle = '#e01b12'; c.lineWidth = 3; c.stroke(); }
  } else if (f === 'kwek') for (const d of [-18, 0, 18]) { oval(c, x + d, y, 10, 11, burnt ? '#3a2416' : done < 1 ? '#f4b27a' : '#f2731d'); oval(c, x + d - 3, y - 4, 3, 3, '#ffd9a8'); }
  else if (f === 'kikiam') for (const d of [-16, 0, 16]) oval(c, x + d, y, 7, 17, burnt ? '#2e1c10' : done < 1 ? '#e2c6a0' : '#a8662c', 0.5);
  else { box(c, x - 14, y - 20, 28, 40, '#d8261c'); box(c, x - 16, y - 24, 32, 7, '#eee'); box(c, x + 2, y - 38, 5, 16, '#2a6fd0', 2); box(c, x - 14, y - 6, 28, 9, '#fff', 0); }
}
const sausage = (c: C, x: number, y: number, fill: string) => { oval(c, x, y, 12, 46, fill, 0.45); oval(c, x - 4, y - 12, 3, 18, '#ffffff55', 0.45); };

interface Guest { want: Item[]; left: number; skin: string; hair: string; shirt: string }
const any = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const guest = (): Guest => { const pick = () => any<Item>(['dog', 'dogk', 'kwek', 'kikiam', 'drink']); return { want: Math.random() < 0.45 ? [pick(), pick()] : [pick()], left: 35, skin: any(['#f1c7a0', '#c98e63', '#8a5a3b']), hair: any(['#1c1411', '#4a2a18', '#7a3b1d']), shirt: any(['#fff', '#e0318a', '#2f7fd6', '#3aa055', '#f2a516']) }; };

function play(G: Game) {
  G.hold();
  const root = document.createElement('div'), cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  root.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#10151c;display:flex;align-items:center;justify-content:center';
  cv.width = W; cv.height = H; cv.style.cssText = 'width:min(100vw,148vh);touch-action:manipulation'; root.append(cv); document.body.append(root);
  const grill: Slot[] = [null, null, null, null], pans: Slot[] = [null, null], guests: (Guest | null)[] = [null, null, null];
  let tray: Item[] = [], cash = 0, time = SHIFT, wait = 0, paused = false, over = false, last = performance.now(), say = 'Tap food below to cook it. Tap your customer to serve.';
  const close = () => { earn(cash); cash = 0; root.remove(); G.gigs.stop(); G.resume(); };
  const take = (list: Slot[], i: number) => {
    const s = list[i]; if (!s || s.t < COOK[s.food]) return;
    if (s.t > COOK[s.food] + BURN) say = 'Burnt. Thrown away.';
    else if (s.food === 'dog') { const b = tray.indexOf('bun'); if (b < 0) { say = 'Put a bun on the tray first.'; return; } tray[b] = 'dog'; }
    else if (tray.length < 3) tray.push(s.food); else return;
    list[i] = null;
  };
  const cook = (list: Slot[], f: 'dog' | 'kwek' | 'kikiam') => { const i = list.indexOf(null); if (i < 0) say = 'No room.'; else list[i] = { food: f, t: 0 }; };
  const add = (f: Item) => { if (tray.length < 3) tray.push(f); else say = 'The tray is full.'; };
  cv.onpointerdown = (e) => {
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    if (y > 500) { if (x > 660 && !over) paused = !paused; else if (x < 140) close(); return; }
    if (over) { close(); return; }
    if (paused) return;
    if (y < 265) {
      const i = Math.floor((x - 40) / 245), g = guests[i]; if (!g) return;
      if ([...tray].sort().join() !== [...g.want].sort().join()) { say = 'That is not their order.'; return; }
      const got = g.want.reduce((n, f) => n + PRICE[f], 0) + (g.left > 18 ? 5 : 0); cash += got; tray = []; guests[i] = null; say = `Served! +₱${got}`;
    } else if (y < 415) {
      if (x < 110) tray = [];
      else if (x < 180) { const i = tray.indexOf('dog'); if (i >= 0) tray[i] = 'dogk'; else say = 'Ketchup goes on a hotdog on the tray.'; }
      else if (x >= 380 && x < 560) take(pans, y < 340 ? 0 : 1);
      else if (x >= 570) take(grill, Math.min(3, Math.floor((x - 570) / 57)));
    } else if (x < 160) add('drink'); else if (x < 320) add('bun'); else if (x < 450) cook(pans, 'kwek'); else if (x < 570) cook(pans, 'kikiam'); else cook(grill, 'dog');
  };
  const draw = () => {
    const sky = c.createLinearGradient(0, 0, 0, 265); sky.addColorStop(0, '#f6a04d'); sky.addColorStop(1, '#f9dca0'); c.fillStyle = sky; c.fillRect(0, 0, W, 265);
    ['#8a3b2a', '#a8552f', '#6d4a63', '#b26a3a', '#57647a', '#934336'].forEach((col, i) => { const top = 30 + ((i * 47) % 80); box(c, i * 135, top, 130, 265 - top, col, 3); for (let y = top + 12; y < 180; y += 30) for (let x = 14; x < 110; x += 32) box(c, i * 135 + x, y, 18, 20, '#ffe7a3', 2); box(c, i * 135 + 8, 196, 114, 18, any2[i], 3); });
    c.fillStyle = '#8d8f94'; c.fillRect(0, 232, W, 33);
    guests.forEach((g, i) => {
      if (!g) return; const x = 150 + i * 245;
      oval(c, x, 178, 47, 55, g.hair); box(c, x - 55, 222, 110, 60, g.shirt, 28); box(c, x - 11, 205, 22, 24, g.skin); oval(c, x, 180, 36, 42, g.skin); oval(c, x, 147, 37, 17, g.hair);
      for (const d of [-14, 14]) { oval(c, x + d, 176, 7, 5, '#fff'); oval(c, x + d, 176, 3, 4, '#222'); }
      c.beginPath(); c.arc(x, 192, 13, 0.25, 2.9); c.strokeStyle = g.left > 10 ? '#8c1f1f' : '#222'; c.lineWidth = 4; c.stroke();
      box(c, x - 82, 12, 164, 100, '#fff', 22); c.beginPath(); c.moveTo(x + 5, 110); c.lineTo(x + 30, 134); c.lineTo(x + 40, 110); c.fill();
      g.want.forEach((f, k) => food(c, f, x + (g.want.length > 1 ? k * 76 - 38 : 0), 58));
      box(c, x - 66, 96, 132 * (g.left / 35), 7, g.left > 12 ? '#3a9d4a' : '#d33', 3);
    });
    box(c, 0, 262, W, 278, '#7e2620', 0); box(c, 0, 262, W, 14, '#e8912c', 0);
    box(c, 12, 292, 92, 112, '#1d1d20'); text(c, 'TRASH', 58, 355, 22, '#e23b2e');
    box(c, 128, 318, 34, 80, '#d8261c', 12); box(c, 140, 296, 10, 24, '#b01b12', 3); text(c, 'Ketchup', 145, 292, 14);
    box(c, 190, 292, 180, 112, '#c9cdd2', 10); text(c, 'TRAY', 280, 397, 16, '#555'); tray.forEach((f, i) => food(c, f, 225 + i * 55, 350));
    pans.forEach((s, i) => { const y = 318 + i * 56; box(c, 522, y - 6, 45, 11, '#333'); oval(c, 470, y, 64, 27, '#3a3c40'); oval(c, 470, y, 54, 21, '#c9b22c'); if (s) { food(c, s.food, 470, y, s.t > COOK[s.food] + BURN ? 2 : s.t >= COOK[s.food] ? 1 : 0.5); mark(s, 470, y - 20); } });
    box(c, 570, 286, 224, 122, '#4a100c'); for (let y = 296; y < 405; y += 18) box(c, 578, y, 208, 7, '#ff4a22', 3);
    grill.forEach((s, i) => { if (!s) return; const x = 598 + i * 57; sausage(c, x, 348, s.t > COOK.dog + BURN ? '#2b1710' : s.t >= COOK.dog ? '#b4452f' : '#eda29a'); mark(s, x, 296); });
    for (const [x, w] of [[12, 140], [168, 144], [328, 116], [452, 112], [572, 216]]) box(c, x, 418, w, 78, '#531713');
    food(c, 'drink', 55, 458); food(c, 'drink', 105, 462); for (let i = 0; i < 4; i++) food(c, 'bun', 215 + i * 18, 445 + i * 8);
    food(c, 'kwek', 386, 452, 0.5); food(c, 'kikiam', 508, 452, 0.5); for (let i = 0; i < 4; i++) { oval(c, 680, 436 + i * 15, 70, 9, '#eda29a'); }
    ['Softdrink ₱15', 'Bun', 'Kwek kwek ₱20', 'Kikiam ₱15', 'Hotdog ₱25'].forEach((s, i) => text(c, s, [82, 240, 386, 508, 680][i], 491, 15));
    box(c, 0, 500, W, 40, '#0f4f7a', 0); text(c, '✕ Close', 60, 527, 20); text(c, `⏱ ${Math.ceil(time)}s`, 190, 527, 22); text(c, `₱${cash}`, 300, 527, 24); text(c, `Goal: ₱${GOAL}`, 420, 527, 22); text(c, paused ? 'Play' : 'Pause', 730, 527, 22);
    box(c, 200, 266, 400, 20, '#0009'); text(c, say, 400, 281, 15);
    if (over || paused) { box(c, 220, 150, 360, 110, '#000d'); text(c, over ? (cash >= GOAL ? 'Goal reached!' : 'Shift over') : 'Paused', 400, 195, 34); text(c, over ? `You earned ₱${cash}. Tap to collect.` : 'Tap Play to go on.', 400, 232, 20); }
  };
  const any2 = ['#2f6fb0', '#e6c229', '#3a8f5a', '#c0392b', '#7d3c98', '#2f9c95'];
  const mark = (s: NonNullable<Slot>, x: number, y: number) => { const t = COOK[s.food]; if (s.t > t + BURN) text(c, 'BURNT', x, y, 16, '#ff8a80'); else if (s.t >= t) text(c, '✔ READY', x, y, 16, '#8dff8d'); else box(c, x - 20, y - 8, 40 * (s.t / t), 6, '#fff', 3); };
  const tick = (now: number) => {
    if (!root.isConnected) return;
    const dt = paused || over ? 0 : Math.min(0.1, (now - last) / 1000); last = now; time -= dt; wait -= dt;
    for (const s of [...grill, ...pans]) if (s) s.t += dt;
    guests.forEach((g, i) => { if (g && (g.left -= dt) <= 0) { guests[i] = null; say = 'A customer left.'; } });
    const free = guests.indexOf(null); if (free >= 0 && wait <= 0 && !over) { guests[free] = guest(); wait = 3 + Math.random() * 4; }
    if (time <= 0) { time = 0; over = true; }
    draw(); requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* Take over the Start button of the Street food vendor job, once the game is there. */
GIGS.food.text = 'Cook and serve hotdogs, kwek kwek, kikiam and softdrinks at your cart.';
const hook = setInterval(() => {
  const G = (window as unknown as { game?: Game }).game; if (!G?.gigs) return;
  clearInterval(hook);
  const start = G.gigs.start.bind(G.gigs);
  G.gigs.start = (id) => { const ok = start(id); if (ok && id === 'food') setTimeout(() => play(G), 60); return ok; };
}, 300);
