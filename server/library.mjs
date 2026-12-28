import fs from 'node:fs';
import { num, own, text } from './clean.mjs';

/** Every hero, form and power of the city's own team. A new one is a new entry in this file: nothing in the city knows any of them by name. */
export const BOOK = JSON.parse(fs.readFileSync(new URL('../src/game/heroes.json', import.meta.url), 'utf8'));
/** A name the way it is typed in a command. */
export const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const HEX = /^#[0-9a-f]{6}$/i, /** Words that already mean something after `/hero`. */ WORDS = new Set(['all', 'off', 'on', 'give', 'remove', 'make', 'undo', 'power', 'set', 'tough', 'stop', 'allow', 'nobody']);
const PIECES = BOOK.pieces.map((p) => p.id), POWERS = new Map(BOOK.powers.map((p) => [p.id, p])), L = BOOK.limits, list = (v) => (Array.isArray(v) ? v : []), known = (v) => [...new Set(list(v).filter((p) => POWERS.has(p)))];
class No extends Error {}
const need = (ok, why) => { if (!ok) throw new No(why); };
/** Two powers that would sit on the same button, in words, or nothing. Flying and leaping share one. */
const clash = (powers) => { const seen = new Map(); for (const id of powers) { const p = POWERS.get(id); if (!p.key || p.key === 'jump') continue; if (seen.has(p.key)) return `${seen.get(p.key)} and ${p.name} are on the same button. Choose one of them.`; seen.set(p.key, p.name); } return ''; };

function form(v, i, powers, models) {
  need(v && typeof v === 'object', 'Give the hero at least one form.'); const name = text(v.name, 24), id = plain(name).slice(0, 16); need(id.length > 1, `Give form ${i + 1} a name with at least two letters or numbers.`); for (const k of ['suit', 'second', 'trim', 'aura']) need(HEX.test(v[k]), `${name}: choose a colour for everything.`);
  const w = v.wear && typeof v.wear === 'object' ? v.wear : {}, [h, f] = String(w.like).split(':'), like = BOOK.heroes.find((q) => q.id === h)?.forms.find((q) => q.id === f) || BOOK.heroes[0].forms[0], parts = ['suit', ...PIECES.filter((p) => list(w.parts).includes(p))], adds = known(v.adds).filter((p) => !powers.includes(p)); const both = clash([...powers, ...adds]); need(!both, `${name}: ${both}`);
  let model; if (v.model) { need(models(v.model.id), `${name}: that model is not in the city any more.`); model = { id: v.model.id, high: Math.round(num(v.model.high, ...L.high, 1.8) * 100) / 100 }; }
  return { id, name, ...Object.fromEntries(['suit', 'second', 'trim', 'aura'].map((k) => [k, v[k].toLowerCase()])), might: Math.round(num(v.might, 1, BOOK.most.might, 1) * 10) / 10, ...(adds.length ? { adds } : {}), wear: { parts, print: like.wear.print, kind: like.wear.kind, ...(HEX.test(w.cape) ? { cape: w.cape.toLowerCase() } : {}), ...(HEX.test(w.hair) ? { hair: w.hair.toLowerCase() } : {}), ...(w.eyes === true ? { eyes: true } : {}) }, ...(model ? { model } : {}) };
}
/** Checks a hero that an admin made. Gives back one in the same shape as those of the team, or what has to change first. `taken` are the other heroes, and `models` finds a 3D model. */
export function cleanHero(v, { taken = [], models = () => null } = {}) {
  try {
    need(v && typeof v === 'object', 'That is not a hero.'); const name = text(v.name, 20), id = plain(name); need(/[a-z]{2}|[a-z]\d|\d[a-z]/.test(id), 'Give the hero a name with at least two letters from A to Z.'); need(!WORDS.has(id), 'That word is a command. Choose another name.'); need(![...BOOK.heroes, ...taken].some((h) => h.id === id || plain(h.name) === id), `There is already a hero called ${name}.`);
    const powers = known(v.powers); need(powers.length, 'Choose at least one power.'); need(powers.length <= L.powers, `Choose ${L.powers} powers at most.`); const both = clash(powers); need(!both, both);
    const F = list(v.forms); need(F.length, 'Give the hero at least one form.'); need(F.length <= L.forms, `A hero can have ${L.forms} forms at most.`); const forms = F.map((f, i) => form(f, i, powers, models)); for (const [i, f] of forms.entries()) need(forms.findIndex((q) => q.id === f.id) === i, `Two forms are called ${f.name}.`);
    return { hero: { id, name, about: text(v.about, 90), tags: [...new Set(list(v.tags).map((t) => text(t, 16)).filter(Boolean))].slice(0, 6), change: BOOK.shows.some((s) => s.id === v.change) ? v.change : 'sun', powers, forms, tune: Object.fromEntries(Object.entries(L.tune).map(([k, [a, b]]) => [k, Math.round(num(own(v.tune, k), a, b, 100))])) } };
  } catch (e) { return { why: e instanceof No ? e.message : 'That is not a hero.' }; }
}
