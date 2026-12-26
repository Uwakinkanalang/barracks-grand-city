import { damp } from '../core/math';
import type { Remote } from '../net/net';
import type { Room, RoomKind } from '../world/interiors';
import { ASLEEP, NESTLE, SIT, abed, beside, crossed, lane, type Bed } from './bed';
import type { Game } from './game';
import type { Pin } from './player';

/** Which half of a bed someone has, and whom they cuddle with. */
const placeOf = (tie: string) => { const [, half, id] = tie.split(':'); return { half: Number(half) || 0, with: id || '' }; }, inBed = (tie: string) => tie.startsWith('bed:');

/** Going to bed and staying there for as long as the player likes, on their own or with one other player, side by side or in each other's arms. */
export class Slumber {
  private bed: Bed | null = null; private x = 0; private low = 0; private t = 0; private rested = false; private lost = 0; private rising = false; /** The way out of bed, once they are on it. */ private exit: { side: Bed; cut: boolean } | null = null;
  constructor(private g: Game) {}
  private get place() { return placeOf(this.g.company.tie); }
  /** Whoever else lies in the bed of this room. */
  private get mate(): Remote | null { const N = this.g.net; if (N.on) for (const r of N.remotes.values()) if (inBed(r.tie) && r.inst === N.here) return r; return null; }
  get prompt() { const m = this.mate; return m ? `Lie down next to ${m.name}` : 'Sleep'; }
  /** The player wants to sleep. Online the city says whether there is room, after asking anyone who is already in bed. */
  want(R: Room) { const g = this.g; if (!g.net.on) return this.lie(R); g.company.loose(); g.net.send({ t: 'bed' }); }
  /** The city gave the player a place, moved them over, or says who holds whom. */
  tied(was: string) {
    const g = this.g, p = g.player, now = g.company.tie; if (!inBed(now)) return; this.lost = 0; if (!this.bed) { const R = p.interior ? g.rooms[p.interior as RoomKind] : null, b = R?.bed, at = b && beside(b); if (b && at && p.alive && !g.tasks.now && !p.vehicle && Math.hypot(p.x - at.x, p.z - at.z) < 1.8) return this.lie(R!); g.company.loose(); g.hud.toast('You walked away from the bed'); return; }
    const a = inBed(was) ? placeOf(was).with : '', b = this.place.with; if (b && b !== a) { g.audio.rustle(1); g.hud.strikes.heart(p.x, p.y + 0.9, p.z - 0.5); g.hud.toast(`You are cuddling with ${g.net.nameOf(b)}`, 'good'); } else if (a && !b) g.hud.toast(`${g.net.nameOf(a)} let go`);
  }
  /** There is no place in the bed after all. */
  refused() { if (this.bed && !this.rising && !this.g.company.tie) this.g.tasks.tap(); }
  private get held() { const m = this.mate; return !!m && this.place.with === m.id; }
  private goal(b: Bed) { return lane(b, this.place.half as 0 | 1, !!this.mate, this.held); }
  private move(pin: Pin, to: number, b: Bed) { const g = this.g; if (crossed(this.t, to, 1.2) || crossed(this.t, to, 2.75)) g.audio.rustle(crossed(this.t, to, 2.75) ? 1 : 0.6); this.t = to; Object.assign(pin, abed(b, to, this.x, this.low)); }
  private lie(R: Room) {
    const g = this.g, b = R.bed!; g.kitchen.packUp(); this.x = this.goal(b); const pin = abed(b, 0, this.x); this.t = this.low = 0; this.rested = this.rising = false; this.exit = null; this.lost = 0;
    g.tasks.start({ label: 'Get up', pin, view: Math.atan2(-b.side * 0.62, -0.78) - pin.h, done: () => this.rise(pin), quit: () => this.out(), also: () => this.offer(), tick: (dt) => {
      if (this.t > SIT) { this.x = damp(this.x, this.goal(b), 1.8, dt); this.low = damp(this.low, this.held && !this.place.half ? NESTLE : 0, 1.8, dt); } this.move(pin, this.t + dt, b); if (this.rested || this.t < ASLEEP + 0.9) return; this.rested = true; g.fade(0, 1); g.after(0.8, () => { const from = g.hour; g.rest(); g.hud.night(from, g.hour); }); g.after(2.3, () => g.fade(1, 0));
    } }); if (g.tasks.now?.pin !== pin) return g.company.loose(); this.bed = b; g.cam.pitch = -0.34;
  }
  /** The side to get up on: never across someone else. Where the far side stands against the wall, the picture goes dark for a moment instead. */
  private way(b: Bed) { const far = this.place.half === 1 && !!this.mate; return { side: far && b.both ? { ...b, side: -b.side as 1 | -1 } : b, cut: far && !b.both }; }
  private rise(pin: Pin) {
    const g = this.g, b = this.bed; if (!b) return; if (this.t < 1.2) return this.out(); this.part(); this.rising = true; const { side, cut } = (this.exit = this.way(b)), out = () => this.out(); g.audio.rustle(1);
    if (cut) { g.fade(0, 1); g.tasks.start({ label: 'Getting up', secs: 0.4, pin, done: out, quit: out }); return; } this.t = Math.min(this.t, ASLEEP); g.tasks.start({ label: 'Getting up', pin, tick: (dt) => { this.move(pin, this.t - dt, side); if (this.t <= 0.6) g.tasks.cancel(); }, done: out, quit: out });
  }
  private out() { const g = this.g, b = this.bed; if (!b) return; const { side, cut } = this.exit || this.way(b), q = beside(side); this.bed = null; this.rising = false; this.exit = null; g.player.getUp(q.x, q.z, cut); if (cut) g.fade(1, 0); g.company.loose(); }
  // ------------------------------------------------------------ in each other's arms
  private offer() { const m = this.mate, w = this.place.with; if (!m || this.t < ASLEEP) return null; return w ? { text: `Let go of ${this.g.net.nameOf(w)}`, act: () => this.part() } : m.rig.stance === 'asleep' ? { text: `Cuddle with ${m.name}`, act: () => this.g.net.send({ t: 'greet', to: m.id, kind: 'cuddle' }) } : null; }
  private part() { const g = this.g, q = this.place; if (!q.with) return; g.company.tie = `bed:${q.half}`; g.net.send({ t: 'apart' }); }
  update(dt: number) {
    const g = this.g, p = g.player, N = g.net, side = (p.interior && g.rooms[p.interior as RoomKind]?.bed?.side) || 1, hold = (tie: string, stance: string) => { const q = placeOf(tie); return inBed(tie) && q.with && stance === 'asleep' ? (q.half ? 1 : -2) * side : 0; };
    p.rig.snug = hold(g.company.tie, p.rig.stance); for (const r of N.remotes.values()) r.rig.snug = hold(r.tie, r.rig.stance);
    /* after an interruption, ask for the same bed again */ if (this.bed && !this.rising && N.on && !g.company.tie) { this.lost += dt; if (this.lost > 2) { this.lost = -8; N.send({ t: 'bed', again: true }); } }
  }
}
