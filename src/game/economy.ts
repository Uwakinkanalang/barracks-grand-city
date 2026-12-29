import { account, profile, type HomeState, type Wire } from '../core/store';
import { money } from '../core/math';
import type { RoomKind } from '../world/interiors';
import LIFE from './life.json';
import { opId, split, teller, type Kind } from './teller';

export interface PropertyDef { id: string; name: string; price: number; income: number; blurb: string }
/** Income is paid per in-game hour (one real minute) into the business safe, up to a 24-hour cap. Prices are shared with the server. */
export const PROPERTIES = LIFE.biz as PropertyDef[];
export const MAX_LEVEL = LIFE.maxLevel;
export const upgradeCost = (def: PropertyDef, level: number) => Math.round(def.price * LIFE.upgrade * level);
export const incomePerHour = (def: PropertyDef, level: number) => Math.round(def.income * (1 + (level - 1) * LIFE.incomeBonus));

/** The time shown on the bank statement. The game sets this to the city's clock. */
export const bankClock = { hour: () => profile.getState().hour };
/** One line on the bank statement. */
const entry = (what: string, n: number) => { const s = profile.getState(); return n ? [{ what, n, day: s.day, hour: bankClock.hour() }, ...s.ledger].slice(0, 40) : s.ledger; };
export function earn(n: number) { const v = Math.round(n); if (v <= 0) return; profile.setState((s) => ({ cash: s.cash + v })); teller.post('earn', v); }
/** Pay that is still waiting is used first, then what is carried, then the bank card covers the rest. */
export function spend(n: number, what = 'Card payment', k: Kind = 'spend', x = ''): boolean {
  const s = profile.getState();
  if (n < 0 || teller.held + Math.max(0, s.cash) + s.bank < n) return false;
  const held = split(n, teller.held), cash = split(n - held, s.cash);
  teller.held -= held;
  profile.setState({ cash: s.cash - cash, bank: s.bank - (n - held - cash), ledger: entry(what, -n) });
  teller.post(k, n, what, x);
  return true;
}
/** What a bet did to the account. The city keeps the money of players with an account, so for them it is only written down. */
export function wagered(what: string, n: number) { if (n) profile.setState((s) => ({ ...(teller.live ? {} : { cash: s.cash + n }), ledger: entry(what, n) })); }
export function deposit(n: number) {
  const s = profile.getState(), v = Math.floor(Math.max(0, Math.min(n, s.cash, teller.space)));
  if (teller.live) teller.space -= v;
  profile.setState({ cash: s.cash - v, bank: s.bank + v, ledger: entry('Put in the bank', -v) });
  teller.post('in', v, 'Put in the bank');
  return v;
}
export function withdraw(n: number) {
  const s = profile.getState(), v = Math.floor(Math.max(0, Math.min(n, s.bank, teller.live ? 1e6 : Infinity)));
  profile.setState({ cash: s.cash + v, bank: s.bank - v, ledger: entry('Taken from the bank', v) });
  teller.post('out', v, 'Taken from the bank');
  return v;
}
export function buyProperty(id: string): boolean {
  const def = PROPERTIES.find((p) => p.id === id), s = profile.getState();
  if (!def || s.properties[id] || !spend(def.price, def.name, 'biz', id)) return false;
  profile.setState((q) => ({ properties: { ...q.properties, [id]: { level: 1, stored: 0 } } }));
  return true;
}
export function upgradeProperty(id: string): boolean {
  const def = PROPERTIES.find((p) => p.id === id), own = profile.getState().properties[id];
  if (!def || !own || own.level >= MAX_LEVEL || !spend(upgradeCost(def, own.level), def.name, 'up', id)) return false;
  profile.setState((q) => ({ properties: { ...q.properties, [id]: { ...q.properties[id], level: own.level + 1 } } }));
  return true;
}
export function accrue(hours: number) {
  const s = profile.getState();
  if (!Object.keys(s.properties).length) return;
  const next: typeof s.properties = {};
  for (const [id, own] of Object.entries(s.properties)) {
    const def = PROPERTIES.find((p) => p.id === id);
    if (!def) continue;
    const rate = incomePerHour(def, own.level);
    next[id] = { ...own, stored: Math.min(own.stored + rate * hours, rate * 24) };
  }
  profile.setState({ properties: next });
}
export function collectIncome(id: string): number {
  const own = profile.getState().properties[id];
  if (!own) return 0;
  const v = Math.floor(own.stored);
  profile.setState((q) => ({ cash: q.cash + v, properties: { ...q.properties, [id]: { ...own, stored: own.stored - v } } }));
  teller.post('take', v, 'Income', id);
  return v;
}
// ---------------------------------------------------------------- homes
export type RoomStyle = 'studio' | 'loft' | 'house' | 'pent';
export interface HomeDef { id: string; name: string; kind: string; price: number; room: RoomStyle; blurb: string; /** Different missions to finish before it is for sale, so money alone does not buy the best homes. */ needs?: number; /** How it is painted when first sold. */ wall: number; accent: number; /** The building it is a room in, and its number there. Only one person can have such a room, and everyone only one of them. */ flat?: string; no?: number }
export const HOMES = LIFE.homes as HomeDef[];
export const homeOf = (id: string) => HOMES.find((h) => h.id === id);
/** Whose front door on the street leads to a home: its own, or that of the building it is a room in. */
export const doorOf = (id: string) => homeOf(id)?.flat || id;
export const roomsIn = (flat: string) => HOMES.filter((h) => h.flat === flat);
/** Whether a place on the map is the player's own home, business or apartment building. */
export const isMine = (q: { id: string; type: string }) => { const s = profile.getState(); return q.type === 'home' ? !!s.homes[q.id] : q.type === 'property' ? !!s.properties[q.id] : q.type === 'flats' && roomsIn(q.id).some((h) => s.homes[h.id]); };
export const resale = (h: HomeDef) => Math.round(h.price * LIFE.resale);
/** Why a home is not for sale to this player yet, or nothing if it is. */
export const homeLock = (id: string) => { const h = homeOf(id), n = h?.needs || 0, s = profile.getState(), done = s.missions.length, other = h?.flat && roomsIn(h.flat).find((q) => q.id !== id && s.homes[q.id]); if (other) return `One room each. Yours is room ${other.no}; sell it first.`; return done < n ? `Finish ${n} different missions first. You have done ${done}.` : ''; };
export function buyHome(id: string): boolean { const h = homeOf(id); if (!h || homeLock(id) || profile.getState().homes[id] || !spend(h.price, h.name, 'home', id)) return false; profile.setState((s) => ({ homes: { ...s.homes, [id]: { wall: h.wall, accent: h.accent, open: 'ask' } } })); return true; }
export function sellHome(id: string): number { const h = homeOf(id), s = profile.getState(); if (!h || !s.homes[id]) return 0; const { [id]: _, ...rest } = s.homes, n = resale(h); profile.setState({ homes: rest, ...(teller.live ? {} : { cash: s.cash + n }), ledger: entry('Sold ' + h.name, n) }); teller.post('sell', n, 'Sold ' + h.name, id); return n; }
/** A home that somebody else got first: gone again, and every peso back. With an account the city keeps the money, so only the home goes. */
export function undoHome(id: string): boolean { const h = homeOf(id), s = profile.getState(); if (!h || !s.homes[id]) return false; const { [id]: _, ...rest } = s.homes; profile.setState({ homes: rest, ...(teller.live ? {} : { cash: s.cash + h.price, ledger: entry('Returned for ' + h.name, h.price) }) }); return true; }
export function setHome(id: string, k: Partial<HomeState>) { const h = profile.getState().homes[id]; if (h) profile.setState((s) => ({ homes: { ...s.homes, [id]: { ...h, ...k } } })); }

