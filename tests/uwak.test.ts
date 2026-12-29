// @ts-nocheck
import fs from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import BOOK from '../src/game/heroes.json';
import { CHANGES } from '../src/game/change';
import { HEROES, guise } from '../src/game/hero';
import { BLADES, CharacterRenderer, Rig, lookFrom } from '../src/render/characters';
import { HERO_PARTS, PARTS, loadHeroes, loadPeople } from '../src/render/people';
import { feathersOf, heroLook, plumage } from '../src/render/herolook';
import { unsqueeze } from '../src/render/squeeze';
import { CASTS } from '../src/render/moves';
import { ART } from '../src/ui/powerart';

const uwak = HEROES.find((h) => h.id === 'uwak'), base = { gender: 0, skin: '#c08a62', hair: 3, hairColor: '#3b271b', outfit: 'street', accessory: 0 }, names = (l) => l.parts.map((p) => PARTS[p]);
describe('Uwak', () => {
  it('is a hero of the team: a crow with wings of his own, who flies', () => { expect(uwak).toBeTruthy(); expect(uwak.name).toBe('Uwak'); for (const p of ['fly', 'gust', 'bolt', 'sense']) expect(uwak.powers, p).toContain(p); expect(uwak.forms.length).toBe(2); for (const f of uwak.forms) { for (const p of ['suit', 'crow', 'plumes', 'wings', 'boots']) expect(f.wear.parts, p).toContain(p); expect(f.wear.parts, 'wings instead of a cape').not.toContain('cape'); expect(f.wear.print).toBe(17); } });
  it('is black from head to foot, with no red anywhere on the suit', () => { const c = new THREE.Color(); for (const f of uwak.forms) for (const k of ['suit', 'second']) { c.set(f[k]); expect(Math.max(c.r, c.g, c.b), `${f.id} ${k}`).toBeLessThan(0.06); expect(c.r).toBeLessThanOrEqual(c.b); } });
  it('gets stronger in his second form, and brings his flock', () => { const [a, b] = uwak.forms; expect(b.might).toBeGreaterThan(a.might); expect(b.adds).toContain('twins'); });
  it('turns into a crow in a whirl of feathers that is his alone', () => { expect(uwak.change).toBe('feathers'); expect(CHANGES).toContain('feathers'); expect(BOOK.heroes.filter((h) => h.change === 'feathers')).toHaveLength(1); });
  it('wears the mask of a crow: his mouth and jaw are his own, his hair, brows and eyes are gone', () => { const n = names(heroLook(lookFrom(base), guise('uwak', uwak.forms[0].id))); expect(n).toContain('crow'); expect(n.some((p) => /^head/.test(p))).toBe(true); expect(n.filter((p) => /^(hair|brows|eyes)/.test(p))).toEqual([]); });
  it('has a mask that no face pokes through, except at the mouth', async () => { const open = async (n) => { const b = fs.readFileSync(`src/assets/${n}.bin`); return unsqueeze(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, points = (f, n) => { const l = f.head.items[n][0], p = new Int16Array(f.body, l.p, l.n * 4); return Array.from({ length: l.n }, (_, i) => [0, 1, 2].map((k) => p[i * 4 + k] / 16000)); }; const mask = points(await open('heroes'), 'crow'), people = await open('people'), front = new Map(), key = (x, y) => Math.round(x / 0.008) + ',' + Math.round(y / 0.008); for (const [x, y, z] of mask) front.set(key(x, y), Math.max(front.get(key(x, y)) ?? -9, z));
    for (const who of ['head', 'headf']) { let eyes = 0; for (const [x, y, z] of points(people, who)) { if (z < 0.05 || Math.abs(x) > 0.06 || y < 1.65 || y > 1.74) continue; const m = front.get(key(x, y)); if (m === undefined) continue; eyes++; expect(m - z, `${who} at ${x.toFixed(3)}, ${y.toFixed(3)}`).toBeGreaterThan(0.003); } expect(eyes).toBeGreaterThan(300); } const mouth = mask.filter(([x, y, z]) => Math.abs(x) < 0.028 && y > 1.585 && y < 1.62 && z > 0.06); expect(mouth).toEqual([]); });
});
describe('wings as a piece to wear', () => {
  it('can be given to any hero somebody makes', () => { for (const p of ['crow', 'plumes', 'wings']) { expect(HERO_PARTS.has(p), p).toBe(true); expect(BOOK.pieces.some((q) => q.id === p), p).toBe(true); } expect(BOOK.pieces.at(-1).id).toBe('casque'); });
  it('are put aside in a seat', () => { expect(BLADES.has(PARTS.indexOf('wings'))).toBe(true); });
  it('take the colour of the cape', () => { const g = guise('uwak', uwak.forms[0].id), c = new THREE.Color(g.form.wear.cape || g.form.second), p = plumage(heroLook(lookFrom(base), g)); expect(p.feather.map((v) => +v.toFixed(4))).toEqual([c.r, c.g, c.b].map((v) => +v.toFixed(4))); });
  it('are black: hardly any colour in them, and only a faint cool shimmer', () => { for (const f of uwak.forms) { const g = guise('uwak', f.id); for (const p of [plumage(heroLook(lookFrom(base), g)), feathersOf(f)]) { expect(Math.max(...p.feather), f.id).toBeLessThan(0.003); expect(Math.max(...p.sheen), f.id).toBeLessThan(0.12); expect(Math.max(...p.sheen) - Math.min(...p.sheen), f.id + ' no tint').toBeLessThan(0.04); } } });
  const from = async (n, load) => { const b = fs.readFileSync(`src/assets/${n}.bin`); vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })); await load('/' + n + '.bin'); };
  const scene = async () => { await from('people', loadPeople); await from('heroes', loadHeroes); const r = new CharacterRenderer(8), cam = new THREE.PerspectiveCamera(); cam.position.set(0, 2, 4); const rig = new Rig(), look = heroLook(lookFrom(base), guise('uwak', uwak.forms[0].id)), draw = (n = 1, o = {}) => { for (let i = 0; i < n; i++) { rig.update(1 / 60); r.begin(cam, null, 1 / 60); r.add({ x: 0, y: 0, z: 0, heading: 0, rig, look: { ...look, spare: undefined }, ...o }); r.end(); } return r.wings.count; }; return { r, rig, draw }; };
  it('are drawn on whoever wears them, and gone with the outfit or in a seat', async () => { const { rig, draw } = await scene(); expect(draw()).toBeGreaterThan(200); rig.stance = 'sit'; expect(draw()).toBe(0); rig.stance = 'move'; expect(draw(1, { look: lookFrom(base) })).toBe(0); });
  it('leave his own view clear: through his own eyes there is no mask in the way', async () => { const { r, draw } = await scene(), worn = () => { const l = []; const add = r.meshes.add.bind(r.meshes), shade = r.meshes.shadow.bind(r.meshes); r.meshes.add = (p, ...a) => { l.push(PARTS[p]); return add(p, ...a); }; r.meshes.shadow = (p, ...a) => shade(p, ...a); return l; }, l = worn(); draw(); expect(l).toContain('crow'); l.length = 0; draw(1, { own: true }); expect(l).toContain('suit'); expect(l).not.toContain('crow'); });
  it('beat when he flies', async () => { const { r, rig, draw } = await scene(); draw(10); const w = r.wings.of(rig), from = w.beats; rig.stance = 'soar'; draw(60); expect(w.beats).toBeGreaterThan(from); });
});
describe('one beat of the wings that throws everything back', () => {
  const p = BOOK.powers.find((q) => q.id === 'gust');
  it('has a button, a picture and a pose', () => { expect(p.key).toBe('aim'); expect(p.after).toBeGreaterThan(0.2); expect(p.reach).toBeGreaterThan(8); expect(ART.gust).toBeTruthy(); expect(CASTS.gust).toBeTruthy(); });
});
