// The photos players hang up at home. Each one is a small JPEG in its own file, named after what is on it, so the same photo is only kept once and nobody can guess a name.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** The largest photo that is taken in, in bytes. The game makes them smaller than this before it sends them. */
export const LARGEST = 110000;
/** How many photos one player can have on their walls. */
export const WALLFUL = 24;
const LOOSE = 30, ALL = 4000, HOUR = 3600e3, SIDE = [16, 1600], NAME = /^[a-f0-9]{20}$/;

/** Takes a JPEG apart and puts only the picture itself back together: no place, no camera, no hidden text and nothing after the end. Null when it is not a whole JPEG of a sensible size. */
export function jpeg(b) {
  if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return null; const out = [b.subarray(0, 2)]; let i = 2, sized = false, drawn = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null; const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m === 0xd9) break; if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8)) return null; const n = b.readUInt16BE(i + 2), end = i + 2 + n; if (n < 2 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { if (m > 0xc2 || n < 9 || sized) return null; const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); if (w < SIDE[0] || h < SIDE[0] || w > SIDE[1] || h > SIDE[1]) return null; sized = true; }
    if (m === 0xda) { if (!sized) return null; let k = end; while (k + 1 < b.length && (b[k] !== 0xff || b[k + 1] === 0 || (b[k + 1] >= 0xd0 && b[k + 1] <= 0xd7))) k++; if (k + 1 >= b.length) return null; out.push(b.subarray(i, k)); drawn = true; i = k; continue; }
    if (m === 0xc4 || m === 0xdb || m === 0xdd || m <= 0xc2) out.push(b.subarray(i, end)); i = end;
  }
  if (!drawn || b[i] !== 0xff || b[i + 1] !== 0xd9) return null; out.push(Buffer.from([0xff, 0xd9])); return Buffer.concat(out);
}

export class Photos {
  constructor(dir) { this.dir = dir; this.list = {}; this.file = path.join(dir, 'list.json'); fs.mkdirSync(dir, { recursive: true }); let known = {}; try { known = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* the first photo is still to come */ } for (const f of fs.readdirSync(dir)) { const id = f.slice(0, -4); if (f.endsWith('.jpg') && NAME.test(id)) this.list[id] = { by: String(known?.[id]?.by || ''), at: Number(known?.[id]?.at) || Date.now() }; } }
  save() { fs.writeFileSync(this.file + '.new', JSON.stringify(this.list)); fs.renameSync(this.file + '.new', this.file); }
  has(id) { return NAME.test(id) && Object.hasOwn(this.list, id); }
  path(id) { return path.join(this.dir, id + '.jpg'); }
  /** Take in a photo from a player who already has these on their walls. */
  keep(who, raw, up) {
    if (raw.length > LARGEST) return { why: 'That photo is too large.' }; const b = jpeg(raw); if (!b) return { why: 'That is not a photo the game can use.' }; const id = crypto.createHash('sha256').update(b).digest('hex').slice(0, 20), hung = new Set(up); if (!hung.has(id) && hung.size >= WALLFUL) return { why: `You have ${WALLFUL} photos up. Take one down first.` };
    if (this.has(id)) { this.list[id].at = Date.now(); return { id }; } const mine = Object.entries(this.list).filter(([q, p]) => p.by === who && !hung.has(q)); if (mine.length >= LOOSE) return { why: 'That is a lot of photos. Try again in an hour.' }; if (Object.keys(this.list).length >= ALL) return { why: 'The city has no room for more photos right now.' };
    fs.writeFileSync(this.path(id) + '.new', b); fs.renameSync(this.path(id) + '.new', this.path(id)); this.list[id] = { by: who, at: Date.now() }; this.save(); return { id };
  }
  /** Throw away what has hung nowhere for an hour. */
  sweep(up, now = Date.now()) { const hung = new Set(up); let n = 0; for (const [id, p] of Object.entries(this.list)) if (!hung.has(id) && now - p.at > HOUR) { fs.rmSync(this.path(id), { force: true }); delete this.list[id]; n++; } else if (hung.has(id)) p.at = now; if (n) this.save(); return n; }
}
