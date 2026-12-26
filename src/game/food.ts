import { DISHES, FOODS, type Stock, add, fits, take, use } from '../../server/pantry.mjs';
import { profile } from '../core/store';

export { fits };
export const bagOf = (): Stock => profile.getState().bag;
export const fridgeOf = (home: string): Stock => profile.getState().homes[home]?.fridge || {};
/** A plate of food as other players hear about it, in place of the name of a weapon, and back again. */
export const carried = (dish: string) => 'd:' + dish;
export const served = (word: string) => (word.startsWith('d:') && Object.hasOwn(DISHES, word.slice(2)) ? word.slice(2) : '');
function keep(home: string, fridge: Stock, bag: Stock) { profile.setState((s) => ({ bag, ...(s.homes[home] ? { homes: { ...s.homes, [home]: { ...s.homes[home], fridge } } } : {}) })); }
/** Put all of something from the bag into the fridge, as far as it fits. Says how many portions went in. */
export function stow(home: string, k: string): number { if (!profile.getState().homes[home]) return 0; const f = fridgeOf(home), b = bagOf(), n = fits(f, k, b[k] || 0); if (n) keep(home, add(f, k, n), take(b, k, n)); return n; }
/** Take one pack out of the fridge. */
export function fetch(home: string, k: string): number { const f = fridgeOf(home), b = bagOf(), n = fits(b, k, Math.min(f[k] || 0, FOODS[k]?.n || 1)); if (n) keep(home, take(f, k, n), add(b, k, n)); return n; }
/** Take one portion out of the bag, to give it away. */
export function hand(k: string): boolean { const b = bagOf(); if (!b[k]) return false; profile.setState({ bag: take(b, k, 1) }); return true; }
/** Put a full pack from the store in the bag, a plate of food, or `n` portions. */
export function pack(k: string, n = FOODS[k]?.n || 1): boolean { const b = bagOf(); if (fits(b, k, n) < n) return false; profile.setState({ bag: add(b, k, n) }); return true; }
/** How well it has to be cooked for a second plate. */
export const WELL = 0.7;
/** Turn groceries into a meal. The first plate is for the cook; a second one, for cooking well, goes where there is room. */
export function cook(home: string, dish: string, form: number): { plates: number; spare: '' | 'fridge' | 'bag' } {
  const q = use(dish, fridgeOf(home), bagOf()); if (!q) return { plates: 0, spare: '' }; let [f, b] = q, spare: '' | 'fridge' | 'bag' = '';
  if (form >= WELL) { if (profile.getState().homes[home] && fits(f, dish, 1)) { f = add(f, dish, 1); spare = 'fridge'; } else if (fits(b, dish, 1)) { b = add(b, dish, 1); spare = 'bag'; } } keep(home, f, b); return { plates: spare ? 2 : 1, spare };
}
const PLAIN: Record<string, string> = { eggs: 'egg', bread: 'bread', ricebag: 'rice', chicken: 'chicken', beef: 'beef', fish: 'milkfish', noodlepack: 'noodles', greens: 'vegetables' };
/** What goes into a dish, or what is still missing for it, the way people say it. */
export function needs(dish: string, missing: string[] = []): string {
  const uses = DISHES[dish].uses, word = (k: string) => (k === 'eggs' ? (uses[k] > 1 ? `${uses[k]} eggs` : 'an egg') : PLAIN[k]), list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]); return missing.length ? `You need ${list(missing.map(word))}. Suki 24 sells ${missing.length > 2 ? 'them all' : missing.length > 1 ? 'both' : missing[0] === 'eggs' ? 'them' : 'it'}` : `Uses ${list(Object.keys(uses).map(word))}`;
}
export interface Bite { hp: number; pep: number; drink: boolean; meal: boolean }
/** Eat or drink one portion out of the fridge of a home, or out of the bag. */
export function eat(k: string, home = ''): Bite | null {
  const s = home ? fridgeOf(home) : bagOf(), F = FOODS[k], D = DISHES[k], hp = F?.hp || D?.hp || 0; if (!hp || !s[k]) return null;
  if (home) keep(home, take(s, k, 1), bagOf()); else profile.setState({ bag: take(s, k, 1) }); return { hp, pep: F?.pep || 0, drink: !!F?.drink, meal: !!D };
}
