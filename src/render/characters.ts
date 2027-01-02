import type { Sight } from './sight';
import * as THREE from 'three';
import type { Appearance, WeaponId } from '../core/store';
import { chance, clamp01, pick, rand, seeded, wrapAngle } from '../core/math';
import { Detail } from './detail';
import { Gait, HIP, STAND, Sole, TURN, bend } from './gait';
import { patch } from './shared';
import { Avatars } from './avatars';
import { Wings } from './wings';
import { plumage } from './herolook';
import type { Shape } from '../game/hero';
import { ACTS, HOOP, beatsAt, pushAt, type HoopAct } from './ballplay';
import { settle, type Perch, type Place } from './boarding';
import { cooking, plate, type Pat, rummaging, stroking } from './chores';
import { bearing, clasping, cradling, riding, hugging, kissing, nestling, smooching } from './embrace';
import { lock, type Lean } from './kiss';
import { nearest } from './limbs';
import { FaceLayers, buildOf, faceOf } from './faces';
import { FISTS_UP, GUARD, pose, type Clip, type Pose } from './moves';
import { COSTUME_PARTS, PARTS, PeopleMeshes, SIGNATURE_PARTS, bindPose, sculpt, treads, type PartName } from './people';

/** Bones: 0 hips 1 spine 2 chest 3 head | 4-6 left arm | 7-9 right arm | 10-12 left leg | 13-15 right leg. */
const J: [number, number, number, number][] = [[-1, 0, 0.95, 0], [0, 0, 1.08, 0], [1, 0, 1.26, 0], [2, 0, 1.53, 0], [2, 0.185, 1.43, 0], [4, 0.2, 1.15, 0], [5, 0.205, 0.89, 0], [2, -0.185, 1.43, 0], [7, -0.2, 1.15, 0], [8, -0.205, 0.89, 0], [0, 0.095, 0.93, 0], [10, 0.1, 0.5, 0], [11, 0.1, 0.09, 0], [0, -0.095, 0.93, 0], [13, -0.1, 0.5, 0], [14, -0.1, 0.09, 0]];
import { FIRST_GEAR, GEAR, HeadGear } from './headgear';
export const BONES = 16;
export const PART = { cap: 'cap', shades: 'shades', pack: 'pack', vest: 'vest', officer: 'officer', jacket: 'jacket', bandana: 'bandana', boots: 'boots', ziptop: 'ziptop', cargo: 'cargo', minis: 'minis', specs: 'specs', watch: 'watch', helmet: 'helmet', plates: 'plates', pads: 'pads', blazer: 'blazer', pleats: 'pleats', tights: 'tights', loafers: 'loafers', sandals: 'sandals', hakama: 'hakama', haori: 'haori', coat: 'coat', cloak: 'cloak', sash: 'sash', swords: 'swords', katana: 'katana', digital: 'digital', loosetee: 'loosetee', baggy: 'baggy', trainers: 'trainers' } as const;
type Extra = (typeof PART)[keyof typeof PART];

