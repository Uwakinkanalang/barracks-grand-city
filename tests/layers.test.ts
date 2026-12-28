import fs from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../src/core/store';
import { OUTFITS, dress, lookFrom } from '../src/render/characters';
import { PARTS, PeopleMeshes, loadPeople, loadWardrobe } from '../src/render/people';

const bin = (n: string) => { const b = fs.readFileSync(new URL(`../src/assets/${n}.bin`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const from = async (n: string, load: (url: string) => Promise<void>) => { const real = globalThis.fetch; globalThis.fetch = (async () => ({ ok: true, arrayBuffer: async () => bin(n) })) as never; try { await load(n); } finally { globalThis.fetch = real; } };
let shapes: Map<string, THREE.BufferGeometry>;
beforeAll(async () => { await from('people', loadPeople); await from('wardrobe', loadWardrobe); const m = new PeopleMeshes(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType), 4); m.begin(); shapes = new Map(m.group.children.map((c) => [c.name, (c as THREE.Mesh).geometry])); }, 30000);

/** What is worn below, from the skin outwards. Whatever comes later belongs on top. */
const INNER = new Set(['head', 'headf', 'torso', 'chest', 'yoke', 'arms', 'forearms', 'legs', 'thighs']), LOWER = new Set(['pants', 'cargo', 'shorts', 'minis']), OUTER = new Set(['tee', 'longtop', 'tank', 'jacket', 'ziptop', 'bib', 'blazer', 'coat', 'cloak', 'haori', 'vest', 'plates']);
const CELL = 0.004, NX = 300, NY = 200, Y0 = 0.8, X0 = -0.6;
/** Which layer is seen in every spot of the upper body, from one side, looking straight at someone who stands with the arms out. */
function seen(parts: string[], lod: number, gender: number, turn: number) {
  const deep = new Float32Array(NX * NY).fill(-9), top = new Uint8Array(NX * NY), sn = Math.sin(turn), cs = Math.cos(turn);
  for (const part of parts) {
    const kind = OUTER.has(part) ? 3 : LOWER.has(part) ? 2 : INNER.has(part) ? 1 : 4, g = shapes.get(`${part}-${lod}`); if (!g) continue; const P = g.getAttribute('position').array, M = g.getAttribute('aM').array, I = g.getIndex()!.array, n = P.length / 4, u = new Float32Array(n), v = new Float32Array(n), w = new Float32Array(n);
    for (let i = 0; i < n; i++) { const [x, y, z] = [0, 1, 2].map((e) => P[i * 4 + e] / 16000 + M[i * 4 + e] * 0.001 * gender); u[i] = (x * cs - z * sn - X0) / CELL; v[i] = (y - Y0) / CELL; w[i] = x * sn + z * cs; }
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]], area = (u[b] - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (v[b] - v[a]); if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(v[a], v[b], v[c]))); y <= Math.min(NY - 1, Math.max(v[a], v[b], v[c])); y++) for (let x = Math.max(0, Math.ceil(Math.min(u[a], u[b], u[c]))); x <= Math.min(NX - 1, Math.max(u[a], u[b], u[c])); x++) {
        const k = ((u[b] - x) * (v[c] - y) - (u[c] - x) * (v[b] - y)) / area, l = ((u[c] - x) * (v[a] - y) - (u[a] - x) * (v[c] - y)) / area, m = 1 - k - l; if (k < 0 || l < 0 || m < 0) continue; const d = k * w[a] + l * w[b] + m * w[c], i = y * NX + x; if (d > deep[i]) { deep[i] = d; top[i] = kind; }
      }
    }
  }
  return top;
}
/** Square centimetres where someone looks wrong from further away: what is worn below shows through, or one can see right through them. Only spots with the same thing all around them up close count, so hems may move a little. */
function flaws(id: string, lod: number, gender: 0 | 1, turn: number) {
  const base = newProfile().look, parts = lookFrom({ ...base, gender, ...dress(base, id) }).parts.map((p) => PARTS[p] as string), near = seen(parts, 0, gender, turn), far = seen(parts, lod, gender, turn), R = 5; let shows = 0, open = 0;
  for (let y = R; y < NY - R; y++) for (let x = R; x < NX - R; x++) { const i = y * NX + x, k = near[i]; if (!k || (far[i] >= k && k < 4) || (far[i] && k > 3)) continue; let same = true, solid = true; for (let q = -R; q <= R && solid; q++) { const a = near[i + q], b = near[i + q * NX]; same &&= a === k && b === k; solid = !!a && !!b; } if (!far[i]) open += +solid; else if (same) shows++; }
  return [shows, open].map((n) => n * CELL * CELL * 10000);
}
describe('clothes further away', () => {
  const worst = (lod: number) => { const all = OUTFITS.flatMap((o) => ([0, 1] as const).flatMap((g) => [0, Math.PI / 2, Math.PI, 0.7].map((t) => [o.id, ...flaws(o.id, lod, g, t)] as [string, number, number]))), most = (k: 1 | 2) => all.reduce((a, b) => (b[k] > a[k] ? b : a)); return { shows: most(1), open: most(2) }; };
  // Up to 7, up to 25 and beyond 25 metres. A shirt seen from one side is about 2500 square centimetres.
  it.each([[1, 3, 3], [2, 8, 12], [3, 55, 45]])('nothing worn below shows through, and there are no gaps, at level %i', (lod, shows, open) => { const w = worst(lod); expect(w.shows[1], 'shows through: ' + w.shows[0]).toBeLessThan(shows); expect(w.open[2], 'gap: ' + w.open[0]).toBeLessThan(open); }, 30000);
});
