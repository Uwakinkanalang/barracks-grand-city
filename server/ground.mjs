import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';

/**
 * Where something very big can walk: the whole city in squares of a few metres. The squares are baked from the same map the game draws; a test
 * compares the two, and says how to bake them again.
 */
export const CELL = 4, X0 = -1240, Z0 = -1200, WIDE = 620, HIGH = 480;
/** The most squares looked at for one way, and roughly how far that reaches in metres. */
const LOOK = 60000; export const FAR = 400;
const STEP = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]], /** Stepping over a house takes longer than a street. */ COST = [1, 5];

function read() { const o = new Uint8Array(WIDE * HIGH); try { const b = inflateRawSync(fs.readFileSync(new URL('./ground.bin', import.meta.url))); for (let i = 0; i < o.length; i++) o[i] = (b[i >> 2] >> ((i & 3) * 2)) & 3; } catch (e) { console.error('The map of the streets could not be read:', e.message); } return o; }
class Ground {
  squares = read(); g = new Float32Array(WIDE * HIGH); from = new Int32Array(WIDE * HIGH); seen = new Uint32Array(WIDE * HIGH); turn = 0;
  cell(x, z) { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); return i >= 0 && j >= 0 && i < WIDE && j < HIGH ? j * WIDE + i : -1; }
  /** 0 a street or a field, 1 something low, 2 something tall, 3 water or outside the city. */
  at(x, z) { const c = this.cell(x, z); return c < 0 || c !== c ? 3 : this.squares[c]; }
  spot(c) { return { x: X0 + ((c % WIDE) + 0.5) * CELL, z: Z0 + (Math.floor(c / WIDE) + 0.5) * CELL }; }
  /** Is there nothing taller than `most` on the straight line between two points? */
  clear(ax, az, bx, bz, most = 0) {
    let i = Math.floor((ax - X0) / CELL), j = Math.floor((az - Z0) / CELL); const I = Math.floor((bx - X0) / CELL), J = Math.floor((bz - Z0) / CELL), ok = (u, v) => u >= 0 && v >= 0 && u < WIDE && v < HIGH && this.squares[v * WIDE + u] <= most, dx = bx - ax, dz = bz - az, si = Math.sign(dx), sj = Math.sign(dz), di = dx ? CELL / Math.abs(dx) : Infinity, dj = dz ? CELL / Math.abs(dz) : Infinity;
    let ti = dx ? ((X0 + (i + (si > 0 ? 1 : 0)) * CELL - ax) / dx) : Infinity, tj = dz ? ((Z0 + (j + (sj > 0 ? 1 : 0)) * CELL - az) / dz) : Infinity; if (!ok(i, j)) return false; if (!(Math.abs(I - i) + Math.abs(J - j) < WIDE + HIGH)) return false;
    /* every square the line touches, also at the corners */ for (let n = Math.abs(I - i) + Math.abs(J - j); n > 0; n--) { if (Math.abs(ti - tj) < 1e-9) { if (!ok(i + si, j) || !ok(i, j + sj)) return false; i += si; j += sj; ti += di; tj += dj; n--; } else if (ti < tj) { i += si; ti += di; } else { j += sj; tj += dj; } if (!ok(i, j)) return false; } return true;
  }
  /** The closest open spot, or nothing within `r` metres. */
  near(x, z, r = 60) { if (this.at(x, z) === 0) return { x, z }; for (let k = 1; k * CELL <= r; k++) { let best = null, least = 1e9; for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue; const c = this.cell(x + i * CELL, z + j * CELL); if (c < 0 || this.squares[c] !== 0) continue; const s = this.spot(c), d = Math.hypot(s.x - x, s.z - z); if (d < least) { least = d; best = s; } } if (best) return best; } return null; }
  /** The way from one place to another, as the corners it goes around. If there is none, it ends as close as possible. */
  route(ax, az, bx, bz) {
    if (this.clear(ax, az, bx, bz)) return [{ x: bx, z: bz }]; const start = this.cell(ax, az), goal = this.cell(bx, bz), S = this.squares, T = ++this.turn; if (start < 0) return []; const gx = Math.min(WIDE - 1, Math.max(0, Math.floor((bx - X0) / CELL))), gz = Math.min(HIGH - 1, Math.max(0, Math.floor((bz - Z0) / CELL)));
    const h = (c) => { const i = Math.abs((c % WIDE) - gx), j = Math.abs(Math.floor(c / WIDE) - gz); return Math.max(i, j) + 0.414 * Math.min(i, j); }, heap = [start], F = [h(start)]; this.g[start] = 0; this.from[start] = -1; this.seen[start] = T; let best = start, least = F[0], n = 0;
    const push = (c, f) => { let i = heap.length; heap.push(c); F.push(f); while (i) { const p = (i - 1) >> 1; if (F[p] <= f) break; heap[i] = heap[p]; F[i] = F[p]; i = p; } heap[i] = c; F[i] = f; };
    const pop = () => { const top = heap[0], c = heap.pop(), f = F.pop(), l = heap.length; if (l) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= l) break; if (k + 1 < l && F[k + 1] < F[k]) k++; if (F[k] >= f) break; heap[i] = heap[k]; F[i] = F[k]; i = k; } heap[i] = c; F[i] = f; } return top; };
    while (heap.length && n++ < LOOK) {
      const f = F[0], c = pop(), e = h(c); if (f > this.g[c] + e + 1e-3) continue; if (e < least) { least = e; best = c; } if (c === goal) break; const x = c % WIDE, z = Math.floor(c / WIDE);
      for (const [i, j, w] of STEP) { const u = x + i, v = z + j; if (u < 0 || v < 0 || u >= WIDE || v >= HIGH) continue; const q = v * WIDE + u, k = S[q]; /* something that stands inside a wall may always walk out of it */ if (k > 1 && S[c] < 2) continue; if (i && j && S[c] < 2 && (S[z * WIDE + u] > 1 || S[v * WIDE + x] > 1)) continue; const g = this.g[c] + w * (COST[k] || 8); if (this.seen[q] === T && g >= this.g[q] - 1e-4) continue; this.seen[q] = T; this.g[q] = g; this.from[q] = c; push(q, g + h(q)); }
    }
    const l = []; for (let c = best; c >= 0 && c !== start; c = this.from[c]) l.push(this.spot(c)); l.reverse(); if (best === goal && l.length && S[goal] < 2) l[l.length - 1] = { x: bx, z: bz };
    /* leave out the corners that nothing stands in front of */ const out = []; let p = { x: ax, z: az }; for (let i = 0; i < l.length;) { let k = i; for (let j = Math.min(l.length - 1, i + 60); j > i; j--) if (this.clear(p.x, p.z, l[j].x, l[j].z)) { k = j; break; } out.push(l[k]); p = l[k]; i = k + 1; } return out;
  }
}
export const GROUND = new Ground();
