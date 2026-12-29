/**
 * How hard a storm of wings hits somebody, from 0 (not at all) to 1. `x`, `y` and `z` are where they are, seen from whoever beat their wings, and `d` is where that went.
 * It takes everyone in front on about the same height, and everyone it was aimed at from above or below. The page and the city both use it.
 */
export function gale(d, far, x, y, z, more = 0) {
  const flat = Math.hypot(d[0], d[2]) || 1, l = Math.hypot(x, z), m = Math.hypot(l, y), ahead = l > 0.5 ? (x * d[0] + z * d[2]) / (l * flat) : 1, at = m > 0.5 ? (x * d[0] + y * d[1] + z * d[2]) / (m * Math.hypot(...d)) : 1;
  if (m > far + more || !((Math.abs(y) <= 5 && ahead > 0.55) || at > 0.72)) return 0; return 1 - 0.45 * Math.min(1, m / far);
}
