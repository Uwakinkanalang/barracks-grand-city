import { beforeEach, describe, expect, it } from 'vitest';
import { ArcadeSound, type Desk } from '../src/core/arcade-sound';

/** A stand-in for the browser's sound engine that remembers what was started, how loud, and what was told to stop. */
let now = 0, live: Set<object>, started = 0, bad: string[] = [];
const num = (v: unknown, what: string) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad.push(`${what} ${v}`); return v as number; };
const param = () => { const set = (v: number, t?: number) => { num(v, 'value'); if (t !== undefined && num(t, 'time') < now - 1e-9) bad.push('in the past'); return p; }, p = { set value(v: number) { set(v); }, setValueAtTime: set, linearRampToValueAtTime: set, exponentialRampToValueAtTime: (v: number, t: number) => { if (v <= 0) bad.push('ramp to ' + v); return set(v, t); }, setTargetAtTime: (v: number, t: number, k: number) => { num(k, 'speed'); return set(v, t); }, cancelScheduledValues: () => p }; return p; };
const node = (o: object = {}) => { const n: Record<string, unknown> = { connect: (to: unknown) => to, ...o }; return n; };
const source = (o: object = {}) => { const n = node({ ...o, start: () => { live.add(n); started++; }, stop: (t: number) => { num(t, 'stop'); live.delete(n); } }); return n; };
const c = { get currentTime() { return now; }, sampleRate: 8000, createOscillator: () => source({ frequency: param() }), createBufferSource: () => source(), createGain: () => node({ gain: param() }), createStereoPanner: () => node({ pan: param() }), createBiquadFilter: () => node({ frequency: param(), Q: param() }), createBuffer: (_n: number, len: number, sampleRate: number) => { const d = new Float32Array(len); return { sampleRate, getChannelData: () => d }; } };
const S = () => new ArcadeSound(() => ({ c, out: node(), noise: {} }) as unknown as Desk);
beforeEach(() => { now = 1; live = new Set(); started = 0; bad = []; });

describe('the sounds of the arcade', () => {
  it('every machine has its own, none of them broken', () => { const s = S(), all: [string, () => void][] = [['chip', () => s.chip()], ['small win', () => s.win(2)], ['good win', () => s.win(4)], ['jackpot', () => s.win(36)], ['even', () => s.even()], ['lose', () => s.lose()], ['reels', () => s.reels()], ['reel', () => s.reel(0)], ['roll', () => s.roll()], ['slow', () => s.slow(2)], ['bounce', () => s.bounce()], ['drop', () => s.drop()], ['crowd', () => s.crowd()], ['crow', () => s.crow('Wala')], ['flap', () => s.flap()], ['clash', () => s.clash(2)], ['fall', () => s.fall('Meron')], ['leave', () => s.leave()], ['flick', () => s.flick()], ['land', () => s.land()], ['tile', () => s.tile()], ['gem', () => s.gem(6)], ['blast', () => s.blast()], ['second', () => s.second()]]; for (const [name, play] of all) { const n = started; play(); if (!['slow', 'leave'].includes(name)) expect(started, name).toBeGreaterThan(n); expect(bad, name).toEqual([]); } });
  it('spins until the last reel has stopped', () => { const s = S(); s.reels(); expect(s.busy).toBe(true); s.reel(0); s.reel(1); expect(s.busy).toBe(true); s.reel(2); expect(s.busy).toBe(false); expect(live.size).toBe(0); });
  it('never leaves anything running, whichever way a machine is left', () => { for (const start of ['reels', 'roll', 'crowd', 'flick'] as const) { const s = S(); s[start](); s[start](); expect(s.busy, start).toBe(true); s.quiet(); expect(s.busy, start).toBe(false); expect(live.size, start).toBe(0); s.quiet(); } });
  it('stops rolling, spinning and shouting when the result is there', () => { const s = S(); s.roll(); s.slow(1); s.bounce(); s.drop(); expect(s.busy).toBe(false); s.flick(); s.land(); expect(s.busy).toBe(false); s.crowd(); s.clash(1); s.fall('Wala'); s.leave(); expect(s.busy).toBe(false); expect(live.size).toBe(0); });
  it('is silent before the sound engine has started', () => { const s = new ArcadeSound(() => null); s.reels(); s.reel(2); s.win(10); s.crow('Meron'); s.quiet(); expect(s.busy).toBe(false); expect(started).toBe(0); });
});
