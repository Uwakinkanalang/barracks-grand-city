import type { Action } from '../core/input';

/** What the player is doing, as far as the buttons on a phone care. */
export interface Now { seat: 'foot' | 'room' | 'drive' | 'ride'; /** Holding a gun that works here. */ gun: boolean; /** Owns more than their fists. */ armed: boolean; fight: boolean; /** Running with Flash. */ flash?: boolean; /** The rest of the buttons were asked for. */ more: boolean }
/** One round button. Its middle is `x` and `y` pixels from the right and the bottom of the screen. */
export interface Pad { icon: string; act: Action | 'gas' | 'brake' | 'more'; name: string; x: number; y: number; size: number }
/** The big button, with the others in two arcs around it, all within reach of one thumb. */
const MAIN = { x: 64, y: 62 }, SMALL = 52, NEAR = 93, FAR = 150;
const arc = (r: number, deg: number) => ({ x: Math.round(MAIN.x - r * Math.cos((deg * Math.PI) / 180)), y: Math.round(MAIN.y + r * Math.sin((deg * Math.PI) / 180)) });
const IN = [189, 153, 117, 81].map((d) => arc(NEAR, d)), OUT = [186, 163, 140, 117, 94].map((d) => arc(FAR, d));
type Entry = [string, Pad['act'], string];
export function buttons(n: Now): Pad[] {
  const list: Pad[] = [], put = (e: Entry | null, at: { x: number; y: number }, size = SMALL) => { if (e) list.push({ icon: e[0], act: e[1], name: e[2], ...at, size }); }, more: Entry = [n.more ? 'less' : 'more', 'more', n.more ? 'Fewer buttons' : 'More buttons'], view: Entry = ['view', 'camera', 'Change the view'], chat: Entry = ['chat', 'chat', 'Say something'], people: Entry = ['people', 'online', 'Players'];
  if (n.seat === 'foot') {
    const brawl = n.fight && !n.gun; put(n.gun ? ['fire', 'fire', 'Shoot'] : ['fist', 'fire', 'Punch'], MAIN, 88); put(['jump', 'jump', 'Jump'], IN[0]); put(n.gun ? ['aim', 'aim', 'Aim'] : brawl ? ['heavy', 'aim', 'Heavy blow'] : null, IN[1]); put(n.flash ? ['bolt', 'reload', 'Lightning dash'] : brawl ? ['dodge', 'reload', 'Dodge'] : n.armed ? ['next', 'next', 'Next weapon'] : null, IN[2]); put(more, IN[3]);
    if (n.more) ([['crouch', 'crouch', 'Crouch'], view, chat, people, n.flash ? (n.armed ? ['next', 'next', 'Next weapon'] : null) /* the dash button reloads first when that is needed */ : n.gun ? ['reload', 'reload', 'Reload'] : null] as (Entry | null)[]).forEach((e, i) => put(e, OUT[i]));
  } else if (n.seat === 'room') { put(more, IN[3]); if (n.more) [view, chat, people].forEach((e, i) => put(e, OUT[1 + i])); /* nothing to punch or jump on indoors */ } else if (n.seat === 'drive') {
    put(['gas', 'gas', 'Accelerate'], MAIN, 88); put(['brake', 'brake', 'Brake and reverse'], IN[0]); put(['hand', 'jump', 'Handbrake'], IN[1]); put(['out', 'enter', 'Get out'], IN[2]); put(more, IN[3]); put(['horn', 'horn', 'Horn'], OUT[0]); put(n.gun ? ['fire', 'fire', 'Shoot'] : null, OUT[1]); if (n.more) ([['radio', 'radio', 'Radio'], view, chat] as Entry[]).forEach((e, i) => put(e, OUT[2 + i]));
  } else { put(['out', 'enter', 'Get out'], MAIN, 88); put(more, IN[3]); if (n.more) ([['radio', 'radio', 'Radio'], view, chat, people] as Entry[]).forEach((e, i) => put(e, OUT[i])); }
  return list;
}
/** The square a button takes up on a screen of this size. */
export const boxOf = (b: Pad, W: number, H: number) => ({ x: W - b.x - b.size / 2, y: H - b.y - b.size / 2, w: b.size, h: b.size });
/** What else stands on the right: distance from the right and the top, width and height. */
export const FIXED = [{ n: 'pause', r: 12, t: 8, w: 42, h: 42 }, { n: 'phone', r: 62, t: 8, w: 42, h: 42 }, { n: 'map', r: 114, t: 8, w: 118, h: 87 }];
export const STICK = { l: 22, b: 20, d: 132 };
/** Whether the stick is pushed far enough to sprint. `far` is how far the finger is from the middle, where 1 is as fast as jogging gets. */
export const pushed = (far: number, was: boolean) => far > (was ? 1.1 : 1.5);