// ---------------------------------------------------------------- hotels
export interface HotelDef { id: string; name: string; /** What a whole day in a standard room costs. */ night: number; /** The standard room, and the better one at the top. */ room: RoomKind; plus: RoomKind; /** The lobby is on the first, the best rooms are on the last. */ floors: number; /** Colours of the walls, and of the cushions, carpets and the wall behind the desk. */ paint: string; cloth: string; blurb: string }
export const HOTELS = LIFE.hotels as HotelDef[];
export const hotelOf = (id: string) => HOTELS.find((h) => h.id === id);
/** How many more hours the player has a room in this hotel. */
export const staying = (id: string, hour: number) => { const { stay, day } = profile.getState(); return stay?.id === id ? Math.max(0, stay.till - (day * 24 + hour)) : 0; };
/** How long a room can be had for, and which part of the price of a whole day that costs. */
export const STAYS = [{ hours: 3, part: 0.3 }, { hours: 12, part: 0.65 }, { hours: 24, part: 1 }];
/** How many others can have a key card for one room. */
export const ROOMMATES = LIFE.roommates;
/** Doors on every floor. */
export const DOORS = 8;
/** What a room costs for a number of hours, or 0 if it cannot be had for that long. */
export const rateOf = (h: HotelDef, hours: number, plus: boolean) => { const s = STAYS.find((q) => q.hours === hours); return s ? Math.max(5, Math.round((h.night * s.part * (plus ? 1.6 : 1)) / 5) * 5) : 0; };
export interface KeyCard { no: number; floor: number; plus: boolean; left: number }
/** The key card of a guest who still has time left. A room from before there were key cards is number 201. */
export function keyOf(id: string, hour: number): KeyCard | null { const left = staying(id, hour), s = profile.getState().stay; if (!left || !s) return null; const no = s.no || 201; return { no, floor: Math.floor(no / 100), plus: !!s.plus, left }; }
/** Pay for a room by the hour. Says which number it has, or 0 if nothing was booked. Rooms that are `taken` go to nobody else, unless the hotel is full. */
export function checkIn(id: string, hour: number, hours: number, plus: boolean, taken: Set<number> = new Set()): number {
  const h = hotelOf(id), price = h ? rateOf(h, hours, plus) : 0; if (!h || !price || !spend(price, h.name)) return 0; const all = Array.from({ length: (plus ? 1 : h.floors - 2) * DOORS }, (_, i) => ((plus ? h.floors : 2) + Math.floor(i / DOORS)) * 100 + 1 + (i % DOORS)), free = all.filter((n) => !taken.has(n)), l = free.length ? free : all, no = l[Math.floor(Math.random() * l.length)];
  profile.setState((s) => ({ stay: { id, till: s.day * 24 + hour + hours, no, ...(plus ? { plus } : {}) } })); return no;
}
/** Pay for more hours in the same room. They start when the old ones end, or now if those are over. */
export function stayLonger(id: string, hour: number, hours: number): boolean { const h = hotelOf(id), s = profile.getState().stay, price = h && s?.id === id ? rateOf(h, hours, !!s.plus) : 0; if (!h || !s || !price || !spend(price, h.name)) return false; profile.setState((q) => ({ stay: { ...s, till: Math.max(s.till, q.day * 24 + hour) + hours } })); return true; }
export const checkOut = () => profile.setState({ stay: null });

