import { createStore } from 'zustand/vanilla';
import type { Show } from '../../server/tv.mjs';
import { type Stock, stock } from '../../server/pantry.mjs';
import { cleanPets, type Pet } from '../../server/pets.mjs';

export type Quality = 'lite' | 'low' | 'medium' | 'high' | 'ultra';
export type WeaponId = 'fists' | 'bat' | 'blade' | 'pistol' | 'smg' | 'shotgun' | 'rifle';

export interface Appearance {
  gender: 0 | 1;
  skin: string;
  hair: number;
  hairColor: string;
  outfit: string;
  accessory: number; // bitmask: 1 cap, 2 shades, 4 backpack
  /** A ready-made face, then every slider of src/render/faces.ts. Left out: the usual face. */
  face?: number[];
  /** Height, weight, muscle, shoulders, waist and hips. */
  body?: number[];
  /** Color of the eyes. */
  eyes?: string;
  /** The face, hair and earring that were made for one person, see `star` in src/render/characters.ts. Switched off by them: false. Never decided: left out. */
  sign?: boolean;
}
export interface GarageCar { model: string; color: string; engine: number; brakes: number; armor: number }
export interface WeaponState { mag: number; ammo: number }

export type Open = 'all' | 'ask' | 'none';
/** A home the player owns: how it is painted and who may walk in. */
export interface HomeState { wall: number; accent: number; open: Open; /** Portions of food in the fridge, by name. */ fridge?: Stock; /** Guests may not use the kitchen and the TV. */ keep?: boolean; /** Where the furniture stands, when it was moved: see server/plan.mjs. */ plan?: string }
export interface Wire { id: string; to: string; name: string; amount: number; /** The city the other person lives in. */ city: string }
export interface Profile {
  started: boolean;
  cash: number;
  bank: number;
  health: number;
  armor: number;
  /** How full and how clean the player is, and how full each pet is, from 0 to 100. */
  food: number;
  clean: number;
  petFood: Record<string, number>;
  /** The real moment those were last worked out. */
  needsAt: number;
  weapons: Partial<Record<WeaponId, WeaponState>>;
  weapon: WeaponId;
  look: Appearance;
  outfits: string[];
  properties: Record<string, { level: number; stored: number }>;
  /** For each business: whether anyone may join the staff, and the cut a worker keeps. */
  hiring: Record<string, { on: boolean; share: number }>;
  homes: Record<string, HomeState>;
  /** The hotel room that is paid for, and the hour it has to be left, counted from the first day. */
  stay: { id: string; till: number; /** The number of the room, and whether it is one of the better ones. */ no?: number; plus?: boolean } | null;
  /** Train tickets that have not been used yet. */ tickets: number;
  /** Animals adopted at the pet shop. */ pets: Pet[];
  /** Food carried around, in portions. */
  bag: Stock;
  fit: { power: number; stamina: number; grit: number; focus: number; /** Breathing exercises done, and the day they were. */ sits: number; sitDay: number; /** Metres on foot, and the day they were. */ walked: number; walkDay: number; sets: number; day: number; member: boolean; /** The day the last gym pass was bought for. */ pass: number };
  /** Payments already received from online play, so none is ever counted twice. */
  paid: string[];
  /** The bank statement, newest first. */
  ledger: { what: string; n: number; day: number; hour: number }[];
  /** Money that has left the account but that the city has not confirmed yet. */
  wires: Wire[];
  garage: GarageCar[];
  garageSlots: number;
  missions: string[];
  best: Record<string, number>;
  tags: number[];
  hour: number;
  day: number;
  pos: [number, number, number] | null;
  stats: { distance: number; stolen: number; knockouts: number; evaded: number; busted: number; downed: number; fares: number; jobs: number; wages: number; walked: number };
}
export interface Settings {
  /** Show the player's own name and health above their head. */ tags: boolean;
  /** Blood when someone is hurt. */ blood: boolean;
  /** Keep out of fights with other players: they cannot hit this player, who cannot hit them. */ calm: boolean;
  /** The edges of the picture blur at high speed. */ blur: boolean;
  /** The car brakes by itself for whatever is in its way. */ assist: boolean;
  /** Which camera: 0 behind, 1 further back, 2 close up, 3 through the player's own eyes. */ view: number;
  quality: Quality;
  /** The game chooses the graphics itself. */ auto: boolean;
  /** The graphics card they were last chosen for. */ card: string;
  autoScale: boolean;
  master: number;
  music: number;
  sfx: number;
  sens: number;
  invertY: boolean;
  touch: 'auto' | 'on' | 'off';
  fps: boolean; /** Show heroes which of their powers are ready. */ kit: boolean;
  shake: boolean;
  /** Name shown to other players online. */
  name: string;
  server: string;
  phone: PhonePrefs;
  /** Show the photos that other players have on their walls. */ photos: boolean;
  tv: { volume: number; /** Play what is on in other people's homes. */ guests: boolean; /** The last few things put on, newest first. */ recent: { show: Show; title: string }[] };
}
/** Small extras the owner of a phone can switch on and off. */
export type Plugin = 'weather' | 'nearby' | 'fitness' | 'torch' | 'alerts' | 'large';
export interface PhonePrefs { wall: number; /** A photo taken with the phone, used instead of a wallpaper. */ photo: string; ring: number; quiet: boolean; plugins: Record<Plugin, boolean> }

