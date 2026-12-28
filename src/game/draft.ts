import { HEROES, POWERS, type Form, type Guise, type Hero } from './hero';
import BOOK from './heroes.json';

/** One form of a hero that is still being made. `like` names the form of the team whose pattern is on the suit. */
export interface Shaped { name: string; suit: string; second: string; trim: string; aura: string; might: number; adds?: string[]; like: string; parts: string[]; cape?: string; hair?: string; eyes?: boolean; model?: { id: string; high: number } }
/** A hero that is being made or changed. Without `id` it becomes a new one. */
export interface Draft { id?: string; name: string; about: string; tags: string[]; change: string; powers: string[]; tune: { speed: number; damage: number; guard: number }; forms: Shaped[] }
/** Every button and the powers that can be on it. Flying and leaping share one, and the last two need none. */
export const BUTTONS = ['jump', 'sprint', 'fire', 'aim', 'reload', 'power', 'sight', 'grab', ''].map((key) => ({ key, powers: BOOK.powers.filter((p) => p.key === key).map((p) => p.id), many: key === 'jump' || key === '' }));
const TEAM = BOOK.heroes as Hero[], NORMAL = { speed: 100, damage: 100, guard: 100 }, base = (like: string) => { const [h, f] = like.split(':'); return TEAM.find((q) => q.id === h)?.forms.find((q) => q.id === f) || TEAM[0].forms[0]; };
/** All patterns there are, with the hero they come from. */
export const likes = (): [string, string][] => TEAM.flatMap((h) => h.forms.map((f): [string, string] => [`${h.id}:${f.id}`, `${h.name}, ${f.name}`]));
const likeOf = (w: Form['wear']) => { for (const h of TEAM) for (const f of h.forms) if (f.wear.print === w.print && f.wear.kind === w.kind) return `${h.id}:${f.id}`; return likes()[0][0]; };
const shaped = (f: Form): Shaped => ({ name: f.name, suit: f.suit, second: f.second, trim: f.trim, aura: f.aura, might: f.might, ...(f.adds?.length ? { adds: [...f.adds] } : {}), like: likeOf(f.wear), parts: f.wear.parts.filter((p) => p !== 'suit'), ...(f.wear.cape ? { cape: f.wear.cape } : {}), ...(f.wear.hair ? { hair: f.wear.hair } : {}), ...(f.wear.eyes ? { eyes: true } : {}), ...(f.model ? { model: { id: f.model.id, high: f.model.high } } : {}) });

/** An own hero, to change it. */
export const draftOf = (h: Hero): Draft => ({ id: h.id, name: h.name, about: h.about, tags: [...h.tags], change: h.change, powers: [...h.powers], tune: { ...NORMAL, ...h.tune }, forms: h.forms.map(shaped) });
/** A new hero that starts out like another one. */
export function copyOf(h: Hero): Draft { const { id: _id, ...d } = draftOf(h); return { ...d, name: `New ${h.name}`.slice(0, 20) }; }
/** A new hero, with as little as possible decided. */
export const blank = (): Draft => ({ name: '', about: '', tags: [], change: 'sun', powers: ['fly', 'bolt'], tune: { ...NORMAL }, forms: [{ name: 'First form', suit: '#1f3b57', second: '#e8e2d2', trim: '#e0a63a', aura: '#8fd8ff', might: 1, like: 'bantay:watch', parts: ['boots', 'mantle'] }] });
/** What the city gets to see. */
export const wire = (d: Draft) => ({ name: d.name, about: d.about, tags: d.tags, change: d.change, powers: d.powers, tune: d.tune, forms: d.forms.map(({ like, parts, cape, hair, eyes, ...f }) => ({ ...f, wear: { like, parts, cape, hair, eyes } })) });
/** Somebody who is this hero already, to look at. */
export function guiseOf(d: Draft, i: number, models: { id: string; bones?: Record<string, number> }[] = []): Guise {
  const f = d.forms[i] || d.forms[0], w = base(f.like).wear, m = f.model && models.find((q) => q.id === f.model!.id), form: Form = { id: 'draft', name: f.name, suit: f.suit, second: f.second, trim: f.trim, aura: f.aura, might: f.might, wear: { parts: ['suit', ...BOOK.pieces.map((p) => p.id).filter((p) => f.parts.includes(p))], print: w.print, kind: w.kind, cape: f.cape, hair: f.hair, eyes: f.eyes }, ...(m ? { model: { ...f.model!, bones: m.bones || {} } } : {}) }; return { hero: { id: 'draft', name: d.name, about: d.about, tags: d.tags, change: d.change, powers: d.powers, forms: [form], tune: d.tune }, form };
}
const keyOf = (id: string) => POWERS.get(id)?.key || '', many = (key: string) => key === 'jump' || !key;
/** The power every form has on the button of this one, or nothing. */
export const taken = (d: Draft, id: string) => (many(keyOf(id)) ? (d.powers.includes(id) ? id : '') : d.powers.find((p) => keyOf(p) === keyOf(id)) || '');
/** Choose a power, or put it back. It takes the place of whatever was on its button. With `form`, only that form has it. */
export function pickPower(d: Draft, id: string, form?: number) {
  const flip = (l: string[]) => (l.includes(id) ? l.filter((p) => p !== id) : [...l.filter((p) => many(keyOf(id)) || keyOf(p) !== keyOf(id)), id]); if (form === undefined) { const i = d.powers.findIndex((p) => !many(keyOf(id)) && p !== id && keyOf(p) === keyOf(id)); if (i >= 0) d.powers[i] = id; else d.powers = flip(d.powers); for (const f of d.forms) if (f.adds) { f.adds = f.adds.filter((p) => !d.powers.includes(p) && (many(keyOf(p)) || !d.powers.some((q) => keyOf(q) === keyOf(p)))); if (!f.adds.length) delete f.adds; } return; }
  const f = d.forms[form]; if (!f || taken(d, id)) return; f.adds = flip(f.adds || []); if (!f.adds.length) delete f.adds;
}
/** The heroes that fit what somebody is looking for: by name, words about them, a form, or something they can do. */
export function search(text: string, from: Hero[] = HEROES) { const w = text.trim().toLowerCase(); return w ? from.filter((h) => [h.name, h.about, ...h.tags, ...h.forms.map((f) => f.name), ...h.powers.map((p) => POWERS.get(p)?.name || '')].some((s) => s.toLowerCase().includes(w))) : from; }
