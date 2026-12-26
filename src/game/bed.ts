import { clamp01, lerp } from '../core/math';
import type { Pin } from './player';

/** A bed with its headboard to the north: the middle of the pillow, how wide the mattress is, how high, and the side people get in from. */
export interface Bed { x: number; z: number; w: number; top: number; side: 1 | -1 }
const SIT = 1.15, SWING = 1.35, REST = 1.4, HIPS = 0.7, ease = (t: number) => { const u = clamp01(t); return u * u * (3 - 2 * u); };
/** Seconds until someone lies flat, counted from sitting down on the edge. Getting up is the same road back. */
export const ASLEEP = SIT + SWING + REST;
/** Where and how someone is `t` seconds after sitting down on the edge: sit, swing the legs in, lie back. */
export function abed(b: Bed, t: number): Pin {
  const u = ease((t - SIT) / SWING), flat = ease((t - SIT - SWING) / REST), edge = b.x + b.side * (b.w / 2 - 0.13), mid = b.w > 1.3 ? b.x + b.side * b.w * 0.25 : b.x;
  return { x: lerp(edge, mid, u), z: b.z + HIPS, h: (b.side * Math.PI * (1 - u)) / 2, y: b.top + lerp(0.13, 0.12, flat), stance: t < SIT + 0.12 ? 'lounge' : t < SIT + SWING ? 'abed' : 'asleep' };
}
/** Whether a moment lies between two points in time, whichever way it runs. */
export const crossed = (a: number, b: number, at: number) => (a < at) !== (b < at);
/** The floor next to the bed. */
export const beside = (b: Bed) => ({ x: b.x + b.side * (b.w / 2 + 0.46), z: b.z + HIPS });
