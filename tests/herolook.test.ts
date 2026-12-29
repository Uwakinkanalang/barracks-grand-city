import fs from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { HEROES, guise } from '../src/game/hero';
import { BLADES, Rig, lookFrom, type Look } from '../src/render/characters';
import { HERO_PARTS, PARTS, PeopleMeshes, heroesAt, loadHeroes, loadPeople, loadWardrobe } from '../src/render/people';
import { heroLook } from '../src/render/herolook';

const base = { gender: 0 as const, skin: '#c08a62', hair: 1, hairColor: '#3b271b', outfit: 'street', accessory: 1 | 2 | 4, body: [20, -10, 40, 10, 0, 0] } as any;
const names = (l: Look) => l.parts.map((p) => PARTS[p] as string), all = HEROES.flatMap((h) => h.forms.map((f) => guise(h.id, f.id)!));
const from = async (n: string, load: (u: string) => Promise<void>) => { const b = fs.readFileSync(`src/assets/${n}.bin`); vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })); await load('/' + n + '.bin'); };
const rgb = (l: Look, r: number) => [...l.pal.slice(r * 4, r * 4 + 3)].map((v) => +v.toFixed(3)), col = (s: string) => { const c = new THREE.Color(s); return [c.r, c.g, c.b].map((v) => +v.toFixed(3)); };

