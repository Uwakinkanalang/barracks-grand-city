import { describe, expect, it } from 'vitest';
import { Detail } from '../src/render/detail';

/** One frame with people at these distances, after the same frame just before it. */
const frame = (d: number[]) => { const D = new Detail(); for (let i = 0; i < 2; i++) { D.begin(); d.forEach((x) => D.of(x)); } D.begin(); return d.map((x) => D.of(x)); };
describe('how finely people are drawn', () => {
  it('follows how close they are', () => { expect(frame([2])).toEqual([0]); expect(frame([5])).toEqual([1]); expect(frame([12])).toEqual([2]); expect(frame([40])).toEqual([3]); });
  it('keeps the finest levels for the closest few', () => { const l = frame([3, 1, 2, 2.5, 1.5, 3.2, 2.8, 2.2]); expect(l.filter((x) => x === 0)).toHaveLength(2); expect(l.filter((x) => x === 1)).toHaveLength(3); expect(l[1]).toBe(0); expect(l[4]).toBe(0); expect(l[5]).toBe(2); });
  it('does not hold back a few people', () => { expect(frame([1, 2])).toEqual([0, 0]); expect(frame([4, 5, 6])).toEqual([1, 1, 1]); expect(frame([1, 2, 4, 5, 6])).toEqual([0, 0, 1, 1, 1]); });
});