// ---------------------------------------------------------------- appearance
export interface Outfit { id: string; name: string; price: number; top: string; sleeve: string; fore: string; pants: string; shin: string; shoe: string; accent: string; parts?: Extra[]; acc?: string; print?: number; weave?: number; /** Accessories that come with it, and leave with it. */ with?: number; /** The cloth of a long garment, and the second colour of its pattern. */ robe?: string; trim?: string; /** What shows beneath, such as socks. */ under?: string; /** The soles, when they are not simply dark under dark shoes. */ sole?: string; /** A costume: free to wear, but nobody starts out in it. */ costume?: boolean }
const S = 'skin';
/** Extras that change which garment is worn, rather than being worn on top. */
const SEWN = new Set<Extra>(['jacket', 'boots', 'ziptop', 'cargo', 'minis', 'blazer', 'pleats', 'loafers', 'sandals', 'hakama', 'coat', 'cloak', 'loosetee', 'baggy', 'trainers']);
export const OUTFITS: Outfit[] = [
  { id: 'fatigue', name: 'Barracks Fatigues', price: 0, top: '#5b6244', sleeve: '#5b6244', fore: S, pants: '#3c4032', shin: '#3c4032', shoe: '#2a2520', accent: '#2a2820', parts: ['boots'], print: 4, weave: 2 },
  { id: 'street', name: 'Corner Standard', price: 0, top: '#e8e4da', sleeve: '#e8e4da', fore: S, pants: '#33405a', shin: '#33405a', shoe: '#c9c4ba', accent: '#26241f', print: 3, weave: 1 },
  { id: 'leather', name: 'Night Shift Leather', price: 650, top: '#2b2524', sleeve: '#2b2524', fore: '#2b2524', pants: '#2c3444', shin: '#2c3444', shoe: '#1d1917', accent: '#8c2f2a', parts: ['jacket', 'boots'], weave: 1 },
  { id: 'track', name: 'Quiapo Tracksuit', price: 480, top: '#8a2338', sleeve: '#8a2338', fore: '#8a2338', pants: '#8a2338', shin: '#8a2338', shoe: '#f0ece2', accent: '#f0c65a', parts: ['jacket'] },
  { id: 'beach', name: 'Manila Bay Casual', price: 320, top: '#2fa6a0', sleeve: '#2fa6a0', fore: S, pants: '#e2c48c', shin: S, shoe: '#a9743f', accent: '#f6e8c8', print: 5 },
  { id: 'suit', name: 'Spire Executive', price: 2400, top: '#23283a', sleeve: '#23283a', fore: '#23283a', pants: '#23283a', shin: '#23283a', shoe: '#17120f', accent: '#efe9dc', parts: ['jacket'] },
  { id: 'racer', name: 'Redline Racer', price: 1300, top: '#e0652a', sleeve: '#23262b', fore: '#23262b', pants: '#23262b', shin: '#23262b', shoe: '#e0652a', accent: '#f3f0e8', parts: ['jacket'] },
  { id: 'tank', name: 'Heatwave Tank', price: 180, top: '#d9a32b', sleeve: S, fore: S, pants: '#4a4f58', shin: S, shoe: '#e6e2d8', accent: '#2c2a26' },
  { id: 'dusk', name: 'After Dark', price: 0, top: '#19191c', sleeve: '#19191c', fore: S, pants: '#5d6240', shin: '#5d6240', shoe: '#e4e1da', accent: '#23221f', parts: ['cargo'], weave: 4, with: 16 },
  { id: 'velvet', name: 'Velvet Midnight', price: 0, top: '#171e40', sleeve: '#171e40', fore: '#171e40', pants: '#171e40', shin: S, shoe: '#efece5', accent: '#e8e6e0', parts: ['ziptop', 'minis'], weave: 3, with: 8 },
  { id: 'soldier', name: 'Soldier Uniform', price: 0, top: '#666b49', sleeve: '#666b49', fore: '#666b49', pants: '#666b49', shin: '#666b49', shoe: '#6b5539', accent: '#4a4a36', parts: ['cargo', 'boots', 'pads'], acc: '#5d6045', print: 4, weave: 5, with: 96 },
  { id: 'denim', name: 'Dockside Denim', price: 0, top: '#48658f', sleeve: '#48658f', fore: '#48658f', pants: '#2b2c31', shin: '#2b2c31', shoe: '#e9e4d8', accent: '#e8e2d2', parts: ['jacket'] },
  { id: 'court', name: 'Barangay Liga Kit', price: 0, top: '#c23f30', sleeve: S, fore: S, pants: '#1f2733', shin: S, shoe: '#f1ede4', accent: '#f1ede4' },
  { id: 'ferry', name: 'Ferry Day Stripes', price: 0, top: '#2c4a6e', sleeve: '#2c4a6e', fore: S, pants: '#c4b28a', shin: '#c4b28a', shoe: '#7a4a34', accent: '#4a3324', print: 1 },
  { id: 'uniform', name: 'Red School Uniform', price: 0, costume: true, top: '#b01c26', sleeve: '#b01c26', fore: '#b01c26', pants: '#3f4149', shin: '#1d1c20', shoe: '#1b1718', accent: '#17161a', robe: '#70737d', trim: '#17171b', parts: ['blazer', 'pleats', 'tights', 'loafers'], acc: '#1f1d22', print: 8 },
  { id: 'kimono', name: 'Checkered Kimono', price: 0, costume: true, top: '#1b1a1f', sleeve: '#1b1a1f', fore: '#1b1a1f', pants: '#1b1a1f', shin: '#1b1a1f', shoe: '#8f1d24', accent: '#e6e3da', robe: '#2c8a72', trim: '#141518', under: '#d9d6cf', parts: ['haori', 'hakama', 'sandals'], print: 6, with: 128 },
  { id: 'swordsman', name: 'Green Swordsman', price: 0, costume: true, top: '#e6e1d6', sleeve: '#e6e1d6', fore: S, pants: '#1c1c20', shin: '#1c1c20', shoe: '#4a2d20', accent: '#2a2522', robe: '#1d5a40', trim: '#2d7354', parts: ['coat', 'sash', 'boots'], acc: '#a3202c', print: 9, with: 256 },
  { id: 'clouds', name: 'Red Cloud Cloak', price: 0, costume: true, top: '#1a1a1e', sleeve: '#1a1a1e', fore: S, pants: '#1a1a1e', shin: '#1a1a1e', shoe: '#1c2030', accent: '#26262b', robe: '#18181c', trim: '#a81a24', under: '#d9d6cf', parts: ['cloak', 'hakama', 'sandals'], print: 7 },
];
export const SKINS = ['#f0cdb0', '#dba985', '#c08a62', '#a9744f', '#7f5338', '#553626'];
export const HAIR_COLORS = ['#1b1512', '#3b271b', '#6d4526', '#a9793f', '#d9b36a', '#8d8a86', '#9b2f2a', '#3f6fa8', '#c0508a', '#4f8a4c'];
export const ACC_NAMES = ['Field cap', 'Shades', 'Backpack', 'White shades', 'Steel watch', 'Combat helmet', 'Plate carrier', 'Sheathed sword', 'Three swords', 'Red motor helmet', 'Black motor helmet', 'White motor helmet', ...GEAR.map((g) => g.name)];
/** Helmets sold at the motor shop. `at` is the place in ACC_NAMES; `id` is what is kept among the things someone owns. */
export const MOTOR_HELMETS = [{ at: 9, id: 'helmetred', color: '#b3231f', price: 450 }, { at: 10, id: 'helmetblack', color: '#17181c', price: 450 }, { at: 11, id: 'helmetwhite', color: '#e9e7e0', price: 500 }];
export const hasAccessory = (s: { outfits: string[] }, i: number) => MOTOR_HELMETS.every((h) => h.at !== i || s.outfits.includes(h.id)) && (i < FIRST_GEAR || s.outfits.includes(GEAR[i - FIRST_GEAR].id));
const ACC_PARTS: Extra[] = [PART.cap, PART.shades, PART.pack, PART.specs, PART.watch, PART.helmet, PART.plates, PART.katana, PART.swords, PART.helmet, PART.helmet, PART.helmet], HEADGEAR = 1 | 32 | 512 | 1024 | 2048, /** Only one of each can be worn. */ bits = (...c: string[]) => GEAR.reduce((m, g, i) => (c.includes(g.cover) ? m | (1 << (FIRST_GEAR + i)) : m), 0), ONE = [2 | 8 | bits('face', 'full'), HEADGEAR | bits('head', 'full'), 128 | 256], room = (mask: number, add: number) => ONE.reduce((m, g) => (add & g ? m & ~g : m), mask);
/** The clothes of the pictures that one person's look was made after. The server decides who that is, see `starred` in server/server.mjs; everyone else never finds it on a list. */
export const STAR: Outfit = { id: 'babym', name: 'Baby M', price: 0, top: '#141417', sleeve: '#141417', fore: S, pants: '#474f38', shin: '#474f38', shoe: '#17171a', sole: '#e6e3dc', acc: '#39423c', accent: '#1b1a18', parts: ['loosetee', 'baggy', 'trainers', 'digital'], weave: 4 };
export const star = { /** Whether the one playing here is that person. */ mine: false };
const outfitOf = (id: string) => OUTFITS.find((o) => o.id === id) || (id === STAR.id ? STAR : undefined);
/** Free outfits belong to everyone; the rest have to be bought. */
export const owns = (s: { outfits: string[] }, o: Outfit) => (o === STAR ? star.mine : o.price === 0 || s.outfits.includes(o.id));
/** The look somebody comes in with. That one person gets theirs when they log in for the first time (`auto`), and keeps it off once they switched it off; nobody else keeps it. */
export const comesAs = (l: Appearance, mine: boolean, auto: boolean): Appearance => (!mine ? (l.sign || l.outfit === STAR.id ? { ...l, sign: undefined, outfit: l.outfit === STAR.id ? 'dusk' : l.outfit } : l) : auto && l.sign === undefined ? { ...l, sign: true, outfit: STAR.id, accessory: 0 } : l);
/** Everything somebody can change into. */
export const wardrobeOf = (s: { outfits: string[] }) => [STAR, ...OUTFITS].filter((o) => owns(s, o));
export const wearing = (mask: number) => ACC_NAMES.filter((_, i) => mask & (1 << i));
/** Put an accessory on or take it off. A second pair of glasses or a second hat replaces the first. */
export const accessorize = (mask: number, i: number) => { const b = 1 << i; return mask & b ? mask & ~b : room(mask, b) | b; };
/** Change into an outfit: what came with the old one goes, what comes with the new one is put on. */
export function dress(look: Appearance, id: string) { const was = outfitOf(look.outfit)?.with || 0, now = outfitOf(id)?.with || 0, rest = look.accessory & ~was; return { outfit: id, accessory: room(rest, now) | now }; }
/** What somebody new has on: any of the free outfits, so that not everyone starts out looking the same. */
export function starter(look: Appearance, roll = Math.random) { const free = OUTFITS.filter((o) => !o.price && !o.costume); return dress({ ...look, accessory: 0 }, free[Math.floor(roll() * free.length)].id); }
export const HAIR_NAMES = ['Shaved', 'Short Crop', 'Buzz Cut', 'Long', 'Top Knot', 'Afro', 'Mohawk', 'Side Part', 'Two Block', 'Slick Back', 'Ponytail', 'Bob'];
/** What someone has on their head while the model of their haircut is still on its way, and which cuts lie flat under a cap. */
const MEANWHILE: Record<number, number> = { 7: 1, 8: 1, 9: 1, 10: 4, 11: 3 }, FLATTEN = new Set([4, 5, 6, 7, 8, 9]);
/** Everything the renderer needs to dress one person. */
export interface Look { /** Places in GEAR of what is on the head. */ gear?: number[]; /** The word this look was made from, see `mint`. */ code?: string; pal: Float32Array; parts: number[]; gender: number; scale: number; bulk: number; shape: number; hair: number; print: number; weave: number; /** Second colour of a costume's pattern. */ trim: number[]; /** What to draw instead while the costumes are still on their way. */ spare?: Look; /** They look like a 3D model that somebody brought in, as soon as that is here. */ model?: Shape; /** Made from pieces that arrive later: those of the costumes, or those of the heroes. */ costume?: boolean; hero?: boolean; /** The same for the look that was made after one person. */ star?: boolean; /** Muscle, shoulders, waist and hips, from -1 to 1. */ build: number[]; /** A face of their own, see faces.ts. */ face?: number[]; faceKey?: string }
const HEX = /^#[0-9a-f]{6}$/i, col = new THREE.Color(), bit = (n: PartName) => PARTS.indexOf(n), EYES = ['#4a3020', '#5c3d22', '#3b2a1c', '#6a7a4a', '#5a7f9c', '#7a6a4c'];
interface Extras { print?: number; weave?: number; bulk?: number; shape?: number; eyes?: string }
function makeLook(gender: number, skin: string, hair: number, hairColor: string, o: Outfit, parts: Extra[], acc: string, scale = 1, x: Extras = {}): Look {
  const pal = new Float32Array(13 * 4), c = (s: string) => (s === S ? skin : s), all = [...parts, ...(o.parts || [])], jacket = all.includes('jacket'), has = (e: Extra) => all.includes(e), dark = new THREE.Color(o.shoe).getHSL({ h: 0, s: 0, l: 0 }).l < 0.35;
  [skin, hairColor, o.top, o.under || (jacket ? o.accent : o.top), x.eyes || EYES[Math.floor(((x.shape ?? 0.3) * 97) % EYES.length)], o.pants, o.sole || (dark ? '#1a1816' : '#e9e6df'), o.shoe, jacket ? o.pants : o.accent, '#ecebe6', '#141417', o.robe || o.top, acc].forEach((s, i) => { col.set(c(s)); pal.set([col.r, col.g, col.b, 1], i * 4); });
  if (jacket) { col.set(o.top).multiplyScalar(0.72); pal.set([col.r, col.g, col.b, 1], 8 * 4); }
  const zip = all.includes('ziptop'), p: PartName[] = [gender ? 'headf' : 'head', gender ? 'browsf' : 'brows', 'eyes'], bare = o.top === S; if (bare) p.push('torso', 'arms'); else if (zip) p.push('chest', 'ziptop'); else if (has('blazer')) p.push('chest', 'blazer'); else if (has('cloak')) p.push('chest', 'forearms', 'cloak'); else if (has('coat')) p.push('torso', 'forearms', 'coat'); else { if (jacket || o.sleeve !== S) p.push('chest'); if (jacket) p.push('jacket', 'bib'); else if (o.sleeve === S) p.push('tank', 'yoke'); else if (o.fore === S) p.push(has('loosetee') ? 'loosetee' : 'tee', 'forearms'); else p.push('longtop'); }
  if (all.includes('minis')) p.push('minis', 'thighs'); else if (has('pleats')) p.push('pleats'); else if (has('hakama')) p.push('hakama'); else if (o.shin === S) p.push('shorts', 'legs'); else p.push(has('baggy') ? 'baggy' : all.includes('cargo') ? 'cargo' : 'pants'); p.push(all.includes('boots') ? 'boots' : has('loafers') ? 'loafers' : has('sandals') ? 'sandals' : has('trainers') ? 'trainers' : 'sneakers'); col.set(o.trim || o.accent); const trim = [col.r, col.g, col.b]; if (hair) p.push(('hair' + hair) as PartName); for (const e of all) if (!SEWN.has(e)) p.push(e);
  return { pal, parts: [...new Set(p)].map(bit), gender, scale: scale * (gender ? 0.955 : 1), bulk: x.bulk ?? 0, shape: x.shape ?? 0.3, hair: all.includes('cap') || all.includes('officer') || all.includes('helmet') ? 1 : hair, build: [0, 0, 0, 0], print: x.print ?? o.print ?? 0, weave: has('coat') && gender ? WRAP : x.weave ?? o.weave ?? 0, trim };
}
const COSTUME_BITS = new Set(PARTS.flatMap((n, i) => (COSTUME_PARTS.has(n) ? [i] : [])));
/** The colours of that one face. Its shape is in the model, so sliders do not touch it; hair 8 stands for its own cut, which lies flat under a hat like that one. */
const STAR_SKIN = '#e2b093', SIGNED = { gender: 0 as const, skin: STAR_SKIN, hair: 8, hairColor: '#0f0e11', eyes: '#2f1c12', face: undefined }, HIS: Partial<Record<PartName, PartName>> = { head: 'headm', brows: 'browsm', hair8: 'hairm' };
const SIGN_BITS = new Set([...SIGNATURE_PARTS].map((n) => PARTS.indexOf(n)));
export function lookFrom(b: Appearance): Look {
  const a = b.sign ? { ...b, ...SIGNED } : b, o = outfitOf(a.outfit) || OUTFITS[0], p = ACC_PARTS.filter((_, i) => a.accessory & (1 << i));
  const look = makeLook(a.gender, a.skin, a.accessory & HEADGEAR && FLATTEN.has(a.hair) ? 2 : a.hair, a.hairColor, o, p, MOTOR_HELMETS.find((h) => a.accessory & (1 << h.at))?.color || o.acc || '#3b4a3a', 1, HEX.test(a.eyes || '') ? { eyes: a.eyes } : {}), [tall, wide, ...build] = buildOf(a.body);
  look.scale *= 1 + tall * 0.0007; look.bulk = wide * (wide > 0 ? 0.0115 : 0.009); look.build = build.map((v) => v / 100); look.face = faceOf(a.face); if (look.face) look.faceKey = `${a.gender}:${look.face.join()}`;
  if (a.sign) look.parts = [...look.parts.map((q) => bit(HIS[PARTS[q]] || PARTS[q])), bit('stud')]; if (a.accessory & 16) look.parts = look.parts.filter((q) => PARTS[q] !== 'digital');
  if (look.parts.some((q) => SIGN_BITS.has(q))) { look.star = true; look.costume = look.parts.some((q) => COSTUME_BITS.has(q)); look.spare = lookFrom({ ...a, sign: undefined, hair: a.sign ? 1 : a.hair, outfit: o === STAR ? 'dusk' : a.outfit }); return look; }
  const gear = GEAR.flatMap((_, i) => (a.accessory & (1 << (FIRST_GEAR + i)) ? [i] : []));
  if (gear.length) { look.gear = gear; if (gear.some((i) => GEAR[i].cover !== 'face')) look.hair = 1; if (gear.some((i) => GEAR[i].cover === 'full')) look.parts = look.parts.filter((q) => !/^hair/.test(PARTS[q])); }
  if (look.parts.some((q) => COSTUME_BITS.has(q))) look.costume = true, look.spare = lookFrom({ ...a, hair: MEANWHILE[a.hair] ?? a.hair, outfit: o.costume ? OUTFITS[0].id : a.outfit, accessory: a.accessory & 127 }); return look;
}
const TOPS = ['#c9544a', '#3d6fa3', '#e6dfd0', '#4b8a64', '#2d3038', '#d8a23c', '#7d5a9a', '#c77f9b', '#8c9aa6', '#6f4b3a', '#e2e6ea', '#1f4a56'], PANTS = ['#2f3b52', '#3b3a38', '#6b6250', '#1f2127', '#8a7a5e', '#4c5a6a', '#5b3f35'];
/** Picks one of `l`, each as often as its weight says. */
const weigh = <T,>(l: readonly T[], w: number[]): T => { let r = chance() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return l[i]; return l[0]; };
/** Skin and hair as you would see them on a street in Manila. */
const localSkin = () => weigh(SKINS, [3, 20, 34, 29, 12, 2]), localHair = () => weigh(HAIR_COLORS, [66, 16, 5, 2, 1, 7, 2, 0.5, 0.5]);
export function randomLook(kind: 'ped' | 'beach' = 'ped'): Look {
  const g = chance() < 0.5 ? 1 : 0, top = pick(TOPS), pants = pick(PANTS), long = chance() < 0.14, shorts = kind === 'beach' || chance() < 0.42, tank = kind === 'beach' ? chance() < 0.7 : chance() < 0.18, skin = localSkin(), parts: Extra[] = [];
  if (chance() < 0.16) parts.push(PART.cap); if (chance() < 0.14) parts.push(PART.shades); if (chance() < 0.12) parts.push(PART.pack); if (long && chance() < 0.5) parts.push(chance() < 0.35 ? PART.ziptop : PART.jacket); if (chance() < 0.18) parts.push(PART.watch); const cargo = !shorts && chance() < 0.25; if (cargo) parts.push(PART.cargo);
  const bare = kind === 'beach' && !g && chance() < 0.6, hair = parts.includes(PART.cap) ? 2 : g ? pick([3, 3, 4, 1, 5]) : pick([1, 1, 2, 2, 0, 5, 6, 3]);
  return makeLook(g, skin, hair, localHair(), { id: '', name: '', price: 0, top: bare ? S : top, sleeve: tank || bare ? S : top, fore: long && !tank && !bare ? top : S, pants, shin: shorts ? S : pants, shoe: pick(['#2a2522', '#e4e0d6', '#7a4a34', '#34424f']), accent: pick(['#26241f', '#e8e4da', '#6f5a40']) }, parts, pick(TOPS), rand(0.95, 1.05), { print: pick([0, 0, 0, 1, 2, 3, 3]), weave: cargo ? 4 : ['#2f3b52', '#4c5a6a'].includes(pants) ? 1 : 0, bulk: chance() < 0.3 ? rand(0.4, 1) : rand(-0.25, 0.35), shape: chance() });
}
export type Role = 'cop' | 'swat' | 'gang' | 'boss' | 'clerk' | 'medic' | 'desk' | 'guard' | 'maid' | 'bell';
const ROLES: readonly string[] = ['cop', 'swat', 'gang', 'boss', 'clerk', 'medic', 'desk', 'guard', 'maid', 'bell'] satisfies Role[];
export function roleLook(role: Role): Look {
  const g = chance() < 0.4 ? 1 : 0, skin = localSkin(), hc = pick(HAIR_COLORS.slice(0, 2)), O = (top: string, pants: string, accent: string, shoe = '#17161a', fore = top): Outfit => ({ id: '', name: '', price: 0, top, sleeve: top, fore, pants, shin: pants, shoe, accent });
  switch (role) {
    case 'cop': return makeLook(g, skin, 2, hc, O('#33507a', '#1d2536', '#12151c', '#121216', S), [PART.officer, PART.vest, PART.boots], '#1a2233', 1, { bulk: rand(-0.1, 0.4), shape: chance() });
    case 'swat': return makeLook(g, skin, 2, hc, O('#23272c', '#23272c', '#0f1114'), [PART.cap, PART.vest, PART.shades, PART.bandana, PART.boots], '#15181c', 1.03, { bulk: 0.3 });
    case 'gang': return makeLook(g, skin, pick([1, 2, 6, 3]), hc, O(pick(['#2a2a2e', '#59331f', '#3a3f45']), pick(['#22252b', '#3b362e']), '#c9782c', '#221e1a', chance() < 0.5 ? S : '#2a2a2e'), [PART.jacket, ...(chance() < 0.6 ? [PART.bandana] : [])], '#c9782c', rand(0.98, 1.05), { bulk: rand(-0.1, 0.7), shape: chance(), weave: 1 });
    case 'boss': return makeLook(0, '#c08a62', 1, '#8d8a86', O('#efe9dc', '#efe9dc', '#c9782c', '#5a3020'), [PART.jacket, PART.shades], '#c9782c', 1.04, { bulk: 0.75, shape: 0.8 });
    case 'medic': return makeLook(g, skin, g ? 4 : 1, hc, O('#dfe8ea', '#2c6a72', '#c8372c', '#f0f0ec'), [], '#c8372c');
    case 'desk': return makeLook(g, skin, g ? 4 : 7, hc, O('#8f1f27', '#1f2126', '#f1ece0'), [PART.jacket], '#d9b04a');
    case 'guard': return makeLook(0, skin, 2, hc, O('#eef0ee', '#1c2438', '#12151c', '#121216', S), [PART.officer, PART.boots], '#1a2233', 1.02, { bulk: rand(0, 0.5), shape: chance() });
    case 'maid': return makeLook(1, skin, 4, hc, O('#7fa9a4', '#2f4446', '#f4f1e8', '#efece4', S), [], '#f4f1e8');
    case 'bell': return makeLook(g, skin, g ? 10 : 1, hc, O('#a3242c', '#1d1e22', '#e8d9a8', '#17161a'), [], '#e0b84a');
    default: return makeLook(g, skin, g ? 3 : 1, hc, O('#e8e4da', '#33363d', '#8c2f2a', '#1c1a18', S), [], '#8c2f2a');
  }
}
/** Somebody made up from a word such as "ped:1234". The same word gives the same person in every player's game. */
export function mint(code: string): Look {
  const [kind, n] = code.split(':'), look = seeded(Number(n) || 1, () => (kind === 'beach' ? randomLook('beach') : ROLES.includes(kind) ? roleLook(kind as Role) : randomLook())); if (kind === 'rider') wearCap(look); look.code = code; return look;
}
/** A new word for `mint`. */
export const someone = (kind: string) => `${kind}:${1 + Math.floor(chance() * 1e9)}`;
/** Named characters keep a fixed look. */
export const CAST: Record<string, Look> = {
  odette: makeLook(1, '#7f5338', 4, '#8d8a86', { id: '', name: '', price: 0, top: '#8c2f4a', sleeve: '#8c2f4a', fore: S, pants: '#2c2a30', shin: '#2c2a30', shoe: '#2a2420', accent: '#f0e6d2' }, [PART.jacket], '#f0e6d2'),
  ruckus: makeLook(0, '#dba985', 6, '#9b2f2a', { id: '', name: '', price: 0, top: '#4c5a6a', sleeve: S, fore: S, pants: '#3a4552', shin: '#3a4552', shoe: '#2a2320', accent: '#d8a23c' }, [], '#d8a23c', 1.06),
  vesper: makeLook(1, '#f0cdb0', 3, '#3f6fa8', { id: '', name: '', price: 0, top: '#25272d', sleeve: '#25272d', fore: '#25272d', pants: '#6b2f7a', shin: '#6b2f7a', shoe: '#e8e4da', accent: '#25e0ff' }, [PART.jacket, PART.shades], '#25e0ff'),
  imani: makeLook(1, '#553626', 5, '#1b1512', { id: '', name: '', price: 0, top: '#e0a83a', sleeve: '#e0a83a', fore: S, pants: '#e9e2d2', shin: S, shoe: '#a9743f', accent: '#3d6f63' }, [], '#3d6f63'),
  pryce: roleLook('boss'),
};

