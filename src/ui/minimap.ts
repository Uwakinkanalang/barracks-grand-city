import { drawMark, type Sign } from './marks';
import { PARKS, coastShift, plot, shores, type Pt } from '../world/land';
import { LINES, trackAt } from '../world/metro';
import { BEDS, GRID, PLAZA, STAGE } from '../world/plaza';
import { BLOCK_HALF, ISLAND, blockX, blockZ, NX, NZ, type CityData } from '../world/citymap';

/** Something shown on a map: a symbol on a badge `size` pixels in radius. With `edge` it stays visible at the rim of the minimap. */
export interface Blip extends Sign { x: number; z: number; size: number; edge?: boolean; /** One of many alike, so the big map shows it only up close, and the small one not while it is `away`. */ quiet?: boolean; away?: boolean }
const S = 1.1, X0 = -1230, Z0 = -1190, W = 2460, H = 1980;
const TINT: Record<string, string> = { H: '#4f6b4c', A: '#54684f', D: '#5b6470', C: '#6a5d63', I: '#66645b', P: '#3f7a48', B: '#77705c', PD: '#4a6288', HO: '#7a5a5a', DL: '#5a6a74', GS: '#666a5e', PK: '#565a5e', GR: '#6e5c50', HQ: '#7d6a34', PL: '#74705f', SP: '#5a6a78' };

/** Buildings that help to find the way have their own colour on the map. */
const PLAN: Record<string, string> = { church: '#b98f5a', belfry: '#b98f5a', school: '#a8624a', court: '#4f7d8a', mall: '#8a6f9c', podium: '#5b6876', shop: 'rgba(96,72,40,.55)' };