// ---------------------------------------------------------------- work
export type WorkId = keyof typeof LIFE.work;
export const WORK = LIFE.work as Record<WorkId, { title: string; pay: number; min: number }>;
export const SHARES = LIFE.shares, STAFF_PER_LEVEL = LIFE.staffPerLevel;
/** What a business makes from one finished job. */
export const jobValue = (id: WorkId, level = 1) => Math.round(WORK[id].pay * (1 + (level - 1) * LIFE.levelBonus));
/** Your cut: everything in your own business, the house rate for the city's. */
export const wageAt = (id: WorkId, level: number, mine: boolean) => Math.round(jobValue(id, level) * (mine || id === 'freight' ? 1 : LIFE.houseCut));
export const hiringOf = (id: string) => profile.getState().hiring[id] || { on: false, share: 0.6 };
export function setHiring(id: string, k: { on?: boolean; share?: number }) { const h = { ...hiringOf(id), ...k }; if (!SHARES.includes(h.share)) h.share = 0.6; profile.setState((s) => ({ hiring: { ...s.hiring, [id]: h } })); }
/** Credit a payment from online play once, however many times it is delivered. */
export function receive(id: string, n: number, listed: boolean, what = 'Staff earnings'): boolean {
  const s = profile.getState(); if (!id || s.paid.includes(id) || !Number.isFinite(n) || n <= 0 || n > 1e7) return false; const v = Math.round(n);
  profile.setState({ paid: [...s.paid.slice(-59), id], cash: s.cash + v, ...(listed ? { ledger: entry(what, v) } : {}) }); return true;
}

