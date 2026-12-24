import { BLOCK_HALF, BOUNDS, ISLAND, blockX, blockZ, NX, NZ, type CityData } from '../world/citymap';

export interface Blip { x: number; z: number; color: string; shape: 'dot' | 'diamond' | 'star' | 'square' | 'tri' | 'home'; size?: number; edge?: boolean; h?: number }
const S = 1.5, X0 = -500, Z0 = -470, W = 1000, H = 1260;
const TINT: Record<string, string> = { H: '#4f6b4c', A: '#54684f', D: '#5b6470', C: '#6a5d63', I: '#66645b', P: '#3f7a48', B: '#77705c', PD: '#4a6288', HO: '#7a5a5a', DL: '#5a6a74', GS: '#666a5e', PK: '#565a5e', GR: '#6e5c50', HQ: '#7d6a34', PL: '#74705f', SP: '#5a6a78' };

/** City plan drawn once, then rotated and scaled for both the minimap and the full map. */
export class MapArt {
  readonly img: HTMLCanvasElement;
  constructor(city: CityData) {
    const c = (this.img = document.createElement('canvas')); c.width = W * S; c.height = H * S; const g = c.getContext('2d')!; g.scale(S, S); g.translate(-X0, -Z0); g.fillStyle = '#24475a'; g.fillRect(X0, Z0, W, H); g.fillStyle = '#3f5240'; g.fillRect(X0, Z0, W, 345 - Z0); g.fillStyle = '#b7a57c'; g.fillRect(X0, 345, W, 29); g.fillStyle = '#8f7a5a'; g.fillRect(BOUNDS.minX, 323, BOUNDS.maxX - BOUNDS.minX, 22); g.fillStyle = '#b7a57c'; g.beginPath(); g.ellipse(ISLAND.x, ISLAND.z, ISLAND.rx * 1.03, ISLAND.rz * 1.03, 0, 0, 7); g.fill(); g.fillStyle = '#4d6a4a'; g.beginPath(); g.ellipse(ISLAND.x, ISLAND.z, ISLAND.rx * 0.82, ISLAND.rz * 0.82, 0, 0, 7); g.fill();
    g.lineCap = 'round'; for (const pass of [0, 1]) for (const e of city.edges) { g.strokeStyle = pass ? (e.kind === 'freeway' ? '#d9a24a' : '#c3bda9') : '#23272a'; g.lineWidth = e.half * 2 * (pass ? 0.66 : 1); g.beginPath(); g.moveTo(e.x1, e.z1); g.lineTo(e.x2, e.z2); g.stroke(); }
    for (let r = 0; r < NZ; r++) for (let q = 0; q < NX; q++) { g.fillStyle = TINT[city.types[r * NX + q]]; g.fillRect(blockX(q) - BLOCK_HALF, blockZ(r) - BLOCK_HALF, BLOCK_HALF * 2, BLOCK_HALF * 2); } for (const b of city.buildings) if (b.y < 2) { g.fillStyle = 'rgba(24,26,28,.42)'; g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); }
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, cx: number, cz: number, yaw: number, k: number, ox = w / 2, oy = h / 2) { const c = Math.cos(yaw), s = Math.sin(yaw); g.save(); g.fillStyle = '#24475a'; g.fillRect(0, 0, w, h); g.translate(ox, oy); g.transform(-c * k, -s * k, s * k, -c * k, 0, 0); g.translate(-cx, -cz); g.drawImage(this.img, X0, Z0, W, H); g.restore(); }
  static project(x: number, z: number, cx: number, cz: number, yaw: number, k: number) { const dx = x - cx, dz = z - cz, c = Math.cos(yaw), s = Math.sin(yaw); return [(-c * dx + s * dz) * k, (-s * dx - c * dz) * k]; }
}
export function blip(g: CanvasRenderingContext2D, x: number, y: number, b: Blip, scale = 1) {
  const r = (b.size || 5) * scale; g.fillStyle = b.color; g.strokeStyle = 'rgba(15,14,11,.85)'; g.lineWidth = 1.6 * scale; g.save(); g.translate(x, y); g.beginPath();
  if (b.shape === 'dot') g.arc(0, 0, r, 0, 7); else if (b.shape === 'square') g.rect(-r, -r, r * 2, r * 2); else if (b.shape === 'diamond') { g.moveTo(0, -r * 1.35); g.lineTo(r * 1.35, 0); g.lineTo(0, r * 1.35); g.lineTo(-r * 1.35, 0); } else if (b.shape === 'home') { g.moveTo(0, -r * 1.35); g.lineTo(r * 1.35, -r * 0.1); g.lineTo(r * 0.9, -r * 0.1); g.lineTo(r * 0.9, r); g.lineTo(-r * 0.9, r); g.lineTo(-r * 0.9, -r * 0.1); g.lineTo(-r * 1.35, -r * 0.1); } else if (b.shape === 'tri') { g.rotate(b.h || 0); g.moveTo(0, -r * 1.7); g.lineTo(r * 1.15, r * 1.15); g.lineTo(0, r * 0.5); g.lineTo(-r * 1.15, r * 1.15); } else for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, q = i % 2 ? r * 0.6 : r * 1.4; g.lineTo(Math.sin(a) * q, -Math.cos(a) * q); } g.closePath(); g.stroke(); g.fill(); g.restore();
}
