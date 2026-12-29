import type { Game } from '../game/game';
import { BRIDGE, districtAt, type District } from '../world/citymap';
import { LAND, outside } from '../world/land';
import { MapArt, arrow, blip } from './minimap';
import { freeSpot, spread, type Mark } from './marks';

const EDGE = { w: -LAND.x - 14, e: LAND.x + 14, n: LAND.north - 14, s: 760 }, MOST = 3;
/** Which part of the city the big map shows. All sizes are pixels on the screen, and north is up. */
export class MapView {
  x = 0; z = 0; k = 1;
  /** `left` pixels are covered by the legend. */
  constructor(public w: number, public h: number, public left: number) {}
  private get mx() { return (this.w + this.left) / 2; }
  private get least() { return Math.min((this.w - this.left - 8) / (EDGE.e - EDGE.w), (this.h - 8) / (EDGE.s - EDGE.n)); }
  private hold() { this.x = Math.max(-LAND.x, Math.min(LAND.x, this.x)); this.z = Math.max(LAND.north, Math.min(EDGE.s, this.z)); }
  whole() { this.k = this.least; this.x = (EDGE.w + EDGE.e) / 2; this.z = (EDGE.n + EDGE.s) / 2; }
  look(x: number, z: number, k: number) { this.k = Math.max(this.least, Math.min(MOST, k)); this.x = x; this.z = z; this.hold(); }
  to(x: number, z: number): [number, number] { return [this.mx + (x - this.x) * this.k, this.h / 2 + (z - this.z) * this.k]; }
  from(px: number, py: number) { return { x: this.x + (px - this.mx) / this.k, z: this.z + (py - this.h / 2) / this.k }; }
  /** Closer by `f`, around a spot on the screen. */
  zoom(f: number, px = this.mx, py = this.h / 2) { const a = this.from(px, py); this.k = Math.max(this.least, Math.min(MOST, this.k * f)); if (this.k === this.least) { this.whole(); return; } const b = this.from(px, py); this.x += a.x - b.x; this.z += a.z - b.z; this.hold(); }
  pan(dx: number, dy: number) { this.x -= dx / this.k; this.z -= dy / this.k; this.hold(); }
  draw(c: CanvasRenderingContext2D, art: MapArt, D: number) { art.draw(c, this.w * D, this.h * D, this.x, this.z, Math.PI, this.k * D, this.mx * D, (this.h / 2) * D); }
}

/** The names on the map. Those outside EDSA are `far`: they stay when the whole city is in view. */
export interface Name { name: string; x: number; z: number; far: boolean }
export const NAMES: Name[] = (() => {
  // A name belongs where its district is widest: at the spot farthest from any other district.
  const G = 24, X0 = -1174, Z0 = -1130, nx = Math.floor(2348 / G), nz = Math.floor((336 - Z0) / G), at: (District | '')[] = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) at.push(districtAt(X0 + i * G, Z0 + j * G));
  const deep = new Int16Array(nx * nz); for (let turn = 1, more = true; more && turn < 40; turn++) { more = false; const was = deep.slice(); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (was[k] !== turn - 1) continue; let in_ = true; for (let b = -1; b <= 1 && in_; b++) for (let a = -1; a <= 1 && in_; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= nz || at[v * nx + u] !== at[k] || was[v * nx + u] < turn - 1) in_ = false; } if (in_) { deep[k] = turn; more = true; } } }
  const by = new Map<string, number[]>(); at.forEach((d, k) => { if (!d || d === 'EDSA' || d === 'Manila Bay' || d === 'Corregidor') return; const l = by.get(d); if (!l || deep[k] > deep[l[0]]) by.set(d, [k]); else if (deep[k] === deep[l[0]]) l.push(k); });
  const out: Name[] = []; for (const [name, l] of by) { const mx = l.reduce((a, k) => a + (k % nx), 0) / l.length, mz = l.reduce((a, k) => a + Math.floor(k / nx), 0) / l.length, k = l.reduce((a, q) => (Math.hypot((q % nx) - mx, Math.floor(q / nx) - mz) < Math.hypot((a % nx) - mx, Math.floor(a / nx) - mz) ? q : a)), x = X0 + (k % nx) * G, z = Z0 + Math.floor(k / nx) * G; out.push({ name, x, z, far: outside(x, z) }); }
  out.push({ name: 'Corregidor', x: BRIDGE.x, z: 690, far: true }, { name: 'Manila Bay', x: -560, z: 560, far: true }); return out;
})();
const FIRST = new Set<Mark>(['flag', 'pin', 'alert', 'person', 'smile', 'stripes', 'train', 'car', 'siren', 'chopper', 'bolt']), LAST = new Set<Mark>(['peso', 'cart', 'burger', 'shirt', 'box', 'ask', 'race']);
/** 0 is always on the map, 1 from a little closer, 2 only up close. */
export const rank = (m: Mark) => (FIRST.has(m) ? 0 : LAST.has(m) ? 2 : 1);
/** The highest rank shown at `k` pixels a metre. */
export const shownAt = (k: number) => (k < 0.45 ? 0 : k < 0.78 ? 1 : 2);

