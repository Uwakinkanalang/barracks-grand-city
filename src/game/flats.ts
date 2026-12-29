import type { Poi } from '../world/citymap';
import type { Room } from '../world/interiors';
import { profile, saveGame } from '../core/store';
import { money } from '../core/math';
import { doorOf, homeOf, roomsIn, undoHome } from './economy';
import type { Game } from './game';
import type { Add } from './life';

const shown = (name: string) => (name.length > 14 ? name.slice(0, 13).trim() + '…' : name);
/** The apartment building: one door on the street, a hall behind it, and rooms along the hall that belong to one person each. */
export class Flats {
  private next = 0; private out = '';
  constructor(private g: Game) {}
  private poi(flat: string) { return this.g.city.pois.find((p) => p.id === flat)!; }
  /** Into the hall: from the street, or out of the room behind door `no`. */
  enter(q: Poi, no = 0) {
    const g = this.g; this.next = 0; this.out = ''; if (g.life.guest) g.net.send({ t: 'left' });
    g.enterRoom('flats', q, 'flats:' + q.id, () => { const s = no ? g.rooms.flats.spots?.['d' + no] : undefined; if (s) { const h = s.h + Math.PI; g.player.place(s.x, s.z, h, 0); g.cam.yaw = h; g.cam.snap(); } else g.hud.banner(q.name, 'Ten rooms, one each'); });
  }
  /** What there is to do in the hall, and at the door of a room that opens onto it. Says whether that was all. */
  inside(R: Room, add: Add, near: (x: number, z: number, r: number) => boolean): boolean {
    const g = this.g, [part, id, who] = g.player.inst.split(':'), homes = profile.getState().homes;
    if (part === 'home' || part === 'tour') {
      const h = homeOf(id); if (!h?.flat) return false; if (part === 'home' && who === 'me' && !homes[id]) { if (this.out !== id) { this.out = id; g.leaveRoom(); } return true; } // it turned out not to be theirs
      if (!near(R.door.x, R.door.z, 1.3)) return false; add('interact', 'Go out to the hall', () => this.enter(this.poi(h.flat!), h.no)); g.life.atDoor(R, add); return true;
    }
    if (part !== 'flats') return false; const rooms = roomsIn(id); if (g.time >= this.next) { this.next = g.time + 0.5; this.write(R, id); }
    if (near(R.door.x, R.door.z, 1.3)) { add('interact', 'Go out to the street', () => g.leaveRoom()); return true; }
    for (const h of rooms) { const s = R.spots?.['d' + h.no]; if (!s || !near(s.x, s.z, 0.95)) continue; const by = g.life.residents(h.id)[0], ask = () => { g.audio.knock(); g.menus.panel(g.life.home(h.id)); }; if (homes[h.id]) add('interact', 'Go into your room', () => g.life.enterHome(h.id, 'me', profile.getState().homes[h.id])); else add('interact', by ? `Visit ${by.name}, room ${h.no}` : `Room ${h.no} is free, ${money(h.price)}`, ask); break; } return true;
  }
  /** The numbers on the doors, and who lives behind them. */
  private write(R: Room, flat: string) {
    const own = profile.getState().homes, words: Record<string, string> = { title: this.poi(flat).name.toUpperCase() }, list: string[] = []; for (const h of roomsIn(flat)) { const name = own[h.id] ? 'You' : shown(this.g.life.residents(h.id)[0]?.name || 'Free'); words['n' + h.no] = String(h.no); words['w' + h.no] = name; list.push(`${h.no}  ${name}`); } words.list = list.join('\n'); R.write?.(words);
  }
  /** The city says that somebody else already lives there. */
  taken(id: string) { const g = this.g, h = homeOf(id); if (!h || !undoHome(id)) return; if (g.player.inst === `home:${id}:me`) { this.out = id; g.leaveRoom(); } g.audio.ui('bad'); g.hud.toast(`Somebody else lives in room ${h.no} of ${this.poi(doorOf(id)).name}. You have your money back.`, 'warn'); saveGame(); }
}