// ---------------------------------------------------------------- Bcash
export const WIRE_MAX = LIFE.wire.max;
/** Hand money to another player, out of what is carried. It stays listed until the city says it arrived, so a lost connection can neither lose nor repeat it. */
export function wire(to: string, name: string, amount: number, city: string): Wire | null {
  const s = profile.getState(); if (!Number.isInteger(amount) || amount < 1 || amount > WIRE_MAX || amount > s.cash) return null;
  const w: Wire = { id: opId('w'), to, name, amount, city }; profile.setState({ cash: s.cash - amount, wires: [...s.wires, w], ledger: entry('To ' + name, -amount) }); teller.post('wire', amount, 'To ' + name, to, w.id); return w;
}
/** What the money in the pocket is called: Bcash for Barracks members, cash for everyone who plays with game money. */
export const cashName = () => (teller.real ? 'Bcash' : 'Cash');
/** Everything a player has. */
export const wealth = () => { const s = profile.getState(); return s.cash + s.bank + teller.held - teller.owed; };
/** What a player should know about their account, if anything is unusual. */
export function bankNote(): string { const { owed, held } = teller, L = LIFE.bank; return !teller.live ? '' : owed > 0 ? `You owe ${money(owed)} because a payment did not go through. Your next pay settles it.` : !account.bcash ? '' : teller.away ? 'Bcash is not answering right now. It will catch up by itself.' : held > 0 ? `${money(held)} of your pay is waiting. Playing adds up to ${money(L.hour)} an hour and ${money(L.day)} a day. Shops already take it.` : !teller.real ? 'This is game money. Members of the Barracks Discord play with their Bcash.' : ''; }
export const pendingWires = (city: string) => profile.getState().wires.filter((w) => w.city === city);
/** The city answered: forget the transfer, or give the money back. False when it was already settled. */
export function wired(id: string, ok: boolean): boolean { const s = profile.getState(), w = s.wires.find((q) => q.id === id); if (!w) return false; profile.setState({ wires: s.wires.filter((q) => q !== w), ...(ok ? {} : { ...(teller.live ? {} : { cash: s.cash + w.amount }), ledger: entry('Returned from ' + w.name, w.amount) }) }); return true; }

// ---------------------------------------------------------------- fitness
export type FitKey = 'power' | 'stamina' | 'grit';
export const DAY_PASS = 15, MEMBERSHIP = 400, SETS_A_DAY = 6;
export const freshLegs = () => { const { fit, day } = profile.getState(); return fit.day === day ? Math.max(0, SETS_A_DAY - fit.sets) : SETS_A_DAY; };
/** One set at the gym. Good form counts, and every level is a little harder than the last. */
export function train(k: FitKey, form: number): number { if (!freshLegs()) return 0; const { fit, day } = profile.getState(), gain = Math.min(100 - fit[k], Math.max(0.5, 5 * Math.min(1, Math.max(0, form)) * (1 - fit[k] / 125))); profile.setState({ fit: { ...fit, [k]: Math.round((fit[k] + gain) * 10) / 10, sets: fit.day === day ? fit.sets + 1 : 1, day } }); return gain; }
export const rested = () => profile.setState((s) => ({ fit: { ...s.fit, sets: 0 } }));
export const punchPower = () => 1 + profile.getState().fit.power * 0.006;
export const tireRate = () => 1 - profile.getState().fit.stamina * 0.005;
export const toughness = () => 1 - profile.getState().fit.grit * 0.0025;

// ---------------------------------------------------------------- focus and walking
/** Breathing exercises worth doing in a day. */
export const SITS_A_DAY = 3;
export const calm = () => { const { fit, day } = profile.getState(); return fit.sitDay === day ? Math.max(0, SITS_A_DAY - fit.sits) : SITS_A_DAY; };
export function breathe(form: number): number { if (!calm()) return 0; const { fit, day } = profile.getState(), gain = Math.min(100 - fit.focus, Math.max(0.5, 4 * Math.min(1, Math.max(0, form)) * (1 - fit.focus / 125))); profile.setState({ fit: { ...fit, focus: Math.round((fit.focus + gain) * 10) / 10, sits: fit.sitDay === day ? fit.sits + 1 : 1, sitDay: day } }); return gain; }
/** A focused mind makes the timing band wider and a dodged blow last longer. */
export const focusBand = () => 1 + profile.getState().fit.focus * 0.004;
export const focusSlow = () => 1 + profile.getState().fit.focus * 0.007;
/** Called many times a second, so it changes the numbers in place instead of announcing each step. */
export function walk(m: number) { const s = profile.getState(), f = s.fit; if (f.walkDay !== s.day) { f.walkDay = s.day; f.walked = 0; } f.walked += m; s.stats.walked += m; }

/** Hospital and police fees never take more than the player carries. */
export function fee(n: number): number {
  const v = split(n, profile.getState().cash);
  profile.setState((s) => ({ cash: s.cash - v }));
  teller.post('fee', v);
  return v;
}