export const newProfile = (): Profile => ({
  started: false,
  cash: 250, bank: 1200, health: 100, armor: 0, food: 100, clean: 100, petFood: {}, needsAt: 0,
  weapons: { fists: { mag: 0, ammo: 0 }, blade: { mag: 0, ammo: 0 } }, weapon: 'fists',
  look: { gender: 0, skin: '#a9744f', hair: 1, hairColor: '#1b1512', outfit: 'fatigue', accessory: 0 },
  outfits: ['fatigue', 'street'],
  properties: {}, hiring: {}, homes: {}, stay: null, tickets: 0, pets: [], bag: {}, fit: { power: 0, stamina: 0, grit: 0, focus: 0, sits: 0, sitDay: 0, walked: 0, walkDay: 0, sets: 0, day: 0, member: false, pass: 0 }, paid: [], ledger: [], wires: [], garage: [], garageSlots: 2,
  missions: [], best: {}, tags: [], hour: 9, day: 1, pos: null,
  stats: { distance: 0, stolen: 0, knockouts: 0, evaded: 0, busted: 0, downed: 0, fares: 0, jobs: 0, wages: 0, walked: 0 },
});
export const defaultSettings = (): Settings => ({
  quality: 'medium', auto: true, card: '', autoScale: true, master: 0.8, music: 0.6, sfx: 0.9, sens: 1, invertY: false, touch: 'auto', fps: false, kit: true, shake: true, tags: true, blood: true, calm: false, blur: true, assist: true, view: 0, name: '', server: '',
  phone: { wall: 0, photo: '', ring: 0, quiet: false, plugins: { weather: true, nearby: true, fitness: false, torch: true, alerts: true, large: false } },
  photos: true, tv: { volume: 0.7, guests: true, recent: [] },
});
/** Settings saved before the phone existed, or by a newer version, keep whatever they have. */
export function mergeSettings(raw: Partial<Settings> | null): Settings { const d = defaultSettings(), p = raw?.phone; return { ...d, ...raw, auto: raw?.auto ?? (raw?.quality ?? 'medium') === 'medium', tv: { ...d.tv, ...raw?.tv }, phone: { ...d.phone, ...p, plugins: { ...d.phone.plugins, ...p?.plugins } } }; }

