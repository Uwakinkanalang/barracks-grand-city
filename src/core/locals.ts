import type { VehicleSpec } from '../render/vehicleSpecs';
import { pick, rand } from './math';

/** What kind of engine and horn a vehicle has. */
export type Voice = 'car' | 'moto' | 'diesel' | 'putt';
export const voiceOf = (s: VehicleSpec): Voice => (s.id === 'jeepney' ? 'diesel' : s.kind === 'trike' ? 'putt' : s.kind === 'moto' ? 'moto' : 'car');
/** Horns: which note (in half steps, 69 is A) and for how long. 0 is a rest. The tunes were made for the game. */
export const HORNS: Record<Voice, [number, number][]> = {
  car: [[67, 9]], moto: [[74, 9]], putt: [[79, 0.09], [0, 0.06], [79, 0.14], [0, 0.3]],
  diesel: [[67, 0.13], [72, 0.13], [76, 0.13], [79, 0.24], [76, 0.13], [79, 0.4], [0, 0.35]],
};
/** The pitch of a horn after it has been held for `t` seconds, in hertz, or 0 between notes. */
export function chirp(v: Voice, t: number): number { const H = HORNS[v]; let u = t % H.reduce((s, [, d]) => s + d, 0); for (const [n, d] of H) { if (u < d) return n ? 440 * 2 ** ((n - 69) / 12) : 0; u -= d; } return 0; }

export type Call = 'rooster' | 'dog' | 'bell';
/** Who can be heard at what time of day: roosters at dawn, the ice cream cart in the afternoon, dogs at night. */
const HOURS: [Call, number, number, number, number][] = [['rooster', 4.2, 7.6, 14, 42], ['bell', 9.5, 17.5, 35, 90], ['dog', 19, 28, 28, 80]];
/** Decides when something calls out somewhere around the player. */
export class Calls {
  private wait = rand(4, 10);
  update(dt: number, hour: number, inside: boolean): { kind: Call; x: number; z: number } | null {
    if (inside || (this.wait -= dt) > 0) return null; const h = hour < 4 ? hour + 24 : hour, on = HOURS.filter(([, a, b]) => h >= a && h < b); if (!on.length) { this.wait = 6; return null; }
    const [kind, , , lo, hi] = pick(on), a = rand(0, Math.PI * 2), d = rand(14, 42); this.wait = rand(lo, hi); return { kind, x: Math.sin(a) * d, z: Math.cos(a) * d };
  }
}
