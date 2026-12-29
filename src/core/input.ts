import { clamp } from './math';
import { settings } from './store';

export type Action = 'fire' | 'aim' | 'jump' | 'sprint' | 'crouch' | 'enter' | 'interact' | 'reload' | 'next' | 'prev' | 'horn' | 'lights' | 'map' | 'pause' | 'camera' | 'radio' | 'job' | 'yes' | 'no' | 'online' | 'chat' | 'phone' | 'walk' | 'power' | 'sight' | 'grab' | 'heroes' | 'whistle' | 'w1' | 'w2' | 'w3' | 'w4' | 'w5' | 'w6' | 'w7';
const KEYS: Record<string, Action> = { Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', ControlLeft: 'crouch', KeyF: 'enter', KeyE: 'interact', KeyR: 'reload', KeyQ: 'prev', KeyH: 'horn', KeyL: 'lights', KeyM: 'map', Escape: 'pause', KeyP: 'pause', KeyV: 'camera', KeyN: 'radio', KeyT: 'job', KeyY: 'yes', KeyX: 'no', KeyO: 'online', Enter: 'chat', KeyB: 'phone', KeyZ: 'walk', KeyG: 'power', KeyU: 'sight', KeyJ: 'grab', KeyK: 'heroes', KeyI: 'whistle', Digit1: 'w1', Digit2: 'w2', Digit3: 'w3', Digit4: 'w4', Digit5: 'w5', Digit6: 'w6', Digit7: 'w7' };
const PAD: [number, Action][] = [[0, 'jump'], [1, 'reload'], [2, 'interact'], [3, 'enter'], [4, 'prev'], [5, 'next'], [6, 'aim'], [7, 'fire'], [8, 'map'], [9, 'pause'], [10, 'sprint'], [11, 'horn'], [12, 'job'], [13, 'lights'], [14, 'radio'], [15, 'camera']];

export class Input {
  moveX = 0; moveY = 0; lookX = 0; lookY = 0; gas = 0; brake = 0; device: 'mouse' | 'pad' | 'touch' = 'mouse'; enabled = true; locked = false;
  touch = { x: 0, y: 0, held: new Set<Action>(), on: false };
  /** Actions that are put on hold, for as long as something like the phone is using their buttons. */ gate: ReadonlySet<Action> | null = null; /** A first look at each key press. Returning true keeps it from the game. */ steal: (e: KeyboardEvent) => boolean = () => false; private keys = new Set<string>(); private held = new Set<Action>(); private was = new Set<Action>(); private edge = new Set<Action>(); private mouse = new Set<number>(); private queued = new Set<Action>(); private dx = 0; private dy = 0; private wheel = 0; private dragging = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; if (this.steal(e)) { e.preventDefault(); return; } if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); const a = KEYS[e.code]; if (a) this.queued.add(a); } this.device = 'mouse'; });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.clear());
    el.addEventListener('mousedown', (e) => { if (this.touch.on) return; this.mouse.add(e.button); this.dragging = true; if (this.enabled) this.lock(); if (e.button === 0) this.queued.add('fire'); else if (e.button === 2) this.queued.add('aim'); }); addEventListener('mouseup', (e) => { this.mouse.delete(e.button); this.dragging = false; });
    addEventListener('mousemove', (e) => { if (this.locked || (this.dragging && this.enabled && !this.touch.on)) { this.dx += clamp(e.movementX, -140, 140); this.dy += clamp(e.movementY, -140, 140); } });
    addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true }); el.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (this.locked && !this.want) { document.exitPointerLock?.(); return; } if (!this.locked) this.onUnlock(); });
  }
  onUnlock: () => void = () => {};
  /** The browser may take a moment to hand over the mouse, and by then the phone or a menu can be open. */ private want = false;
  lock() { this.want = true; if (!this.locked && !this.touch.on) { try { const p = this.el.requestPointerLock?.() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* embedded views may refuse; dragging still turns the camera */ } } }
  unlock() { this.want = false; if (this.locked) document.exitPointerLock?.(); }
  clear() { this.keys.clear(); this.mouse.clear(); this.held.clear(); this.queued.clear(); this.touch.held.clear(); this.touch.x = this.touch.y = 0; this.dragging = false; }
  look(dx: number, dy: number) { this.dx += dx; this.dy += dy; }
  tap(a: Action) { this.queued.add(a); }
  forget(a: Action) { this.queued.delete(a); this.mouse.clear(); this.dragging = false; }
  poll(dt: number) {
    const k = this.keys, ax = (p: string[], n: string[]) => +p.some((c) => k.has(c)) - +n.some((c) => k.has(c)), s = settings.getState(), sens = 0.0023 * s.sens; let x = ax(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), y = ax(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']), lx = this.dx * sens, ly = this.dy * sens; this.dx = this.dy = 0; const now = new Set<Action>(this.touch.held);
    for (const c of k) if (KEYS[c]) now.add(KEYS[c]); if (this.mouse.has(0)) now.add('fire'); if (this.mouse.has(2)) now.add('aim'); this.gas = Math.max(0, y); this.brake = Math.max(0, -y);
    const pad = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected); if (pad) { const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), px = dz(pad.axes[0]), py = -dz(pad.axes[1]), rx = dz(pad.axes[2] || 0), ry = dz(pad.axes[3] || 0); if (px || py || rx || ry || pad.buttons.some((b) => b.pressed)) this.device = 'pad'; if (px || py) { x = px; y = py; } lx += rx * Math.abs(rx) * 3 * dt * s.sens; ly += ry * Math.abs(ry) * 2.1 * dt * s.sens; for (const [i, a] of PAD) if (pad.buttons[i]?.pressed) now.add(a); this.gas = Math.max(this.gas, pad.buttons[7]?.value || 0); this.brake = Math.max(this.brake, pad.buttons[6]?.value || 0); }
    if (this.touch.on) { this.device = 'touch'; if (this.touch.x || this.touch.y) { x = this.touch.x; y = this.touch.y; } if (now.has('sprint')) this.gas = 1; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.moveX = x; this.moveY = y; this.lookX = lx; this.lookY = ly * (s.invertY ? -1 : 1); if (this.wheel) { this.queued.add(this.wheel > 0 ? 'next' : 'prev'); this.wheel = 0; }
    this.edge.clear(); for (const a of now) if (!this.was.has(a)) this.edge.add(a); for (const a of this.queued) this.edge.add(a); this.queued.clear(); this.held = now; this.was = new Set(now);
  }
  down(a: Action) { return this.enabled && !this.gate?.has(a) && this.held.has(a); }
  hit(a: Action) { return this.enabled && !this.gate?.has(a) && this.edge.has(a); }
  raw(a: Action) { return this.edge.has(a); }
}
