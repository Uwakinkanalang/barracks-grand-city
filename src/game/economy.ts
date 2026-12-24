import { profile, type HomeState } from '../core/store';
import LIFE from './life.json';

export interface PropertyDef { id: string; name: string; price: number; income: number; blurb: string }
/** Income is paid per in-game hour into the business safe, up to a 24-hour cap. */
export const PROPERTIES: PropertyDef[] = [
  { id: 'carwash', name: 'Suds & Shine Car Wash', price: 4500, income: 60, blurb: 'Clean cars. Cleaner books.' },
  { id: 'depot', name: 'Gridline Cab Depot', price: 9000, income: 130, blurb: 'Every fare in the city pays you a slice.' },
  { id: 'noodle', name: 'Noodle Republic', price: 14000, income: 210, blurb: 'Open late. Very, very late.' },
  { id: 'arcade', name: 'Pixel Harbor Arcade', price: 22000, income: 340, blurb: 'Quarters add up.' },
  { id: 'club', name: 'Club Velvet Static', price: 45000, income: 760, blurb: 'The loudest front in Grand City.' },
];
export const MAX_LEVEL = 3;
export const upgradeCost = (def: PropertyDef, level: number) => Math.round(def.price * 0.6 * level);
export const incomePerHour = (def: PropertyDef, level: number) => Math.round(def.income * (1 + (level - 1) * 0.75));

export function earn(n: number) { if (n > 0) profile.setState((s) => ({ cash: s.cash + Math.round(n) })); }
/** Cash is used first, then the bank card covers the rest. */
export function spend(n: number): boolean {
  const s = profile.getState();
  if (n < 0 || s.cash + s.bank < n) return false;
  const fromCash = Math.min(s.cash, n);
  profile.setState({ cash: s.cash - fromCash, bank: s.bank - (n - fromCash) });
  return true;
}
export function deposit(n: number) {
  const s = profile.getState(), v = Math.floor(Math.min(Math.max(n, 0), s.cash));
  profile.setState({ cash: s.cash - v, bank: s.bank + v });
  return v;
}
export function withdraw(n: number) {
  const s = profile.getState(), v = Math.floor(Math.min(Math.max(n, 0), s.bank));
  profile.setState({ cash: s.cash + v, bank: s.bank - v });
  return v;
}
export function buyProperty(id: string): boolean {
  const def = PROPERTIES.find((p) => p.id === id), s = profile.getState();
  if (!def || s.properties[id] || !spend(def.price)) return false;
  profile.setState((q) => ({ properties: { ...q.properties, [id]: { level: 1, stored: 0 } } }));
  return true;
}
export function upgradeProperty(id: string): boolean {
  const def = PROPERTIES.find((p) => p.id === id), own = profile.getState().properties[id];
  if (!def || !own || own.level >= MAX_LEVEL || !spend(upgradeCost(def, own.level))) return false;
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
  return v;
}
// ---------------------------------------------------------------- homes
export type RoomStyle = 'studio' | 'loft' | 'house' | 'pent';
export interface HomeDef { id: string; name: string; kind: string; price: number; room: RoomStyle; blurb: string; /** How it is painted when first sold. */ wall: number; accent: number }
export const HOMES = LIFE.homes as HomeDef[];
export const homeOf = (id: string) => HOMES.find((h) => h.id === id);
export const resale = (h: HomeDef) => Math.round(h.price * 0.7);
export function buyHome(id: string): boolean { const h = homeOf(id); if (!h || profile.getState().homes[id] || !spend(h.price)) return false; profile.setState((s) => ({ homes: { ...s.homes, [id]: { wall: h.wall, accent: h.accent, open: 'ask' } } })); return true; }
export function sellHome(id: string): number { const h = homeOf(id), s = profile.getState(); if (!h || !s.homes[id]) return 0; const { [id]: _, ...rest } = s.homes, n = resale(h); profile.setState({ homes: rest, bank: s.bank + n }); return n; }
export function setHome(id: string, k: Partial<HomeState>) { const h = profile.getState().homes[id]; if (h) profile.setState((s) => ({ homes: { ...s.homes, [id]: { ...h, ...k } } })); }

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
export function receive(id: string, n: number, toBank: boolean): boolean {
  const s = profile.getState(); if (!id || s.paid.includes(id) || !Number.isFinite(n) || n <= 0 || n > 1e7) return false; const v = Math.round(n);
  profile.setState({ paid: [...s.paid.slice(-59), id], ...(toBank ? { bank: s.bank + v } : { cash: s.cash + v }) }); return true;
}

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

/** Hospital and police fees never take more than the player carries. */
export function fee(n: number): number {
  const v = Math.min(n, profile.getState().cash);
  profile.setState((s) => ({ cash: s.cash - v }));
  return v;
}
