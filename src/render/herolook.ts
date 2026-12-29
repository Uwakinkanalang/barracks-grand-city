import * as THREE from 'three';
import type { Form, Guise } from '../game/hero';
import type { Look } from './characters';
import { PARTS, type PartName } from './people';

/** What the feathers of somebody's wings look like: their colour, the shimmer of the light on them, and how large the wings are. */
export interface Feathers { feather: number[]; sheen: number[]; size: number }
/** Black feathers stay black: the light on them is a faint, cool grey with only a breath of the aura in it. */
const shimmer = (aura: ArrayLike<number>) => [0.05, 0.053, 0.064].map((v, i) => v + aura[i] * 0.012);
const coats = new WeakMap<Look, Feathers>();
export function plumage(l: Look): Feathers { let p = coats.get(l); if (!p) coats.set(l, (p = { feather: [...l.pal.slice(44, 47)], sheen: shimmer(l.pal.slice(48, 51)), size: l.print === 17 && l.weave ? 1.14 : 1 })); return p; }
const loose = new WeakMap<Form, Feathers>();
/** The feathers a hero throws and sheds, which are there before the hero is dressed in them. */
export function feathersOf(f: Form): Feathers { let p = loose.get(f); if (!p) { const s = new THREE.Color(f.aura).toArray(); loose.set(f, (p = { feather: new THREE.Color((f.wear as { cape?: string }).cape || f.second).toArray(), sheen: shimmer(s), size: 1 })); } return p; }
/** What a form is dressed in: which pieces, the pattern painted on the suit and its variation, and a few colours that differ from the form's own four. */
export interface Wear { parts: PartName[]; print: number; kind: number; cape?: string; hair?: string; /** Their eyes shine in the colour of their aura. */ eyes?: boolean }
const bit = (n: PartName) => PARTS.indexOf(n), HEAD = /^(head|brows|eyes)/, HAIR = /^hair/, c = new THREE.Color(), WHITE = '#f3f0ea', RUBBER = '#141519';
const made = new WeakMap<Look, Map<Form, Look[]>>();
/** Somebody transformed: the same body, skin and face, in the outfit of a hero. Their own look is left as it was. With `pieces`, only that many of the outfit are on yet. */
export function heroLook(own: Look, g: Guise, pieces = 99): Look {
  let all = made.get(own); if (!all) made.set(own, (all = new Map())); let some = all.get(g.form); if (!some) all.set(g.form, (some = [])); const wear = g.form.wear as Wear, n = Math.max(1, Math.min(pieces, wear.parts.length)); if (some[n]) return some[n];
  const f = g.form, w = { ...wear, parts: wear.parts.slice(0, n) }, closed = w.parts.includes('casque'), hood = w.parts.includes('cowl') || w.parts.includes('crow'), metal = wear.parts.includes('armor'), pal = own.pal.slice(), set = (i: number, s: string, k = 1) => { c.set(s).multiplyScalar(k); pal.set([c.r, c.g, c.b], i * 4); };
  // Under armor the suit is dark and the plates take the first colour; everybody else has metal in the second.
  set(2, metal ? RUBBER : f.suit); set(3, f.second); set(5, metal ? f.suit : f.second); set(6, metal ? f.second : f.suit, metal ? 1 : 0.7); set(7, metal ? RUBBER : f.second); set(8, f.trim); set(9, WHITE); set(10, RUBBER); set(11, w.cape || f.second); set(12, f.aura); if (w.hair) set(1, w.hair); if (w.eyes) set(4, f.aura);
  const mask = w.parts.includes('crow'), head = closed ? [] : own.parts.filter((p) => (mask ? /^head/ : HEAD).test(PARTS[p]) || (!hood && HAIR.test(PARTS[p]))), look: Look = { ...own, pal, parts: [...new Set([...head, ...w.parts.map(bit)])], hair: closed ? 0 : hood ? Math.min(1, own.hair) : own.hair, print: w.print, weave: w.kind, trim: c.set(f.trim).toArray() as number[], hero: true, costume: own.costume, star: own.star && head.length > 0, spare: own, model: n === wear.parts.length ? f.model : undefined };
  return (some[n] = look);
}
