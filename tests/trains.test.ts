import { describe, expect, it } from 'vitest';
import { CAR, LINES, PLATFORM, TRACK, carAt, doorsOf, fromCar, sideAt, toCar, tripOf } from '../src/world/metro';

describe('the trains as something to ride', () => {
  it('come often, and keep clear of each other even where they change tracks', () => {
    for (const l of LINES) { expect(l.period / l.trains, l.id).toBeLessThan(100); let least = 99; for (let t = 0; t < l.period / l.trains; t += 0.5) { const T = Array.from({ length: l.trains }, (_, k) => tripOf(l, k, t)); for (let i = 0; i < T.length; i++) for (let j = 0; j < i; j++) if (Math.abs(T[i].s - T[j].s) < 60) for (const p of [-1, 0, 1]) for (const q of [-1, 0, 1]) { const a = carAt(l, T[i], p), b = carAt(l, T[j], q); least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z)); } } expect(least, l.id).toBeGreaterThan(3.8); }
  });
  it('glide without a jump, also where they turn round', () => {
    const bad: string[] = [];
    for (const l of LINES) for (const c of [-1, 0, 1]) { let p = carAt(l, tripOf(l, 0, 0), c); for (let t = 0.05; t < l.period; t += 0.05) { const a = tripOf(l, 0, t), q = carAt(l, a, c), d = Math.hypot(q.x - p.x, q.z - p.z), turn = Math.abs(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw))); if (d > a.v * 0.05 * 1.08 + 0.06 || turn > 0.03) bad.push(`${l.id} car ${c} at ${t.toFixed(2)}: ${d.toFixed(2)} m, ${turn.toFixed(3)} rad`); p = q; } }
    expect(bad.slice(0, 6)).toEqual([]);
  });
  it('keep to one track along every platform', () => {
    for (const l of LINES) for (const q of l.stations) for (const dir of [-1, 1] as const) for (let s = -PLATFORM / 2 - 3; s <= PLATFORM / 2; s += 0.5) expect(Math.abs(sideAt(l, q.s + s * dir, dir))).toBeCloseTo(TRACK, 5);
  });
  it('say where they stand, when they leave and when they get to the next stop', () => {
    for (const l of LINES) for (let t = 0; t < l.period; t += 3.7) { const a = tripOf(l, 1, t), b = tripOf(l, 1, t + a.eta + 0.01); expect(b.at?.name, `${l.id} at ${t}`).toBe(a.next.name); if (a.at) { expect(a.v).toBe(0); expect(tripOf(l, 1, t + a.left + 0.5).at).toBeNull(); } }
  });
  it('open the doors only while they stand still, long enough to get in', () => {
    for (const l of LINES) { let open = 0, run = 0, least = 99; for (let t = 0; t < l.period; t += 0.1) { const a = tripOf(l, 0, t), d = doorsOf(a); if (d > 0) expect(a.v).toBe(0); if (d > 0.9) { run += 0.1; open++; } else if (run) { least = Math.min(least, run); run = 0; } } expect(open).toBeGreaterThan(100); expect(least).toBeGreaterThan(9); }
  });
  it('carry a place inside a car to the street and back', () => {
    const l = LINES[0]; for (const t of [10, 60, 131, 200]) for (const c of [-1, 0, 1]) { const car = carAt(l, tripOf(l, 0, t), c), w = fromCar(car, 0.6, -5.1), q = toCar(car, w.x, w.z); expect(q.x).toBeCloseTo(0.6, 5); expect(q.z).toBeCloseTo(-5.1, 5); }
    const a = tripOf(l, 0, 60), m = carAt(l, a, 0), n = carAt(l, a, 1), on = toCar(m, n.x, n.z); expect(on.z).toBeGreaterThan(CAR - 0.6); // the next car is ahead, in the direction the line runs
  });
});
