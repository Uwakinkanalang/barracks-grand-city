// @ts-nocheck
import { describe, expect, it } from 'vitest';
import BOOK from '../src/game/heroes.json';
import { HEROES } from '../src/game/hero';

const HEX = /^#[0-9a-f]{6}$/, WORD = /^[a-z]{2,10}$/, POWERS = new Map(BOOK.powers.map((p) => [p.id, p]));
describe('a hero who is not finished yet', () => {
  it('is in no list that a player or an admin sees', () => { for (const h of BOOK.drafts) { expect(BOOK.heroes.some((q) => q.id === h.id)).toBe(false); expect(HEROES.some((q) => q.id === h.id)).toBe(false); } });
});
describe('the library of heroes', () => {
  it('knows every power by one word, with what it costs and how long it rests', () => {
    expect(POWERS.size).toBe(BOOK.powers.length);
    for (const p of BOOK.powers) { expect(p.id).toMatch(WORD); expect(p.name.length).toBeGreaterThan(2); expect(p.what.length).toBeGreaterThan(8); expect(p.cost, p.id).toBeGreaterThanOrEqual(0); expect(p.cost, p.id).toBeLessThanOrEqual(100); expect(p.wait, p.id).toBeGreaterThanOrEqual(0); }
  });
  it('has the whole team, each with a name and a word of its own', () => {
    expect(BOOK.heroes.map((h) => h.id)).toEqual(['bantay', 'kidlat', 'lambat', 'bakal', 'sinag', 'anino', 'perlas', 'uwak']);
    expect(new Set(BOOK.heroes.map((h) => h.name)).size).toBe(BOOK.heroes.length);
  });
  it('gives every hero powers that exist and at least one form that can be drawn', () => {
    for (const h of [...BOOK.heroes, ...BOOK.drafts]) {
      expect(h.powers.length, h.id).toBeGreaterThan(2); for (const p of h.powers) expect(POWERS.has(p), `${h.id}: ${p}`).toBe(true);
      expect(h.forms.length, h.id).toBeGreaterThan(0); expect(new Set(h.forms.map((f) => f.id)).size).toBe(h.forms.length);
      for (const f of h.forms) { expect(f.id).toMatch(WORD); for (const k of ['suit', 'second', 'trim', 'aura']) expect(f[k], `${h.id} ${f.id} ${k}`).toMatch(HEX); expect(f.might).toBeGreaterThanOrEqual(1); expect(f.might).toBeLessThanOrEqual(BOOK.most.might); for (const p of f.adds || []) expect(POWERS.has(p) && !h.powers.includes(p), `${h.id} ${f.id}: ${p}`).toBe(true); }
    }
  });
  it('never puts two powers of one hero on the same key', () => { const SLOTS = ['', 'jump', 'sprint', 'fire', 'aim', 'reload', 'power', 'sight', 'grab']; for (const p of BOOK.powers) expect(SLOTS, p.id).toContain(p.key); for (const h of BOOK.heroes) for (const f of h.forms) { const l = [...h.powers, ...(f.adds || [])].map((p) => POWERS.get(p).key).filter((k) => k && k !== 'jump'); expect(new Set(l).size, `${h.id} ${f.id}: ${l}`).toBe(l.length); } });
  it('looks different from form to form and from hero to hero', () => { const all = BOOK.heroes.flatMap((h) => h.forms.map((f) => f.suit + f.second + f.trim + f.aura)); expect(new Set(all).size).toBe(all.length); });
  it('can be found by name, by what they do and by the powers they have', () => { for (const h of BOOK.heroes) { expect(h.about.length).toBeGreaterThan(10); expect(h.tags.length).toBeGreaterThan(1); } });
});
