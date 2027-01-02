import * as THREE from 'three';
import { earn } from './economy';
import type { Game } from './game';

/** Street food stall: set it up on a sidewalk, then cook and serve hotdogs, kwek kwek, kikiam and softdrinks. */
type Food = 'hotdog' | 'kwek' | 'kikiam' | 'drink';
const MENU: Record<Food, { icon: string; name: string; price: number; cook: number }> = {
  hotdog: { icon: '🌭', name: 'Hotdog', price: 25, cook: 4 }, kwek: { icon: '🟠', name: 'Kwek kwek', price: 20, cook: 5 },
  kikiam: { icon: '🍢', name: 'Kikiam', price: 15, cook: 4 }, drink: { icon: '🥤', name: 'Softdrink', price: 15, cook: 0 },
};
const FOODS = Object.keys(MENU) as Food[], SHIFT = 90, BURN = 7, GOAL = 150, KEY = 'barracks-grand-city/stall';
interface Pan { food: Food; t: number }
interface Guest { face: string; want: Food[]; left: number }

const game = () => (window as unknown as { game?: Game }).game;
const el = (tag: string, css: string, text = '') => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = text; return e; };
const BTN = 'font:700 15px "Barlow Condensed",sans-serif;padding:10px 12px;border:0;border-radius:6px;cursor:pointer;color:#fff;background:#8a2b1c;touch-action:manipulation';

let cart: THREE.Group | null = null, spot: { x: number; y: number; z: number; h: number } | null = null, open = false;
try { spot = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* no saved stall */ }

function buildCart() {
  const g = new THREE.Group(), box = (w: number, h: number, d: number, c: string, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })); m.position.set(x, y, z); m.castShadow = true; g.add(m); };
  box(1.7, 0.6, 0.8, '#c0281c', 0, 0.65, 0); box(1.84, 0.08, 0.94, '#e8b04a', 0, 0.99, 0); box(0.6, 0.1, 0.5, '#33302c', -0.45, 1.08, 0);
  for (let i = 0; i < 4; i++) box(0.1, 0.07, 0.4, '#d9705f', -0.65 + i * 0.13, 1.16, 0);
  for (const x of [0.2, 0.4, 0.62]) box(0.14, 0.3, 0.14, x === 0.4 ? '#1f6fc2' : '#c9361f', x, 1.18, 0.1);
  for (const x of [-0.85, 0.85]) for (const z of [-0.38, 0.38]) box(0.05, 1.2, 0.05, '#6b4a2b', x, 1.6, z);
  for (let i = 0; i < 6; i++) box(0.33, 0.08, 1.15, i % 2 ? '#f4ead5' : '#c0281c', -0.825 + i * 0.33, 2.22, 0);
  for (const x of [-0.6, 0.6]) for (const z of [-0.43, 0.43]) box(0.44, 0.44, 0.08, '#1d1b19', x, 0.22, z);
  return g;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(spot)); } catch { /* private window */ } };

