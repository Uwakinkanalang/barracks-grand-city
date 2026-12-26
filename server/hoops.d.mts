export interface Spot { x: number; y: number; z: number }
export interface Hoop { x: number; z: number; /** Which end of the court: 1 or -1. */ s: number }
export interface Flying extends Spot { vx: number; vy: number; vz: number; rest: boolean; /** How hard it last hit something. */ hard: number }
export type Hit = '' | 'in' | 'rim' | 'board' | 'fence' | 'floor';
/** Number, holder, where it was thrown from, how, milliseconds ago, by whom, and a count that goes up with every change. */
export type BallTold = [number, string, number[], number[], number, string, number];
export type CourtEvent = { k: 'in'; by: string; pts: number; sum: number } | { k: 'win'; by: string; sum: number } | { k: 'steal'; by: string; of: string } | { k: 'miss'; by: string };
export interface News { b: BallTold[]; s: [string, number][]; e: CourtEvent[] }
export const COURT: { x: number; z: number; half: number; side: number }, FENCE: { x: number; z: number; h: number }, GATE: number, BALL: number, ARC: number, CORNER: number, WIN: number;
export const RIM: { h: number; r: number; off: number; tube: number }, BOARD: { off: number; w: number; low: number; high: number; t: number }, HOOPS: Hoop[], SPOTS: [number, number][];
export function free(p: Spot, v: Spot): Flying;
export function step(b: Flying): Hit;
export function aim(p: Spot, hoop: Hoop, miss?: { long?: number; side?: number }): Spot;
export function worth(x: number, z: number, hoop: Hoop): 2 | 3;
export function createCourt(o: { now?: () => number; rnd?: () => number; where: (id: string) => Spot | null }): { ask(id: string, m: unknown): boolean; tick(): void; view(): { b: BallTold[]; s: [string, number][] }; news(): News | null };
