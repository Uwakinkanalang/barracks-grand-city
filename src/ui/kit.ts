import { WEAPONS } from '../game/combat';
import type { Game } from '../game/game';
import { POWERS } from '../game/hero';
import BOOK from '../game/heroes.json';
import { groundHeight } from '../world/citymap';
import type { Slot } from './pads';

/** One power on a button. */
export interface Chip { id: string; name: string; key: Slot; /** Seconds until it can be used again, and which part of its rest that is. */ left: number; part: number; /** Not enough energy for it. */ dry: boolean; /** Going on right now. */ on: boolean; /** Something in the hand needs the button itself. */ asleep: boolean }
export interface Kit { energy: number; low: boolean; chips: Chip[]; /** What they are doing, how fast in km/h and how many metres above the ground. */ mode: string; speed: number; high: number }
const SLOTS: Slot[] = ['fire', 'aim', 'reload', 'power', 'sight', 'grab'], /** These work with a gun in the hand too. */ ANY = new Set<Slot>(['power', 'sight', 'grab']);

/** What a hero sees of their powers, or nothing for everybody else. */
export function kit(g: Game): Kit | null {
  const h = g.hero, p = g.player; if (!h?.now || p.vehicle || p.interior) return null; const gun = WEAPONS[p.weapon]?.mag > 0, chips: Chip[] = [];
  for (const key of SLOTS) { const id = h.slot(key); if (!id) continue; const q = POWERS.get(id)!, T = h.terms(id), left = T.free ? 0 : h.rest(id), all = T.wait; chips.push({ id, name: q.name, key, left, part: all ? Math.min(1, left / all) : 0, dry: h.energy < (q.drain ? 3 : T.cost), on: !!g.feats?.doing(id), asleep: gun && !ANY.has(key) }); }
  const speed = p.rush, fast = speed > 9; return { energy: h.energy / BOOK.most.energy, low: chips.some((c) => c.dry && !c.asleep), chips, mode: p.aloft ? (speed < 1.5 ? 'Hovering' : 'Flying') : p.rope ? 'Swinging' : p.clung ? 'Climbing' : fast && h.sprint && p.speed > 9 ? 'Running' : h.now.form.name, speed: fast || p.aloft ? Math.round(speed * 3.6) : 0, high: p.aloft || p.rope ? Math.max(0, Math.round(p.y - groundHeight(p.x, p.z))) : 0 };
}
/** The powers the buttons of a phone are for right now. */
export function slots(g: Game): Partial<Record<Slot, [string, string]>> { const k = kit(g), o: Partial<Record<Slot, [string, string]>> = {}; for (const c of k?.chips || []) if (!c.asleep) o[c.key] = [c.id, c.name]; return o; }
