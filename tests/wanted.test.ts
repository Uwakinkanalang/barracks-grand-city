import { describe, expect, it } from 'vitest';
import { EVADE, Wanted, starsFor } from '../src/game/wanted';
describe('wanted level', () => {
  it('maps heat to zero through five stars', () => { expect([0, 1, 3, 6, 11, 18].map(starsFor)).toEqual([0, 1, 2, 3, 4, 5]); });
  it('never cools while police can see the player', () => { const w = new Wanted(); w.add(3, 0, 0); for (let i = 0; i < 600; i++) w.update(0.1, true, i, 0); expect(w.stars).toBe(2); });
  it('drops one star at a time when hidden, faster outside the search area', () => {
    const near = new Wanted(), far = new Wanted(), seq: number[] = []; near.atLeast(3, 0, 0); far.atLeast(3, 0, 0); far.onChange = (s) => seq.push(s); let tn = 0, tf = 0; while (near.stars && tn < 300) { near.update(0.1, false, 5, 0); tn += 0.1; } while (far.stars && tf < 300) { far.update(0.1, false, 400, 0); tf += 0.1; } expect(seq).toEqual([2, 1, 0]); expect(tf).toBeLessThan(tn); expect(tn).toBeLessThan(120); });
  it('being seen again restarts the current star', () => { const w = new Wanted(); w.atLeast(1, 0, 0); w.update(EVADE[1] * 0.9, false, 0, 0); w.update(0.1, true, 0, 0); expect(w.progress).toBe(0); expect(w.stars).toBe(1); });
  it('raises but never lowers through atLeast', () => { const w = new Wanted(); w.atLeast(4, 0, 0); w.atLeast(2, 0, 0); expect(w.stars).toBe(4); });
});
