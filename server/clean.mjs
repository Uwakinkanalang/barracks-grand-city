// Everything a client says about itself is rebuilt field by field, so nothing unexpected is stored or passed on.
import fs from 'node:fs';
import { stock } from './pantry.mjs';
import { cleanPets } from './pets.mjs';
import { cleanPlan } from './plan.mjs';
export { cleanPlan };

export const LIFE = JSON.parse(fs.readFileSync(new URL('../src/game/life.json', import.meta.url), 'utf8'));
export const HOTELS = new Set(LIFE.hotels.map((h) => h.id)), HOMES = new Map(LIFE.homes.map((h) => [h.id, h])), SHOPS = new Map(LIFE.biz.map((b) => [b.id, b])), BIZ = new Set(Object.keys(LIFE.work).filter((b) => b !== 'freight'));
const HEX = /^#[0-9a-f]{6}$/i, GUNS = ['fists', 'bat', 'blade', 'pistol', 'smg', 'shotgun', 'rifle'];
export const num = (v, a, b, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d), int = (v, a, b, d = 0) => Math.round(num(v, a, b, d));
export const text = (v, max) => (typeof v === 'string' ? v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const UNSEEN = /[\u115f\u1160\u2800\u3164\uffa0]/g, SIGNS = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** A name as it is in the Barracks server. Clan marks stay whole, also emoji that are joined from several; what cannot be seen goes. */
export const nick = (v, max = 64) => {
  if (typeof v !== 'string') return ''; const s = v.replace(/^\s*\[AFK\]\s*/i, '').replace(UNSEEN, ' ').replace(/(?<!\p{Extended_Pictographic}[\ufe0f\u{1f3fb}-\u{1f3ff}]?)\u200d|\u200d(?!\p{Extended_Pictographic})/gu, '').replace(/(?!\u200d)[\p{C}\p{Zl}\p{Zp}]/gu, (c) => (/\s/.test(c) ? ' ' : '')).replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
  let out = ''; for (const { segment } of SIGNS.segment(s)) { if (out.length + segment.length > max) break; out += segment; } return out.trim();
};
export const word = (v, max = 24) => (typeof v === 'string' && /^[a-z0-9:_-]*$/i.test(v) ? v.slice(0, max) : '');
/** Look up a name a client sent. Plain o[k] would also find things every object has, such as "constructor". */
export const own = (o, k) => (o && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);
const near = (v) => LIFE.shares.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)), entries = (o, max = 60) => Object.entries(o && typeof o === 'object' ? o : {}).slice(0, max);
const words = (l, max) => [...new Set((Array.isArray(l) ? l : []).map((w) => word(w)).filter(Boolean))].slice(0, max);

