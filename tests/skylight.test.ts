import { describe, expect, it } from 'vitest';
import { Relight } from '../src/world/relight';

/** How often the light is made anew while this goes on. `sky` gives the colours and the hour after so many seconds. */
const count = (r: Relight, s: number, sky: (t: number) => [number, number[]]) => { let n = 0; for (let t = 0; t < s; t += 1 / 30) { const [hour, look] = sky(t); if (r.due(1 / 30, hour, look)) n++; } return n; };
describe('the light of the sky on everything', () => {
  it('is made once at the start, and not again while the sky looks the same', () => { const r = new Relight(); expect(count(r, 120, (t) => [12 + t * 0.0118, [0.5, 0.6, 0.8, 0, 1]])).toBeLessThanOrEqual(1); });
  it('follows a sunset in steps too small to notice, and no more often than every nine seconds', () => { const r = new Relight(); let last = [9, 9], far = 0; const at = (t: number): [number, number[]] => [18 + t * 0.0118, [0.8 - t * 0.004, 0.2 + t * 0.002]]; let n = 0; for (let t = 0; t < 120; t += 1 / 30) { const [h, l] = at(t); if (r.due(1 / 30, h, l)) { n++; last = l; } far = Math.max(far, ...l.map((v, i) => Math.abs(v - last[i]))); } expect(n).toBeGreaterThan(5); expect(n).toBeLessThanOrEqual(14); expect(far).toBeLessThan(0.07); });
  it('comes at once after sleeping, or when an admin picks another hour, but only if the sky is another one', () => { const r = new Relight(); r.due(1, 12, [0.5, 0]); r.due(1, 12, [0.5, 0]); expect(r.due(0.03, 23, [0.05, 1])).toBe(true); expect(r.due(0.03, 23, [0.05, 1])).toBe(false); expect(r.due(0.03, 23.5, [0.05, 1])).toBe(false); });
  it('comes for clouds that gather too', () => { const r = new Relight(); r.due(1, 12, [0.5, 0.2]); expect(count(r, 30, () => [12, [0.5, 0.8]])).toBe(1); });
});
