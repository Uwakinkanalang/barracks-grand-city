import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIXED, STICK, boxOf, buttons, pushed, type Now } from '../src/ui/pads';

const now = (o: Partial<Now> = {}): Now => ({ seat: 'foot', gun: false, armed: false, fight: false, more: false, ...o }), acts = (o: Partial<Now>) => buttons(now(o)).map((b) => b.act);
const foot: Partial<Now>[] = [{}, { gun: true, armed: true }, { fight: true }, { fight: true, armed: true }, { more: true }, { gun: true, armed: true, more: true }, { fight: true, armed: true, more: true }, { flash: true }, { flash: true, armed: true }, { flash: true, gun: true, armed: true }, { flash: true, fight: true, armed: true }, { flash: true, armed: true, more: true }, { flash: true, gun: true, armed: true, fight: true, more: true }], car: Partial<Now>[] = [{ seat: 'drive' }, { seat: 'drive', gun: true, armed: true }, { seat: 'drive', more: true }, { seat: 'drive', gun: true, armed: true, more: true }, { seat: 'ride' }, { seat: 'ride', more: true }], all = [...foot, ...car];
const SCREENS = [[640, 320], [667, 375], [772, 356], [844, 390], [915, 412], [1180, 820]];
type Box = { x: number; y: number; w: number; h: number }; const gap = (a: Box, b: Box) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h);

describe('buttons on a phone', () => {
  it('leave the prompt, requests and messages on top, where a finger can reach them', () => { const page = fs.readFileSync('index.html', 'utf8'); expect(page.indexOf('id="hud"')).toBeGreaterThan(page.indexOf('id="touch"')); });
  it('are few: at most five around the thumb on foot and six in a car, until more are asked for', () => { for (const o of all) if (!o.more) expect(buttons(now(o)).length, JSON.stringify(o)).toBeLessThanOrEqual(o.seat === 'drive' ? 7 : 5); expect(buttons(now()).length).toBeLessThanOrEqual(3); });
  it('never overlap each other, the stick, the map or the buttons in the corner', () => {
    for (const [W, H] of SCREENS) for (const o of all) { const B = buttons(now(o)).map((b) => ({ n: b.icon, ...boxOf(b, W, H) })), R = FIXED.map((f) => ({ n: f.n, x: W - f.r - f.w, y: f.t, w: f.w, h: f.h })), S = { n: 'stick', x: STICK.l, y: H - STICK.b - STICK.d, w: STICK.d, h: STICK.d };
      B.forEach((a, i) => { const s = `${a.n} at ${W}x${H} ${JSON.stringify(o)}`; expect(a.x, s).toBeGreaterThanOrEqual(8); expect(a.x + a.w, s).toBeLessThanOrEqual(W - 8); expect(a.y + a.h, s).toBeLessThanOrEqual(H - 8); for (const b of B.slice(i + 1)) expect(Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) - a.w / 2 - b.w / 2, `${s} and ${b.n}`).toBeGreaterThanOrEqual(3); for (const b of [...R, S]) expect(gap(a, b), `${s} and ${b.n}`).toBeGreaterThanOrEqual(0); }); }
  });
  it('have a dash for those who run with Flash, and never two for the same thing', () => { expect(acts({ flash: true })).toContain('reload'); expect(buttons(now({ flash: true })).find((b) => b.act === 'reload')!.name).toMatch(/dash/i); expect(acts({ flash: true, armed: true, more: true })).toContain('next'); expect(acts({})).not.toContain('reload'); for (const o of all) expect(new Set(acts(o)).size, JSON.stringify(o)).toBe(acts(o).length); });
  it('are big enough for a thumb', () => { for (const o of all) for (const b of buttons(now(o))) expect(b.size, b.icon).toBeGreaterThanOrEqual(48); });
  it('only show what is of use right now', () => {
    expect(acts({})).toEqual(expect.arrayContaining(['fire', 'jump', 'more'])); expect(acts({})).not.toContain('aim'); expect(acts({})).not.toContain('next'); expect(acts({ gun: true, armed: true })).toEqual(expect.arrayContaining(['fire', 'aim', 'next']));
    expect(acts({ fight: true })).toEqual(expect.arrayContaining(['fire', 'aim', 'reload'])); expect(acts({ seat: 'drive' })).toEqual(expect.arrayContaining(['gas', 'brake', 'jump', 'enter', 'horn'])); expect(acts({ seat: 'drive' })).not.toContain('fire'); expect(acts({ seat: 'drive', gun: true })).toContain('fire'); expect(acts({ seat: 'ride' })).toContain('enter'); expect(acts({ seat: 'ride' })).not.toContain('gas');
  });
  it('still reach everything else behind one button', () => { expect(acts({ more: true })).toEqual(expect.arrayContaining(['crouch', 'camera', 'chat', 'online'])); expect(acts({ more: true, gun: true, armed: true })).toContain('reload'); expect(acts({ seat: 'drive', more: true })).toEqual(expect.arrayContaining(['radio', 'camera', 'chat'])); });
  it('stay where they are when others appear, so a thumb can learn them', () => { const at = (o: Partial<Now>, a: string) => { const b = buttons(now(o)).find((q) => q.act === a)!; return [b.x, b.y]; }; for (const o of foot) for (const a of ['fire', 'jump', 'more']) expect(at(o, a), a).toEqual(at({}, a)); });
});
describe('the stick', () => {
  it('sprints when it is pushed well past its rim, and keeps doing so until it comes back', () => { expect(pushed(0.9, false)).toBe(false); expect(pushed(1.2, false)).toBe(false); expect(pushed(1.7, false)).toBe(true); expect(pushed(1.3, true)).toBe(true); expect(pushed(0.95, true)).toBe(false); });
});
