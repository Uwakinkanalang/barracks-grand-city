import { settings } from '../core/store';
import type { Remote } from '../net/net';
import type { Blow } from '../render/moves';
import { WEAPONS } from './combat';
import type { Game } from './game';

/** A blow as it travels between players: who, with what, how hard, which way, and what it does to their balance. */
export interface Struck { from: string; to: string; w: string; d: number; x: number; z: number; push: number; lift: number; stun: number }
/** Seconds two people count as fighting each other after the last blow. */
const GRUDGE = 12;
/** Players take less from each other than locals do, so a fight lasts longer than two punches. */
const FIST = 0.8, SHOT = 0.5;
export const BULLET = { push: 0, lift: 0, stun: 0, stop: 0 } as Blow;

/** Everything the player does to and with other players. The city has the last word on all of it. */
export class Company {
  private rivals = new Map<string, number>(); private told = 0; /** Who is knocking the player out at this very moment. */ felled = '';
  constructor(private g: Game) {}
  /** Other players on foot in the street, close enough to touch or aim at. */
  near(m = 8) { const g = this.g; return g.net.on && !g.player.interior ? [...g.net.remotes.values()].filter((r) => this.open(r) && Math.abs(r.x - g.player.x) < m && Math.abs(r.z - g.player.z) < m) : []; }
  /** Out in the open and still standing. */
  open(r: Remote) { return !r.car && r.hp !== 0 && r.inst === '' && this.g.net.here === ''; }
  foe(r: Remote) { return this.rivals.has(r.id); }
  /** Someone the player is fighting is within this many metres. */
  hot(m: number) { const p = this.g.player; return this.near(m).some((r) => this.foe(r) && Math.hypot(r.x - p.x, r.z - p.z) < m); }
  private peaceful(r: Remote) {
    const me = settings.getState().calm; if (!me && !this.g.net.people.get(r.id)?.calm) return false; if (this.told <= 0) { this.told = 6; this.g.hud.toast(me ? 'You keep out of fights with other players. You can change that in the settings.' : `${r.name} keeps out of fights`); } return true;
  }
  /** Hit another player. False when nothing comes of it. */
  strike(r: Remote, d: number, x: number, z: number, b: Pick<Blow, 'push' | 'stun'> & { lift?: number }, w: string) {
    if (this.peaceful(r)) return false; const gun = WEAPONS[w as 'fists'].mag > 0, n = d * (gun ? SHOT : FIST); this.rivals.set(r.id, GRUDGE); this.g.net.send({ t: 'hit', to: r.id, w, d: Math.round(n * 10) / 10, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, push: b.push, lift: b.lift || 0, stun: b.stun }); r.flinch(b.lift || 0, b.stun); return true;
  }
  /** Word of a blow: on the player, or on someone nearby. */
  hear(m: Struck) {
    const g = this.g, p = g.player, by = g.net.remotes.get(m.from), gun = WEAPONS[m.w as 'fists']?.mag > 0, big = m.lift > 0 || m.stun > 0.5; if (m.to !== g.net.me) { const r = g.net.remotes.get(m.to); if (r) { r.flinch(m.lift, m.stun); this.show(r.x, r.y, r.z, m, gun, big); } return; }
    if (!p.alive) return; this.rivals.set(m.from, GRUDGE); if (!gun && g.fight.safe) { g.fight.slipped(); g.audio.whoosh(); return; } this.show(p.x, p.y, p.z, m, gun, big); this.felled = g.net.nameOf(m.from); p.struck(m, by?.x ?? p.x - m.x, by?.z ?? p.z - m.z); this.felled = '';
  }
  private show(x: number, y: number, z: number, m: Struck, gun: boolean, big: boolean) { const g = this.g, hx = x - m.x * 0.25, hz = z - m.z * 0.25; if (gun) return g.fx.dust(hx, y + 1.25, hz, 4, [0.42, 0.08, 0.07], 1.2, 0.28); g.fx.impact(hx, y + 1.25, hz, [1, 0.85, 0.6], big ? 1.6 : 1); g.audio.strike(big, m.w !== 'fists', x, z); }
  update(dt: number) { this.told -= dt; for (const [id, t] of this.rivals) if (t - dt <= 0 || !this.g.net.remotes.has(id)) this.rivals.delete(id); else this.rivals.set(id, t - dt); }
}
