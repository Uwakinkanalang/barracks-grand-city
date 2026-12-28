import type { Quality } from '../core/store';

export interface Preset { pr: number; min: number; shadow: number; radius: number; msaa: number; bloom: boolean; cars: number; peds: number; props: number; far: number; /** How far away the paint and wear on the roads are drawn. */ paint: number; /** How close people keep their finest shapes: 1 is all the way. */ fine: number; /** How many people can look like a 3D model that somebody brought in, all at once. */ figures: number }
export const PRESETS: Record<Quality, Preset> = {
  lite: { pr: 0.6, min: 0.4, shadow: 0, radius: 50, msaa: 0, bloom: false, cars: 9, peds: 8, props: 0.4, far: 520, paint: 150, fine: 0.4, figures: 2 },
  low: { pr: 0.7, min: 0.5, shadow: 0, radius: 50, msaa: 0, bloom: false, cars: 16, peds: 14, props: 0.55, far: 700, paint: 240, fine: 0.5, figures: 4 }, medium: { pr: 1, min: 0.6, shadow: 1024, radius: 62, msaa: 2, bloom: true, cars: 30, peds: 30, props: 0.8, far: 1100, paint: 500, fine: 1, figures: 8 },
  high: { pr: 1.25, min: 0.75, shadow: 2048, radius: 85, msaa: 4, bloom: true, cars: 38, peds: 40, props: 1, far: 1500, paint: 900, fine: 1, figures: 14 }, ultra: { pr: 2, min: 1, shadow: 4096, radius: 120, msaa: 4, bloom: true, cars: 46, peds: 54, props: 1.3, far: 2000, paint: 2000, fine: 1, figures: 24 },
};
/** How many dots are drawn for each unit of the screen. A phone counts its small screen in few, large units, so it gets more dots for each; that is still fewer in all than on a monitor. */
export function sharpness(p: Preset, dpr: number, w: number, h: number) { const top = Math.min(w, h) < 500 ? p.pr * 1.4 : p.pr; return top < 1 ? top : Math.min(dpr || 1, top); }
