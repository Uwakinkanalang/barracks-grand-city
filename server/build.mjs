import fs from 'node:fs';
import path from 'node:path';

/** Which version of the game this server hands out: the name of its code, which changes with every build. Pages that were opened earlier compare it with their own. */
export function createBuild(root) {
  const file = path.join(root, 'index.html'); let id = '', at = 0;
  const check = () => { try { const t = fs.statSync(file).mtimeMs; if (t !== at) { const n = /assets\/index-([\w-]+)\.js/.exec(fs.readFileSync(file, 'utf8'))?.[1]; if (n) { id = n; at = t; } } } catch { /* a new build is being put in place */ } return id; };
  check(); return { check, get id() { return id; } };
}
