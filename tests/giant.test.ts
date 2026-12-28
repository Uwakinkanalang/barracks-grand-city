import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ACTS, BONES, GiantRig, TALL, type Act } from '../src/render/giantRig';

/** The giant's bones, posed as its body is drawn, standing at the origin and facing +z. */
const stand = () => { const rig = new GiantRig(), at = (b: number, v = new THREE.Vector3()) => { rig.root.updateMatrixWorld(true); return v.setFromMatrixPosition(rig.bones[b].matrixWorld); }; return { rig, at, run(s: number, each?: (dt: number) => void, dt = 1 / 60) { for (let t = 0; t < s - 1e-6; t += dt) { rig.update(dt); each?.(dt); } } }; };
/** How low the sole of a foot is: the ankle sits a little above it. */
const sole = (s: ReturnType<typeof stand>, b: number) => s.at(b).y - BONES[b][2] * TALL;

describe('the giant on its feet', () => {
  it('is as tall as a house of four floors, and looks ahead', () => { const s = stand(); s.run(1); expect(s.at(3).y).toBeGreaterThan(9); expect(s.at(3).y).toBeLessThan(11); expect(s.at(3).z).toBeGreaterThan(0); for (const b of [12, 15]) expect(Math.abs(sole(s, b))).toBeLessThan(0.12); });
  it('puts one heavy foot after the other, without sliding or sinking into the street', () => {
    const s = stand(); s.rig.speed = 4.4; s.run(2); let z = 0, slid = 0, low = 1, high = 0, steps = s.rig.steps, prev: number[] | null = null; s.run(6, (dt) => { z += s.rig.speed * dt; const f = [12, 15].map((b) => ({ y: sole(s, b), z: z + s.at(b).z })), on = f[0].y < f[1].y ? 0 : 1; low = Math.min(low, f[0].y, f[1].y); high = Math.max(high, f[0].y, f[1].y); if (prev && f[on].y < 0.06 && Math.abs(prev[on]) < 1e8) slid = Math.max(slid, Math.abs(f[on].z - prev[on]) / dt); prev = f.map((q) => q.z); });
    expect(low).toBeGreaterThan(-0.12); expect(high).toBeGreaterThan(0.6); expect(slid, 'metres a second').toBeLessThan(0.9); expect(s.rig.steps - steps).toBeGreaterThan(5); expect(s.rig.steps - steps).toBeLessThan(11);
  });
  it('comes to rest when it stops', () => { const s = stand(); s.rig.speed = 5; s.run(3); s.rig.speed = 0; s.run(2.5); const a = [12, 15].map((b) => s.at(b).clone()); s.run(1); [12, 15].forEach((b, i) => expect(s.at(b).distanceTo(a[i])).toBeLessThan(0.12)); });
});

describe('what the giant does', () => {
  const at = (act: Act, bone: number) => { const s = stand(); s.run(0.6); s.rig.play(act); s.run(ACTS[act].hit!.t); return s.at(bone).clone(); };
  it('brings its foot down where it hurts', () => { const h = ACTS.stomp.hit!, f = at('stomp', 15); expect(f.y - BONES[15][2] * TALL).toBeLessThan(0.35); expect(Math.hypot(f.x - h.x, f.z + 0.6 - h.z)).toBeLessThan(1.1); });
  it('slams both fists into the street where it hurts', () => { const h = ACTS.smash.hit!; for (const b of [6, 9]) { const f = at('smash', b); expect(f.y, 'its fists are over a metre long').toBeLessThan(2.4); expect(Math.hypot(f.x - h.x, f.z - h.z)).toBeLessThan(3); } });
  it('reaches forward with a swing, and lets go of a rock high up', () => { const w = at('sweep', 9); expect(w.z).toBeGreaterThan(3); expect(w.y).toBeLessThan(5.5); const r = at('throw', 9); expect(r.y).toBeGreaterThan(7); expect(r.z).toBeGreaterThan(0); });
  it('lifts its foot and its arms high first, so that people can see it coming', () => { const s = stand(); s.run(0.6); let up = 0; s.rig.play('stomp'); s.run(ACTS.stomp.hit!.t, () => (up = Math.max(up, sole(s, 15)))); expect(up).toBeGreaterThan(1.8); const q = stand(); q.run(0.6); up = 0; q.rig.play('smash'); q.run(ACTS.smash.hit!.t, () => (up = Math.max(up, q.at(9).y))); expect(up).toBeGreaterThan(11); for (const k of ['stomp', 'smash', 'sweep', 'throw'] as Act[]) expect(ACTS[k].hit!.t, k).toBeGreaterThan(0.75); });
  it('opens its mouth to roar', () => { const s = stand(); s.run(0.5); const jaw = () => s.rig.bones[16].rotation.x, was = jaw(); s.rig.play('roar'); s.run(1); expect(jaw() - was).toBeGreaterThan(0.35); s.run(3); expect(jaw() - was).toBeLessThan(0.1); });
  it('falls on its back and stays there, on the street and not in it', () => { const s = stand(); s.run(0.5); s.rig.play('fall'); s.run(ACTS.fall.dur + 2); expect(s.at(3).y).toBeLessThan(3); expect(s.at(3).y).toBeGreaterThan(0.6); expect(Math.abs(s.at(3).z)).toBeGreaterThan(7); });
  it('never jumps from one pose to the next', () => { for (const k of Object.keys(ACTS) as Act[]) { const s = stand(); s.rig.speed = 4; s.run(1.3); const p = [6, 9, 3, 12, 15].map((b) => s.at(b).clone()); s.rig.play(k); if (k !== 'walk') s.rig.speed = 0; let most = 0; s.run(ACTS[k].dur + 1, (dt) => [6, 9, 3, 12, 15].forEach((b, i) => { const q = s.at(b); most = Math.max(most, q.distanceTo(p[i]) / dt); p[i].copy(q); })); expect(most, k).toBeLessThan(75); } });
});

describe('hitting the giant', () => {
  const aim = (s: ReturnType<typeof stand>, x: number, y: number, z: number, tx: number, ty: number, tz: number) => { const l = Math.hypot(tx - x, ty - y, tz - z); s.rig.root.updateMatrixWorld(true); return s.rig.ray(x, y, z, (tx - x) / l, (ty - y) / l, (tz - z) / l, 200); };
  it('works from every side, and counts double on the head', () => { const s = stand(); s.run(0.5); const b = aim(s, 0, 1.5, 30, 0, 7.5, 0)!; expect(b.t).toBeGreaterThan(26); expect(b.t).toBeLessThan(31); expect(b.head).toBe(false); expect(aim(s, 6, 1.5, 25, 0, 10.8, 0.5)!.head).toBe(true); expect(aim(s, 1.1, 1.5, 20, 1.1, 1.5, 0), 'a leg').not.toBeNull(); expect(aim(s, 0, 1.2, 20, 0, 1.2, 0), 'between its legs').toBeNull(); expect(aim(s, 0, 1.5, 30, 8, 7, 0)).toBeNull(); expect(aim(s, 0, 1.5, 30, 0, 1.5, 60), 'behind you').toBeNull(); });
  it('follows it wherever it stands', () => { const s = stand(); s.rig.root.position.set(100, 3, -50); s.rig.root.rotation.y = 1; s.run(0.5); expect(aim(s, 100, 4.5, -20, 100, 10, -50)).not.toBeNull(); expect(aim(s, 0, 1.5, 30, 0, 7.5, 0)).toBeNull(); });
});

it('has the same bones as its sculpt', async () => { const t = await import('../tools/giant.mjs' as string); expect(t.BONES).toEqual(BONES.map((b) => [...b])); });
