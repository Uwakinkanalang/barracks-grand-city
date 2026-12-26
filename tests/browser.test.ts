import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every file the game loads in a browser, following its imports. Imports of types alone disappear when it is built. */
function loaded(from: string) {
  const seen = new Map<string, string[]>(), next = [path.resolve(from)]; while (next.length) {
    const f = next.pop()!; if (seen.has(f)) continue; const text = fs.readFileSync(f, 'utf8'), list = [...text.matchAll(/^(?:import|export)\s(?!type\b)[^'"]*?from\s*['"]([^'"]+)['"]|^import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm)].map((m) => m[1] || m[2] || m[3]); seen.set(f, list.filter((q) => !q.startsWith('.')));
    for (const q of list) if (q.startsWith('.')) { const at = path.resolve(path.dirname(f), q), hit = [at, `${at}.ts`, `${at}.mjs`, path.join(at, 'index.ts')].find((p) => fs.existsSync(p) && fs.statSync(p).isFile()); if (hit && /\.(ts|mjs)$/.test(hit)) next.push(hit); }
  } return seen;
}
describe('what a browser gets', () => {
  it('has nothing in it that only works on the server', () => {
    const all = loaded('src/main.ts'); expect(all.size).toBeGreaterThan(60); const bad = [...all].flatMap(([f, l]) => l.filter((q) => q.startsWith('node:') || ['fs', 'path', 'crypto', 'http', 'ws'].includes(q)).map((q) => `${path.basename(f)} needs ${q}`)); expect(bad).toEqual([]);
  });
});
