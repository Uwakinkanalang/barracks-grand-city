import { clamp } from '../core/math';
import type { Rig } from '../render/characters';

/** Tell someone's legs how high the ground is beneath each foot, relative to where their body stands. */
export function footing(r: Rig, x: number, y: number, z: number, heading: number, ground: (x: number, z: number, y: number) => number) {
  r.stand(x, z, heading); const s = Math.sin(heading), c = Math.cos(heading);
  for (let i = 0; i < 2; i++) { const th = r.a[30 + i * 9], sh = th + r.a[33 + i * 9], f = 0.05 - 0.43 * Math.sin(th) - 0.41 * Math.sin(sh), l = i ? -0.1 : 0.1; r.under[i] = clamp(ground(x + s * f + c * l, z + c * f - s * l, y + 0.45) - y, -0.3, 0.45); }
}
