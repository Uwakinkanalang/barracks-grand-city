import { damp } from '../core/math';
import type { Remote } from '../net/net';
import type { Room, RoomKind } from '../world/interiors';
import { ASLEEP, NESTLE, RAISED, SIT, abed, beside, crossed, headward, lane, level, type Bed } from './bed';
import type { Game } from './game';
import type { Pin } from './player';

/** Which half of a bed someone has, whom they cuddle with, and whether they are kissing. */
const placeOf = (tie: string) => { const [, half, id, kiss] = tie.split(':'); return { half: Number(half) || 0, with: id || '', kiss: !!id && kiss === 'kiss' }; }, inBed = (tie: string) => tie.startsWith('bed:');

/** Going to bed and staying there for as long as the player likes, on their own or with one other player, side by side or in each other's arms. */
export class Slumber {
  private bed: Bed | null = null; private x = 0; private low = 0; private up = 0; private hearts = 0; private t = 0; private rested = false; private lost = 0; private rising = false; /** The way out of bed, once they are on it. */ private exit: { side: Bed; cut: boolean } | null = null;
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
    const old = placeOf(inBed(was) ? was : 'bed:0'), a = old.with, b = this.place.with; if (b && (b !== a || (this.place.kiss && !old.kiss))) { g.audio.rustle(1); const up = headward(this.bed, 0.5); g.hud.strikes.heart(p.x + up.x, p.y + 0.9, p.z + up.z); this.hearts = 2.5; g.hud.toast(`You are ${this.place.kiss ? 'kissing' : 'cuddling with'} ${g.net.nameOf(b)}`, 'good'); } else if (a && !b) g.hud.toast(old.kiss ? 'You lie side by side again' : `${g.net.nameOf(a)} let go`);
  }
  /** There is no place in the bed after all. */
  refused() { if (this.bed && !this.rising && !this.g.company.tie) this.g.tasks.tap(); }
  private get held() { const m = this.mate; return !!m && this.place.with === m.id; }
  private goal(b: Bed) { return lane(b, this.place.half as 0 | 1, !!this.mate, this.kissing ? 'kiss' : this.held); }
  private get kissing() { return this.held && this.place.kiss; }
  private move(pin: Pin, to: number, b: Bed) { const g = this.g; if (crossed(this.t, to, 1.2) || crossed(this.t, to, 2.75)) g.audio.rustle(crossed(this.t, to, 2.75) ? 1 : 0.6); this.t = to; Object.assign(pin, abed(b, to, this.x, this.low, this.up)); }
  private lie(R: Room) {
    const g = this.g, b = R.bed!; g.kitchen.packUp(); this.x = this.goal(b); const pin = abed(b, 0, this.x); this.t = this.low = this.up = 0; this.rested = this.rising = false; this.exit = null; this.lost = 0;
    g.tasks.start({ label: 'Get up', pin, view: Math.atan2(-b.side * 0.62, -0.78) + (b.rot || 0) - pin.h, done: () => this.rise(pin), quit: () => this.out(), also: () => this.offer(), tick: (dt) => {
      if (this.t > SIT) { this.x = damp(this.x, this.goal(b), 1.8, dt); const kiss = this.kissing, nestle = this.held && !kiss && !this.place.half; this.low = damp(this.low, kiss ? level(g.player.look.scale) : nestle ? NESTLE : 0, 1.8, dt); this.up = damp(this.up, kiss ? RAISED : nestle ? NESTLE * 0.4 : 0, 1.8, dt); if (kiss && (this.hearts -= dt) < 0) { this.hearts = 3.5; const up = headward(b, 0.6); g.hud.strikes.heart(g.player.x + up.x, g.player.y + 0.9, g.player.z + up.z); } } this.move(pin, this.t + dt, b); if (this.rested || this.t < ASLEEP + 0.9) return; this.rested = true; if (g.net.on) return g.rest(); /* the clock belongs to everyone, so no night goes by */ g.fade(0, 1); g.after(0.8, () => { const from = g.hour; g.rest(); g.hud.night(from, g.hour); }); g.after(2.3, () => g.fade(1, 0));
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
  private offer() { const m = this.mate, w = this.place.with; if (!m || this.t < ASLEEP) return null; const ask = (kind: 'cuddle' | 'smooch') => () => this.g.net.send({ t: 'greet', to: m.id, kind }), kiss = { text: `Kiss ${m.name}`, act: ask('smooch') };
    return this.place.kiss ? { text: 'Stop kissing', act: () => this.part() } : w ? [{ text: `Let go of ${this.g.net.nameOf(w)}`, act: () => this.part() }, kiss] : m.rig.stance === 'asleep' ? [{ text: `Cuddle with ${m.name}`, act: ask('cuddle') }, kiss] : null; }
  private part() { const g = this.g, q = this.place; if (!q.with) return; g.company.tie = `bed:${q.half}`; g.net.send({ t: 'apart' }); }
  update(dt: number) {
    const g = this.g, p = g.player, N = g.net, side = (p.interior && g.rooms[p.interior as RoomKind]?.bed?.side) || 1, hold = (tie: string, stance: string) => { const q = placeOf(tie); return inBed(tie) && q.with && stance === 'asleep' ? (q.kiss ? (q.half ? 3 : -3) : q.half ? 1 : -2) * side : 0; };
    p.rig.snug = hold(g.company.tie, p.rig.stance); for (const r of N.remotes.values()) r.rig.snug = hold(r.tie, r.rig.stance);
    /* after an interruption, ask for the same bed again */ if (this.bed && !this.rising && N.on && !g.company.tie) { this.lost += dt; if (this.lost > 2) { this.lost = -8; N.send({ t: 'bed', again: true }); } }
  }
}
