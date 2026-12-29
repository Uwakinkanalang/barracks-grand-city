import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unsqueeze } from '../src/render/squeeze';
import { ACC_NAMES, HAIR_COLORS, OUTFITS, WRAP, dress, lookFrom, owns, starter, wearing } from '../src/render/characters';
import { COSTUME_PARTS, HERO_PARTS, SIGNATURE_PARTS, PARTS, PeopleMeshes, loadPeople, loadWardrobe } from '../src/render/people';
import * as THREE from 'three';
import { newProfile } from '../src/core/store';
// @ts-ignore: plain JavaScript, shared with the server
import { cleanLook } from '../server/clean.mjs';

const base = newProfile().look, find = (id: string) => OUTFITS.find((o) => o.id === id)!;
const worn = (id: string, gender: 0 | 1 = 0) => lookFrom({ ...base, gender, ...dress(base, id) }).parts.map((p) => PARTS[p] as string);
const COSTUMES = ['uniform', 'kimono', 'swordsman', 'clouds'];

const bin = (n: string) => { const b = fs.readFileSync(new URL(`../src/assets/${n}.bin`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const from = async (n: string, load: (url: string) => Promise<void>) => { const real = globalThis.fetch; globalThis.fetch = (async () => ({ ok: true, arrayBuffer: async () => bin(n) })) as never; try { await load(n); } finally { globalThis.fetch = real; } };
describe('the costumes come in a file of their own', () => {
  it('nobody has to wait for them before playing: the first download has none of their models', async () => {
    const names = async (n: string) => Object.keys((await unsqueeze<{ items: object }>(bin(n))).head.items), first = await names('people'), later = await names('wardrobe');
    expect(later.sort()).toEqual([...COSTUME_PARTS].sort()); for (const n of COSTUME_PARTS) expect(first).not.toContain(n); for (const n of PARTS) expect(first.includes(n) || later.includes(n) || HERO_PARTS.has(n) || SIGNATURE_PARTS.has(n), n).toBe(true); for (const n of [...HERO_PARTS, ...SIGNATURE_PARTS]) expect(first.includes(n) || later.includes(n), n).toBe(false); expect(bin('wardrobe').byteLength).toBeLessThan(4 * 1048576);
  });
  it('until they arrive, whoever wears one is drawn in ordinary clothes', () => {
    for (const id of COSTUMES) for (const gender of [0, 1] as const) { const look = lookFrom({ ...base, ...dress(base, id), gender }), names = (l: { parts: number[] }) => l.parts.map((p) => PARTS[p] as string); expect(names(look).some((n) => COSTUME_PARTS.has(n as never))).toBe(true); expect(look.spare, id).toBeTruthy(); expect(names(look.spare!).filter((n) => COSTUME_PARTS.has(n as never))).toEqual([]); expect(look.spare!.gender).toBe(gender); expect(look.spare!.print, 'no costume pattern').toBeLessThan(6); }
    const armed = lookFrom({ ...base, outfit: 'street', accessory: 128 }); expect(armed.spare).toBeTruthy(); expect(lookFrom({ ...base, outfit: 'street', accessory: 0 }).spare).toBeUndefined();
  });
  it('and are there as soon as the file is', async () => {
    await from('people', loadPeople); const m = new PeopleMeshes(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType), 4), cloak = PARTS.indexOf('cloak'), tee = PARTS.indexOf('tee'), n = m.group.children.length;
    m.begin(); expect(m.dressed).toBe(false); m.add(cloak, 0, 0); m.shadow(cloak, 0); m.add(tee, 0, 0); m.end(); expect(m.group.children.filter((c) => c.visible).map((c) => c.name)).toContain('tee-0');
    await from('wardrobe', loadWardrobe); m.begin(); expect(m.dressed).toBe(true); expect(m.group.children.length).toBe(n + COSTUME_PARTS.size * 4); m.add(cloak, 0, 0); m.end(); expect(m.group.children.filter((c) => c.visible).map((c) => c.name)).toContain('cloak-0');
  });
});

describe('costumes', () => {
  it('are free for everyone, but nobody starts out in one', () => {
    for (const id of COSTUMES) expect(owns({ outfits: [] }, find(id)), id).toBe(true);
    for (let i = 0; i < 400; i++) expect(COSTUMES).not.toContain(starter(base, () => i / 400).outfit);
  });
  it('the red school uniform has a blazer, a pleated skirt, tights and loafers', () => { for (const g of [0, 1] as const) { expect(worn('uniform', g)).toEqual(expect.arrayContaining(['blazer', 'pleats', 'tights', 'loafers'])); expect(worn('uniform', g)).not.toContain('thighs'); } });
  it('the checkered kimono goes over a dark uniform, with wrapped shins and sandals', () => expect(worn('kimono')).toEqual(expect.arrayContaining(['haori', 'longtop', 'hakama', 'sandals', 'katana'])));
  it('the green swordsman wears a long coat with a sash and three swords', () => { expect(worn('swordsman')).toEqual(expect.arrayContaining(['coat', 'sash', 'boots', 'swords'])); expect(HAIR_COLORS.some((c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return g > r + 20 && g > b + 20; })).toBe(true); });
  it('the open coat shows a bare chest on one body and a chest wrap on the other', () => { const look = (outfit: string, gender: 0 | 1) => lookFrom({ ...base, ...dress(base, outfit), gender }); expect(look('swordsman', 0).weave).not.toBe(WRAP); expect(look('swordsman', 1).weave).toBe(WRAP); for (const o of OUTFITS) if (o.id !== 'swordsman') expect(look(o.id, 1).weave, o.id).not.toBe(WRAP); });
  it('the black cloak has a high collar, and sandals under it', () => expect(worn('clouds')).toEqual(expect.arrayContaining(['cloak', 'hakama', 'sandals'])));
  it('swords can be taken off, go with the costume, and reach the other players', () => {
    const on = dress(base, 'swordsman'); expect(wearing(on.accessory)).toEqual(['Three swords']); expect(wearing(dress({ ...base, ...on }, 'kimono').accessory)).toEqual(['Sheathed sword']); expect(wearing(dress({ ...base, ...on }, 'street').accessory)).toEqual([]);
    expect(cleanLook({ ...base, ...on }).accessory).toBe(on.accessory); expect(ACC_NAMES.length).toBe(9);
  });
});
