/** How hard feet can push off and brake, in metres per second squared. */
const PUSH = 13, BRAKE = 19;
/** Change a walking speed the way legs can: a firm push to get going, a quick but not instant stop, and a real loss of speed in a sharp turn. */
export function glide(v: { x: number; z: number }, tx: number, tz: number, dt: number) {
  const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz), slower = Math.hypot(tx, tz) < Math.hypot(v.x, v.z) - 0.01, step = (slower ? BRAKE : PUSH) * dt * Math.min(1, 0.45 + d * 0.5);
  if (d <= step || d < 1e-4) { v.x = tx; v.z = tz; } else { v.x += (dx / d) * step; v.z += (dz / d) * step; }
}

export interface Going { crouch: boolean; aim: boolean; sprint: boolean; /** The run key is held, with or without breath left. */ push: boolean; /** A stick sets the pace itself; a key can only be up or down. */ stick: boolean; hurry: boolean }
/** Top speed on foot, in metres per second. */
export const paceOf = (o: Going) => (o.crouch ? 2.1 : o.aim ? 2.6 : o.sprint ? 7.2 : o.push || o.stick || o.hurry ? 4.6 : 2.6);
/** Nobody strolls while they are chased, in a fight, just hurt or racing the clock. */
export const hurried = (g: { wanted: { stars: number }; fight: { heat: number }; player: { sore: boolean }; objective: { timer: number } | null }) => g.wanted.stars > 0 || g.fight.heat > 0 || g.player.sore || (g.objective?.timer ?? -1) >= 0;
