import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Manila as City } from '../src/world/manila';
import { generateCity } from '../src/world/citymap';
import { LINES, carAt, doorsOf, sideAt, tripOf } from '../src/world/metro';

const pen: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4 * 512 * 512) : k === 'width' ? 10 : pen), set: () => true, apply: () => pen });
let m: City; const far = new THREE.Vector3(9000, 50, 9000);
beforeAll(async () => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }), createElementNS: () => ({ style: {} }) }); const { Manila } = await import('../src/world/manila'); m = new Manila(generateCity()); }, 60_000);
/** A moment when the first train stands with its doors wide open, and one when it runs at full speed. */
const when = (ok: (a: ReturnType<typeof tripOf>) => boolean) => { for (let t = 0; t < LINES[0].period; t += 0.25) if (ok(tripOf(LINES[0], 0, t))) return t; throw new Error('never'); };

describe('coaches', () => {
  it('stand where riders stand, plain from far away and with benches and windows from close by', () => { const t = when((a) => a.v > 10), T = m.trains[0]; m.update(t, far); expect(T.cars.every((c) => !c.at.visible)).toBe(true); for (const i of [0, 1, 2]) { const c = carAt(LINES[0], tripOf(LINES[0], 0, t), i - 1), q = T.cars[i]; m.update(t, new THREE.Vector3(c.x + 200, 12, c.z)); expect([q.at.visible, q.plain.visible, q.fine.visible]).toEqual([true, true, false]); m.update(t, new THREE.Vector3(c.x, 13, c.z)); expect([q.plain.visible, q.fine.visible, q.shut.visible]).toEqual([false, true, true]); expect(q.leaves.some((f) => f.mesh.visible)).toBe(false); expect(q.at.position.distanceTo(new THREE.Vector3(c.x, c.y, c.z))).toBeLessThan(1e-9); expect(q.at.rotation.y).toBeCloseTo(c.yaw, 9); } });
  it('open their doors only towards the platform', () => { const t = when((a) => !!a.at && doorsOf(a) === 1 && a.left > 5), a = tripOf(LINES[0], 0, t), c = carAt(LINES[0], a, 0), q = m.trains[0].cars[1]; m.update(t, new THREE.Vector3(c.x, 13, c.z)); expect(q.shut.visible).toBe(false); const side = -Math.sign(sideAt(LINES[0], a.s, a.dir)); for (const f of q.leaves) { expect(f.mesh.visible).toBe(true); expect(Math.abs(f.mesh.position.z)).toBeCloseTo(f.side === side ? 0.62 : 0, 6); if (f.side === side) expect(Math.sign(f.mesh.position.z)).toBe(f.way); } });
});
