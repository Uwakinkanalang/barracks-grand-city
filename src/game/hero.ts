import BOOK from './heroes.json';
import type { Level } from './flash';
import type { Game } from './game';

/** A 3D model somebody brought in: how tall it stands, and which of its bones is which. */
export interface Shape { id: string; high: number; bones: Record<string, number> }
export type Form = Omit<(typeof BOOK.heroes)[number]['forms'][number], 'wear'> & { wear: { parts: string[]; print: number; kind: number; cape?: string; hair?: string; eyes?: boolean }; adds?: string[]; model?: Shape };
export type Hero = Omit<(typeof BOOK.heroes)[number], 'forms' | 'free'> & { forms: Form[]; /** Powers that cost them nothing, and the short moment between two uses of each. */ free?: Record<string, number>; /** How quick they are, how hard they hit and how much of a blow gets through, in percent. */ tune?: { speed: number; damage: number; guard: number }; /** An admin's own, and which version of it. */ made?: boolean; rev?: number };
export type Power = (typeof BOOK.powers)[number] & { dmg?: number; reach?: number; wide?: number; lasts?: number; count?: number; drain?: number; after?: number; goes?: number; /** Energy that comes in per second while it is gathered. */ more?: number; /** How hard it throws people, and how high. */ push?: number; lift?: number };
/** Somebody who is a hero right now. */
export interface Guise { hero: Hero; form: Form }
export const HEROES = [...BOOK.heroes] as Hero[], POWERS = new Map((BOOK.powers as Power[]).map((p) => [p.id, p])), PACE = BOOK.pace;
/** The hero and form behind two words, or nothing if there is no such thing. */
export function guise(id: unknown, form: unknown): Guise | null { const hero = HEROES.find((h) => h.id === id), f = hero?.forms.find((k) => k.id === form); return hero && f ? { hero, form: f } : null; }

const PIECES = new Set(['suit', ...BOOK.pieces.map((p) => p.id)]), list = <T,>(v: unknown): T[] => (Array.isArray(v) ? v : []);
/** The city told of heroes an admin made. The team's own stay as they are, and what this game does not know is left out. */
export function learn(v: unknown) { for (const h of list<Hero>(v)) { if (!h?.id || !h.made || BOOK.heroes.some((q) => q.id === h.id)) continue; const forms = list<Form>(h.forms).filter((f) => f?.id && f.wear && Array.isArray(f.wear.parts)).map((f) => ({ ...f, wear: { ...f.wear, parts: f.wear.parts.filter((p) => PIECES.has(p)) } })); if (!forms.length) continue; const n: Hero = { ...h, tags: list(h.tags), powers: list<string>(h.powers).filter((p) => POWERS.has(p)), forms }, i = HEROES.findIndex((q) => q.id === h.id); if (i < 0) HEROES.push(n); else HEROES[i] = n; } }
/** They are no longer there, or the player left the city they belong to. */
export function forget(ids?: unknown) { for (let i = HEROES.length - 1; i >= 0; i--) if (HEROES[i].made && (ids === undefined || list(ids).includes(HEROES[i].id))) HEROES.splice(i, 1); }

/**
 * What the city says about heroes: which ones this player may be, which one they are, what they can do as that one, and who the others are.
 * Nothing here turns anybody into a hero. That is up to the city, which also checks every power that is used.
 */