export const SAVE_KEY = 'barracks-grand-city/save';
export const SETTINGS_KEY = 'barracks-grand-city/settings';
const PLAYER_KEY = 'barracks-grand-city/player';
/** A random secret that proves this browser is the same player each time it joins an online city. */
export function playerToken(): string { let t = ''; try { t = localStorage.getItem(PLAYER_KEY) || ''; } catch { /* storage blocked */ } if (t.length < 16) { t = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem(PLAYER_KEY, t); } catch { /* a new player next time */ } } return t; }

/** Whether this city keeps its players' progress, and who is logged in. While it does, the save in this browser is left alone. */
export const account = { on: false, in: false, bcash: false, name: '', /** The name comes from the Barracks server, so it is not chosen here. */ named: false, started: false, failed: false, keep: null as null | ((p: Profile) => void) };

const canStore = () => typeof localStorage !== 'undefined';
function read<T>(key: string): Partial<T> | null {
  if (!canStore()) return null;
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
/** Older or damaged saves are merged onto defaults, so a missing field never breaks loading. */
export function mergeProfile(raw: Partial<Profile> | null): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== 'object') return base;
  const p = { ...base, ...raw, look: { ...base.look, ...raw.look }, stats: { ...base.stats, ...raw.stats }, fit: { ...base.fit, ...raw.fit } } as Profile;
  if (typeof p.stay?.id !== 'string' || !Number.isFinite(p.stay.till)) p.stay = null; else p.stay = { id: p.stay.id, till: p.stay.till, ...(Number.isInteger(p.stay.no) && p.stay.no! > 200 ? { no: p.stay.no } : {}), ...(p.stay.plus === true ? { plus: true } : {}) }; p.tickets = Math.max(0, Math.min(99, Math.floor(Number(p.tickets) || 0))); p.bag = stock(p.bag); for (const k of ['properties', 'hiring', 'homes'] as const) if (!p[k] || typeof p[k] !== 'object') p[k] = {} as never; p.pets = cleanPets(p.pets, p.homes);
  if (!Array.isArray(p.paid)) p.paid = []; if (!Array.isArray(p.ledger)) p.ledger = []; p.wires = Array.isArray(p.wires) ? p.wires.filter((w) => w && typeof w.id === 'string' && typeof w.to === 'string' && w.amount > 0) : [];
  for (const k of ['power', 'stamina', 'grit', 'focus'] as const) p.fit[k] = Number.isFinite(p.fit[k]) ? Math.min(100, Math.max(0, p.fit[k])) : 0;
  for (const k of ['food', 'clean'] as const) p[k] = Number.isFinite(p[k]) ? Math.min(100, Math.max(0, p[k])) : 100;
  if (!Number.isFinite(p.needsAt) || p.needsAt < 0) p.needsAt = 0;
  p.petFood = p.petFood && typeof p.petFood === 'object' ? { ...p.petFood } : {};
  if (!Number.isFinite(p.cash) || p.cash < 0) p.cash = 0;
  if (!Number.isFinite(p.bank) || p.bank < 0) p.bank = 0;
  for (const id of ['fists', 'blade'] as const) if (!p.weapons?.[id]) p.weapons = { ...p.weapons, [id]: { mag: 0, ammo: 0 } };
  if (!p.weapons[p.weapon]) p.weapon = 'fists';
  return p;
}

export const profile = createStore<Profile>(() => mergeProfile(read<Profile>(SAVE_KEY)));
export const settings = createStore<Settings>(() => mergeSettings(read<Settings>(SETTINGS_KEY)));
if (canStore()) settings.subscribe((s) => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage blocked */ } });

export function saveGame(): boolean {
  if (account.on) { account.keep?.(profile.getState()); return true; }
  if (!canStore()) return false;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(profile.getState())); return true; } catch { return false; }
}
export function resetGame(keepLook = true) {
  const look = profile.getState().look;
  const p = newProfile();
  if (keepLook) p.look = look;
  profile.setState(p, true);
}
