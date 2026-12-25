import { afterEach, describe, expect, it, vi } from 'vitest';

/** The real input class on a stand-in page: just enough to send it mouse buttons and keys. */
async function pad() {
  const on: Record<string, ((e: any) => void)[]> = {}, listen = (t: string, f: (e: any) => void) => (on[t] ??= []).push(f), el: any = { addEventListener: listen, requestPointerLock() {} };
  vi.stubGlobal('addEventListener', listen); const doc = { addEventListener: listen, pointerLockElement: null as unknown, exitPointerLock: vi.fn() }; vi.stubGlobal('document', doc); vi.stubGlobal('navigator', {}); const { Input } = await import('../src/core/input'); const i = new Input(el); i.enabled = true;
  return { i, el, doc, send: (t: string, e: object = {}) => on[t]?.forEach((f) => f({ preventDefault() {}, target: null, ...e })) };
}
afterEach(() => vi.unstubAllGlobals());
describe('mouse buttons', () => {
  it.each([[0, 'fire'], [2, 'aim']] as const)('a click of button %i that starts and ends between two frames still counts as %s, once', async (button, action) => { const { i, send } = await pad(); i.poll(0.016); send('mousedown', { button }); send('mouseup', { button }); i.poll(0.016); expect(i.hit(action)).toBe(true); i.poll(0.016); expect(i.hit(action)).toBe(false); });
  it('holding the right button keeps aiming until it is let go', async () => { const { i, send } = await pad(); send('mousedown', { button: 2 }); i.poll(0.016); i.poll(0.016); expect(i.down('aim')).toBe(true); expect(i.hit('aim')).toBe(false); send('mouseup', { button: 2 }); i.poll(0.016); expect(i.down('aim')).toBe(false); });
});
describe('sharing the controls', () => {
  it('lets go of the mouse again if the browser hands it over after it stopped being wanted', async () => { const { i, el, doc, send } = await pad(); i.lock(); i.unlock(); expect(doc.exitPointerLock).not.toHaveBeenCalled(); doc.pointerLockElement = el; send('pointerlockchange'); expect(doc.exitPointerLock).toHaveBeenCalledTimes(1); doc.pointerLockElement = null; send('pointerlockchange'); i.lock(); doc.pointerLockElement = el; send('pointerlockchange'); expect(doc.exitPointerLock).toHaveBeenCalledTimes(1); expect(i.locked).toBe(true); });
  it('holds back only the buttons the phone is using, and gives them back', async () => { const { i, send } = await pad(); i.gate = new Set(['fire', 'chat'] as const); send('mousedown', { button: 0 }); send('keydown', { code: 'KeyW' }); send('keydown', { code: 'KeyE' }); i.poll(0.016); expect([i.hit('fire'), i.down('fire'), i.raw('fire'), i.hit('interact'), i.moveY]).toEqual([false, false, true, true, 1]); i.gate = null; expect(i.down('fire')).toBe(true); });
  it('never passes on a key that something else has taken', async () => { const { i, send } = await pad(); i.steal = (e) => e.code === 'ArrowUp'; send('keydown', { code: 'ArrowUp' }); i.poll(0.016); expect(i.moveY).toBe(0); send('keydown', { code: 'KeyW' }); i.poll(0.016); expect(i.moveY).toBe(1); });
});