export class Heroes {
  may: string[] = []; now: Guise | null = null; /** Set by an admin: nothing hurts them as a hero. */ tough = false; /** How strong, quick and tireless heroes are in this city right now, in percent. */ tune = { ...BOOK.tune }; private can = new Set<string>(); private others = new Map<string, Guise>();
  constructor(private g: Game) {}
  /** The word for who the player is right now, or nothing. */
  get on() { return this.now?.hero.id || ''; }
  has(power: string) { return this.can.has(power); }
  /** What is left of their energy, as far as this side knows. The city has the last word. */ energy = BOOK.most.energy; /** What comes in on top of that right now, per second. */ extra = 0; private rests = new Map<string, number>();
  /** The power on this button, or nothing. */
  slot(key: string) { for (const p of this.can) if (POWERS.get(p)!.key === key) return p; return ''; }
  /** Seconds until this power can be used again. */ rest(power: string) { return Math.max(0, this.rests.get(power) || 0); }
  /** What a power costs whoever the player is right now, how long it rests after that, and whether it is always there for them. */
  terms(power: string) { const q = POWERS.get(power)!, own = this.now?.hero.free?.[power]; return own === undefined ? { cost: q.cost, wait: (q.wait * this.tune.rest) / 100, free: false } : { cost: 0, wait: own, free: true }; }
  ready(power: string) { return this.has(power) && !this.rest(power) && this.energy >= this.terms(power).cost; }
  tick(dt: number) { this.energy = Math.min(BOOK.most.energy, this.energy + (BOOK.refill + this.extra) * (this.tune.energy / 100) * dt); for (const [p, s] of this.rests) if (s <= dt) this.rests.delete(p); else this.rests.set(p, s - dt); }
  /** Use a power, here, towards a spot or at another player. Gives back whether there was enough energy for it. The city checks the same thing. */
  spend(power: string, at?: { x: number; y: number; z: number }, to?: string) {
    if (!this.has(power) || this.rest(power)) return false; const g = this.g, q = this.terms(power); if (this.energy < q.cost) { if (!this.rest('')) { this.rests.set('', 2.5); g.hud.toast('Not enough energy yet'); g.audio.dry(); } return false; }
    this.energy -= q.cost; if (q.wait) this.rests.set(power, q.wait); g.net.send({ t: 'power', p: power, ...(at && { x: at.x, y: at.y, z: at.z }), ...(to && { to }) }); return true;
  }
  /** Keep something going that takes energy all the time. */
  drain(power: string, dt: number) { const n = (POWERS.get(power)!.drain || 0) * dt; if (!this.has(power) || this.energy < n + 0.5) return false; this.energy -= n; return true; }
  /** What the city says about a power somebody used. */
  used(m: any) { const g = this.g; if (m.id !== undefined) return g.feats?.seen(m); if (typeof m.e === 'number') this.energy = m.e; if (m.p === 'blink') g.player.appear(m.ok ? m : null); if (!m.ok) g.feats?.refused(m.p); else if (m.p === 'sense') g.feats?.warned(m.x, m.z); }
  /** How fast they fly and run, in metres per second, or 0 if they cannot. */
  get flight() { return this.now && this.has('fly') ? (PACE.fly + PACE.flies * this.now.form.might) * this.quick : 0; }
  get sprint() { return this.now && this.has('run') ? (PACE.run + PACE.runs * this.now.form.might) * this.quick : 0; }
  private get quick() { return (this.tune.speed / 100) * ((this.now?.hero.tune?.speed ?? 100) / 100); }
  /** How hard they hit, in parts of what is usual, and how much of a blow gets through to them. */
  get hard() { return (this.tune.damage / 100) * ((this.now?.hero.tune?.damage ?? 100) / 100); }
  get guard() { return (this.now?.hero.tune?.guard ?? 100) / 100; }
  /** Legs like lightning, for the ones who run. */
  get legs(): Level | null { const v = this.sprint; return v ? { name: this.now!.form.name, run: v, jog: v * 0.36, push: v * 0.95, brake: v * 1.7, jump: 2, dash: 14 } : null; }
  /** Whether a fall does them no harm. */ get safe() { return ['jump', 'fly', 'run', 'rush', 'line', 'climb', 'blink'].some((p) => this.can.has(p)); }
  /** Who another player is. */
  of(id: string) { return this.others.get(id) || null; }
  private take(m: any) { const was = this.now?.hero.id; this.tough = m?.tough === true; this.tune = { ...BOOK.tune, ...m?.tune }; this.may = (Array.isArray(m?.may) ? m.may : []).filter((h: unknown) => HEROES.some((k) => k.id === h)); this.now = guise(m?.on, m?.form); this.can = new Set(this.now && Array.isArray(m?.can) ? m.can.filter((p: string) => POWERS.has(p)) : []); if (!this.now) { this.energy = BOOK.most.energy; this.rests.clear(); } else if (this.now.hero.id !== was) this.g.player?.select?.('fists'); /* powers need free hands */ }
  /** Coming into the city, or back into it. */
  welcome(m: any) { this.g.changes?.reset(); forget(); learn(m?.made); this.take(m); this.others.clear(); if (m?.others && typeof m.others === 'object') for (const [id, o] of Object.entries<any>(m.others)) { const k = guise(o?.id, o?.form); if (k) this.others.set(id, k); } }
  /** Heroes of the admins' own are new, changed or gone. Whoever is one looks different at once. */
  cast(m: any) { if (m.gone) forget(m.gone); learn(m.heroes); if (this.now) this.now = guise(this.now.hero.id, this.now.form.id); for (const [id, k] of [...this.others]) { const n = guise(k.hero.id, k.form.id); if (n === k || (n?.form === k.form)) continue; if (n) this.others.set(id, n); else this.others.delete(id); this.g.net?.remotes?.get(id)?.turned?.(); } this.g.menus?.redraw?.(); }
  heard(m: any) {
    const g = this.g, H = g.hud; if (m.id !== undefined) { const k = guise(m.on, m.form), had = this.of(String(m.id)); g.changes?.begin(String(m.id), had, k); if (k) this.others.set(String(m.id), k); else this.others.delete(String(m.id)); g.net?.remotes?.get(String(m.id))?.turned?.(); return; }
    const had = this.may, was = this.now; this.take(m); g.changes?.begin('', was, this.now); const n = this.now, fresh = this.may.filter((h) => !had.includes(h)).map((h) => HEROES.find((k) => k.id === h)!.name);
    if (n && (n.hero !== was?.hero || n.form !== was?.form)) { H.toast(`${n.hero.name}: ${n.form.name}`, 'good'); } else if (was && !n) H.toast('You are yourself again');
    else if (fresh.length && !g.admin.on) { H.toast(`You can be ${fresh.join(' and ')} now. ${g.input.touch.on ? 'Choose it in the menu' : `Type /hero ${this.may.at(-1)} in the chat`}`, 'good'); g.audio.ui('star'); } g.menus.redraw?.();
  }
  /** The player has left the city. */
  reset() { forget(); this.g.chars?.avatars?.reset(); this.may = []; this.now = null; this.energy = BOOK.most.energy; this.rests.clear(); this.can.clear(); this.others.clear(); this.tough = false; this.tune = { ...BOOK.tune }; this.g.feats?.reset(); this.g.changes?.reset(); }
}
