import { MOST, NAMES, PETS, petName, type Pet } from '../../server/pets.mjs';
import { profile } from '../core/store';
import { spend } from './economy';
import LIFE from './life.json';

const list = () => profile.getState().pets, set = (pets: Pet[]) => profile.setState({ pets }), change = (id: string, f: (p: Pet) => Pet) => { const l = list(); if (!l.some((p) => p.id === id)) return false; set(l.map((p) => (p.id === id ? f(p) : p))); return true; };
const stay = ({ with: _w, ...p }: Pet): Pet => p, house = (id?: string) => LIFE.homes.find((h) => h.id === id);
/** The pet that goes along with the player. */
export const follower = (): Pet | null => list().find((p) => p.with) || null;
export const petOf = (id: string): Pet | null => list().find((p) => p.id === id) || null;
/** Where a pet sleeps when it is not along: its own house, or the first one its owner has. */
const lodging = (p: Pet) => { const h = profile.getState().homes; return p.home && h[p.home] ? p.home : Object.keys(h)[0]; };
/** Adopt an animal. It costs the fee and comes along right away. */
export function adopt(kind: string, coat: number, name: string): Pet | null {
  const K = Object.hasOwn(PETS, kind) ? PETS[kind] : null; if (!K || list().length >= MOST || !spend(K.price, 'Pet adoption')) return null; const used = new Set(list().map((p) => p.name)), free = NAMES.filter((n) => !used.has(n)), home = Object.keys(profile.getState().homes)[0];
  const p: Pet = { id: 'p' + Math.random().toString(36).slice(2, 9).padEnd(7, '0'), kind, coat: K.coats[coat] ? coat : 0, name: petName(name) || free[Math.floor(Math.random() * free.length)] || K.name, ...(home ? { home } : {}), with: true }; set([...list().map(stay), p]); return p;
}
/** This one goes along from now on; whoever was along goes home. */
export const call = (id: string) => { if (!petOf(id)) return false; set(list().map((p) => (p.id === id ? { ...stay(p), with: true } : stay(p)))); return true; };
export const sendHome = (id: string) => change(id, (p) => { const home = lodging(p), { home: _h, ...q } = stay(p); return home ? { ...q, home } : q; });
export const moveIn = (id: string, home: string) => !!profile.getState().homes[home] && change(id, (p) => ({ ...stay(p), home }));
export const rename = (id: string, name: string) => { const n = petName(name); return !!n && change(id, (p) => ({ ...p, name: n })); };
export const giveUp = (id: string) => set(list().filter((p) => p.id !== id));
/** Where it is now, in words. */
export const sayWhere = (p: Pet) => (p.with ? 'With you' : house(lodging(p)) ? `At home in ${house(lodging(p))!.name}` : 'Looked after by the pet shop');
/** The pets as others should know them, each with the house it really lives in. */
export const told = (): Pet[] => list().map((p) => { const home = lodging(p); return home && home !== p.home ? { ...p, home } : p; });
/** The pets that live in one of the player's homes. */
export const lodgers = (home: string) => list().filter((p) => !p.with && lodging(p) === home);
