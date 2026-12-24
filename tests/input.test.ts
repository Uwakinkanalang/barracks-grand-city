import { afterEach, describe, expect, it, vi } from 'vitest';

/** The real input class on a stand-in page: just enough to send it mouse buttons and keys. */
async function pad() {
  const on: Record<string, ((e: any) => void)[]> = {}, listen = (t: string, f: (e: any) => void) => (on[t] ??= []).push(f), el: any = { addEventListener: listen, requestPointerLock() {} };
  vi.stubGlobal('addEventListener', listen); vi.stubGlobal('document', { addEventListener: listen, pointerLockElement: null }); vi.stubGlobal('navigator', {}); const { Input } = await import('../src/core/input'); const i = new Input(el); i.enabled = true;
  return { i, send: (t: string, e: object = {}) => on[t]?.forEach((f) => f({ preventDefault() {}, target: null, ...e })) };
}
afterEach(() => vi.unstubAllGlobals());
describe('mouse buttons', () => {
  it.each([[0, 'fire'], [2, 'aim']] as const)('a click of button %i that starts and ends between two frames still counts as %s, once', async (button, action) => { const { i, send } = await pad(); i.poll(0.016); send('mousedown', { button }); send('mouseup', { button }); i.poll(0.016); expect(i.hit(action)).toBe(true); i.poll(0.016); expect(i.hit(action)).toBe(false); });
  it('holding the right button keeps aiming until it is let go', async () => { const { i, send } = await pad(); send('mousedown', { button: 2 }); i.poll(0.016); i.poll(0.016); expect(i.down('aim')).toBe(true); expect(i.hit('aim')).toBe(false); send('mouseup', { button: 2 }); i.poll(0.016); expect(i.down('aim')).toBe(false); });
});
