import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBuild } from '../server/build.mjs';
import { outdated } from '../src/net/version';

describe('a page that was opened before the last update', () => {
  it('is told apart by the name of the code it runs', () => { expect(outdated('iVffWeuJ', 'D3dYwH2W')).toBe(true); expect(outdated('D3dYwH2W', 'D3dYwH2W')).toBe(false); });
  it('is left alone when either side does not know its version', () => { expect(outdated('', 'D3dYwH2W')).toBe(false); expect(outdated('iVffWeuJ', '')).toBe(false); expect(outdated('iVffWeuJ', undefined)).toBe(false); expect(outdated('iVffWeuJ', 7)).toBe(false); });
  it('learns about an update that was put in place while the city kept running', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-')), page = (id: string) => fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><script type="module" crossorigin src="./assets/index-${id}.js"></script>`);
    const none = createBuild(dir); expect(none.id).toBe(''); page('iVffWeuJ'); expect(none.check()).toBe('iVffWeuJ'); const b = createBuild(dir); expect(b.id).toBe('iVffWeuJ'); page('D3dYwH2W-x'); fs.utimesSync(path.join(dir, 'index.html'), new Date(), new Date(Date.now() + 5000)); expect(b.check()).toBe('D3dYwH2W-x');
    fs.rmSync(path.join(dir, 'index.html')); expect(b.check()).toBe('D3dYwH2W-x'); fs.rmdirSync(dir);
  });
});
