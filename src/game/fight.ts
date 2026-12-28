import { clamp, dampAngle, rand, wrapAngle } from '../core/math';
import { DODGE, MOVES, SETS, type Blow, type Move } from '../render/moves';
import { WEAPONS } from './combat';
import { focusSlow, punchPower } from './economy';
import type { Game } from './game';
import type { Remote } from '../net/net';
import type { Npc } from './npc';

/** Anyone who can be fought: people of the city, and other players. */
export type Rival = Npc | Remote;
const local = (n: Rival): n is Npc => 'kind' in n;

const SIGHT = 5.4, LUNGE = 3.4, SAFE = 0.32, DIVE = -17;
/** Hand-to-hand fighting for the player: chains, launchers, air hits, slams and dodges. Poses and timings live in render/moves.ts. */
export class Fight {
  move: Move | null = null; /** Speed the fight gives the player while busy; `vy` counts only while `hang` lasts. */ vx = 0; vz = 0; vy = 0; hang = 0; /** How fast someone who flies goes up or down to reach their target. */ climb = 0; combo = 0; /** Seconds until the player relaxes out of a fighting stance. */ heat = 0; target: Rival | null = null;
  private t = 0; private blow = 0; private arc = 0; private chain = 0; private airs = 0; private rest = 9; private want: '' | 'light' | 'heavy' = ''; private wantT = 0; private comboT = 0; private slip = 0; private dx = 0; private dz = 1; private face = 0; private push = 0; private pushT = 0; private diving = false; private lucky = false; private calm = 0;
  constructor(private g: Game) {}
  get busy() { return !!this.move || this.slip > 0; }
  get dodging() { return this.slip > 0; }
  /** Nothing lands on the player during the first part of a dodge. */
  get safe() { return this.slip > DODGE.dur - SAFE; }
  /** Off the ground, including the first instant of a launch. */
  private get aloft() { return this.g.player.stance === 'air' || (this.hang > 0 && this.vy > -2); }
  /** Kept up by the power to fly, so nothing here makes them fall. */
  private get flying() { const p = this.g.player; return (!!p.cheat?.fly || !!p.aloft) && p.stance === 'air'; }
  /** Enemies take turns, so a crowd can be read and dodged. True when this one may swing now. */
  turn() { if (this.calm > 0) return false; this.calm = 0.62; return true; }
  press(kind: 'light' | 'heavy') { this.want = kind; this.wantT = 0.3; }
  stop() { this.combo = 0; this.move = null; this.slip = this.hang = this.vx = this.vz = 0; this.want = ''; this.diving = false; this.target = null; }
  /** Step out of the way: where the player is steering, or backwards when standing still. */
  dodge(mx: number, mz: number) {
    const p = this.g.player, m = Math.hypot(mx, mz); if (this.slip > 0 || p.stance !== 'ground' || (this.move && this.t < Math.min(0.12, this.move.next))) return false;
    if (m > 0.2) { this.dx = mx / m; this.dz = mz / m; } else { this.dx = -Math.sin(p.heading); this.dz = -Math.cos(p.heading); } this.move = null; this.want = ''; this.hang = 0; this.chain = 0; this.lucky = false; this.slip = DODGE.dur; this.face = m > 0.2 ? Math.atan2(this.dx, this.dz) : p.heading; this.heat = Math.max(this.heat, 2); p.acts++; p.rig.play(DODGE); this.g.audio.swing(0.6); this.g.fx.dust(p.x, p.y + 0.1, p.z, 5, [0.62, 0.58, 0.5], 1.6, 0.5); return true;
  }
  /** An attack just missed because of a dodge: reward good timing with a moment of slow motion. */
  slipped() { if (this.lucky) return; this.lucky = true; this.g.slow(0.3, 0.4 * focusSlow()); this.g.hud.strikes.shout('Dodged'); this.g.audio.ui('check'); }
  update(dt: number, can: boolean, mx: number, mz: number) {
    const g = this.g, p = g.player; this.calm -= dt; if ((this.comboT -= dt) < 0 && this.combo) { this.combo = 0; g.hud.strikes.combo(0, ''); } this.heat = Math.max(0, this.heat - dt); p.rig.guard = can && this.heat > 0 ? 1 : 0; if (!can) { if (this.busy) { this.stop(); p.rig.clip = null; } this.want = ''; this.hang = 0; return; }
    if ((this.wantT -= dt) < 0) this.want = ''; this.rest += dt; if (this.rest > 0.45 && !this.move) this.chain = 0; if (p.stance === 'ground' && !this.move) this.airs = 0;
    if (this.slip > 0) { this.slip = Math.max(0, this.slip - dt); const k = this.slip / DODGE.dur; this.vx = this.dx * 10.5 * k; this.vz = this.dz * 10.5 * k; p.heading = dampAngle(p.heading, this.face, 20, dt); if (this.want && this.slip < 0.2) { this.slip = 0; this.begin(MOVES[this.set.dash], mx, mz); } return; }
    if (this.hang > 0) { this.hang -= dt; this.vy -= (this.vy > 0 ? 21 : 3) * dt; }
    if (this.move) this.advance(dt); if (this.want && (!this.move || this.t >= this.move.next)) this.begin(this.choose(this.want), mx, mz); else if (this.move && this.t >= this.move.dur) { this.move = null; this.rest = this.vx = this.vz = 0; }
  }
  private get set() { const w = this.g.player.weapon; return SETS[w === 'bat' || w === 'blade' ? w : 'fists']; }
  private choose(kind: 'light' | 'heavy'): Move {
    const S = this.set, p = this.g.player; if (this.flying) return MOVES[kind === 'heavy' ? S.dash : S.air[this.airs++ % S.air.length]]; if (this.aloft) return MOVES[kind === 'heavy' || this.airs >= S.air.length ? S.slam : S.air[this.airs++]]; this.airs = 0;
    if (kind === 'heavy') { this.chain = 0; return MOVES[S.launch]; } if (!this.move && p.speed > 5.6) { this.chain = 1; return MOVES[S.dash]; } const id = S.light[this.chain]; this.chain = (this.chain + 1) % S.light.length; return MOVES[id];
  }
  /** Someone still standing, or a body that has not come down yet. */
  private open(n: Rival) { return !local(n) ? this.g.company.open(n) : n.kind !== 'actor' && !n.gone && (n.state !== 'dead' || n.aloft); }
  /** The best person to go for: near, roughly where the player is steering, and looking for trouble. Bystanders only when right in front. */
  private pick(mx: number, mz: number, m0: Move): Rival | null {
    const g = this.g, p = g.player, m = Math.hypot(mx, mz), a0 = m > 0.2 ? Math.atan2(mx, mz) : p.heading; let best: Rival | null = null, bs = 1e9;
    for (const n of [...g.npcs, ...g.company.near()]) { if (!this.open(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz), foe = local(n) ? n.angry || n.kind === 'spar' || n.kind === 'thief' : g.company.foe(n); if (d > (foe ? SIGHT : 2.1) || Math.abs(n.y - p.y) > (this.flying ? (foe ? SIGHT : 2.1) : m0.air && !m0.blows[0].drop ? 1.5 : 3.2)) continue; const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - a0)); if (off > (foe ? (d < 2.2 && m < 0.2 ? 4 : 1.5) : 0.8) || (d > 2 && !g.nav.clear(p.x, p.z, n.x, n.z))) continue; const s = d + off * 1.3 + Math.abs(n.y - p.y) * 0.6 + (foe ? 0 : 3) + (n === this.target ? -1.2 : 0) + (local(n) && n.state === 'dead' ? 2 : 0); if (s < bs) { bs = s; best = n; } } return best;
  }
  private begin(m: Move, mx: number, mz: number) {
    const g = this.g, p = g.player, q = (this.target = this.pick(mx, mz, m)), T = Math.max(0.12, m.blows[0].t); this.want = ''; this.move = m; this.t = this.blow = this.arc = 0; this.heat = 4; p.crouch = false;
    if (q) { const d = Math.hypot(q.x - p.x, q.z - p.z); this.face = Math.atan2(q.x - p.x, q.z - p.z); this.push = clamp(d - m.blows[0].reach * 0.6, -0.5, LUNGE); } else { if (Math.hypot(mx, mz) > 0.2) this.face = Math.atan2(mx, mz); else this.face = p.heading; this.push = m.step; } this.pushT = T; this.climb = q && this.flying ? clamp(q.y - p.y, -SIGHT, SIGHT) / T : 0;
    if (m.air && !this.flying) { const lift = m.blows[0].drop ? m.rise! : clamp(q ? (q.y - p.y) * 4 : 0, -1, 3.5) + 0.8; this.vy = Math.max(m.blows[0].drop ? lift : this.hang > 0 ? this.vy : 0, lift); this.hang = m.next + 0.2; } p.acts++; p.rig.play(m); g.audio.swing(m.blows[0].stop > 0.08 ? 0.75 : 1);
  }
  private advance(dt: number) {
    const g = this.g, p = g.player, m = this.move!; this.t += dt; p.heading = dampAngle(p.heading, this.face, 26, dt); const v = this.t < this.pushT ? this.push / this.pushT : 0; this.vx = Math.sin(this.face) * v; this.vz = Math.cos(this.face) * v; if (this.t >= this.pushT) this.climb = 0;
    while (this.arc < m.blows.length && this.t >= m.blows[this.arc].t - 0.05) g.slashes.swing(p.x, p.y, p.z, this.face, m, this.arc++);
    if (m.blows[0].drop && !this.diving && this.blow === 0 && this.t >= m.blows[0].t - 0.06) { this.diving = true; this.vy = DIVE; this.hang = 0.03; }
    while (this.blow < m.blows.length && this.t >= m.blows[this.blow].t) { const b = m.blows[this.blow++]; if (m.rise && !m.air) { this.vy = m.rise; this.hang = 0.75; this.airs = 0; } this.land(m, b); }
    if (this.diving && this.blow && p.stance === 'ground') this.quake(m);
  }
  /** Everyone within reach of a blow takes it. Bystanders are only ever hit on purpose. */
  private land(m: Move, b: Blow) {
    const g = this.g, p = g.player, W = WEAPONS[p.weapon], S = g.feats?.fists, s = Math.sin(this.face), c = Math.cos(this.face); /* the fists of somebody who lifts cars send people flying */ if (S) b = { ...b, push: Math.max(b.push, S.shove + 2), lift: Math.max(b.lift || 0, 2.6 + S.shove * 0.25), stop: Math.max(b.stop, 0.09) }; const force = S ? S.dmg : W.dmg; let hits = 0, down = 0;
    for (const n of [...g.npcs, ...g.company.near()]) {
      if (!this.open(n) || ((local(n) ? n.kind === 'ped' || n.peaceful : !g.company.foe(n)) && n !== this.target)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > b.reach + 0.3 || Math.abs(n.y - p.y) > (b.drop ? 3 : m.air ? 1.3 : 2.3) || (!b.wide && d > 0.6 && (dx * s + dz * c) / d < (n === this.target ? 0.2 : 0.62))) continue;
      const big = Math.random() < 0.14, dmg = S ? S.dmg * clamp(b.dmg, 0.75, 1.3) : b.dmg * W.dmg * punchPower() * rand(0.92, 1.08) * (big ? 1.5 : 1), alive = !local(n) || n.state !== 'dead', ux = b.wide && d > 0.3 ? dx / d : s, uz = b.wide && d > 0.3 ? dz / d : c; if (local(n)) n.strike(g, dmg, ux, uz, b); else if (!g.company.strike(n, dmg, ux, uz, b, S ? 'super' : W.id)) continue; hits++; if (alive && local(n) && n.out) down++; this.combo++; this.comboT = 2.6;
      const y = n.y + (local(n) && n.aloft ? 0.7 : 1.25), hx = n.x - ux * 0.25, hz = n.z - uz * 0.25; g.fx.impact(hx, y, hz, m.glow, b.stop > 0.08 ? 1.6 : 1); g.gore?.wound(hx, y, hz, ux, uz, W.id === 'blade' ? 10 : b.stop > 0.08 ? 7 : 3, n.y); g.audio.strike(b.stop > 0.08, W.id !== 'fists', n.x, n.z); g.hud.strikes.number(n.x + rand(-0.3, 0.3), y + 0.5, n.z + rand(-0.3, 0.3), Math.round(dmg), big || b.stop > 0.1); if (hits > 3) break;
    }
    if (hits) { this.heat = 4; g.hud.strikes.combo(this.combo, m.name); g.freeze(b.stop); g.cam.shake(0.1 + b.stop * 2.4); if (b.stop > 0.08) g.cam.punch(1); if (down && b.stop > 0.08) g.slow(0.35, 0.3); return; }
    if (g.giant?.ray(p.x, p.y + 1, p.z, s, 0, c, b.reach + 0.7)) { g.giant.strike(b.dmg * force * (S ? 1 : punchPower()), p.x + s * b.reach, p.y + 1.5, p.z + c * b.reach, false); g.fx.impact(p.x + s * b.reach, p.y + 1.3, p.z + c * b.reach, m.glow, 1); g.audio.strike(b.stop > 0.08, W.id !== 'fists', p.x, p.z); this.heat = 4; g.freeze(b.stop * 0.6); return; }
    for (const v of g.vehicles) if (v !== p.vehicle && Math.abs(v.y - p.y) < 2 && v.touch(p.x + s * 0.9, p.z + c * 0.9, 0.3)) { const d = S ? S.dmg * 0.7 : W.id === 'fists' ? 1.5 : 6 * b.dmg; g.streets?.strike(v, d); v.hurt(d); if (S && !v.remote) v.body.applyImpulse({ x: s * S.shove * v.spec.mass * 1.4, y: S.shove * v.spec.mass * 0.45, z: c * S.shove * v.spec.mass * 1.4 }, true); g.fx.sparks(p.x + s, p.y + 1, p.z + c, W.id === 'fists' ? 3 : 9, 4); g.audio.crash(4, p.x, p.z); g.freeze(b.stop * 0.5); break; }
  }
  /** Landing from a slam knocks over anyone close by. */
  private quake(m: Move) {
    const g = this.g, p = g.player; this.diving = false; g.slashes.ring(p.x, p.y + 0.06, p.z, 4.2, m.glow); g.fx.dust(p.x, p.y + 0.15, p.z, 14, [0.62, 0.58, 0.5], 4, 1.1); g.fx.sparks(p.x, p.y + 0.2, p.z, 14, 6); g.audio.slam(p.x, p.z); g.cam.shake(0.45); g.freeze(0.05);
    for (const n of [...g.npcs, ...g.company.near()]) { if (n === this.target || (local(n) ? n.kind === 'ped' || n.peaceful || n.aloft : !g.company.foe(n)) || !this.open(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > 3.6 || Math.abs(n.y - p.y) > 1.2) continue; const dmg = 0.6 * WEAPONS[p.weapon].dmg * punchPower(), fall = { ...m.blows[0], drop: false, lift: 4, push: 3.5, stun: 0.6 }; if (local(n)) n.strike(g, dmg, dx / (d || 1), dz / (d || 1), fall); else if (!g.company.strike(n, dmg, dx / (d || 1), dz / (d || 1), fall, p.weapon)) continue; this.combo++; this.comboT = 2.6; g.hud.strikes.number(n.x, n.y + 1.6, n.z, Math.round(dmg), false); g.hud.strikes.combo(this.combo, m.name); }
  }
}
