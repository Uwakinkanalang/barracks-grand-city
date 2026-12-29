import fs from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PETS } from '../server/pets.mjs';
import { PARENT, PetRig, type Shape } from '../src/render/petRig';
import { unsqueeze } from '../src/render/squeeze';
const raw = fs.readFileSync('src/assets/pets.bin'), { head, body } = await unsqueeze<{ info: Record<string, Shape>; items: Record<string, { n: number; i: number; p: number; b: number; h: number }[]> }>(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), kinds = Object.keys(PETS), DT = 1 / 60;
const at = (r: PetRig, i: number, v = new THREE.Vector3()) => { r.root.updateMatrixWorld(true); return v.setFromMatrixPosition(r.bones[i].matrixWorld); }, run = (r: PetRig, s: number, each?: () => void) => { for (let t = 0; t < s; t += DT) { r.update(DT); each?.(); } };
describe('the file with the pets', () => {
  it('has every kind in three amounts of detail, light enough for weak devices', () => { expect(Object.keys(head.items).sort()).toEqual([...kinds].sort()); for (const k of kinds) { const t = head.items[k].map((l) => l.i / 3); expect(t).toHaveLength(3); expect(t[0]).toBeLessThan(14000); expect(t[1]).toBeLessThan(4600); expect(t[2]).toBeLessThan(1700); expect(head.info[k].J).toHaveLength(PARENT.length); } expect(raw.length).toBeLessThan(1.2e6); });
});
/** The very end of the tail, as the skin has it: the point farthest from its root among those that the last piece moves. */
const tip = (k: string) => { const l = head.items[k][0], p = new Int16Array(body, l.p, l.n * 4), b = new Uint8Array(body, l.b, l.n * 4), h = new Uint8Array(body, l.h, l.n * 4), J = head.info[k].J[9]; let far = 0, at: THREE.Vector3 | null = null; for (let v = 0; v < l.n; v++) { const j = [0, 1, 2, 3].find((n) => b[v * 4 + n] === 10 && h[v * 4 + n] > 150); if (j === undefined) continue; const q = new THREE.Vector3(p[v * 4] / 30000, p[v * 4 + 1] / 30000, p[v * 4 + 2] / 30000), d = q.distanceTo(new THREE.Vector3(...J)); if (d > far) { far = d; at = q; } } return at; };
describe.each(['aspin', 'husky', 'shihtzu', 'puspin', 'persian', 'carabao'])('the tail of the %s', (k) => {
  const S = head.info[k], end = tip(k)!, now = (r: PetRig) => { r.root.updateMatrixWorld(true); return end.clone().sub(new THREE.Vector3(...S.J[10])).applyMatrix4(r.bones[10].matrixWorld); };
  it('is moved by its own joints, and swings', () => { expect(end).toBeTruthy(); const r = new PetRig(k, S); let a = 9, b = -9; run(r, 1); r.glad = k === 'carabao' ? 0 : 1; run(r, k === 'carabao' ? 20 : 6, () => { const t = now(r); a = Math.min(a, t.x); b = Math.max(b, t.x); }); expect(b - a).toBeGreaterThan(S.J[0][1] * 0.12); });
  it('rests on the floor when it lies down, and never goes through it', () => { for (const m of ['lie', 'sleep', 'sit'] as const) { const r = new PetRig(k, S); r.mood = m; run(r, 3); const y = now(r).y; expect(y, m).toBeGreaterThan(-0.02); if (m !== 'sit') expect(y, m).toBeLessThan(k === 'carabao' ? 0.12 : 0.1); } });
});
describe.each(kinds)('%s', (k) => {
  const S = head.info[k], bird = k === 'manok', legs = bird ? [2, 3] : [0, 1, 2, 3], lengths = (r: PetRig) => PARENT.map((p, i) => (p < 0 ? 0 : at(r, i).distanceTo(at(r, p))));
  it('stands on the ground as it was made', () => { const r = new PetRig(k, S); run(r, 0.5); for (const i of legs) { const t = r.toe(i, new THREE.Vector3()); expect(Math.abs(t.y)).toBeLessThan(0.012); } });
  it('puts its feet down and leaves them there while it walks', () => {
    const r = new PetRig(k, S), L = S.J[17][1], v = Math.min(1.1, 2.6 * Math.sqrt(L)); r.speed = v; run(r, 1.5); let z = 0; const was = legs.map((i) => r.toe(i, new THREE.Vector3())), slide: number[] = []; let low = 1, down = 0, frames = 0;
    run(r, 2.5, () => { z += v * DT; frames++; legs.forEach((i, n) => { const t = r.toe(i, new THREE.Vector3()); t.z += z; low = Math.min(low, t.y); if (t.y < 0.004 && was[n].y < 0.004) { down++; slide.push(Math.abs(t.z - was[n].z) / DT); } was[n].copy(t); }); }); expect(low).toBeGreaterThan(-0.012); expect(down / frames / legs.length).toBeGreaterThan(k === 'rabbit' ? 0.15 /* it hops, and is in the air most of the time */ : 0.28); slide.sort((a, b) => a - b); expect(slide[Math.floor(slide.length * 0.8)]).toBeLessThan(v * 0.3);
  });
  it('keeps its bones whole at any speed and in every pose', () => { const r = new PetRig(k, S), rest = lengths(r); for (const [m, v] of [['stand', 0.4], ['stand', 3], ['stand', PETS[k].run], ['sit', 0], ['lie', 0], ['sleep', 0], ['stand', 0]] as const) { r.mood = m; r.speed = v; r.look = 0.8; r.glad = 1; run(r, 1.2, () => { for (const b of r.bones) expect(Number.isFinite(b.quaternion.x + b.quaternion.w + b.position.y)).toBe(true); }); lengths(r).forEach((l, i) => expect(Math.abs(l - rest[i])).toBeLessThan(0.002)); } });
  it('sits, lies down and sleeps without sinking into the floor', () => { const r = new PetRig(k, S), hip = at(r, 0).y; r.mood = 'lie'; run(r, 2.5); expect(at(r, 0).y).toBeLessThan(hip - (k === 'rabbit' ? 0.005 : 0.03)); for (const m of ['sit', 'lie', 'sleep'] as const) { r.mood = m; run(r, 2.5); for (let i = 0; i < PARENT.length; i++) expect(at(r, i).y, `${m} ${i}`).toBeGreaterThan(-0.005); } });
  it('closes its eyes when it sleeps, and opens them again', () => { const r = new PetRig(k, S); r.mood = 'sleep'; run(r, 3); expect(r.bones[23].scale.y).toBeLessThan(0.2); r.mood = 'stand'; run(r, 1.5); let open = 0; for (let i = 0; i < 20; i++) { run(r, 0.05); open = Math.max(open, r.bones[23].scale.y); } /* it may just be blinking */ expect(open).toBeGreaterThan(0.9); });
});
