import { money } from '../core/math';
import { profile, saveGame } from '../core/store';
import type { Game } from './game';

/** Real hours from full to empty, also while away: three meals and one bath a day. A pet goes longer between meals. */
const LASTS = { food: 8, clean: 24, pet: 16 };
const FEED = 25;
const level = (v: number) => Math.max(0, Math.min(100, v));

/** Hunger and hygiene for the player, and hunger for the pet that goes along. */
export class Needs {
  private warned = new Set<string>();
  constructor(private g: Game) {}
  private pet() { return profile.getState().pets.find((q) => q.with) || null; }
  petFood(id: string) { return profile.getState().petFood[id] ?? 100; }
  eat(n: number) { profile.setState((s) => ({ food: level(s.food + n) })); }
  wash() { profile.setState({ clean: 100 }); }
  update(dt: number) {
    const g = this.g, p = g.player; if (g.mode !== 'play' || !p.alive) return;
    const s = profile.getState(), now = Date.now(), t = s.needsAt ? (now - s.needsAt) / 1000 : 0; if (s.needsAt && t >= 0 && t < 1) return;
    const q = this.pet(), down = (hours: number) => (Math.max(0, t) * 100) / (hours * 3600);
    const food = level(s.food - down(LASTS.food)), clean = level(s.clean - down(LASTS.clean));
    profile.setState({ food, clean, needsAt: now, petFood: Object.fromEntries(s.pets.map((k) => [k.id, level(this.petFood(k.id) - down(LASTS.pet))])) });
    // an empty stomach wears a person down, but never kills them
    if (food < 1 && p.hp > 20) p.hp = Math.max(20, p.hp - dt * 0.4);
    if (food < 20) p.stamina = Math.min(p.stamina, 40);
    this.warn('food', food < 20, 'You are hungry. Eat something soon.');
    this.warn('clean', clean < 20, 'You need a wash. Take a bath at home.');
    if (q) this.warn(q.id, this.petFood(q.id) < 20, `${q.name} is hungry.`);
  }
  private warn(key: string, low: boolean, text: string) { if (!low) this.warned.delete(key); else if (!this.warned.has(key)) { this.warned.add(key); this.g.hud.toast(text, 'warn'); } }
  prompts(add: (k: 'interact' | 'job', t: string, a: () => void) => void, taken: (k: 'interact' | 'job') => boolean) {
    const g = this.g, p = g.player, key = () => (!taken('job') ? 'job' : !taken('interact') ? 'interact' : null); if (p.vehicle || g.tasks.now) return;
    const bath = p.inst?.startsWith('home:') && profile.getState().clean < 90 ? key() : null;
    if (bath) add(bath, 'Take a bath', () => { g.audio.water(4); g.tasks.start({ label: 'Taking a bath', secs: 4, pin: { x: p.x, z: p.z, h: p.heading, stance: 'work' }, view: 0.6, done: () => { this.wash(); saveGame(); g.hud.toast('Clean again', 'good'); } }); });
    const q = this.pet(), m = g.pets?.mine, k = key();
    if (k && q && m && this.petFood(q.id) < 80 && Math.hypot(m.x - p.x, m.z - p.z) < 2.5) add(k, `Feed ${q.name} (${money(FEED)})`, () => {
      const s = profile.getState(); if (s.cash < FEED) { g.hud.toast('Not enough cash for pet food', 'warn'); return; }
      profile.setState({ cash: s.cash - FEED, petFood: { ...s.petFood, [q.id]: 100 } }); g.audio.ui('buy'); saveGame(); g.hud.toast(`${q.name} is full and happy`, 'good');
    });
  }
}