describe('what a hero wears', () => {
  it('every form has an outfit of its own, made from pieces that exist', () => {
    const seen = new Set<string>(); expect(all.length).toBeGreaterThan(14);
    for (const g of all) { const l = heroLook(lookFrom(base), g), n = names(l); expect(l.parts.every((p) => p >= 0), g.form.id).toBe(true); expect(n).toContain('suit'); expect(l.print).toBeGreaterThanOrEqual(10); for (const p of ['tee', 'longtop', 'pants', 'torso', 'legs', 'arms', 'cap', 'pack', 'chest', 'forearms']) expect(n, g.form.id).not.toContain(p); seen.add([l.print, l.weave, ...n, ...rgb(l, 2)].join()); }
    expect(seen.size).toBe(all.length);
  });
  it('is in the colours of that form', () => { for (const g of all) { const l = heroLook(lookFrom(base), g); expect(rgb(l, 3)).toEqual(col(g.form.second)); expect(rgb(l, 8)).toEqual(col(g.form.trim)); expect(rgb(l, 12)).toEqual(col(g.form.aura)); } });
  it('it is still the same person inside: skin, build, height and face', () => {
    const own = lookFrom({ ...base, gender: 1, face: undefined }), l = heroLook(own, guise('bantay', 'watch')!); expect([l.gender, l.scale, l.bulk, l.shape, l.build, l.faceKey]).toEqual([own.gender, own.scale, own.bulk, own.shape, own.build, own.faceKey]); expect(rgb(l, 0)).toEqual(rgb(own, 0)); expect(names(l)).toContain('headf'); expect(names(l)).toContain('hair1');
  });
  it('their own clothes are left exactly as they were', () => { const own = lookFrom(base), was = JSON.stringify([[...own.pal], own.parts, own.print, own.trim]); heroLook(own, guise('sinag', 'eclipse')!); expect(JSON.stringify([[...own.pal], own.parts, own.print, own.trim])).toBe(was); });
  it('a closed helmet hides the whole head, and a hood hides the hair', () => { const h = names(heroLook(lookFrom(base), guise('bakal', 'route')!)); expect(h).toContain('casque'); expect(h.some((n) => /^(head|hair|brows|eyes)/.test(n))).toBe(false); const c = names(heroLook(lookFrom({ ...base, hair: 5 }), guise('anino', 'shade')!)); expect(c).toContain('cowl'); expect(c).toContain('head'); expect(c.some((n) => /^hair/.test(n))).toBe(false); });
  it('asks for the same look again without making a new one', () => { const own = lookFrom(base), g = guise('kidlat', 'spark')!; expect(heroLook(own, g)).toBe(heroLook(own, g)); expect(heroLook(own, guise('kidlat', 'surge')!)).not.toBe(heroLook(own, g)); });
});
describe('the pieces of the heroes', () => {
  it('come in a file of their own that is only fetched when somebody transforms', async () => {
    await from('people', loadPeople); await from('wardrobe', loadWardrobe); const m = new PeopleMeshes(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType), 4); m.begin(); let asked = 0;
    const own = lookFrom({ ...base, outfit: 'kimono' }), l = heroLook(own, guise('bakal', 'hauler')!); vi.stubGlobal('fetch', async () => { asked++; throw new Error('offline'); }); heroesAt('/heroes.bin'); expect(m.worn(own)).toBe(own); expect(asked).toBe(0);
    expect(m.worn(l)).toBe(own); expect(m.worn(l)).toBe(own); expect(asked).toBe(1); // until it is here they keep their own clothes on, and it is not asked for every frame
    await from('heroes', loadHeroes); m.begin(); expect(m.worn(l)).toBe(l); for (const n of HERO_PARTS) { const at = m.group.children.length; m.add(PARTS.indexOf(n), 0, 0); m.end(); expect(m.group.children.filter((c) => c.visible).map((c) => c.name), n).toContain(n + '-0'); m.begin(); m.end(); expect(m.group.children.length).toBe(at); }
  });
  it('are no heavier than everyday clothes up close, and light from afar', async () => {
    const { unsqueeze } = await import('../src/render/squeeze'), open = async (n: string) => { const b = fs.readFileSync(`src/assets/${n}.bin`); return (await unsqueeze<any>(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer)).head.items; }, items = { ...(await open('people')), ...(await open('wardrobe')), ...(await open('heroes')) };
    for (const g of all) { const n = names(heroLook(lookFrom(base), g)); for (const [k, most] of [[0, 115000], [1, 50000], [3, 3600]]) expect(n.reduce((s, p) => s + items[p][k].i / 3, 0), `${g.form.id} at level ${k}`).toBeLessThan(most); }
  });
});
describe('nobody sits on a cape', () => { it('capes and back arms are put aside in a seat', () => { for (const n of ['cape', 'limbs', 'halo', 'jets', 'tabard', 'wings']) expect(BLADES.has(PARTS.indexOf(n as never)), n).toBe(true); });
  it('a cape flies up when running and hangs when standing still', () => { const r = new Rig(); r.speed = 14; for (let i = 0; i < 90; i++) r.update(1 / 60); expect(r.wind).toBeGreaterThan(0.6); r.speed = 0; for (let i = 0; i < 180; i++) r.update(1 / 60); expect(r.wind).toBeLessThan(0.02); r.charge = 1; r.update(0.5); expect(r.charge).toBeLessThan(0.6); }); });
describe('who is seen as a hero', () => {
  const game = () => { const g: any = { hud: { toast() {} }, audio: { zap() {}, ui() {} }, menus: {}, input: { touch: {} }, admin: {}, net: { remotes: new Map() }, vehicles: [], crew: null, setCrew(_: unknown, l: Look) { g.crew = l; } }; return g; };
  it('another player, from the moment the city says so until they change back, also behind the wheel', async () => {
    const { Remote } = await import('../src/net/net'), { Heroes } = await import('../src/game/hero'), g = game(); g.hero = new Heroes(g); const r = new Remote(g, 'b', 'Kai', base); g.net.remotes.set('b', r); const own = r.look; expect(own.hero).toBeFalsy(); r.car = {} as any;
    g.hero.heard({ id: 'b', on: 'perlas', form: 'abyss' }); expect(r.look.hero).toBe(true); expect(names(r.look)).toContain('crest'); expect(g.crew).toBe(r.look); r.wear({ ...base, skin: '#553626' }); expect(rgb(r.look, 0)).toEqual(col('#553626')); expect(r.look.hero).toBe(true); g.hero.heard({ id: 'b' }); expect(r.look.hero).toBeFalsy(); expect(names(r.look)).toContain('tee'); expect(g.crew).toBe(r.look);
  });
});