/** Put a cap on someone, flattening hair that would poke through it. */
export function wearCap(l: Look) { if (l.code?.startsWith('ped:')) l.code = 'rider' + l.code.slice(3); l.parts = l.parts.filter((p) => !PARTS[p].startsWith('hair') && PARTS[p] !== 'cap' && PARTS[p] !== 'helmet'); l.parts.push(bit('cap'), bit('hair2')); l.hair = 2; }

// ---------------------------------------------------------------- posing
export type Stance = 'move' | 'air' | 'swim' | 'sit' | 'ride' | 'dead' | 'down' | 'handsup' | 'cower' | 'phone' | 'talk' | 'arrest' | 'bench' | 'squat' | 'work' | 'dance' | 'lounge' | 'recline' | 'abed' | 'asleep' | 'board' | 'haul' | 'reach' | 'cook' | 'hug' | 'kiss' | 'feast' | 'soar' | 'swing' | 'cling' | 'pet';
/** Free to use their arms: moves and blows play over these. */
const LOOSE = new Set<Stance>(['move', 'air', 'soar', 'swing', 'cling']);
/** Lying flat, with the body turned about the heels. */
const FLAT = new Set<Stance>(['dead', 'down', 'bench']);
let soles: number[][][] | null = null;
/** Shoe contact points for each foot, measured from its ankle with the sculpt's splayed stance undone. */
const contacts = () => { if (soles) return soles; const fix = limbFix(), T = treads(); return (soles = [12, 15].map((b, i) => { const [c, s, ox, oy] = fix[b]!, [, jx, jy, jz] = J[b]; return T.map(([x, y, z]) => { const u = i ? -x : x; return [u * c + y * s + ox - jx, -u * s + y * c + oy - jy, z - jz]; }); })); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const row = new Float64Array(3);
let gait: Gait | null = null, made: number[][][] | null = null;
/** Walking depends on the shape of the soles, so it is worked out again once the real shoes have loaded. */
const walking = () => { const c = contacts(); if (!gait || made !== c) { made = c; gait = new Gait(new Sole(c[0].map((p) => [p[1], p[2]]))); } return gait; };
const leg: [number, number] = [0, 0];
const turnRow = (a: Float32Array, b: number) => { const ex = a[b * 3], ey = a[b * 3 + 1], ez = a[b * 3 + 2], cx = Math.cos(ex), sx = Math.sin(ex), cY = Math.cos(ey), sY = Math.sin(ey), cz = Math.cos(ez), sz = Math.sin(ez), [p, q, r] = row; row[0] = p * (cY * cz + sY * sx * sz) + q * cx * sz + r * (-sY * cz + cY * sx * sz); row[1] = p * (-cY * sz + sY * sx * cz) + q * cx * cz + r * (sY * sz + cY * sx * cz); row[2] = p * sY * cx - q * sx + r * cY * cx; };
/** Height of a foot's lowest point when the hips are at their resting height. */
function lowest(a: Float32Array, foot: 0 | 1) {
  row[0] = row[2] = 0; row[1] = 1; let y = J[0][2], from = 0; turnRow(a, 0);
  for (let b = 10 + foot * 3, k = 0; k < 3; k++, b++) { y += row[0] * (J[b][1] - J[from][1]) + row[1] * (J[b][2] - J[from][2]) + row[2] * (J[b][3] - J[from][3]); turnRow(a, b); from = b; }
  let low = 9; for (const p of contacts()[foot]) low = Math.min(low, row[0] * p[0] + row[1] * p[1] + row[2] * p[2]); return y + low;
}
const tops = new Map<Pose, Pose>(); /** Only the arms and torso of a pose, for guarding while on the move. */
const upper = (p: Pose) => { let u = tops.get(p); if (!u) { const { h: _h, ll: _a, lk: _b, rl: _c, rk: _d, ...rest } = p; tops.set(p, (u = rest)); } return u; };
/** Poses with no room for a weapon in the hand. In a car or on a bike it would stick out through the roof. */
const STOWED: ReadonlySet<Stance> = new Set<Stance>(['sit', 'ride', 'board', 'haul', 'lounge', 'recline', 'abed', 'asleep', 'bench', 'squat', 'work', 'swim', 'down', 'dead', 'reach', 'cook', 'hug', 'kiss', 'pet']);
/** Sitting or lying down for a rest. */
export const REPOSE: ReadonlySet<Stance> = new Set<Stance>(['lounge', 'recline', 'abed', 'asleep']);
export const showsWeapon = (r: Rig) => r.weapon !== 'fists' && !r.clasp && !r.carry && !r.held && !r.dish && !STOWED.has(r.stance);

/** Height at which to float a name so that it sits just above someone's head. */
export const crown = (r: Rig, y: number, scale = 1) => y + (FLAT.has(r.stance) ? 0.6 : (0.95 + r.y) * scale + (r.stance === 'recline' ? 0.82 : r.stance === 'asleep' ? 0.42 : r.stance === 'cower' ? 0.78 : 1.02) * scale);
export class Rig {
  a = new Float32Array(BONES * 3); t = new Float32Array(BONES * 3); y = 0; pitch = 0; tp = 0; roll = 0; phase = Math.random() * 6; time = Math.random() * 10; private odd = Math.random() * 6;
  stance: Stance = 'move'; speed = 0; crouch = false; aim = 0; aimPitch = 0; weapon: WeaponId = 'fists'; punch = 0; punchSide = 1; recoil = 0; reload = 0; hit = 0; lean = 0; flail = 0; /** How far through a lift: 0 resting, 1 at full effort. */ effort = 0; /** The animal under their hand. */ pat: Pat = { up: 0.4, off: 0.75, side: 0 }; carry = false; /** Carrying someone, being carried, or waving. */ bear: 'princess' | 'piggy' | null = null; ride: 'princess' | 'piggy' | null = null; waving = false; private rode = false; /** How high the hips of someone carried are, in their own metres. */ lift = 1.15; /** A phone in the right hand: 1 while reading it, 2 held out at arm's length. */ held: 0 | 1 | 2 = 0; /** The plate of food in the left hand, or what is in the pan while cooking. */ dish = ''; /** Eating from that plate. */ eating = false; /** Holding something huge overhead, from 0 to 1. */ hoist = 0; /** Running up a wall: the body leans back until the feet are on it. */ steep = 0; /** Looking through that phone right now, so it cannot be in its own picture. */ filming = false; /** Facing one way while walking another. */ strafe = false; /** Holding someone's hand: 1 with the left, -1 with the right. */ clasp: 0 | 1 | -1 = 0; /** Up on the toes, from 0 to 1, for a kiss from someone taller. */ tiptoe = 0; /** How to lean over for a kiss with someone, see kiss.ts, and how far into it they are, from 0 to 1. */ meet: Lean | null = null; close = 0; /** How long someone has been hugging or kissing on their feet, as a share of the first moment. */ near = 0; private leaning: Lean | null = null; /** Asleep in someone's arms, who lies to the left (above 0) or right: 1 on the back with an arm around them, 2 turned to them with the head on their shoulder, 3 face to face for a kiss. */ snug = 0; private snugged = 0; private ease = 5;
  /** A hand-to-hand move playing over the usual pose, and how far a fighting stance has taken over. */ clip: Clip | null = null; ct = 0; guard = 0; turn = 0; tilt = 0; private pace = 1; private ready = 0; private left = 0;
  /** How high the hips are above the floor while sitting, so the feet can reach it. */ seat = 0.56; private sat = false; private calm = 0; /** Height of the hips above the ground, as last drawn. */ private over = 0;
  /** The vehicle someone sits in, or is getting into or out of. It decides where the hands and feet go. */ perch: Perch | null = null; /** Where in that vehicle the body is. */ place: Place = { x: 0, y: 0, z: 0, yaw: 0, door: 0, level: 1, fit: 1 }; private held2 = 0;
  /** What the person does with a basketball, for how long, where the ball is in its bounce, and how high it was when it left the hand. */ hoop: HoopAct = 0; ht = 0; beat = 0; drop = 0.8; private hooped: HoopAct = 0;
  /** Counts footsteps as they land. */ steps = 0; private go = 0; private flow = 0; private low = 0; private was = 0; private surge = 0; private bank = 0; private back = 1; private twist = 0; private shuffle = 0; private fly = 0; /** The speed the steps are shaped for. It trails the real one, so a walk grows into a run over a step or two. */ private form = 0; private spot = { x: 0, z: 0, h: 0, on: false }; private last = { x: 0, z: 0, h: 0, on: false };
  /** Where someone stands and faces, so their legs can follow the way they really move. */
  stand(x: number, z: number, h: number) { const s = this.spot; s.x = x; s.z = z; s.h = h; s.on = true; }
  play(c: Clip, pace = 1) { this.left = wrapAngle(this.turn); this.clip = c; this.ct = 0; this.pace = pace; }
  /** Let go of a pose that is held, if it is still that one. */
  hush(c: Clip) { if (this.clip === c) this.ct = Math.max(this.ct, c.dur - 0.12); }
  /** How far the eyes are shut. */ lids = 0; private blink = 1 + Math.random() * 4;
  /** How much of a zombie someone is, from 0 to 1, how far into a bite, and how bloody they are. */ undead = 0; maul = 0; blood = 0;
  /** How far a cape is lifted by the air, from 0 to 1, and how brightly a hero's suit is flaring up. */ wind = 0; charge = 0;
  /** The faster someone goes, the higher a cape flies. Lying flat in the air it only ripples. */
  private blow(dt: number) { const s = this.stance, v = this.speed, to = s === 'soar' ? 0.08 + Math.min(0.3, v * 0.006) : s === 'air' || s === 'swing' ? 0.5 : s === 'move' ? clamp01((v - 1.5) / 14) * 0.85 : 0; this.wind += (to - this.wind) * (1 - Math.exp(-4 * dt)); this.charge = Math.max(0, this.charge - dt * 1.1); }
  snap = false; /** Height of the ground under the left and right foot, relative to where the body stands. */ under = [0, 0];
  /** Which way someone moves compared with where they face, and how fast they turn. */
  private travel(dt: number) {
    const s = this.spot, l = this.last; let way = 0, spin = 0; if (s.on && l.on) { const dx = s.x - l.x, dz = s.z - l.z, d = Math.hypot(dx, dz) / dt; spin = wrapAngle(s.h - l.h) / dt; if (d > 0.4 && d < 12 && (this.aim > 0.5 || this.guard || this.strafe)) way = wrapAngle(Math.atan2(dx, dz) - s.h); } l.x = s.x; l.z = s.z; l.h = s.h; l.on = s.on; s.on = false; if (Math.abs(spin) > 25) spin = 0;
    const flip = Math.abs(way) > (this.back < 0 ? 1.5 : 1.9), k = 1 - Math.exp(-10 * dt); this.back += ((flip ? -1 : 1) - this.back) * k; const w = Math.max(-1.25, Math.min(1.25, flip ? wrapAngle(way - Math.PI) : way)); this.twist += (w - this.twist) * k; return spin;
  }
  /** Standing, walking and running: feet first, then the hips over them, then the rest of the body. */
  private stride(dt: number, t: Float32Array) {
    const G = walking(), v = this.speed, T = this.time, spin = this.travel(dt), acc = Math.max(-14, Math.min(14, (v - this.was) / Math.max(dt, 1e-3))), soft = (r: number) => 1 - Math.exp(-r * dt); this.was = v; if (this.snap) { this.low = this.crouch ? 1 : 0; this.surge = this.bank = 0; this.go = clamp01((v - 0.08) / 0.5); this.flow = 1; this.form = v; }
    this.form += Math.max(-10 * dt, Math.min(5 * dt, v - this.form)); const to = clamp01((v - 0.08) / 0.5), s = G.at(this.form), half = 0.5; if (this.go < 0.04 && to > 0) this.phase = TURN * ((Math.floor(this.time * 7) % 2 ? half : 0) + s.duty + (1 - s.duty) * 0.3);
    const stopping = to < this.go; this.go += (to - this.go) * soft(stopping ? 9 : 13); if (this.go < 0.004) this.go = 0; this.low += ((this.crouch ? 1 : 0) - this.low) * soft(10); this.surge += (acc * 0.011 - this.surge) * soft(7); this.bank += (Math.max(-0.17, Math.min(0.17, -spin * v * 0.012)) - this.bank) * soft(7); this.shuffle += ((v < 0.4 && Math.abs(spin) > 1.2 ? 1 : 0) - this.shuffle) * soft(9);
    const old = this.phase / TURN, u = (this.phase += TURN * ((v * dt) / s.length + this.shuffle * 1.7 * dt)) / TURN, w = this.go, run = s.run * w; if (w > 0.4 && Math.floor(old * 2) !== Math.floor(u * 2)) this.steps++;
    const c = Math.cos(this.phase), sn = Math.sin(this.phase), hip = mix(STAND, G.hips(s, u % 1), w) - this.low * 0.2, lean = this.surge + run * 0.05, yaw = -c * w * mix(0.085, 0.11, s.run), sway = sn * w * mix(0.04, 0.03, s.run), tilt = this.bank + sway;
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, q = G.foot(s, (((u + i * half) % 1) + 1) % 1), rest = side * (0.015 + this.low * 0.13), a = q.a * w * clamp01(this.back + 0.35), catching = stopping && q.z < -0.04 ? 4 * w * (1 - w) * 0.07 : 0, pat = this.shuffle * (1 - w) * Math.max(0, side * sn) * 0.045, z = mix(rest, q.z * this.back, w), y = G.sole.height(a) + q.up * w + catching + pat, out = mix(0.035, mix(-0.028, -0.065, s.run), w) * (1 - this.low * 0.6) + this.low * 0.1;
      bend(z, hip - y, leg); const o = 30 + i * 9; t[o] = leg[0] - lean; t[o + 1] = -yaw + side * mix(0.12, 0.06, w); t[o + 2] = side * out - tilt; t[o + 3] = leg[1]; t[o + 6] = Math.max(-1, Math.min(0.95, a - leg[0] - leg[1])); t[o + 8] = -side * out;
    }
    this.fly = w * (1 - this.ready) * (this.clip ? 0 : 1); this.tall = hip;
    const swing = mix(Math.min(0.42, 0.1 + v * 0.17), Math.min(0.95, 0.42 + v * 0.07), s.run) * w, bent = mix(mix(0.2, 0.24 + v * 0.05, w), 1.45, run), lag = Math.cos(this.phase + mix(0.3, 1.45, s.run));
    for (const [o, d] of [[12, 1], [21, -1]]) { const f = lag * d; t[o] = mix(0.05, mix(0.07, 0.12, s.run), w) + f * swing - lean * 0.5; t[o + 1] = d * run * (0.1 - f * 0.12); t[o + 2] = d * mix(0.09, 0.15, run) - this.bank * 0.4; t[o + 3] = -bent + f * swing * mix(0.45, 0.3, s.run); t[o + 6] = -0.05; }
    t[0] = lean; t[1] = yaw; t[2] = tilt; t[3] = 0.025 + run * mix(0.04, 0.1, clamp01((v - 4) / 3)) + this.low * 0.34; t[4] = -yaw * 1.5; t[5] = -sway * 0.7 + this.bank * 0.25; t[6] = 0.015 + run * 0.05; t[7] = -yaw * 0.7; t[8] = -sway * 0.3; t[9] = -(t[0] + t[3] + t[6]) * 0.8 + 0.03 - run * 0.02; t[10] = yaw * 1.2; t[11] = -this.bank * 0.9;
    if (w < 0.99) { const e = 1 - w, b = Math.sin(T * 1.7), m = Math.sin(T * 0.43); t[2] += m * 0.022 * e; t[5] -= m * 0.03 * e; t[32] -= m * 0.022 * e; t[41] -= m * 0.022 * e; t[6] += b * 0.014 * e; t[7] += Math.sin(T * 0.5) * 0.05 * e; t[10] += Math.sin(T * 0.37) * 0.22 * e; t[14] += b * 0.02 * e; t[23] -= b * 0.02 * e; }
  }
  private tall = STAND;
  /** Set the hips so the planted shoe rests exactly on the ground, then bend a knee if the other foot is on something higher. */
  private plant(dt: number) {
    const a = this.a, [g0, g1] = this.under, g = Math.min(g0, g1), down = g - Math.min(lowest(a, 0), lowest(a, 1)), y0 = down + (this.stance === 'move' ? Math.max(0, Math.min(0.3, g + this.tall - HIP - down)) * this.fly : 0), y = y0; if (this.calm > 0) this.y = g + this.over + (y - g - this.over) * (1 - Math.exp(-6 * dt)); else if (Math.abs(y - this.y) < 0.13) this.y = y; else this.y += (y - this.y) * (1 - Math.exp(-22 * dt));
    for (const f of [0, 1] as const) { const o = 30 + f * 9, th = a[o], sh = a[o + 3], an = a[o + 6], want = this.under[f] - this.y; let d = 0; const at = (k: number) => { a[o] = th - k; a[o + 3] = sh + 2 * k; a[o + 6] = an - k; return lowest(a, f); }; for (let k = 0; k < 6; k++) { const h = at(d), miss = want - h; if (miss < 0.001 && (k === 0 || miss > -0.004)) break; const e = d + 0.04, slope = (at(e) - h) / 0.04; d = Math.min(1.3, Math.max(0, d + (slope > 0.05 ? miss / slope : 0.25))); at(d); } }
  }
  /** Blinking, dozing off, and closing the eyes in a kiss. */
  private rest(dt: number) {
    const out = this.stance === 'asleep' && this.pitch < -1.35 || this.stance === 'dead' || (this.close > 0.45 && !!this.leaning); /* or lost in a kiss */ if ((this.blink -= dt) < 0) this.blink = 2.2 + Math.random() * 4.2; const shut = out ? 1 : this.blink < 0.16 ? 1 - Math.abs(this.blink - 0.08) / 0.08 : 0;
    this.lids = out ? this.lids + (1 - this.lids) * (1 - Math.exp(-4 * dt)) : shut > this.lids ? shut : Math.max(shut, this.lids - dt * 5);
  }
  update(dt: number) {
    const t = this.t, set = (b: number, x: number, y = 0, z = 0) => { t[b * 3] = x; t[b * 3 + 1] = y; t[b * 3 + 2] = z; }; t.fill(0); this.time += dt; this.tp = 0; this.rest(dt); this.blow(dt);
    const T = this.time, v = this.speed, armed = !this.clasp && this.weapon !== 'fists' && this.weapon !== 'bat' && this.weapon !== 'blade', long = this.weapon === 'rifle' || this.weapon === 'shotgun' || this.weapon === 'smg'; let auto = true, y = 0, rate = 16;
    this.punch = Math.max(0, this.punch - dt * 2.9); this.recoil = Math.max(0, this.recoil - dt * 7); this.hit = Math.max(0, this.hit - dt * 3.4);
    if (this.perch && (this.stance === 'sit' || this.stance === 'ride' || this.stance === 'board')) { // hands and feet decide, the joints follow
      this.place = settle(this.perch, t); this.held2 = this.snap ? 1 : Math.min(1, this.held2 + dt * 6); const a = this.a, k = this.held2 >= 1 ? 1 : 1 - Math.exp(-22 * dt); if (this.hit > 0) { t[3] += this.hit * 0.12; t[10] += this.hit * 0.3; } for (let i = 0; i < a.length; i++) a[i] += (t[i] - a[i]) * k; this.snap = false; this.y = -0.95; this.over = 0; this.pitch = this.turn = this.tilt = this.left = 0; this.clip = null; this.flow = 0; this.spot.on = this.last.on = false; return;
    } this.held2 = 0;
    switch (this.stance) {
      case 'move': {
        this.stride(dt, t); if (this.flow > 0.5) rate = 26; this.tp = -1.2 * this.steep;
        break;
      }
      case 'air': set(10, -0.7); set(11, 1); set(13, 0.12); set(14, 0.6); set(4, -0.5, 0, 0.6); set(7, -0.4, 0, -0.6); set(5, -0.6); set(8, -0.6); set(1, 0.12); auto = false; break;
      case 'soar': { const k = clamp01((v - 7) / 16), b = Math.sin(T * 1.9), w = 1 - k; /* upright while hovering, stretched out with one fist ahead when fast */ this.tp = 1.32 * k * k * (3 - 2 * k); set(1, 0.03 * w - 0.06 * k); set(2, -0.05, 0.14 * k); set(3, -0.72 * k - 0.04, 0, 0); set(4, -0.12 * w + 0.12 * k, 0, 0.42 * w + 0.1 * k + b * 0.03 * w); set(5, -0.35 * w - 0.08 * k); set(7, -0.12 * w - 2.92 * k, 0, -0.42 * w - 0.04 * k - b * 0.03 * w); set(8, -0.35 * w - 0.05 * k); set(10, -0.42 * w + 0.04 * k + b * 0.03, 0, 0.05); set(11, 0.75 * w + 0.06 * k); set(12, 0.55); set(13, 0.02 - b * 0.03, 0, -0.05); set(14, 0.28 * w + 0.12 * k); set(15, 0.6); rate = 9; auto = false; break; }
      case 'swing': { const k = clamp01(v / 22), b = Math.sin(T * 2.3) * 0.08; this.tp = 0.42 * k; set(1, -0.12); set(2, -0.1, 0.3); set(3, 0.05, -0.2); set(7, -2.95, 0, -0.08); set(8, -0.12); set(4, -0.15 + 0.5 * k, 0, 0.75); set(5, -0.45); set(10, -0.95 + 0.5 * k + b, 0, 0.1); set(11, 1.35); set(12, 0.4); set(13, 0.3 * k - 0.15 - b, 0, -0.1); set(14, 0.7); set(15, 0.5); rate = 10; auto = false; break; }
      case 'cling': { this.phase += dt * v * 1.5; const s = Math.sin(this.phase) * clamp01(v / 2); this.tp = 0.06; set(1, 0.1); set(2, 0.05, s * 0.1); set(3, -0.35); set(4, -2.3 - s * 0.45, 0, 0.5); set(5, -0.75 + s * 0.35); set(6, -0.6); set(7, -2.3 + s * 0.45, 0, -0.5); set(8, -0.75 - s * 0.35); set(9, -0.6); set(10, -1.15 + s * 0.45, 0, 0.55); set(11, 1.7 - s * 0.4); set(12, 0.3); set(13, -1.15 - s * 0.45, 0, -0.55); set(14, 1.7 + s * 0.4); set(15, 0.3); y = -0.12; rate = 18; auto = false; break; }
      case 'swim': { this.phase += dt * (2.2 + v * 1.1); const s = this.phase, k = v > 0.4 ? 1 : 0; this.tp = 1.25 * k; set(4, k ? -1.6 - Math.sin(s) * 1.5 : -0.6, 0, k ? 0.2 : 0.8 + Math.sin(s) * 0.3); set(7, k ? -1.6 + Math.sin(s) * 1.5 : -0.6, 0, k ? -0.2 : -0.8 - Math.sin(s) * 0.3); set(5, -0.4); set(8, -0.4); set(10, Math.sin(s * 2) * 0.35); set(13, -Math.sin(s * 2) * 0.35); set(11, 0.3); set(14, 0.3); set(3, -0.8 * k); y = k ? 0.1 : -1.3; auto = false; break; }
      case 'sit': case 'ride': { const r = this.stance === 'ride'; set(10, r ? -1.15 : -1.45, 0, r ? 0.3 : 0.1); set(13, r ? -1.15 : -1.45, 0, r ? -0.3 : -0.1); set(11, r ? 1.5 : 1.2); set(14, r ? 1.5 : 1.2); set(1, r ? 0.38 : -0.1); set(2, r ? 0.2 : 0, 0, this.lean * 0.3); set(3, r ? -0.4 : 0); set(4, r ? -1.2 : -0.95, 0, 0.1); set(7, r ? -1.2 : -0.95, 0, -0.1); set(5, r ? -0.35 : -0.55); set(8, r ? -0.35 : -0.55); y = -0.95; auto = false; break; }
      case 'haul': this.tp = -1.45 * this.effort; set(1, 0.25); set(2, 0.15, 0.3 * Math.sin(T * 7)); set(3, 0.2); set(4, -1.5 + Math.sin(T * 13) * 0.4, 0, 0.7); set(7, -1.2 - Math.sin(T * 12) * 0.4, 0, -0.7); set(5, -0.9); set(8, -1.1); set(10, -0.75 + Math.sin(T * 11) * 0.3, 0, 0.14); set(13, -0.45 - Math.sin(T * 11) * 0.3, 0, -0.14); set(11, 0.95); set(14, 0.7); y = -0.95; auto = false; rate = 11; break;
      case 'lounge': { // feet flat on the floor, or on the ring of a tall stool
        const up = this.seat > 0.8 ? this.seat - 0.62 : 0, G = walking(); for (const i of [0, 1]) { const o = 30 + i * 9, side = i ? -1 : 1, slip = i ? 0.06 : 0; bend(0.4 + slip - up * 0.4, this.seat - 0.02 - G.sole.height(0) - up, leg); t[o] = leg[0]; t[o + 2] = side * 0.12; t[o + 3] = leg[1]; t[o + 6] = -leg[0] - leg[1]; t[o + 8] = -side * 0.12; }
        set(1, -0.16); set(2, 0.04 + Math.sin(T * 1.6) * 0.012); set(3, 0.1, Math.sin(T * 0.4) * 0.25); set(4, -0.02, 0, 0.12); set(7, -0.06, 0, -0.12); set(5, -0.78, 0.22); set(8, -0.72, -0.22); set(6, 0.25); set(9, 0.25); if (this.dish) { set(1, -0.02); set(2, 0.06); plate(t, set, T, this.eating, true); rate = 12; } y = -0.95; auto = false; break; }
      case 'recline': this.tp = -1.02; set(10, -0.46, 0, 0.07); set(13, -0.8, 0, -0.1); set(11, 0.1); set(14, 0.72); set(12, 0.25); set(15, 0.3); set(1, 0.05); set(2, 0.05 + Math.sin(T * 1.4) * 0.012); set(3, 0.38, Math.sin(T * 0.3) * 0.2); set(4, -0.2, 0, 0.22); set(7, 0.25, 0, -0.3); set(5, -1.15, 0.5); set(8, -0.5, -0.2); y = -0.95; auto = false; break;
      case 'abed': this.tp = -0.32; set(10, -1.2, 0, 0.08); set(13, -1.08, 0, -0.1); set(11, 0.12); set(14, 0.34); set(12, 0.2); set(15, 0.1); set(1, 0.12); set(2, 0.08); set(3, 0.16); set(4, 0.5, 0, 0.3); set(7, 0.5, 0, -0.3); set(5, -0.12); set(8, -0.12); set(6, -0.5); set(9, -0.5); y = -0.95; auto = false; rate = 6; break; // propped up on the hands
      case 'asleep': { const b = Math.sin(T * 1.15); this.tp = -1.53; set(10, -0.03, 0, 0.07); set(13, -0.1, 0, -0.09); set(11, 0.05); set(14, 0.16); set(12, 0.42); set(15, 0.36); set(1, 0.03); set(2, 0.05 + b * 0.014); set(3, 0.2 + b * 0.006, 0.3, 0.06); set(4, 0.02, 0, 0.17); set(5, -0.2, 0.1); set(7, -0.04, 0, -0.35); set(8, -1.68, 1.2); y = -0.95; auto = false; rate = 5; if (this.snug !== this.snugged) { this.snugged = this.snug; this.ease = 0; } this.ease = Math.min(5, this.ease + dt); if (this.snug) { t.fill(0); [cradling, nestling, smooching][Math.abs(this.snug) - 1](t, set, T, this.snug > 0 ? 1 : -1); for (const b of [4, 6, 7, 9]) nearest(t, this.a, b); } if (this.ease < 1.2) rate = 0.6 + this.ease * 4; break; }
      case 'dead': this.tp = -1.52; set(4, -0.3, 0, 0.9); set(7, 0.2, 0, -0.6); set(5, -0.4); set(8, -0.7); set(10, -0.15, 0, 0.16); set(13, -0.35, 0, -0.1); set(14, 0.5); set(3, 0.1, 0.5); y = 0.13; auto = false; rate = 8; break;
      case 'down': this.tp = -1.45 + Math.sin(T * 9) * 0.3 * this.flail; set(4, -0.8 + Math.sin(T * 11) * this.flail, 0, 1); set(7, -0.5 - Math.sin(T * 10) * this.flail, 0, -1); set(10, -0.4 + Math.sin(T * 8) * 0.5 * this.flail); set(13, -0.1 - Math.sin(T * 9) * 0.5 * this.flail); set(11, 0.6); set(14, 0.3); y = 0.13; auto = false; rate = 9; break;
      case 'handsup': set(4, -2.7, 0, 0.35); set(7, -2.7, 0, -0.35); set(5, -0.5); set(8, -0.5); set(3, 0.1); break;
      case 'arrest': set(4, 0.6, 0, 0.12); set(7, 0.6, 0, -0.12); set(5, -0.9, 0.7); set(8, -0.9, -0.7); set(1, 0.25); set(3, 0.35); break;
      case 'cower': set(10, -1.2); set(13, -1.35); set(11, 2.05); set(14, 2.1); set(1, 0.6); set(2, 0.3); set(3, 0.4); set(4, -2.2, 0, 0.3); set(7, -2.2, 0, -0.3); set(5, -1.7); set(8, -1.7); break;
      case 'bench': { const e = this.effort; this.tp = -1.5; set(4, -0.75 - e * 0.8, 0, 0.75 - e * 0.55); set(7, -0.75 - e * 0.8, 0, -0.75 + e * 0.55); set(5, -1.5 + e * 1.4); set(8, -1.5 + e * 1.4); set(10, 0.25, 0, 0.2); set(13, 0.25, 0, -0.2); set(11, 1.25); set(14, 1.25); set(12, 0.1); set(15, 0.1); set(3, 0.1); y = 0.56; auto = false; rate = 20; break; }
      case 'feast': { const e = Math.sin(T * 5.3), q = Math.sin(T * 3.1); set(10, -1.75, 0, 0.18); set(11, 2.35); set(13, -0.75, 0, -0.16); set(14, 2.1); set(15, 0.7); set(1, 0.62 + q * 0.05, q * 0.1); set(2, 0.42 + e * 0.05, e * 0.14); set(3, 0.35 + Math.abs(e) * 0.22, q * 0.2, e * 0.12); set(4, -1.25 + e * 0.24, -0.1, 0.1); set(5, -0.75 - e * 0.35); set(7, -1.25 - e * 0.24, 0.1, -0.1); set(8, -0.75 + e * 0.35); break; }
      case 'cook': cooking(t, set, T, this.y); break;
      case 'reach': rummaging(t, set, T); break;
      case 'pet': stroking(t, set, T, this.pat, this.y, this.a); rate = 9; break;
      case 'hug': hugging(t, set, T); rate = 7; break;
      case 'kiss': kissing(t, set, T); rate = 7; break;
      case 'squat': { const e = this.effort; set(10, -0.12 - e * 1.35, 0, 0.12); set(13, -0.12 - e * 1.35, 0, -0.12); set(11, 0.14 + e * 1.85); set(14, 0.14 + e * 1.85); set(0, e * 0.35); set(1, 0.1 + e * 0.12); set(3, -e * 0.3); set(4, -0.3, 0.8, 0.8); set(7, -0.3, -0.8, -0.8); set(5, -2.7); set(8, -2.7); rate = 20; break; }
      case 'work': set(1, 0.22, Math.sin(T * 2.4) * 0.12); set(2, 0.12); set(3, 0.22); set(4, -1.0 + Math.sin(T * 6.4) * 0.26, -0.1, 0.12); set(5, -0.75 - Math.sin(T * 6.4) * 0.3); set(7, -1.0 - Math.sin(T * 6.4 + 0.7) * 0.26, 0.1, -0.12); set(8, -0.75 + Math.sin(T * 6.4 + 0.7) * 0.3); set(10, -0.12, 0, 0.05); set(13, 0.05, 0, -0.05); set(11, 0.14); set(14, 0.08); break;
      case 'dance': { const b = Math.sin(T * 3.8), q = Math.sin(T * 7.6); set(0, 0.04, b * 0.22, b * 0.07); set(1, 0.06, -b * 0.2, -b * 0.08); set(2, 0.02, -b * 0.12); set(3, q * 0.09, b * 0.12); set(4, -0.9 + q * 0.35, 0, 0.4); set(7, -0.9 - q * 0.35, 0, -0.4); set(5, -1.55 - q * 0.25); set(8, -1.55 + q * 0.25); set(10, -0.18 - Math.max(0, b) * 0.4, 0, 0.12); set(13, -0.18 + Math.min(0, b) * 0.4, 0, -0.12); set(11, 0.34 + Math.max(0, b) * 0.6); set(14, 0.34 - Math.min(0, b) * 0.6); break; }
      case 'phone': set(7, -0.55, 0, -0.3); set(8, -2.25); set(3, 0.12, -0.1, 0.12); set(4, 0.05, 0, 0.09); set(5, -0.3); set(1, 0.03, Math.sin(T * 0.6) * 0.15); break;
      case 'talk': set(4, -0.35 - Math.max(0, Math.sin(T * 2.1)) * 0.4, 0, 0.15); set(5, -1.1 - Math.sin(T * 3.1) * 0.35); set(7, -0.2 - Math.max(0, Math.sin(T * 1.7 + 2)) * 0.5, 0, -0.15); set(8, -0.9 - Math.sin(T * 2.6 + 1) * 0.4); set(3, Math.sin(T * 2.3) * 0.06, Math.sin(T * 0.9) * 0.15); set(1, 0.03); break;
    }
    if (this.undead > 0 && this.stance === 'move') { // arms out in front, a crooked neck, and one leg that will not keep up
      const u = this.undead, m = this.maul, S = this.phase, side = Math.sin(this.odd) > 0 ? 1 : -1, blend = (b: number, x: number, y: number, z: number, k = u) => { const o = b * 3; t[o] += (x - t[o]) * k; t[o + 1] += (y - t[o + 1]) * k; t[o + 2] += (z - t[o + 2]) * k; }, w = Math.sin(T * 1.3 + this.odd), q = Math.sin(T * 2.1 + this.odd * 2), snapping = Math.sin(clamp01(m) * Math.PI * 0.5);
      blend(4, -1.28 + w * 0.12 - snapping * 0.12, -0.16 - snapping * 0.25, 0.1 + q * 0.05); blend(7, -1.08 - w * 0.15 - snapping * 0.3, 0.16 + snapping * 0.25, -0.12 + q * 0.05); blend(5, -0.36 - q * 0.12 - snapping * 0.5, 0, 0); blend(8, -0.5 + w * 0.14 - snapping * 0.4, 0, 0); blend(6, 0.55 + q * 0.15, 0, 0.1); blend(9, 0.6 - q * 0.15, 0, -0.1);
      t[3] += u * (0.14 + snapping * 0.2); t[5] += u * side * (0.1 + Math.sin(S) * 0.07); t[6] += u * (0.12 + snapping * 0.12); t[8] += u * Math.sin(S) * 0.08; t[9] += u * (-0.12 + w * 0.06 + snapping * (0.35 + Math.sin(T * 11) * 0.12)); t[10] += u * q * 0.12; t[11] += u * side * (0.32 + w * 0.06); const o = side > 0 ? 30 : 39; t[o + 1] += u * side * 0.35; if (t[o + 3] > 0.3) t[o + 3] -= (t[o + 3] - 0.3) * 0.45 * u * clamp01(v);
    }
    if (LOOSE.has(this.stance) || (this.stance === 'sit' && this.aim > 0.5)) {
      const p = -this.aimPitch, rc = this.recoil; // layered upper body
      if (this.aim > 0.5 && armed) { rate = Math.max(rate, 22); if (long) { set(2, p * 0.35, -0.42); set(1, p * 0.2); set(7, -1.02 + p * 0.55 - rc * 0.1, 0.4, -0.18); set(8, -0.62 - rc * 0.12, 0, 0.1); set(9, 0.12); set(4, -1.3 + p * 0.55, -0.12, 0.1); set(5, -0.42, -0.5); set(3, p * 0.3, 0.38); } else { set(1, p * 0.2, -0.12); set(2, p * 0.3, -0.12); set(7, -1.5 + p * 0.5 - rc * 0.35, 0.22); set(8, -0.06); set(4, -1.36 + p * 0.5 - rc * 0.3, -0.45); set(5, -0.35, -0.3); set(3, p * 0.35, 0.2); } }
      else if (long && armed) { set(7, -0.42, 0.25, -0.12); set(8, -1.2, 0.2); set(4, -0.78, -0.3, 0.06); set(5, -1.0, -0.5); }
      if (this.carry) { set(4, -0.72, -0.12, 0.1); set(7, -0.72, 0.12, -0.1); set(5, -0.95); set(8, -0.95); set(1, -0.05); }
      if (this.hoist > 0.02) { const k = this.hoist; for (const [b, z] of [[4, 0.32], [7, -0.32]]) { t[b * 3] += (-2.85 - t[b * 3]) * k; t[b * 3 + 1] *= 1 - k; t[b * 3 + 2] += (z - t[b * 3 + 2]) * k; t[b * 3 + 3] += (-0.22 - t[b * 3 + 3]) * k; } set(6, -1.1 * k); set(9, -1.1 * k); set(1, -0.06); rate = Math.max(rate, 20); }
      if (this.reload > 0) { set(7, -0.7, 0.2, -0.1); set(8, -1.1); set(4, -0.75 + Math.sin(T * 9) * 0.22, -0.4); set(5, -1.35); set(3, 0.35); rate = 18; }
      if (this.punch > 0) { const q = this.punch, ext = Math.sin(clamp01((1 - q) * 1.5) * Math.PI); rate = 34; if (this.weapon === 'bat') { set(7, -2.5 + (1 - q) * 2.4, 0.5 - ext * 0.9, -0.4); set(8, -1.1 + ext); set(4, -2 + (1 - q) * 1.7, -0.7); set(5, -1.1); set(2, 0.1 + ext * 0.2, 0.5 - ext * 1.1); } else { const sL = this.punchSide > 0; set(sL ? 4 : 7, -0.75 - ext * 0.8, sL ? -0.35 * ext : 0.35 * ext, 0); set(sL ? 5 : 8, -1.9 + ext * 1.8); set(sL ? 7 : 4, -0.75, 0, 0); set(sL ? 8 : 5, -2); set(2, 0.14, (sL ? -1 : 1) * ext * 0.5); } }
      if (this.held === 1) { set(7, -0.5, 0.32, -0.06); set(8, -1.72, 0.12); set(9, 0.12); set(3, 0.36, -0.1); set(2, 0.06); } else if (this.held === 2) { set(7, -1.42, 0.12, -0.12); set(8, -0.12); set(9, -1.25); set(3, -0.02, 0.05); set(4, 0.02, 0, 0.14); set(5, -0.3); }
      if (this.weapon === 'blade' && !this.carry && !this.held) { set(7, -0.12, 0, -0.24); set(8, -1.95); set(9, 0.1); } // resting on the shoulder
      if (this.dish && !this.carry) plate(t, set, T, this.eating, false);
      if (this.clasp && this.stance === 'move') clasping(t, this.clasp, this.phase, clamp01(v / 1.5));
      const on = this.guard && !this.clip && this.stance === 'move' ? 1 : 0; this.ready += (on - this.ready) * (1 - Math.exp(-9 * dt)); if (this.ready > 0.02) { const G = this.weapon === 'fists' ? FISTS_UP : GUARD, still = 1 - clamp01(v / 1.4); pose({ dur: 1, keys: [{ t: 0, p: upper(G) }] }, 0, t, this.ready * (0.45 + 0.55 * still)); if (still > 0) { pose({ dur: 1, keys: [{ t: 0, p: G }] }, 0, t, this.ready * still); t[33] += Math.sin(T * 5) * 0.05; t[42] += Math.sin(T * 5) * 0.05; } }
      if (this.hoop !== this.hooped) { this.hooped = this.hoop; this.ht = this.beat = 0; } if (this.hoop === HOOP.dribble) { const on = this.beat + dt * beatsAt(v); this.beat = this.stance === 'air' && (Math.floor(on) > Math.floor(this.beat) || this.beat % 1 < 0.03) ? Math.round(this.beat) : on; const e = pushAt(this.beat % 1); set(7, -0.3 - e * 0.06, 0.02, -0.16); set(8, -1.38 + e * 0.6, 0, 0.02); set(9, 0, 1.2, -0.3 + e * 0.55); t[3] += 0.08; t[6] += 0.04; t[9] -= 0.06; t[7] += e * 0.05; rate = Math.max(rate, 32); } else if (this.hoop) { this.ht += dt; const q = ACTS[this.hoop]; if (this.ht >= q.dur && this.hoop !== HOOP.shoot) this.hoop = 0; else { pose(q, Math.min(this.ht, q.dur), t, Math.min(1, this.ht / 0.05)); rate = 40; } }
      if (this.hit > 0 && !this.clip) { t[3] -= this.hit * 0.3; t[6] -= this.hit * 0.25; t[10] += this.hit * 0.4; }
    }
    this.left *= Math.exp(-16 * dt); this.turn = this.left; this.tilt = 0; const C = this.clip; if (C) { this.ct += dt * this.pace; if (this.ct >= C.dur || !LOOSE.has(this.stance)) this.clip = null; else { const q = pose(C, this.ct, t, Math.min(1, this.ct / 0.05, (C.dur - this.ct) / 0.12)); this.turn += q.turn; this.tilt = q.tilt; rate = 46; } }
    const own = this.stance === 'move' && !this.clip && this.ready < 0.05 && this.hoop < HOOP.shoot; if (auto && !own) for (const o of [30, 39]) t[o + 6] = Math.max(-0.95, Math.min(0.5, -(t[0] + t[o] + t[o + 3]))); // ankles keep the soles flat
    if (this.bear) bearing(t, set, this.bear);
    if (this.waving) { set(7, -2.6, 0, -0.45); set(8, -0.5, 0, Math.sin(T * 9) * 0.45); }
    if (this.ride) { t.fill(0); const q = riding(t, set, this.ride, T, this.lift); this.tp = q.tilt; y = q.y; auto = false; rate = 9; } else if (this.rode) this.tp = this.pitch = 0; this.rode = !!this.ride;
    this.near = clamp01(this.near + (this.stance === 'hug' || this.stance === 'kiss' ? dt : -dt) * 3); if (this.meet) this.leaning = this.meet; this.close = clamp01(this.close + (this.meet ? dt : -dt) * 2.4); if (this.leaning && this.close > 0 && (this.stance === 'kiss' || this.stance === 'lounge')) { lock(t, this.leaning, this.close, T); this.turn += this.leaning.turn * this.close * this.close * (3 - 2 * this.close); } else { this.leaning = null; this.close = 0; }
    if (this.stance === 'kiss' && this.tiptoe) { t[36] += this.tiptoe * 0.5; t[45] += this.tiptoe * 0.5; }
    if (this.stance === 'move' && !this.clip && Math.abs(this.twist) > 0.01) { t[1] += this.twist; t[4] -= this.twist * 0.5; t[7] -= this.twist * 0.5; } // legs point the way they walk while the chest keeps facing the target
    this.flow = own ? Math.min(1, this.flow + dt * 4) : 0;
    const down = REPOSE.has(this.stance), abed = this.stance === 'abed' || this.stance === 'asleep'; if (down !== this.sat) { this.sat = down; this.calm = 0.8; } this.calm = Math.max(0, this.calm - dt); if (this.calm > 0) rate = Math.min(rate, 6.5); // nobody drops into a chair
    const k = this.snap ? 1 : 1 - Math.exp(-rate * dt), a = this.a; this.snap = false; const legs = own && !(this.calm > 0) ? Math.max(k, 1 - Math.exp(-(16 + 240 * this.flow * this.flow) * dt)) : k; for (let i = 0; i < a.length; i++) a[i] += (t[i] - a[i]) * (i > 29 || i < 3 ? legs : k);
    if (auto) this.plant(dt); else this.y += (y - this.y) * (1 - Math.exp(-(this.calm > 0 ? 6 : 12) * dt)); this.over = this.y - Math.min(this.under[0], this.under[1]);
    this.pitch += (this.tp - this.pitch) * (1 - Math.exp(-(this.stance === 'dead' ? 7 : abed || (this.stance === 'lounge' && this.pitch < -0.02) ? 3.6 : 10) * dt));
  }
}

