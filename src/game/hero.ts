import BOOK from './heroes.json';
import type { Level } from './flash';
import type { Game } from './game';

export type Form = (typeof BOOK.heroes)[number]['forms'][number] & { adds?: string[] };
export type Hero = Omit<(typeof BOOK.heroes)[number], 'forms'> & { forms: Form[] };
export type Power = (typeof BOOK.powers)[number] & { dmg?: number; reach?: number; wide?: number; lasts?: number; count?: number };
/** Somebody who is a hero right now. */
export interface Guise { hero: Hero; form: Form }
export const HEROES = BOOK.heroes as Hero[], POWERS = new Map((BOOK.powers as Power[]).map((p) => [p.id, p])), PACE = BOOK.pace;
/** The hero and form behind two words, or nothing if there is no such thing. */
export function guise(id: unknown, form: unknown): Guise | null { const hero = HEROES.find((h) => h.id === id), f = hero?.forms.find((k) => k.id === form); return hero && f ? { hero, form: f } : null; }

/**
 * What the city says about heroes: which ones this player may be, which one they are, what they can do as that one, and who the others are.
 * Nothing here turns anybody into a hero. That is up to the city, which also checks every power that is used.
 */
export class Heroes {
  may: string[] = []; now: Guise | null = null; private can = new Set<string>(); private others = new Map<string, Guise>();
  constructor(private g: Game) {}
  /** The word for who the player is right now, or nothing. */
  get on() { return this.now?.hero.id || ''; }
  has(power: string) { return this.can.has(power); }
  /** What is left of their energy, as far as this side knows. The city has the last word. */ energy = BOOK.most.energy; private rests = new Map<string, number>();
  /** The power on this button, or nothing. */
  slot(key: string) { for (const p of this.can) if (POWERS.get(p)!.key === key) return p; return ''; }
  /** Seconds until this power can be used again. */ rest(power: string) { return Math.max(0, this.rests.get(power) || 0); }
  ready(power: string) { return this.has(power) && !this.rest(power) && this.energy >= POWERS.get(power)!.cost; }
  tick(dt: number) { this.energy = Math.min(BOOK.most.energy, this.energy + BOOK.refill * dt); for (const [p, s] of this.rests) if (s <= dt) this.rests.delete(p); else this.rests.set(p, s - dt); }
  /** Use a power, here or towards a spot. Gives back whether there was enough energy for it. The city checks the same thing. */
  spend(power: string, at?: { x: number; y: number; z: number }) {
    if (!this.has(power) || this.rest(power)) return false; const g = this.g, q = POWERS.get(power)!; if (this.energy < q.cost) { if (!this.rest('')) { this.rests.set('', 2.5); g.hud.toast('Not enough energy yet'); g.audio.dry(); } return false; }
    this.energy -= q.cost; if (q.wait) this.rests.set(power, q.wait); g.net.send(at ? { t: 'power', p: power, x: at.x, y: at.y, z: at.z } : { t: 'power', p: power }); return true;
  }
  /** What the city says about a power somebody used. */
  used(m: any) { if (m.id !== undefined) return; if (typeof m.e === 'number') this.energy = m.e; if (m.p === 'blink') this.g.player.appear(m.ok ? m : null); }
  /** How fast they fly and run, in metres per second, or 0 if they cannot. */
  get flight() { return this.now && this.has('fly') ? PACE.fly + PACE.flies * this.now.form.might : 0; }
  get sprint() { return this.now && this.has('run') ? PACE.run + PACE.runs * this.now.form.might : 0; }
  /** Legs like lightning, for the ones who run. */
  get legs(): Level | null { const v = this.sprint; return v ? { name: this.now!.form.name, run: v, jog: v * 0.36, push: v * 0.95, brake: v * 1.7, jump: 2, dash: 14 } : null; }
  /** Whether a fall does them no harm. */ get safe() { return ['jump', 'fly', 'run', 'line', 'climb', 'blink'].some((p) => this.can.has(p)); }
  /** Who another player is. */
  of(id: string) { return this.others.get(id) || null; }
  private take(m: any) { this.may = (Array.isArray(m?.may) ? m.may : []).filter((h: unknown) => HEROES.some((k) => k.id === h)); this.now = guise(m?.on, m?.form); this.can = new Set(this.now && Array.isArray(m?.can) ? m.can.filter((p: string) => POWERS.has(p)) : []); if (!this.now) { this.energy = BOOK.most.energy; this.rests.clear(); } }
  /** Coming into the city, or back into it. */
  welcome(m: any) { this.take(m); this.others.clear(); if (m?.others && typeof m.others === 'object') for (const [id, o] of Object.entries<any>(m.others)) { const k = guise(o?.id, o?.form); if (k) this.others.set(id, k); } }
  heard(m: any) {
    const g = this.g, H = g.hud; if (m.id !== undefined) { const k = guise(m.on, m.form); if (k) this.others.set(String(m.id), k); else this.others.delete(String(m.id)); return; }
    const had = this.may, was = this.now; this.take(m); const n = this.now, fresh = this.may.filter((h) => !had.includes(h)).map((h) => HEROES.find((k) => k.id === h)!.name);
    if (n && (n.hero !== was?.hero || n.form !== was?.form)) { H.toast(`${n.hero.name}: ${n.form.name}`, 'good'); g.audio.zap(was ? 0.6 : 1); } else if (was && !n) H.toast('You are yourself again');
    else if (fresh.length && !g.admin.on) { H.toast(`You can be ${fresh.join(' and ')} now. ${g.input.touch.on ? 'Choose it in the menu' : `Type /hero ${this.may.at(-1)} in the chat`}`, 'good'); g.audio.ui('star'); } g.menus.redraw?.();
  }
  /** The player has left the city. */
  reset() { this.may = []; this.now = null; this.energy = BOOK.most.energy; this.rests.clear(); this.can.clear(); this.others.clear(); }
}