function shift() {
  const G = game()!; open = true; G.hold();
  const root = el('div', 'position:fixed;inset:0;z-index:1000;background:#3b1712;color:#fff;font:600 16px "Barlow Condensed",sans-serif;overflow:auto;padding:12px;box-sizing:border-box;text-align:center');
  const top = el('div', 'font-size:20px;margin-bottom:8px'), street = el('div', 'display:flex;gap:10px;justify-content:center;min-height:130px;background:#6f8794;border-radius:8px;padding:8px'), grill = el('div', 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:10px 0'), tray = el('div', 'min-height:28px;font-size:24px'), keys = el('div', 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:8px 0');
  let pans: (Pan | null)[] = [null, null, null, null], guests: (Guest | null)[] = [null, null, null], held: Food[] = [], cash = 0, time = SHIFT, wait = 0, last = performance.now(), done = false, say = 'Tap a food to cook it, tap it again when ready, then tap the customer.';
  const button = (label: string, act: () => void, to: HTMLElement = keys) => { const b = el('button', BTN, label); b.onclick = () => { act(); draw(); }; to.append(b); return b; };
  const close = () => { done = true; root.remove(); open = false; G.resume(); };
  const finish = () => { done = true; earn(cash); say = cash >= GOAL ? `Goal reached! You earned ₱${cash}.` : `Shift over. You earned ₱${cash}.`; draw(); };
  const serve = (i: number) => {
    const g = guests[i]; if (!g || done) return;
    const a = [...held].sort().join(), b = [...g.want].sort().join();
    if (a !== b) { say = 'That is not their order.'; return; }
    const pay = g.want.reduce((n, f) => n + MENU[f].price, 0) + (g.left > 15 ? 5 : 0);
    cash += pay; held = []; guests[i] = null; say = `Served! +₱${pay}`;
  };
  for (const f of FOODS) button(`${MENU[f].icon} ${MENU[f].name} ₱${MENU[f].price}`, () => {
    if (done) return;
    if (!MENU[f].cook) { held.push(f); return; }
    const i = pans.indexOf(null); if (i < 0) say = 'The grill is full.'; else pans[i] = { food: f, t: 0 };
  });
  button('🗑️ Clear tray', () => { held = []; });
  button('Close stall', () => { if (!done) earn(cash); close(); });
  function draw() {
    top.textContent = `⏱ ${Math.ceil(time)}s    ₱${cash}    Goal ₱${GOAL}`;
    street.replaceChildren(); grill.replaceChildren();
    guests.forEach((g, i) => { const b = button('', () => serve(i), street); b.style.cssText = BTN + ';background:#fff;color:#222;width:30%;max-width:170px;visibility:' + (g ? 'visible' : 'hidden'); if (g) b.append(el('div', 'font-size:26px', g.want.map((f) => MENU[f].icon).join(' ')), el('div', 'font-size:44px', g.face), el('div', `height:6px;width:${(g.left / 30) * 100}%;background:${g.left > 10 ? '#3a9d4a' : '#d33'}`)); });
    pans.forEach((p, i) => {
      const state = !p ? 'Empty' : p.t > MENU[p.food].cook + BURN ? 'Burnt' : p.t >= MENU[p.food].cook ? 'Ready!' : 'Cooking';
      const b = button(p ? `${MENU[p.food].icon} ${state}` : state, () => {
        if (!p || done || state === 'Cooking') return;
        if (state === 'Ready!') held.push(p.food); else say = 'Burnt food goes in the trash.';
        pans[i] = null;
      }, grill);
      b.style.background = state === 'Ready!' ? '#2e7d32' : state === 'Burnt' ? '#222' : '#5c2a20'; b.style.minWidth = '100px'; b.style.minHeight = '56px';
    });
    tray.textContent = `Tray: ${held.map((f) => MENU[f].icon).join(' ') || '—'}`; note.textContent = say;
  }
  const note = el('div', 'margin:6px');
  root.append(top, street, grill, tray, keys, note); document.body.append(root); draw();
  let shown = 0;
  const tick = (now: number) => {
    if (done || !root.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now; time -= dt; wait -= dt;
    for (const p of pans) if (p) p.t += dt;
    guests.forEach((g, i) => { if (g && (g.left -= dt) <= 0) { guests[i] = null; say = 'A customer left.'; } });
    const free = guests.indexOf(null);
    if (free >= 0 && wait <= 0) { const pick = () => FOODS[Math.floor(Math.random() * FOODS.length)]; guests[free] = { face: ['👩', '👨', '👩🏾', '👦🏽', '👵', '🧔🏽'][Math.floor(Math.random() * 6)], want: Math.random() < 0.4 ? [pick(), pick()] : [pick()], left: 30 }; wait = 3 + Math.random() * 4; }
    /* redrawn a few times a second, so a tap is not lost between frames */
    if ((shown += dt) > 0.25) { shown = 0; draw(); }
    if (time <= 0) { time = 0; finish(); return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const bar = el('div', 'position:fixed;left:12px;top:45%;z-index:900;display:none;flex-direction:column;gap:6px'), main = el('button', BTN), pack = el('button', BTN + ';background:#444', 'Pack up stall');
bar.append(main, pack); document.body.append(bar);
let near = false;
main.onclick = () => {
  const G = game(); if (!G) return;
  if (near) { shift(); return; }
  const p = G.player; spot = { x: p.x + Math.sin(p.heading) * 1.6, y: p.y, z: p.z + Math.cos(p.heading) * 1.6, h: p.heading + Math.PI }; save();
};
pack.onclick = () => { spot = null; save(); };
setInterval(() => {
  const G = game();
  if (!G || open || G.mode !== 'play' || G.player.interior) { bar.style.display = 'none'; return; }
  if (spot && !cart) { cart = buildCart(); G.scene.add(cart); }
  if (cart) { cart.visible = !!spot; if (spot) { cart.position.set(spot.x, spot.y, spot.z); cart.rotation.y = spot.h; } }
  near = !!spot && Math.hypot(G.player.x - spot.x, G.player.z - spot.z) < 2.8;
  main.textContent = near ? '🌭 Start selling' : spot ? '🌭 Move stall here' : '🌭 Set up food stall';
  pack.style.display = spot ? '' : 'none'; bar.style.display = 'flex';
}, 250);
