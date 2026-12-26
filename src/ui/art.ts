/** Drawings for the arcade machines, made of a few shapes each so that they look the same on every phone and computer. */
type Shape = [path: string, fill: string, stroke?: string, width?: number];
interface Art { w: number; h: number; shapes: Shape[] }
const box = (shapes: Shape[]): Art => ({ w: 48, h: 48, shapes });
const rooster = (body: string, wing: string, tail: string[]): Art => ({ w: 100, h: 92, shapes: [
  ['M36 56C16 54 5 40 8 20c8 11 18 15 31 26z', tail[0]], ['M36 52C20 42 14 26 22 8c5 14 12 22 21 34z', tail[1]], ['M39 50C30 36 30 20 39 9c1 14 6 22 11 33z', tail[2]],
  ['M46 74l-3 13m-6 1l6-1 6 2M59 73l3 13m-6 2l6-2 6 1', 'none', '#e8a92c', 3.2], ['M28 50c8-9 22-10 32-6 8-6 8-16 14-22 6-5 15-2 16 6 1 11-6 18-9 29-4 14-16 21-31 20C36 76 24 64 28 50z', body], ['M61 43c6-5 8-13 11-18 3 8 10 10 16 9-1 9-6 15-8 23-6 1-14-4-19-14z', tail[2]],
  ['M36 53c8-8 21-6 27 3-6 10-20 12-27-3z', wing], ['M41 57c6 3 12 3 17 0M43 62c5 2 9 2 13-1', 'none', 'rgba(0,0,0,.28)', 1.6], ['M73 22c-4-6 0-11 5-8 1-6 8-6 9 0 5-2 7 4 3 9z', '#e2332f'], ['M90 27l9 4-9 4z', '#f2b632'], ['M85 35c5 1 6 7 2 11-4-2-6-7-2-11z', '#e2332f'], ['M83.500 24a2.600 2.600 0 1 0 .01 0z', '#fff'], ['M84.200 25.200a1.400 1.400 0 1 0 .01 0z', '#14130f'],
] });
export const ART = {
  eggplant: box([['M31 13c9 5 12 17 4 26-8 8-23 7-27-2-3-9 3-14 10-18 5-2 7-6 13-6z', '#7b3fb0'], ['M14 28c3-4 8-6 12-9-1 6-8 8-10 15-2-1-3-3-2-6z', '#a772d6'], ['M25 12c2-5 9-7 14-3 4 2 5 6 4 10-4 0-6-3-9-2-3 2-6 1-9-5z', '#4f9a4a'], ['M36 9c0-3 2-5 5-6', 'none', '#3a7a3a', 3.4]]),
  heart: box([['M24 43C10 33 4 25 4 16a10 10 0 0 1 20-3 10 10 0 0 1 20 3c0 9-6 17-20 27z', '#ea3a55'], ['M10 16c0-4 2-6 5-7', 'none', '#ffa0b0', 3]]),
  cherry: box([['M15 28C16 18 24 10 37 6M33 30C34 20 36 12 37 6', 'none', '#5a9a44', 2.8], ['M37 6c-8-4-14-2-17 3 7 3 13 2 17-3z', '#5fae4a'], ['M14 25a9 9 0 1 0 .01 0z', '#d8253f'], ['M33 28a9 9 0 1 0 .01 0z', '#e8344c'], ['M9 32c0-2 1-3 3-4M28 35c0-2 1-3 3-4', 'none', '#ff9aa8', 2.2]]),
  cash: box([['M3 13h42v23H3z', '#3f9a5c'], ['M6.500 16.500h35v16h-35z', '#8fd6a0'], ['M24 17a7.500 7.500 0 1 0 .01 0z', '#3f9a5c'], ['M27 21.500c-1.500-1.500-6-1.300-6 1 0 2.600 6 1.400 6 4.200 0 2.300-4.500 2.500-6 .8M24 19.200v10.600', 'none', '#eafff0', 1.7], ['M10 24.500h3M35 24.500h3', 'none', '#3f9a5c', 2.4]]),
  helmet: box([['M12 33c1 7 6 10 12 10s11-3 12-10', 'none', '#3b3323', 2.6], ['M6 30C5 16 13 7 24 7s19 9 18 23z', '#74843e'], ['M10 27c0-9 5-15 12-16', 'none', '#a3b266', 3], ['M3 29.500h42c0 4-3 6-7 6H10c-4 0-7-2-7-6z', '#566330'], ['M24 14l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z', '#ffd873']]),
  star: box([['M24 5l5.800 12 13.200 1.800-9.600 9.200 2.400 13.200L24 34.800 12.200 41.200 14.600 28 5 18.800 18.200 17z', '#8a5a12']]),
  soldier: box([['M7 29C6 15 13 6 24 6s18 9 17 23z', '#8a5a12'], ['M4 29h40c0 4-3 6-6 6H10c-3 0-6-2-6-6z', '#8a5a12'], ['M14 38c2 4 6 5 10 5s8-1 10-5', 'none', '#8a5a12', 3]]),
  mine: box([['M30 13c1-5 5-8 10-6', 'none', '#b9a98a', 3], ['M22 13a15 15 0 1 0 .01 0z', '#24242c'], ['M25 9h9v8h-9z', '#3c3c48'], ['M13 24c1-4 4-6 8-6', 'none', '#74748a', 3], ['M40 2l1.600 3.600L45 7l-3.400 1.500L40 12l-1.600-3.500L35 7l3.400-1.400z', '#ffb020']]),
  gem: box([['M13 9h22l9 11-20 22L4 20z', '#2fc6b4'], ['M13 9l5 11H4zM35 9l9 11H30z', '#7ff0e0'], ['M18 20h12l-6 22z', '#1f9d90'], ['M13 9h22l-5 11H18z', '#c4fff5']]),
  Meron: rooster('#d1492c', '#8f2716', ['#1d4a3a', '#2a6a52', '#e88a2a']), Wala: rooster('#ece5d6', '#b9c4d6', ['#22406e', '#3a68ad', '#8fb4ea']),
} satisfies Record<string, Art>;
export type ArtId = keyof typeof ART;
/** What the Barracks bot calls the symbols on the reels. */
export const REEL: Record<string, ArtId> = { '🍆': 'eggplant', '❤️': 'heart', '🍒': 'cherry', '💵': 'cash', '🪖': 'helmet' };