/** The colour of each railway on the map. */
export const RAIL = { mrt: '#4aa3e0', lrt: '#f0b43c', lrt2: '#a184e6' } as const;
/** City plan drawn once, then rotated and scaled for both the minimap and the full map. */
export class MapArt {
  readonly img: HTMLCanvasElement;
  constructor(city: CityData) {
    const c = (this.img = document.createElement('canvas')); c.width = W * S; c.height = H * S; const g = c.getContext('2d')!; g.scale(S, S); g.translate(-X0, -Z0); g.fillStyle = '#24475a'; g.fillRect(X0, Z0, W, H); const area = (l: Pt[], c: string) => { g.fillStyle = c; g.beginPath(); l.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill(); }, sand: Pt[] = []; for (let x = X0; x <= X0 + W; x += 20) sand.push([x, 374 + coastShift(x)]); area([...sand, [X0 + W, 200], [X0, 200]], '#b7a57c'); for (const l of shores()) area(l, '#5a6152'); for (const [x, z] of PARKS) { const p = plot(x, z, 8, 3); area([...p[0], ...p.slice(1).map((r) => r[3]), ...[...p[3]].reverse(), ...[...p.slice(0, 3)].reverse().map((r) => r[0])], '#3f7a48'); } g.fillStyle = '#8f7a5a'; g.fillRect(-448, 323, 896, 22); g.fillStyle = '#b7a57c'; g.beginPath(); g.ellipse(ISLAND.x, ISLAND.z, ISLAND.rx * 1.03, ISLAND.rz * 1.03, 0, 0, 7); g.fill(); g.fillStyle = '#4d6a4a'; g.beginPath(); g.ellipse(ISLAND.x, ISLAND.z, ISLAND.rx * 0.82, ISLAND.rz * 0.82, 0, 0, 7); g.fill();
    g.lineCap = 'round'; for (const pass of [0, 1]) for (const e of city.edges) { g.strokeStyle = pass ? (e.kind === 'freeway' ? '#d9a24a' : '#c3bda9') : '#23272a'; g.lineWidth = e.half * 2 * (pass ? 0.66 : 1); g.beginPath(); g.moveTo(e.x1, e.z1); g.lineTo(e.x2, e.z2); g.stroke(); }
    for (let r = 0; r < NZ; r++) for (let q = 0; q < NX; q++) { g.fillStyle = TINT[city.types[r * NX + q]]; g.fillRect(blockX(q) - BLOCK_HALF, blockZ(r) - BLOCK_HALF, BLOCK_HALF * 2, BLOCK_HALF * 2); } for (const b of city.buildings) if (b.y < 2) { g.fillStyle = 'rgba(24,26,28,.42)'; g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); }
    for (const h of city.houses) if (h.y < 1) { const c = Math.cos(h.rot), s = Math.sin(h.rot); g.save(); g.transform(c, -s, s, c, h.x, h.z); g.fillStyle = PLAN[h.kind] ?? 'rgba(26,28,28,.34)'; g.fillRect(-h.w / 2, -h.d / 2, h.w, h.d); g.restore(); }
    // The event plaza: paving, a hundred tiles and the stage.
    g.fillStyle = '#a7a79f'; g.fillRect(PLAZA.x - PLAZA.w / 2, PLAZA.z - PLAZA.d / 2, PLAZA.w, PLAZA.d); g.fillStyle = '#3f7a48'; for (const b of BEDS) g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); g.fillStyle = '#c9c8c0'; g.fillRect(GRID.x - GRID.size * 5, GRID.z - GRID.size * 5, GRID.size * 10, GRID.size * 10); g.strokeStyle = 'rgba(40,43,49,.75)'; g.lineWidth = 0.7; g.beginPath(); for (let k = -5; k <= 5; k++) { const o = k * GRID.size, h = GRID.size * 5; g.moveTo(GRID.x + o, GRID.z - h); g.lineTo(GRID.x + o, GRID.z + h); g.moveTo(GRID.x - h, GRID.z + o); g.lineTo(GRID.x + h, GRID.z + o); } g.stroke(); g.fillStyle = '#8f2a24'; g.fillRect(STAGE.x - STAGE.w / 2, STAGE.z - STAGE.d / 2, STAGE.w, STAGE.d);
    // The railways, with a dot for every station.
    g.lineJoin = 'round'; for (const l of LINES) { for (const [w, c] of [[9, 'rgba(18,20,22,.85)'], [5.4, RAIL[l.id]]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); l.pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke(); } for (const s of l.stations) { const p = trackAt(l, s.s); g.fillStyle = '#f5f1e6'; g.strokeStyle = 'rgba(18,20,22,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.z, 5.5, 0, 7); g.fill(); g.stroke(); } }
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, cx: number, cz: number, yaw: number, k: number, ox = w / 2, oy = h / 2) { const c = Math.cos(yaw), s = Math.sin(yaw); g.save(); g.fillStyle = '#24475a'; g.fillRect(0, 0, w, h); g.translate(ox, oy); g.transform(-c * k, -s * k, s * k, -c * k, 0, 0); g.translate(-cx, -cz); g.drawImage(this.img, X0, Z0, W, H); g.restore(); }
  static project(x: number, z: number, cx: number, cz: number, yaw: number, k: number) { const dx = x - cx, dz = z - cz, c = Math.cos(yaw), s = Math.sin(yaw); return [(-c * dx + s * dz) * k, (-s * dx - c * dz) * k]; }
}
export const blip = (g: CanvasRenderingContext2D, x: number, y: number, b: Blip, scale = 1) => drawMark(g, x, y, b, b.size * scale);
/** The player: an arrow that points the way they face. */
export function arrow(g: CanvasRenderingContext2D, x: number, y: number, h: number, r: number) { g.save(); g.translate(x, y); g.rotate(h); g.beginPath(); g.moveTo(0, -r * 1.7); g.lineTo(r * 1.15, r * 1.15); g.lineTo(0, r * 0.5); g.lineTo(-r * 1.15, r * 1.15); g.closePath(); g.lineJoin = 'round'; g.lineWidth = r * 0.5; g.strokeStyle = 'rgba(15,14,11,.9)'; g.stroke(); g.fillStyle = '#fff'; g.fill(); g.restore(); }