/** A row of sliders, left out when nobody touched them. The numbers of sliders are those in src/render/faces.ts. */
const dials = (name, l, n, first) => { if (!Array.isArray(l)) return {}; const v = Array.from({ length: n }, (_, i) => (first && !i ? int(l[0], 0, first) : int(l[i], -100, 100)) || 0); return v.some(Boolean) ? { [name]: v } : {}; };
export const cleanLook = (l) => ({ gender: l?.gender === 1 ? 1 : 0, skin: HEX.test(l?.skin) ? l.skin : '#a9744f', hair: int(l?.hair, 0, 11, 1), hairColor: HEX.test(l?.hairColor) ? l.hairColor : '#1b1512', outfit: word(l?.outfit) || 'fatigue', accessory: int(l?.accessory, 0, 33554431), ...dials('face', l?.face, 28, 9), ...dials('body', l?.body, 6), ...(HEX.test(l?.eyes) ? { eyes: l.eyes } : {}), ...(typeof l?.sign === 'boolean' ? { sign: l.sign } : {}) });
export const cleanHomes = (o) => { const r = {}; for (const [id, h] of entries(o)) if (HOMES.has(id)) { const fridge = stock(h?.fridge), plan = cleanPlan(h?.plan); r[id] = { wall: int(h?.wall, 0, 11), accent: int(h?.accent, 0, 11), open: ['all', 'ask', 'none'].includes(h?.open) ? h.open : 'ask', ...(h?.keep === true ? { keep: true } : {}), ...(Object.keys(fridge).length ? { fridge } : {}), ...(plan ? { plan } : {}) }; } return r; };
export const cleanBiz = (o) => { const r = {}; for (const [id, b] of entries(o)) if (BIZ.has(id)) r[id] = { level: int(b?.level, 1, 3, 1), hiring: b?.hiring === true, share: near(num(b?.share, 0, 1, 0.5)) }; return r; };
export function cleanState(s) {
  if (!Array.isArray(s) || s.length < 13) return null; const v = s[13];
  const o = [num(s[0], -6000, 6000), num(s[1], -200, 500), num(s[2], -6000, 6000), num(s[3], -7, 7), num(s[4], 0, 120), word(s[5], 10) || 'move', word(s[6], 10) || 'fists', s[7] ? 1 : 0, num(s[8], -2, 2), word(s[9], 60), int(s[10], 0, 255), num(s[11], -6000, 6000), num(s[12], -6000, 6000)];
  if (Array.isArray(v)) o.push([word(v[0]) || 'marlowe', HEX.test(v[1]) ? v[1] : '#888888', num(v[2], -1, 1), num(v[3], -1, 1), num(v[4], -1, 1), num(v[5], -1, 1, 1), num(v[6], -120, 120), num(v[7], -1, 1), v[8] ? 1 : 0, v[9] ? 1 : 0, v[10] ? 1 : 0, num(v[11], 0, 1), ...(typeof v[12] === 'number' ? [num(v[12], -100, 100)] : [])]); // the last one is how far someone is with getting in or out
  if (typeof s[14] === 'number' && Number.isFinite(s[14])) { if (o.length < 14) o.push(null); o.push(int(s[14], 0, 100)); } // health; pages from before this existed do not send it
  const r = s[16]; if (o.length === 15 && Array.isArray(r) && r.length === 5) o.push(null, [int(r[0], 0, 7), int(r[1], 0, 15), int(r[2], -1, 1), num(r[3], -2, 2), num(r[4], -8, 8)]); // which train they ride in and where they are in it; the place before it belongs to the server
  return o;
}
/** A player's progress. Money, homes and businesses are left out on purpose: those only change through the server. */
export function cleanSave(s) {
  if (!s || typeof s !== 'object' || s.started !== true) return null; const weapons = {}, best = {}, stats = {}, hiring = {}, f = s.fit || {};
  for (const [id, w] of entries(s.weapons)) if (GUNS.includes(id)) weapons[id] = { mag: int(w?.mag, 0, 200), ammo: int(w?.ammo, 0, 2000) };
  for (const [k, v] of entries(s.best, 12)) if (word(k)) best[word(k)] = num(v, 0, 1e5); for (const [k, v] of entries(s.stats, 24)) if (word(k)) stats[word(k)] = num(v, 0, 1e12);
  for (const [k, v] of entries(s.hiring)) if (BIZ.has(k)) hiring[k] = { on: v?.on === true, share: near(num(v?.share, 0, 1, 0.6)) };
  return {
    started: true, health: num(s.health, 1, 100, 100), armor: num(s.armor, 0, 100), weapons, weapon: own(weapons, s.weapon) ? s.weapon : 'fists', look: cleanLook(s.look), outfits: words(s.outfits, 80), hiring, homes: cleanHomes(s.homes), stay: HOTELS.has(s.stay?.id) ? { id: s.stay.id, till: num(s.stay.till, 0, 3e7), ...(Number.isInteger(s.stay.no) && s.stay.no > 200 && s.stay.no < 9999 ? { no: s.stay.no } : {}), ...(s.stay.plus === true ? { plus: true } : {}) } : null, tickets: int(s.tickets, 0, 99), pets: cleanPets(s.pets, cleanHomes(s.homes)), bag: stock(s.bag),
    fit: { power: num(f.power, 0, 100), stamina: num(f.stamina, 0, 100), grit: num(f.grit, 0, 100), focus: num(f.focus, 0, 100), sits: int(f.sits, 0, 99), sitDay: int(f.sitDay, 0, 1e6), walked: num(f.walked, 0, 1e9), walkDay: int(f.walkDay, 0, 1e6), sets: int(f.sets, 0, 99), day: int(f.day, 0, 1e6), member: f.member === true, pass: int(f.pass, 0, 1e6) },
    ledger: (Array.isArray(s.ledger) ? s.ledger : []).slice(0, 40).map((l) => ({ what: text(l?.what, 40), n: int(l?.n, -1e9, 1e9), day: int(l?.day, 0, 1e6), hour: num(l?.hour, 0, 24) })),
    garage: (Array.isArray(s.garage) ? s.garage : []).slice(0, 8).map((c) => ({ model: word(c?.model) || 'marlowe', color: HEX.test(c?.color) ? c.color : '#888888', engine: int(c?.engine, 0, 3), brakes: int(c?.brakes, 0, 3), armor: int(c?.armor, 0, 3) })), garageSlots: int(s.garageSlots, 2, 8, 2),
    missions: words(s.missions, 40), best, tags: [...new Set((Array.isArray(s.tags) ? s.tags : []).slice(0, 200).map((t) => int(t, 0, 999)))], hour: num(s.hour, 0, 24, 9), day: int(s.day, 1, 1e6, 1), pos: Array.isArray(s.pos) && s.pos.length === 3 ? [num(s.pos[0], -6000, 6000), num(s.pos[1], -6000, 6000), num(s.pos[2], -7, 7)] : null, stats,
  };
}
