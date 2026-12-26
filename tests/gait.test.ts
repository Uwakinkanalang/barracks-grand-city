import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { Rig, lookFrom } from '../src/render/characters';
import { glide, hurried, paceOf, walkKey } from '../src/game/stride';
import { prints, setup } from './people';

beforeAll(setup);
const look = lookFrom({ ...newProfile().look, outfit: 'street', gender: 0 }), DT = 1 / 60;
/** Move someone along at the speeds `v` gives, and look at every frame. */
const walk = (v: (t: number) => number, secs: number, each: (r: Rig, z: number, t: number) => void, set?: (r: Rig) => void) => { const r = new Rig(); set?.(r); let z = 0; for (let t = 0; t < secs; t += DT) { r.speed = v(t); z += r.speed * DT; r.update(DT); each(r, z, t); } };
/** How far the part of a shoe that touches the ground slips, compared with the distance covered. */
const slip = (speed: number, set?: (r: Rig) => void) => { let last: ReturnType<typeof prints> | null = null, off = 0, n = 0; walk(() => speed, 4, (rig, z, t) => { if (t < 1) return; const p = prints({ x: 0, y: 0, z, heading: 0, rig, look }, 'sneakers', last?.id); if (last) for (const f of [0, 1]) if (last.low[f] < 0.006 && p.was![f][1] < 0.012) { off += Math.abs(p.was![f][2] - last.now[f][2]); n++; } last = p; }, set); return { rate: off / n / DT / speed, n }; };

