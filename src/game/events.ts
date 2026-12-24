import { money, pick, rand } from '../core/math';
import { earn } from './economy';
import type { Game } from './game';
import { Npc } from './npc';

interface Live { name: string; people: Npc[]; tick: (dt: number) => boolean; at: () => { x: number; z: number } | null; done?: () => void }
/** Street events that start near the player while no mission is running. */
export class Events {
  live: Live | null = null; private wait = 45;
  constructor(private g: Game) {}
  private spot(min: number, max: number) { const g = this.g; for (let i = 0; i < 50; i++) { const e = pick(g.city.edges); if (!e.traffic || e.kind === 'freeway') continue; const t = rand(16, e.len - 16), s = Math.random() < 0.5 ? 1 : -1, x = e.x1 + e.dx * t - e.dz * s * 9.6, z = e.z1 + e.dz * t + e.dx * s * 9.6, d = Math.hypot(x - g.player.x, z - g.player.z); if (d > min && d < max && Math.abs(x) < 350 && !g.nav.inside(x, z, 0.6)) return { x, z }; } return null; }
  force(kind?: number) { this.wait = 0; this.start(kind); }
  private start(kind = Math.floor(Math.random() * 3)) {
    const g = this.g, s = this.spot(28, 62); if (!s) { this.wait = 8; return; } let t = 0;
    if (kind === 0) { const v = new Npc('actor', s.x, s.z), th = new Npc('thief', s.x + 2, s.z + 1); th.persistent = v.persistent = true; v.state = 'talk'; const loot = Math.round(rand(180, 420)); th.cash = 0; g.npcs.push(v, th); g.hud.banner('Snatch and run', 'City event'); g.hud.say('Shopkeeper', 'Stop that thief! They took the whole register!'); this.live = { name: 'Stop the thief', people: [v, th], at: () => ({ x: th.x, z: th.z }), tick: (dt) => { t += dt; if (th.state === 'dead' || th.state === 'down') { earn(loot); g.hud.toast(`Register recovered. Reward ${money(loot)}`, 'cash'); g.audio.ui('buy'); return true; } if (t > 60 || Math.hypot(th.x - g.player.x, th.z - g.player.z) > 130) { g.hud.toast('The thief got away'); return true; } return false; } }; }
    else if (kind === 1) { const crew = [0, 1, 2].map((i) => { const n = new Npc('gang', s.x + i * 1.6 - 1.6, s.z + (i % 2)); n.weapon = i === 1 ? 'bat' : 'fists'; n.persistent = true; n.sight = 14; n.cash = 60; return n; }), v = new Npc('actor', s.x, s.z + 2); v.state = 'handsup'; v.persistent = true; g.npcs.push(v, ...crew); g.hud.banner('Shakedown', 'City event'); this.live = { name: 'Break up the shakedown', people: [v, ...crew], at: () => { const n = crew.find((q) => q.state !== 'dead'); return n ? { x: n.x, z: n.z } : null; }, tick: (dt) => { t += dt; if (crew.every((q) => q.state === 'dead')) { earn(450); g.hud.say('Vendor', 'You just saved my whole week. Take this.'); g.hud.toast('Reward $450', 'cash'); g.audio.ui('buy'); return true; } return t > 120 || Math.hypot(s.x - g.player.x, s.z - g.player.z) > 140; } }; }
    else { const n = Math.round(rand(300, 900)); let got = false; const p = g.pickups.drop('item', s.x, s.z, 1, undefined, undefined, () => { got = true; earn(n); g.hud.toast(`Payroll case: ${money(n)}`, 'cash'); if (Math.random() < 0.5) { g.wanted.atLeast(1, g.player.x, g.player.z); g.hud.toast('Someone called it in', 'warn'); } }); g.hud.banner('Dropped payroll', 'City event'); this.live = { name: 'Grab the payroll case', people: [], at: () => (got ? null : { x: s.x, z: s.z }), tick: (dt) => { t += dt; return got || t > 75; }, done: () => { if (!got) g.pickups.remove(p); } }; }
  }
  update(dt: number) { const g = this.g; if (this.live) { if (this.live.tick(dt)) this.stop(); return; } if (g.missions.active || g.wanted.stars || g.player.interior || !g.player.alive) return; if ((this.wait -= dt) < 0) this.start(); }
  stop() { const l = this.live; if (!l) return; l.done?.(); for (const n of l.people) { n.persistent = false; if (n.kind === 'actor') { this.g.after(9, () => { n.gone = true; }); } else if (n.state !== 'dead') n.gone = Math.hypot(n.x - this.g.player.x, n.z - this.g.player.z) > 40; } this.live = null; this.wait = rand(70, 130); }
}
