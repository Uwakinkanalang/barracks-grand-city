import { wrapAngle } from '../core/math';
import type { Prop } from '../world/citymap';
import type { Room } from '../world/interiors';
import { G_CAR, G_FENCE, G_LEDGE, G_STATIC, type Physics } from './physics';

/** One place to sit: where the hips go, which way it faces, and how high its surface is above `base`. */
export interface Seat { x: number; z: number; h: number; base: number; top: number; /** Lie back with the legs up, as on a beach lounger. */ lie?: boolean; /** A barber's chair. */ cut?: boolean; /** The piece of street furniture it belongs to. */ prop?: { kind: Prop['type']; i: number } }
/** Hips sit this far above the surface. */
export const CUSHION = 0.1;

/** Everything on the streets, in the parks and on the beach that can be sat on. */
export function streetSeats(props: Prop[]): Seat[] {
  const out: Seat[] = [], seen = new Map<string, number>(); for (const p of props) {
    const i = seen.get(p.type) || 0; seen.set(p.type, i + 1); const c = Math.cos(p.rot), s = Math.sin(p.rot), add = (u: number, v: number, turn: number, top: number, lie = false) => out.push({ x: p.x + u * c + v * s, z: p.z - u * s + v * c, h: p.rot + turn, base: p.y, top, lie, prop: { kind: p.type, i } });
    if (p.type === 'bench') for (const u of [-0.32, 0.32]) add(u, -0.02, 0, 0.46); else if (p.type === 'table') for (const k of [-1, 1]) add(k * 0.83, 0, -k * (Math.PI / 2), 0.47); else if (p.type === 'monobloc') add(0, 0, 0, 0.445); else if (p.type === 'lounger') add(0, -0.22, 0, 0.41, true);
  } return out;
}

export interface Around { /** Everyone who may already be sitting somewhere. */ people: (but?: unknown) => Iterable<{ x: number; z: number }>; broken: (kind: Prop['type'], i: number) => boolean; ground: (x: number, z: number, y: number) => number; /** Inside a building. */ blocked: (x: number, z: number) => boolean }
const CELL = 8, key = (x: number, z: number) => Math.floor(x / CELL) * 8192 + Math.floor(z / CELL);
/** Finds places to sit, and room to get up again. */
export class Seats {
  private grid = new Map<number, Seat[]>();
  constructor(props: Prop[], private phys: Physics, private o: Around) { for (const s of streetSeats(props)) { const k = key(s.x, s.z), a = this.grid.get(k); if (a) a.push(s); else this.grid.set(k, [s]); } }
  /** `but` is whoever is asking, who does not count as being in their own way. */
  free(s: Seat, but?: unknown) { if (s.prop && this.o.broken(s.prop.kind, s.prop.i)) return false; for (const p of this.o.people(but)) if (Math.hypot(p.x - s.x, p.z - s.z) < 0.42) return false; return true; }
  /** The closest free seat within `r` metres, in this room or on the street. */
  near(x: number, z: number, y: number, room?: Room | null, r = 1.25): { seat: Seat; d: number } | null {
    let best: Seat | null = null, bd = r; const look = (l: Seat[]) => { for (const s of l) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd && Math.abs(s.base - y) < 0.8 && this.free(s)) { bd = d; best = s; } } };
    if (room !== undefined) look(room?.seats || []); else for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) look(this.grid.get(key(x + i * CELL, z + j * CELL)) || []); return best ? { seat: best, d: bd } : null;
  }
  private open(x: number, z: number, y: number, r = 0.32) { if (this.o.blocked(x, z)) return false; for (const h of [0.5, 1]) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; if (this.phys.cast(x, y + h, z, Math.sin(a), 0, Math.cos(a), r, G_STATIC | G_CAR | G_FENCE | G_LEDGE) >= 0) return false; } return true; }
  /** Where to stand to bend over to someone who sits: `d` metres from their hips or a little more, clear of their legs, with room to walk up to it, and as close as possible to where the other one is now. */
  beside(s: { x: number; z: number; h: number }, y: number, d: number, from: { x: number; z: number }): { x: number; z: number; h: number } | null {
    const side = wrapAngle(Math.atan2(from.x - s.x, from.z - s.z) - s.h); let best: { x: number; z: number; h: number } | null = null, bd = 9; for (const more of [0, 0.1, 0.2, 0.3]) for (const a of [0, 0.4, 0.65, 0.9, 1.15, 1.4, 1.65]) for (const k of a ? [1, -1] : [1]) { const l = d + more, u = Math.sin(a * k) * l, v = Math.cos(a * k) * l, legs = Math.max(0, Math.abs(u) - 0.2, v - 0.56); if (legs < 0.17) continue; const x = s.x + Math.sin(s.h + a * k) * l, z = s.z + Math.cos(s.h + a * k) * l, off = Math.abs(wrapAngle(a * k - side)) * 0.5 + more * 2; if (off < bd && this.open(x, z, y, 0.13) && [0.1, 0.2, 0.3].some((o) => this.open(x + Math.sin(s.h + a * k) * o, z + Math.cos(s.h + a * k) * o, y, 0.28))) { bd = off; best = { x, z, h: wrapAngle(s.h + a * k + Math.PI) }; } } return best;
  }
  /** The nearest spot with room to stand, for someone left in the middle of the furniture. Nothing if they are fine where they are. */
  aside(x: number, z: number, y: number): { x: number; z: number } | null { if (this.open(x, z, y)) return null; for (let d = 0.15; d < 2.4; d += 0.15) for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, q = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }; if (this.open(q.x, q.z, y)) return q; } return null; }
  /** Somewhere to stand when getting up: in front if there is space, otherwise to the side. */
  exit(s: Seat): { x: number; z: number } | null {
    for (const d of [0.62, 0.85, 1.1, 1.4, 1.65]) for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57, 2.2, -2.2, Math.PI]) { const x = s.x + Math.sin(s.h + a) * d, z = s.z + Math.cos(s.h + a) * d, y = x > 1500 ? 0 : this.o.ground(x, z, s.base + 1); if (Math.abs(y - s.base) < 0.35 && this.open(x, z, y)) return { x, z }; } return null;
  }
}