// ---------------------------------------------------------------- renderer
export interface CharView { x: number; y: number; z: number; heading: number; rig: Rig; look: Look; visible?: boolean; /** Shrinks someone slightly so they fit under a low roof. */ fit?: number; /** Full orientation, for a rider who leans and pitches with the bike. */ quat?: THREE.Quaternion; /** Seen through their own eyes: the head is left out of the picture, but not out of the shadow. */ own?: boolean }
const TW = 66, tmpW = new Float64Array(BONES * 12);
/** The sculpts stand with arms and legs apart; this undoes that per limb so a zero pose hangs straight. */
export function limbFix() { const { arm, leg } = bindPose(); return J.map((_, b) => { if (b < 4) return null; const left = b < 7 || (b > 9 && b < 13), isArm = b < 10, [, px, py] = J[isArm ? (left ? 4 : 7) : left ? 10 : 13], q = (left ? 1 : -1) * (isArm ? arm : leg), c = Math.cos(q), s = Math.sin(q); return [c, s, px - (c * px + s * py), py - (-s * px + c * py)]; }); }
/** World matrix of every bone, plus the skinning matrices the shader reads, for one person. */
export function skeleton(c: CharView, W: Float64Array, D: Float32Array, row: number, fix: (number[] | null)[]) {
  const r = c.rig, a = r.a, s = c.look.scale * (c.fit ?? 1), h0 = c.heading + r.turn, pt = r.pitch + r.tilt, sy = Math.sin(h0), cy = Math.cos(h0), sp = Math.sin(pt), cp = Math.cos(pt);
  for (let b = 0; b < BONES; b++) {
    const [p, jx, jy, jz] = J[b], ex = a[b * 3], ey = a[b * 3 + 1], ez = a[b * 3 + 2], cx = Math.cos(ex), sx = Math.sin(ex), cY = Math.cos(ey), sY = Math.sin(ey), cz = Math.cos(ez), sz = Math.sin(ez);
    const l0 = cY * cz + sY * sx * sz, l1 = -cY * sz + sY * sx * cz, l2 = sY * cx, l3 = cx * sz, l4 = cx * cz, l5 = -sx, l6 = -sY * cz + cY * sx * sz, l7 = sY * sz + cY * sx * cz, l8 = cY * cx, o = b * 12;
    let P0, P1, P2, P3, P4, P5, P6, P7, P8, tx, ty, tz;
    if (p < 0) { P0 = cy * s; P1 = sy * sp * s; P2 = sy * cp * s; P3 = 0; P4 = cp * s; P5 = -sp * s; P6 = -sy * s; P7 = cy * sp * s; P8 = cy * cp * s; if (c.quat) { const { x, y, z, w } = c.quat; P0 = (1 - 2 * (y * y + z * z)) * s; P1 = 2 * (x * y - w * z) * s; P2 = 2 * (x * z + w * y) * s; P3 = 2 * (x * y + w * z) * s; P4 = (1 - 2 * (x * x + z * z)) * s; P5 = 2 * (y * z - w * x) * s; P6 = 2 * (x * z - w * y) * s; P7 = 2 * (y * z + w * x) * s; P8 = (1 - 2 * (x * x + y * y)) * s; } const h = jy + r.y, flat = FLAT.has(r.stance), /* someone carried tips about the hips, so they stay in the arms */ ry = r.ride ? 0 : flat ? jy : h, base = r.ride ? h * s : flat ? r.y : 0; tx = c.x + P1 * ry; ty = c.y + P4 * ry + base; tz = c.z + P7 * ry; }
    else { const q = p * 12, dx = jx - J[p][1], dy = jy - J[p][2], dz = jz - J[p][3]; P0 = W[q]; P1 = W[q + 1]; P2 = W[q + 2]; P3 = W[q + 4]; P4 = W[q + 5]; P5 = W[q + 6]; P6 = W[q + 8]; P7 = W[q + 9]; P8 = W[q + 10]; tx = W[q + 3] + P0 * dx + P1 * dy + P2 * dz; ty = W[q + 7] + P3 * dx + P4 * dy + P5 * dz; tz = W[q + 11] + P6 * dx + P7 * dy + P8 * dz; }
    const m0 = P0 * l0 + P1 * l3 + P2 * l6, m1 = P0 * l1 + P1 * l4 + P2 * l7, m2 = P0 * l2 + P1 * l5 + P2 * l8, m3 = P3 * l0 + P4 * l3 + P5 * l6, m4 = P3 * l1 + P4 * l4 + P5 * l7, m5 = P3 * l2 + P4 * l5 + P5 * l8, m6 = P6 * l0 + P7 * l3 + P8 * l6, m7 = P6 * l1 + P7 * l4 + P8 * l7, m8 = P6 * l2 + P7 * l5 + P8 * l8;
    W[o] = m0; W[o + 1] = m1; W[o + 2] = m2; W[o + 3] = tx; W[o + 4] = m3; W[o + 5] = m4; W[o + 6] = m5; W[o + 7] = ty; W[o + 8] = m6; W[o + 9] = m7; W[o + 10] = m8; W[o + 11] = tz;
    const d = row + b * 12; D[d] = m0; D[d + 1] = m1; D[d + 2] = m2; D[d + 3] = tx - m0 * jx - m1 * jy - m2 * jz; D[d + 4] = m3; D[d + 5] = m4; D[d + 6] = m5; D[d + 7] = ty - m3 * jx - m4 * jy - m5 * jz; D[d + 8] = m6; D[d + 9] = m7; D[d + 10] = m8; D[d + 11] = tz - m6 * jx - m7 * jy - m8 * jz;
    const F = fix[b]; if (F) { const [k, q, ox, oy] = F; for (let e = d; e < d + 12; e += 4) { const u = D[e], v = D[e + 1]; D[e] = u * k - v * q; D[e + 1] = u * q + v * k; D[e + 3] += u * ox + v * oy; } }
  }
}
const seenW = new Float64Array(BONES * 12), seenD = new Float32Array(BONES * 12); let seenFix: (number[] | null)[] | null = null;
/** Where someone's eyes are and which way their head points: position, then the directions that are right for them ahead and up. */
export function eyesOf(c: CharView, at: THREE.Vector3, ahead: THREE.Vector3) { skeleton(c, seenW, seenD, 0, (seenFix ??= J.map(() => null))); const W = seenW, o = 36, y = 0.152, z = 0.085; at.set(W[o + 3] + W[o + 1] * y + W[o + 2] * z, W[o + 7] + W[o + 5] * y + W[o + 6] * z, W[o + 11] + W[o + 9] * y + W[o + 10] * z); ahead.set(W[o + 2], W[o + 6], W[o + 10]).normalize(); return at; }
/** The middle of someone's palms, right then left, and which way each palm faces. */
export function palmsOf(c: CharView, right: THREE.Vector3, left: THREE.Vector3, faceR: THREE.Vector3, faceL: THREE.Vector3) { skeleton(c, seenW, seenD, 0, (seenFix ??= J.map(() => null))); const W = seenW; for (const [o, at, face, s] of [[108, right, faceR, 1], [72, left, faceL, -1]] as const) { face.set(W[o], W[o + 4], W[o + 8]).multiplyScalar(s).normalize(); at.set(W[o + 3] - W[o + 1] * 0.085, W[o + 7] - W[o + 5] * 0.085, W[o + 11] - W[o + 9] * 0.085); } }
/** Where the thrusters of an armor are and which way they blow: the two on the back, then one under each shoe. */
export function jetsOf(c: CharView, out: { at: THREE.Vector3; down: THREE.Vector3 }[]) { skeleton(c, seenW, seenD, 0, (seenFix ??= J.map(() => null))); const W = seenW; for (const [i, [b, x, y, z]] of ([[2, 0.09, 1.262 - J[2][2], -0.2 - J[2][3]], [2, -0.09, 1.262 - J[2][2], -0.2 - J[2][3]], [12, 0, -0.09, 0.03], [15, 0, -0.09, 0.03]] as const).entries()) { const o = b * 12, q = out[i]; q.at.set(W[o + 3] + W[o] * x + W[o + 1] * y + W[o + 2] * z, W[o + 7] + W[o + 4] * x + W[o + 5] * y + W[o + 6] * z, W[o + 11] + W[o + 8] * x + W[o + 9] * y + W[o + 10] * z); q.down.set(-W[o + 1], -W[o + 5], -W[o + 9]).normalize(); } return out; }
/** Where each shoe darkens the ground: its middle, the way it points, and how much of the shade is left as the foot lifts. */
export function treadsOf(c: CharView) { skeleton(c, seenW, seenD, 0, (seenFix ??= J.map(() => null))); return shade(c, seenW); }
const OFF_GROUND = new Set(['air', 'swim', 'sit', 'ride', 'soar', 'swing', 'cling']);
function shade(c: CharView, W: Float64Array) { const out: { x: number; y: number; z: number; yaw: number; size: number }[] = []; if (OFF_GROUND.has(c.rig.stance)) return out; for (const [i, b] of [12, 15].entries()) { const o = b * 12, y = c.y + (c.rig.under?.[i] ?? 0), size = 1 - Math.max(0, W[o + 7] - y - 0.1) / 0.24; if (size > 0.05) out.push({ x: W[o + 3] + W[o + 2] * 0.05, y, z: W[o + 11] + W[o + 10] * 0.05, yaw: Math.atan2(W[o + 2], W[o + 10]), size }); } return out; }
/** A soft dark spot, laid flat. */
function smudge() { const n = 32, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const r = Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5) / (n / 2); d[i * 4 + 3] = 225 * Math.max(0, 1 - r * r) ** 2; } const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 96); m.count = 0; m.frustumCulled = false; return m; }
/** Everything worn or grown above the neck. */
const ABOVE = new Set(PARTS.map((n, i) => (/^(head[fm]?|brows[fm]?|eyes|stud|hair(\d+|m)|cap|officer|helmet|shades|specs|bandana|crow)$/.test(n) ? i : -1)).filter((i) => i >= 0));
/** Nobody goes to bed in these. */
const SHED = new Set(PARTS.map((n, i) => (/^(cap|officer|helmet|shades|specs|bandana|vest|plates|pads|pack)$/.test(n) ? i : -1)).filter((i) => i >= 0));
/** The weave that means: a wrap around the chest, beneath a coat that stands open. */
export const WRAP = 9;
/** Swords at the hip, a cape and whatever a hero carries on the back are put aside by anyone who sits, rides, swims or lies down: they would go through the seat. */
export const BLADES: ReadonlySet<number> = new Set((['swords', 'katana', 'cape', 'tabard', 'limbs', 'halo', 'jets', 'racks', 'wings'] as const).map((n) => PARTS.indexOf(n))); const WINGS = PARTS.indexOf('wings'); const UPRIGHT = new Set<Stance>(['move', 'air', 'soar', 'swing', 'cling', 'handsup', 'cower', 'phone', 'talk', 'arrest', 'work', 'dance', 'reach', 'cook', 'hug', 'kiss']);
const GRIP = PARTS.indexOf('grip'), HANDS = PARTS.indexOf('hands'), JACKET = PARTS.indexOf('jacket'), ZIP = PARTS.indexOf('ziptop'), HATS = [PARTS.indexOf('cap'), PARTS.indexOf('officer'), PARTS.indexOf('helmet')], FACE_ONLY = new Set([PARTS.indexOf('eyes'), PARTS.indexOf('brows'), PARTS.indexOf('browsf'), PARTS.indexOf('browsm')]);
export class CharacterRenderer {
  readonly group = new THREE.Group(); private data: Float32Array; private tex: THREE.DataTexture; private meshes: PeopleMeshes; private faces = new FaceLayers(); private fix = limbFix(); private n = 0; private guns = new Map<WeaponId, THREE.InstancedMesh>(); private gear = new HeadGear(); private ownHead = new THREE.Vector3(); private phones = new THREE.InstancedMesh(handset(), new THREE.MeshBasicMaterial({ vertexColors: true }), 24); private M = new THREE.Matrix4(); private eye = new THREE.Vector3(); private zoom = 1; readonly detail = new Detail(); /** Those who look like a 3D model that somebody brought in. */ readonly avatars = new Avatars(); /** The wings of those who wear them, and feathers on the wind. */ readonly wings = new Wings(); private spots = smudge(); private sight: Sight | null = null;
  constructor(private max = 96) {
    this.data = new Float32Array(TW * max * 4); this.tex = new THREE.DataTexture(this.data, TW, max, THREE.RGBAFormat, THREE.FloatType); this.meshes = new PeopleMeshes(this.tex, max, this.faces.tex); this.group.add(this.meshes.group);
    const gm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55 }), { key: 'gun' });
    for (const id of ['bat', 'blade', 'pistol', 'smg', 'shotgun', 'rifle'] as WeaponId[]) { const im = new THREE.InstancedMesh(weaponGeometry(id), gm, 40); im.count = 0; im.frustumCulled = false; im.castShadow = true; this.guns.set(id, im); this.group.add(im); } this.phones.count = 0; this.phones.frustumCulled = false; this.group.add(this.gear.group, this.phones, this.spots, this.avatars.group, this.wings.group);
  }
  /** Detail follows how large someone appears on screen, so zooming in sharpens them too. */
  begin(cam?: THREE.PerspectiveCamera, sight: Sight | null = null, dt = 0) { this.sight = sight; this.n = 0; this.avatars.begin(dt); if (cam) this.eye.copy(cam.position); this.wings.begin(dt, this.eye); this.detail.begin(); this.meshes.begin(); this.gear.begin(); this.faces.begin(); if (cam) { this.eye.copy(cam.position); this.zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.55; } for (const g of this.guns.values()) g.count = 0; this.phones.count = this.spots.count = 0; }
  add(c: CharView) {
    const shape = c.look.model; { const worn = this.meshes.worn(c.look); if (worn !== c.look) c = Object.create(c, { look: { value: worn } }) as CharView; }
    if (this.n >= this.max || c.visible === false) return; const unseen = !!this.sight && !c.own && !this.sight.sees(c.x, c.y - 0.2, c.z, 1.1, 2.4); if (unseen && Math.hypot(c.x - this.eye.x, c.z - this.eye.z) > 26) return;
    const slot = this.n++, row = slot * TW * 4, D = this.data, r = c.rig, W = tmpW; skeleton(c, W, D, row, this.fix);
    D.set(c.look.pal, row + 48 * 4); const L = c.look, e = row + 61 * 4; D[e] = L.gender; D[e + 1] = L.bulk; D[e + 2] = L.shape; D[e + 3] = r.lids; D[e + 4] = L.hair + L.gender * 100; D[e + 5] = L.parts.includes(JACKET) ? 1 : L.parts.includes(ZIP) ? 2 : 0; D[e + 6] = HATS.some((h) => L.parts.includes(h)) ? 1 : 0; D[e + 7] = L.weave + L.print * 10; D.set(L.trim, e + 8); D[row + 59 * 4 + 3] = L.hero ? r.wind : 0; D[row + 60 * 4 + 3] = L.hero ? r.charge : 0; const face = this.faces.of(L); D[e + 12] = face ? face.layer + 1 : 0; if (face) D.set(face.eye, e + 13); D.set(L.build, e + 16); D[row + 48 * 4 + 3] = Math.floor(clamp01(r.blood) * 99) + 100 * Math.round(r.undead * 9) + Math.min(0.99, L.shape); if (unseen) { if (!shape) for (const p of L.parts) if (!FACE_ONLY.has(p)) this.meshes.shadow(p, slot); return; } // only the shadow can reach the picture
    const far = Math.hypot(c.x - this.eye.x, c.y + 1 - this.eye.y, c.z - this.eye.z) * this.zoom, lod = this.detail.of(far), figure = shape ? this.avatars.draw(shape, c, W, far) : null; if (lod < 3) for (const f of shade(c, W)) if (this.spots.count < 96) { const s = Math.sin(f.yaw), k = Math.cos(f.yaw), w = 0.33 * f.size, l = 0.56 * f.size; this.M.set(k * w, 0, s * l, f.x, 0, 1, 0, f.y + 0.012, -s * w, 0, k * l, f.z, 0, 0, 0, 1); this.spots.setMatrixAt(this.spots.count++, this.M); } const bare = r.stance === 'asleep' || r.stance === 'abed', put = !UPRIGHT.has(r.stance); if (!figure) for (const p of L.parts) if ((bare && SHED.has(p)) || (put && BLADES.has(p))) continue; else if (c.own && ABOVE.has(p)) this.meshes.shadow(p, slot); else if (lod < 3 || !FACE_ONLY.has(p)) this.meshes.add(p, lod, slot);
    if (!figure && L.gear && lod < 3 && !c.own) this.gear.add(L.gear, W); else if (!figure && L.gear && c.own && this.eye.distanceToSquared(this.ownHead.set(W[39], W[43], W[47])) > 0.36) this.gear.add(L.gear, W);
    if (!figure && !put && L.parts.includes(WINGS)) { const p = plumage(L); this.wings.wear(r, W, c, p.size, p, far); }
    if (!figure) this.meshes.add(r.weapon !== 'fists' || r.punch > 0 || r.clip || r.guard || r.carry || r.held || r.dish || r.stance === 'cook' || r.stance === 'reach' || r.stance === 'bench' || r.stance === 'squat' || r.stance === 'work' || r.stance === 'sit' || r.stance === 'ride' || r.stance === 'phone' ? GRIP : HANDS, lod, slot);
    const phone = r.held && r.stance === 'move' && !r.carry && !r.filming, g = phone ? this.phones : showsWeapon(r) ? this.guns.get(r.weapon) : undefined; if (g && g.count < (phone ? 24 : 40)) {
      const o = 9 * 12, u = W[o + 1], v = W[o + 5], w = W[o + 9]; if (figure) { const h = figure.spot('handR'); if (h) { W[o + 3] = h.x; W[o + 7] = h.y; W[o + 11] = h.z; } } // hand joint, gripped just below the wrist
      this.M.set(W[o], W[o + 2], -u, W[o + 3] - u * 0.06, W[o + 4], W[o + 6], -v, W[o + 7] - v * 0.06, W[o + 8], W[o + 10], -w, W[o + 11] - w * 0.06, 0, 0, 0, 1); g.setMatrixAt(g.count++, this.M);
    }
  }
  end() { this.gear.end(); this.meshes.end(); this.avatars.end(); this.wings.end(); this.tex.needsUpdate = true; for (const g of this.guns.values()) g.instanceMatrix.needsUpdate = true; this.phones.instanceMatrix.needsUpdate = this.spots.instanceMatrix.needsUpdate = true; }
}
/** The phone in someone's hand: a dark slab with a lit screen facing its owner. */
function handset(): THREE.BufferGeometry {
  const pos: number[] = [], rgb: number[] = [], C = new THREE.Color(), box = (w: number, t: number, l: number, y: number, z: number, side: string, face: string) => { const b = new THREE.BoxGeometry(w, t, l).toNonIndexed(), p = b.getAttribute('position'), n = b.getAttribute('normal'); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i) + y, p.getZ(i) + z); C.set(n.getY(i) > 0.5 ? face : side); rgb.push(C.r, C.g, C.b); } };
  box(0.074, 0.011, 0.152, 0.024, 0.075, '#23231f', '#0d0d0c'); box(0.064, 0.001, 0.134, 0.0302, 0.075, '#8fd3ff', '#a9dcff'); box(0.012, 0.0125, 0.012, 0.0235, 0.132, '#ffb020', '#0d0d0c'); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3)); return g;
}
/** A slim, gently curved parade saber with a knuckle guard, gripped at the origin and pointing up. */
function saber(): THREE.BufferGeometry {
  const pos: number[] = [], rgb: number[] = [], idx: number[] = [], C = new THREE.Color(), loft = (rings: { y: number; z: number; w: number; d: number; x?: number }[], sides: number, color: (i: number, k: number) => string) => { rings.forEach((r, i) => { for (let k = 0; k <= sides; k++) { const a = (k / sides) * Math.PI * 2; pos.push((r.x || 0) + Math.cos(a) * r.w, r.y, r.z + Math.sin(a) * r.d); C.set(color(i, k % sides)); rgb.push(C.r, C.g, C.b); if (i && k) { const b = pos.length / 3 - 1, n = sides + 1; idx.push(b, b - 1, b - n, b - 1, b - 1 - n, b - n); } } }); };
  const curve = (y: number) => 0.05 * (y / 0.95) ** 2 - 0.006, N = 14; loft(Array.from({ length: N + 1 }, (_, i) => { const u = i / N, y = 0.07 + u * 0.88, tip = Math.min(1, (1 - u) * 7); return { y, z: curve(y) + (1 - tip) * 0.012, w: 0.0042 * (0.35 + 0.65 * tip), d: 0.0165 * (1 - u * 0.28) * Math.max(0.05, tip) }; }), 4, (_i, k) => (k === 1 || k === 3 ? '#eef3f6' : '#aab4bb'));
  loft([-0.075, -0.05, 0, 0.05, 0.062].map((y, i) => ({ y, z: 0, w: [0.011, 0.0135, 0.015, 0.0135, 0.012][i], d: [0.012, 0.016, 0.018, 0.016, 0.013][i] })), 8, (i) => (i % 2 ? '#241d1a' : '#312723')); loft([[-0.1, 0.006], [-0.094, 0.017], [-0.08, 0.018], [-0.073, 0.01]].map(([y, r]) => ({ y, z: 0, w: r, d: r })), 8, () => '#d9a441'); loft([[0.058, 0.02, 0.05], [0.066, 0.024, 0.056], [0.074, 0.02, 0.05]].map(([y, w, d]) => ({ y, z: -0.012, w, d })), 10, () => '#d9a441');
  loft(Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return { y: 0.064 - (i / 8) * 0.148, z: -0.012 - Math.sin(a) * 0.05, w: 0.0065, d: 0.005 }; }), 5, () => '#c9932f');
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const STEEL = ['#2c2f33', '#191a1c', '#4c5157', '#6d452a', '#b08a56', '#e0702a', '#2b6f8f', '#4d523f'];
/** Sculpted, made-up weapons with contact shading baked into the vertex colours. */
export function weaponGeometry(id: WeaponId): THREE.BufferGeometry {
  if (id === 'blade') return saber(); const l = sculpt('gun-' + id), n = l.p.length / 4, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rgb = new Float32Array(n * 3), c = new THREE.Color();
  for (let v = 0; v < n; v++) { for (let k = 0; k < 3; k++) { pos[v * 3 + k] = l.p[v * 4 + k]; nor[v * 3 + k] = l.q[v * 4 + k] / 127; } c.set(STEEL[l.p[v * 4 + 3]]).multiplyScalar(0.25 + (0.85 * Math.max(0, l.q[v * 4 + 3])) / 127); rgb.set([c.r, c.g, c.b], v * 3); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setIndex(new THREE.BufferAttribute(l.idx, 1)); return g;
}
