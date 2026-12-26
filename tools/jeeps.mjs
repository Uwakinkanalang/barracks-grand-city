// Packs what tools/jeeps.py modelled in Blender: `node tools/jeeps.mjs <folder>` bakes src/assets/jeeps.bin, in the same form as cars.bin.
import fs from 'node:fs'; import path from 'node:path';
import { join, mirror, pack, save, simplify, squeeze } from './sdf.mjs';
const dir = process.argv[2], made = JSON.parse(fs.readFileSync(path.join(dir, 'jeeps.json'), 'utf8')), raw = (n, k, T) => { const b = fs.readFileSync(path.join(dir, n + '.' + k)); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, SCALE = 8000;
/** Triangles for the close-up, the one across the street and the one far away, and how far each may stray from the real shape. */
const MOST = { jeepney: [40000, 8800, 2300], tricycle: [9000, 3200, 900] }, STRAY = [0.0012, 0.008, 0.04];
const load = (n) => { const R = raw(n, 'r', Float32Array), pos = raw(n, 'p', Float32Array), c = pos.length / 3, reg = new Uint8Array(c), ao = new Float32Array(c); for (let v = 0; v < c; v++) { reg[v] = R[v * 2]; ao[v] = R[v * 2 + 1]; } return { pos, nor: raw(n, 'n', Float32Array), idx: raw(n, 'i', Uint32Array), reg, ao }; };
const encode = (m) => { const n = m.reg.length, p = new Int16Array(n * 4), q = new Int8Array(n * 4); for (let v = 0; v < n; v++) { for (let k = 0; k < 3; k++) { p[v * 4 + k] = Math.round(m.pos[v * 3 + k] * SCALE); q[v * 4 + k] = Math.round(m.nor[v * 3 + k] * 127); } p[v * 4 + 3] = m.reg[v]; q[v * 4 + 3] = Math.round(m.ao[v] * 127); } return { count: n, idx: m.idx, attrs: { p, q } }; };
const items = {}, seats = {}, rigs = {}, benches = {}, size = {};
for (const [name, d] of Object.entries(made)) {
  const part = Object.fromEntries(d.groups.map((g) => [g, load(`${name}-${g}`)])), some = (...l) => l.filter((g) => part[g]).map((g) => part[g]), both = (l) => l.flatMap((m) => [m, mirror(m)]), cut = async (l, k) => simplify(join(...l), MOST[name][k], STRAY[k], false, 0.1);
  const L = [await cut(some('body0', 'body1', 'body2'), 0), await cut([...some('body1', 'body2', 'far2'), ...both(some('door1', 'door2'))], 1), await cut([...some('body2', 'far2'), ...both(some('door2'))], 2)]; items[name] = L.map(encode);
  for (const [k, l] of [['-glass', some('glass0')], ['-door', some('door0', 'door1', 'door2')], ['-helm', some('helm0')], ['-needle', some('needle0')]]) if (l.length) items[name + k] = [encode(join(...l))];
  if (d.seat) seats[name] = d.seat; if (d.rig) rigs[name] = d.rig; benches[name] = d.bench; size[name] = { lo: d.lo, hi: d.hi, tris: L.map((m) => m.idx.length / 3) }; console.log(name, size[name].tris.join(' / '), 'triangles');
}
const out = await squeeze(pack(items, { scale: SCALE, seats, rigs, benches, size })); save(new URL('../src/assets/jeeps.bin', import.meta.url), out); console.log('jeeps.bin', (out.length / 1024).toFixed(0), 'KB');