export const artSvg = (id: ArtId) => { const a: Art = ART[id]; return `<svg viewBox="0 0 ${a.w} ${a.h}" aria-hidden="true">${a.shapes.map(([d, f, s, w]) => `<path d="${d}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`).join('')}</svg>`; };
/** The same drawing on a canvas, `size` wide, with its middle at x and y. */
export function drawArt(c: CanvasRenderingContext2D, id: ArtId, x: number, y: number, size: number, flip = false) { const a: Art = ART[id], k = size / a.w; c.save(); c.translate(x, y); c.scale(flip ? -k : k, k); c.translate(-a.w / 2, -a.h / 2); c.lineCap = c.lineJoin = 'round'; for (const [d, f, s, w] of a.shapes) { const p = new Path2D(d); if (f !== 'none') { c.fillStyle = f; c.fill(p); } if (s) { c.strokeStyle = s; c.lineWidth = w!; c.stroke(p); } } c.restore(); }

/** The order of the numbers on a wheel with one zero. */
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const POCKET = { red: '#b8283a', black: '#1c1b20', green: '#1f8a54' };
/** A roulette wheel seen from above, `r` big, turned by `turn`. The ball lies at `ball`, measured on the turning wheel, `out` pockets away from its place. */
export function drawWheel(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, color: (n: number) => keyof typeof POCKET, ball: number | null = null, out = 0) {
  const step = (Math.PI * 2) / WHEEL.length, ring = (q: number, f: string) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r * q, 0, 7); c.fill(); }; c.save(); c.translate(x, y); ring(1, '#5a3418'); ring(0.955, '#8a5a2c'); ring(0.9, '#2a1a10'); c.rotate(turn);
  WHEEL.forEach((n, i) => { const a = i * step - Math.PI / 2; c.fillStyle = POCKET[color(n)]; c.beginPath(); c.arc(0, 0, r * 0.86, a - step / 2, a + step / 2); c.arc(0, 0, r * 0.5, a + step / 2, a - step / 2, true); c.fill(); c.strokeStyle = 'rgba(232,200,140,.55)'; c.lineWidth = r * 0.008; c.stroke(); if (r > 60) { c.save(); c.rotate(i * step); c.translate(0, -r * 0.765); c.fillStyle = '#f1ead9'; c.font = `700 ${r * 0.095}px "Barlow Condensed",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 0, 0); c.restore(); } });
  ring(0.5, '#6a4020'); ring(0.44, '#8a5a2c'); c.fillStyle = '#d8b060'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.fillRect(-r * 0.025, -r * 0.34, r * 0.05, r * 0.34); c.beginPath(); c.arc(0, -r * 0.34, r * 0.05, 0, 7); c.fill(); } ring(0.12, '#f0d088');
  if (ball !== null) { const q = r * (0.585 + 0.335 * Math.min(1, out)), a = ball - Math.PI / 2; c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(Math.cos(a) * q + r * 0.012, Math.sin(a) * q + r * 0.02, r * 0.046, 0, 7); c.fill(); c.fillStyle = '#fffdf4'; c.beginPath(); c.arc(Math.cos(a) * q, Math.sin(a) * q, r * 0.042, 0, 7); c.fill(); } c.restore();
}
