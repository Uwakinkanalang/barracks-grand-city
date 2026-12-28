import { describe, expect, it } from 'vitest';
import { Nudge } from '../src/ui/player';

/** Seconds at which it asked for something, while nothing (or something) moves. */
const watch = (secs: number, s: (t: number) => { ready?: boolean; want?: boolean; going?: boolean }) => { const n = new Nudge(), out: [string, number][] = []; for (let t = 0; t < secs; t += 0.1) { const a = n.tick(0.1, { ready: true, want: true, going: false, ...s(t) }); if (a) out.push([a, Math.round(t)]); } return { n, out }; };
describe('a video that never starts', () => {
  it('is told to play, then loaded again, and only then given up on', () => { const { out } = watch(90, () => ({})); expect(out.map((o) => o[0])).toEqual(['play', 'again', 'play', 'again', 'play', 'stuck']); expect(out[0][1]).toBeLessThan(6); expect(out[1][1]).toBeLessThan(13); expect(out[5][1]).toBeLessThan(75); });
  it('gets longer each time, so that a slow connection has a chance', () => { const { out } = watch(90, () => ({})), again = out.filter((o) => o[0] === 'again').map((o) => o[1]); expect(again[1] - again[0]).toBeGreaterThan(again[0] + 4); });
  it('is left alone while it plays, is paused, or has not answered yet', () => { expect(watch(60, () => ({ going: true })).out).toEqual([]); expect(watch(60, () => ({ want: false })).out).toEqual([]); expect(watch(60, () => ({ ready: false })).out).toEqual([]); });
  it('gets the same help when it stops halfway, and starts from the beginning after it recovered', () => { const { out } = watch(40, (t) => ({ going: t < 5 || (t > 12 && t < 20) })); expect(out.map((o) => o[0]).slice(0, 2)).toEqual(['play', 'play']); });
  it('is no longer stuck once it moves', () => { const n = new Nudge(); for (let i = 0; i < 900; i++) n.tick(0.1, { ready: true, want: true, going: false }); expect(n.stuck).toBe(true); n.tick(0.1, { ready: true, want: true, going: true }); expect(n.stuck).toBe(false); });
});
