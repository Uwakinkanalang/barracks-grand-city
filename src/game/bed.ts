import { clamp01, lerp } from '../core/math';
import type { Pin } from './player';

/** A bed with its headboard to the north: the middle of the pillow, how wide the mattress is, how high, and the side people get in from. `both` when there is floor on the other side too. */
export interface Bed { x: number; z: number; w: number; top: number; side: 1 | -1; both?: boolean; /** Turned by this much about the middle of the pillow. Everything else about it is told as if it were not. */ rot?: number }
/** From a place told as if the bed's head were in the north to where that is in the room. */
const turned = <T extends { x: number; z: number }>(b: Bed, q: T): T => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), u = q.x - b.x, v = q.z - b.z; return b.rot ? { ...q, x: b.x + u * c + v * s, z: b.z - u * s + v * c } : q; };
/** A step of `d` metres towards the head of the bed. */
export const headward = (b: Bed | null | undefined, d: number) => ({ x: -Math.sin(b?.rot || 0) * d, z: -Math.cos(b?.rot || 0) * d });
export const SIT = 1.15; const SWING = 1.35, REST = 1.4, HIPS = 0.7, ease = (t: number) => { const u = clamp01(t); return u * u * (3 - 2 * u); };
/** Seconds until someone lies flat, counted from sitting down on the edge. Getting up is the same road back. */
export const ASLEEP = SIT + SWING + REST;
/** How far from the middle two people lie who hold each other. */
export const SNUG = 0.19;
/** How much lower in the bed someone lies who rests their head on the other one's shoulder. Lying on one side also puts their hips a little higher. */
export const NESTLE = 0.16;
/** The same for a kiss, face to face. */
export const KISS = 0.172;
/** On their side they lie this much higher than on their back. */
export const RAISED = 0.06;
/** How much lower in the bed someone lies so that everyone's lips end up at the same height, whatever their own. */
export const level = (scale: number) => (scale - 1) * 0.62;
/** Where across the bed someone lies. Half 0 is the side people get in from. With nobody else there, a narrow bed is theirs altogether. */
export const lane = (b: Bed, half: 0 | 1, two: boolean, snug: boolean | 'kiss') => b.x + b.side * (half ? -1 : 1) * (two && snug ? (snug === 'kiss' ? KISS : SNUG) : two || b.w > 1.3 ? b.w * 0.25 : 0);
/** Where and how someone is `t` seconds after sitting down on the edge: sit, swing the legs in, lie back. */
export function abed(b: Bed, t: number, mid = lane(b, 0, false, false), low = 0, up = low * 0.4): Pin {
  const u = ease((t - SIT) / SWING), flat = ease((t - SIT - SWING) / REST), edge = b.x + b.side * (b.w / 2 - 0.13);
  return { ...turned(b, { x: lerp(edge, mid, u), z: b.z + HIPS + low }), h: (b.rot || 0) + (b.side * Math.PI * (1 - u)) / 2, y: b.top + lerp(0.13, 0.12, flat) + up, stance: t < SIT + 0.12 ? 'lounge' : t < SIT + SWING ? 'abed' : 'asleep' };
}
/** Whether a moment lies between two points in time, whichever way it runs. */
export const crossed = (a: number, b: number, at: number) => (a < at) !== (b < at);
/** The floor next to the bed. */
export const beside = (b: Bed) => turned(b, { x: b.x + b.side * (b.w / 2 + 0.46), z: b.z + HIPS });