/** Draw the big map with everything on it. */
export function drawAtlas(cv: HTMLCanvasElement, g: Game, v: MapView, D: number) {
  const c = cv.getContext('2d')!, P = (x: number, z: number) => v.to(x, z).map((q) => q * D) as [number, number], near = shownAt(v.k), big = D * Math.min(1.9, Math.max(1, 0.8 + v.k * 0.5)); v.draw(c, g.hud.art, D); c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  if (g.route.length > 1) { c.strokeStyle = g.objective?.at ? '#ffd23a' : '#ff4d8d'; c.lineWidth = 5 * D; c.beginPath(); g.route.forEach((q, i) => { const [x, y] = P(q.x, q.z); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); }
  const signs = spread(g.hud.blips().filter((q) => (q.quiet ? v.k > 1.15 : rank(q.mark) <= near || q.color === '#35c2b0')).map((q) => { const [x, y] = P(q.x, q.z); return { ...q, x, y, r: q.size * big * (near ? 1 : 0.85) }; }).filter((q) => q.x > -40 && q.y > -40 && q.x < cv.width + 40 && q.y < cv.height + 40));
  const px = Math.min(23, Math.max(12.5, 10 + v.k * 9)) * D; c.textAlign = 'center'; c.lineWidth = 4 * D; c.strokeStyle = 'rgba(20,19,15,.8)';
  const taken: { x: number; y: number; r: number }[] = [...signs], write = (t: string, x: number, z: number, size: number, color: string) => { c.font = `800 ${size}px "Big Shoulders Stencil Display"`; const half = c.measureText(t).width / 2, [x0, y0] = P(x, z); if (x0 < -half || y0 < -20 || x0 > cv.width + half || y0 > cv.height + 40) return; const [x2, y2] = freeSpot(taken, x0, y0, half, size * 0.9); c.fillStyle = color; c.strokeText(t, x2, y2); c.fillText(t, x2, y2); for (let u = -half; u <= half; u += size * 0.6) taken.push({ x: x2 + u, y: y2 - size * 0.35, r: size * 0.36 }); };
  if (v.k < 0.5) write('MANILA', 0, 20, px * 1.35, '#ffd98a'); for (const n of NAMES) if (n.far || v.k >= 0.5) write(n.name.toUpperCase(), n.x, n.z, px, n.name === 'Manila Bay' ? '#a9cfe0' : '#f1ead9');
  for (const b of signs) blip(c, b.x, b.y, b, b.r / b.size); c.fillStyle = '#f1ead9'; c.font = `600 ${14.5 * D}px "Barlow Condensed"`; if (v.k > 0.95) for (const s of signs) if (s.mark === 'train') { const q = g.city.pois.filter((o) => o.type === 'station').reduce((a, o) => { const [x, y] = P(o.x, o.z), d = Math.hypot(x - s.x, y - s.y); return d < a.d ? { d, name: o.name } : a; }, { d: 1e9, name: '' }); c.strokeText(q.name, s.x, s.y + s.r + 14 * D); c.fillText(q.name, s.x, s.y + s.r + 14 * D); }
  for (const r of g.net.remotes.values()) { const [x, y] = P(r.out.x, r.out.z); c.strokeText(r.name, x, y - 14 * D); c.fillText(r.name, x, y - 14 * D); } const p = g.player, [x, y] = P(p.interior ? g.returnTo.x : p.x, p.interior ? g.returnTo.z : p.z); arrow(c, x, y, Math.PI - p.heading, 9.5 * D); c.restore();
}
/** Moving the map with a finger or the mouse, zooming with two fingers or the wheel. A tap sets the marker. */
export function steer(cv: HTMLCanvasElement, v: MapView, tap: (x: number, z: number) => void, draw: () => void) {
  const on = new Map<number, { x: number; y: number }>(); let moved = 0, wait = 0; const soon = () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; draw(); }); };
  cv.onpointerdown = (e) => { if (!on.size) moved = 0; else moved = 99; on.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { cv.setPointerCapture(e.pointerId); } catch { /* a click made by a script has no pointer */ } };
  cv.onpointermove = (e) => { const a = on.get(e.pointerId); if (!a) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; if (on.size === 1) { moved += Math.hypot(dx, dy); if (moved > 7) { v.pan(dx, dy); soon(); } } else { const o = [...on].find(([id]) => id !== e.pointerId)![1], was = Math.hypot(a.x - o.x, a.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y); v.pan(dx / 2, dy / 2); if (was > 10 && now > 10) v.zoom(now / was, (e.clientX + o.x) / 2, (e.clientY + o.y) / 2); soon(); } a.x = e.clientX; a.y = e.clientY; };
  cv.onpointerup = cv.onpointercancel = (e) => { const had = on.delete(e.pointerId); if (had && !on.size && moved <= 7 && e.type === 'pointerup') { const q = v.from(e.clientX, e.clientY); tap(q.x, q.z); } };
  cv.onwheel = (e) => { e.preventDefault(); v.zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.3, Math.abs(e.deltaY) * 0.002 + 0.05)), e.clientX, e.clientY); soon(); };
}
