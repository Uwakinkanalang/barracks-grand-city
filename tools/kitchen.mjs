// Packs what tools/kitchen.py modelled in Blender: `node tools/kitchen.mjs <folder>` bakes src/assets/kitchen.bin.
import fs from 'node:fs'; import path from 'node:path';
import { pack, save, simplify, squeeze } from './sdf.mjs';
const dir = process.argv[2], head = JSON.parse(fs.readFileSync(path.join(dir, 'kitchen.json'), 'utf8')), raw = (n, k, T) => { const b = fs.readFileSync(path.join(dir, n + '.' + k)); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
/** Triangles each thing may use. Food is small on screen, so it gets by with fewer than Blender gave it. */
const MOST = { hob: 2200, fridgedoor: 2600, pancit: 5200, tapsilog: 4600, sinangag: 3400, adobo: 3600, bangus: 3400, eggtoast: 2400, eggs: 2400, noodlepack: 2200, beef: 1500, greens: 2600, ricebag: 1500, panrice: 2200, pannoodles: 3000, panbeef: 2200, panchicken: 1800 };
const items = {}, scale = {}; let tris = 0;
for (const name of Object.keys(head)) {
  const P = raw(name, 'p', Float32Array), Q = raw(name, 'q', Int8Array), C = raw(name, 'c', Uint8Array), n = P.length / 3, nor = new Float32Array(n * 3), rest = new Float32Array(n * 5); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) nor[i * 3 + k] = Q[i * 4 + k] / 127; rest[i * 5] = Q[i * 4 + 3]; for (let k = 0; k < 4; k++) rest[i * 5 + 1 + k] = C[i * 4 + k]; }
  const m = await simplify({ pos: P, nor, rest, idx: raw(name, 'i', Uint32Array) }, MOST[name] || 9e9, 0.02, false, 0.12), v = m.pos.length / 3, s = Math.max(...m.pos.map(Math.abs)), p = new Int16Array(v * 4), q = new Int8Array(v * 4), c = new Uint8Array(v * 4);
  for (let i = 0; i < v; i++) { for (let k = 0; k < 3; k++) { p[i * 4 + k] = Math.round(m.pos[i * 3 + k] / s * 32767); q[i * 4 + k] = Math.round(m.nor[i * 3 + k] * 127); } q[i * 4 + 3] = m.rest[i * 5]; for (let k = 0; k < 4; k++) c[i * 4 + k] = m.rest[i * 5 + 1 + k]; }
  items[name] = [{ count: v, idx: m.idx, attrs: { p, q, c } }]; scale[name] = s; tris += m.idx.length / 3; console.log(name.padEnd(11), m.idx.length / 3, 'triangles,', v, 'corners');
}
const out = await squeeze(pack(items, { scale })); save(new URL('../src/assets/kitchen.bin', import.meta.url), out); console.log('kitchen.bin', (out.length / 1024).toFixed(0), 'KB', tris, 'triangles');
