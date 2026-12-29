import { damp, dampAngle, money, wrapAngle } from '../core/math';
import { profile, saveGame, type Appearance } from '../core/store';
import { HAIR_COLORS, HAIR_NAMES } from '../render/characters';
import { spend } from './economy';
import type { Game } from './game';
import type { Panel, Row } from './interact';
import type { Npc } from './npc';
import type { Seat } from './seats';

/** What a haircut costs, and what a new colour costs. */
export const CUT = 80, DYE = 120;
const SHADES = ['Black', 'Dark brown', 'Brown', 'Caramel', 'Blonde', 'Grey', 'Red', 'Blue', 'Pink', 'Green'], REACH = 0.8, WALK = 1.5;
/** The nearest barber shop or salon to a place in the city. */
export const nearestBarber = (g: Pick<Game, 'city'>, x: number, z: number) => g.city.pois.filter((p) => p.type === 'salon').reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));

/** Barber shops and salons: someone sits down in a chair, sees each haircut on themselves, and pays for the one they want. */
export class Salon {
  private side = -1; private angle = 2.45; private snip = 0;
  constructor(private g: Game) {}
  /** A place next to whoever sits in `s`, `a` radians round from the way they face. */
  static behind(s: { x: number; z: number; h: number }, a: number) { return { x: s.x + Math.sin(s.h + a) * REACH, z: s.z + Math.cos(s.h + a) * REACH }; }
  /** Whether the player is sitting in a barber's chair. */
  get seated() { const p = this.g.player; return p.interior === 'salon' && !!p.pin && !!this.chairAt(p.pin.x, p.pin.z); }
  private chairAt(x: number, z: number): Seat | undefined { return this.g.rooms.salon.seats!.find((s) => s.cut && Math.hypot(s.x - x, s.z - z) < 0.3); }
  open() { this.g.menus.panel(this.panel()); }
  panel(): Panel {
    const g = this.g, sell = (price: number, look: Partial<Appearance>, said: string) => { if (!spend(price)) { g.audio.ui('bad'); return 'Not enough money'; } profile.setState((s) => ({ look: { ...s.look, ...look } })); g.player.refreshLook(); g.audio.ui('buy'); this.snip = 1.6; const p = g.player; g.fx.dust(p.x, p.y + 1.2, p.z, 5, [0.12, 0.1, 0.09], 0.5, 0.05); saveGame(); return said; };
    return { title: 'Haircut and color', fit: true, sub: 'Pick one to see it on you. Drag to look around your head.', rows: () => { const L = profile.getState().look; return L.sign ? [{ label: 'Your own hair', price: 'Yours', on: true, note: 'It belongs to your own face. Switch that off in a wardrobe to get another cut' }] : [
      ...HAIR_NAMES.map((n, i): Row => (L.hair === i ? { label: n, on: true, price: 'Yours' } : { label: n, price: money(CUT), look: { hair: i }, buy: `Cut it for ${money(CUT)}`, act: () => sell(CUT, { hair: i }, `${n}. It suits you`) })),
      ...HAIR_COLORS.map((c, i): Row => (L.hairColor === c ? { label: SHADES[i], swatch: c, on: true, price: 'Yours' } : { label: SHADES[i], swatch: c, price: money(DYE), look: { hairColor: c }, buy: `Color it for ${money(DYE)}`, act: () => sell(DYE, { hairColor: c }, `${SHADES[i]}. Nobody will miss you now`) })) ]; } };
  }
  /** The barber walks over to whoever sits in a chair: the player first, otherwise someone else in the shop. */
  update(dt: number) {
    const g = this.g, p = g.player; if (p.interior !== 'salon') return; const b = g.npcs.find((n) => n.name === 'clerk-salon' && !n.gone) as Npc | undefined, home = g.rooms.salon.clerk!; if (!b) return;
    let s: Seat | undefined = p.pin ? this.chairAt(p.pin.x, p.pin.z) : undefined; if (!s) for (const r of g.net.remotes.values()) if (r.inst === p.inst && r.rig.stance === 'lounge' && (s = this.chairAt(r.x, r.z))) break;
    if (!s) { if (b.state !== 'barber') return; if (this.walk(b, home.x, home.z, dt) < 0.06) { b.state = 'idle'; b.rig.stance = 'move'; } return; }
    b.state = 'barber'; const look = p.pin && g.fitting.on ? g.fitting.round : 0; if (Math.abs(look) > 0.25) this.side = look > 0 ? -1 : 1; const away = Math.hypot(b.x - s.x, b.z - s.z); /* round behind the chair to the other side, never through the person in it */
    if (away > REACH + 0.25) { this.angle = this.side * 2.45; const q = Salon.behind(s, this.angle); this.walk(b, q.x, q.z, dt); return; }
    const want = this.side * (2.5 - Math.abs(look) * 0.25), now = this.angle < 0 ? this.angle + Math.PI * 2 : this.angle, to = want < 0 ? want + Math.PI * 2 : want, step = Math.max(-1.9 * dt, Math.min(1.9 * dt, to - now)); this.angle = wrapAngle(now + step); const q = Salon.behind(s, this.angle); b.x = damp(b.x, q.x, 9, dt); b.z = damp(b.z, q.z, 9, dt); b.heading = dampAngle(b.heading, Math.atan2(s.x - b.x, s.z - b.z), 9, dt);
    const busy = Math.abs(to - now) > 0.12; b.rig.speed = damp(b.rig.speed, busy ? 1.1 : 0, 9, dt); b.rig.stance = busy ? 'move' : 'work'; if (this.snip > 0) { const was = Math.floor(this.snip * 6); this.snip -= dt; if (Math.floor(this.snip * 6) !== was) g.audio.snip(); }
  }
  private walk(b: Npc, x: number, z: number, dt: number) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), v = Math.min(d, WALK * dt); if (d > 1e-4) { b.x += (dx / d) * v; b.z += (dz / d) * v; if (d > 0.05) b.heading = dampAngle(b.heading, Math.atan2(dx, dz), 9, dt); } b.rig.stance = 'move'; b.rig.speed = damp(b.rig.speed, d > 0.08 ? WALK : 0, 9, dt); return d; }
}