describe('walking and running', () => {
  it.each([0.8, 1.4, 1.9, 3.4, 4.3, 6.9])('a planted foot stays where it was put down at %s m/s', (v) => { const s = slip(v); expect(s.n).toBeGreaterThan(30); expect(s.rate).toBeLessThan(0.12); });
  it('a planted foot stays put when creeping in a crouch', () => { expect(slip(1.9, (r) => { r.crouch = true; }).rate).toBeLessThan(0.14); });
  it('knees only bend the way knees bend', () => { for (const v of [0.6, 1.4, 1.9, 3, 4.3, 6.9]) walk(() => v, 3, (r, _z, t) => { if (t < 0.6) return; for (const k of [33, 42]) { expect(r.a[k]).toBeGreaterThan(-0.02); expect(r.a[k]).toBeLessThan(2.35); } }); });
  it('one foot is always down while walking, and both leave the ground while running', () => { const both = (v: number) => { let up = 0, two = 0, n = 0; walk(() => v, 3, (rig, z, t) => { if (t < 1) return; const l = prints({ x: 0, y: 0, z, heading: 0, rig, look }, 'sneakers').low; n++; if (Math.min(...l) > 0.012) up++; if (Math.max(...l) < 0.012) two++; }); return [up / n, two / n]; }; const [wu, wt] = both(1.4), [ru, rt] = both(4.3); expect(wu).toBe(0); expect(wt).toBeGreaterThan(0.1); expect(ru).toBeGreaterThan(0.2); expect(rt).toBe(0); });
  it('takes steps of a normal length and pace', () => { const steps = (v: number) => { let n = 0, was = 0; walk(() => v, 10, (r) => { const s = Math.sign(r.a[30] - r.a[39]); if (s && was && s !== was) n++; if (s) was = s; }); return n / 10; }; expect(steps(1.4)).toBeGreaterThan(1.6); expect(steps(1.4)).toBeLessThan(2.3); expect(steps(4.3)).toBeGreaterThan(2.4); expect(steps(4.3)).toBeLessThan(3.1); expect(steps(6.9)).toBeLessThan(3.8); });
  it('arms swing against the legs', () => { for (const v of [1.4, 4.3]) { let s = 0; walk(() => v, 4, (r, _z, t) => { if (t > 1) s += (r.a[12] - r.a[21]) * (r.a[30] - r.a[39]); }); expect(s).toBeLessThan(0); } });
  it('the head stays level', () => { for (const v of [1.4, 1.9, 2.6, 4.3, 6.9]) { let lo = 9, hi = -9, nod = 0; walk(() => v, 3, (r, _z, t) => { if (t < 1) return; lo = Math.min(lo, r.y); hi = Math.max(hi, r.y); nod = Math.max(nod, Math.abs(r.a[0] + r.a[3] + r.a[6] + r.a[9])); }); expect(hi - lo).toBeLessThan(v > 3 ? 0.11 : 0.055); expect(nod).toBeLessThan(0.2); } });
  it('starts, speeds up and stops without a jerk', () => { let last: Float32Array | null = null, y = 0, jump = 0, drop = 0; walk((t) => (t < 0.5 ? 0 : t < 2 ? Math.min(1.9, (t - 0.5) * 9) : t < 4 ? Math.min(6.9, 1.9 + (t - 2) * 9) : Math.max(0, 6.9 - (t - 4) * 16)), 5.5, (r, _z, t) => { if (last && t > 0.1) { for (let i = 0; i < 48; i++) jump = Math.max(jump, Math.abs(r.a[i] - last[i]) * (i === 36 || i === 45 ? 0.8 : 1)); /* ankles are the quickest joint */ drop = Math.max(drop, Math.abs(r.y - y)); } last = r.a.slice(); y = r.y; }); expect(jump).toBeLessThan(0.36); expect(drop).toBeLessThan(0.024); });
  it('ends up standing with both feet down', () => { const r = new Rig(); let z = 0; for (let i = 0; i < 200; i++) { r.speed = Math.max(0, i < 80 ? 4.3 : 4.3 - (i - 80) * 0.3); z += r.speed * DT; r.update(DT); } const l = prints({ x: 0, y: 0, z, heading: 0, rig: r, look }, 'sneakers').low; expect(Math.max(...l)).toBeLessThan(0.012); expect(Math.abs(r.a[30] - r.a[39])).toBeLessThan(0.25); });
});
describe('getting going', () => {
  it('builds up and loses speed the way a body does', () => { const v = { x: 0, z: 0 }; let t = 0; while (v.z < 4.2 && t < 2) { glide(v, 0, 4.3, DT); t += DT; } expect(t).toBeGreaterThan(0.2); expect(t).toBeLessThan(0.55); t = 0; while (v.z > 0.05 && t < 2) { glide(v, 0, 0, DT); t += DT; } expect(t).toBeGreaterThan(0.15); expect(t).toBeLessThan(0.45); expect(v.z).toBeGreaterThanOrEqual(0); });
  it('comes to a full stop and never shakes around it', () => { const v = { x: 0.3, z: 1.9 }; for (let i = 0; i < 60; i++) glide(v, 0, 0, DT); expect(v).toEqual({ x: 0, z: 0 }); });
  it('starts a first step at once', () => { const v = { x: 0, z: 0 }; glide(v, 1.9, 0, DT); expect(v.x).toBeGreaterThan(0.1); });
});
describe('walking pace', () => {
  const on = { crouch: false, aim: false, sprint: false, walk: false };
  it('is an easy jog unless walking is switched on', () => { expect(paceOf(on)).toBeCloseTo(4.6); expect(paceOf({ ...on, walk: true })).toBeGreaterThan(2.4); expect(paceOf({ ...on, walk: true })).toBeLessThan(2.8); });
  it('still looks like walking when it is: one foot is always down, and it does not slide', () => { const v = paceOf({ ...on, walk: true }); let up = 0; walk(() => v, 3, (rig, z, t) => { if (t > 1 && Math.min(...prints({ x: 0, y: 0, z, heading: 0, rig, look }, 'sneakers').low) > 0.012) up++; }); expect(up).toBe(0); expect(slip(v).rate).toBeLessThan(0.12); });
  it('is a sprint while the sprint key is held, also from a walk', () => { expect(paceOf({ ...on, sprint: true })).toBeCloseTo(7.2); expect(paceOf({ ...on, sprint: true, walk: true })).toBeCloseTo(7.2); });
  it('is careful while crouching or aiming, whatever else is going on', () => { expect(paceOf({ ...on, crouch: true, sprint: true })).toBeLessThan(2.3); expect(paceOf({ ...on, aim: true })).toBeLessThan(2.8); });
  it('uses the reload key for walking only when nothing else needs it', () => { const w = { gun: false, full: true, spare: 0, fighting: false, aiming: false }; expect(walkKey(w)).toBe(true); expect(walkKey({ ...w, fighting: true })).toBe(false); expect(walkKey({ ...w, gun: true, full: false, spare: 12 })).toBe(false); expect(walkKey({ ...w, gun: true, full: false, spare: 0 })).toBe(true); expect(walkKey({ ...w, gun: true, full: true, spare: 12 })).toBe(true); expect(walkKey({ ...w, gun: true, aiming: true })).toBe(false); });
  it('hurries when chased, in a fight, hurt or against the clock', () => { const g = (o: object) => ({ wanted: { stars: 0 }, fight: { heat: 0 }, player: { sore: false }, objective: null, ...o }) as never; expect(hurried(g({}))).toBe(false); expect(hurried(g({ wanted: { stars: 1 } }))).toBe(true); expect(hurried(g({ fight: { heat: 2 } }))).toBe(true); expect(hurried(g({ player: { sore: true } }))).toBe(true); expect(hurried(g({ objective: { timer: 30 } }))).toBe(true); expect(hurried(g({ objective: { timer: -1 } }))).toBe(false); });
});
