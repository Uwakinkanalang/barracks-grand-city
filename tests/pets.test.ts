import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanSave } from '../server/clean.mjs';
import { MOST, PETS, cleanPets } from '../server/pets.mjs';
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
const { mergeProfile, newProfile, profile } = await import('../src/core/store');
const { adopt, call, follower, giveUp, moveIn, rename, sendHome, sayWhere } = await import('../src/game/petcare');
const { homes: HOMES } = (await import('../src/game/life.json')).default;
const A = HOMES[0].id, B = HOMES[1].id, flat = { wall: 0, accent: 0, open: 'ask' as const };
beforeEach(() => profile.setState({ ...newProfile(), started: true, cash: 20000, homes: { [A]: flat } }, true));

describe('the list of pets', () => {
  it('has the black cat, native animals and pets for every purse', () => { expect(PETS.puspin.coats.some((c) => c.name === 'Black')).toBe(true); expect(Object.keys(PETS)).toHaveLength(8); const p = Object.values(PETS).map((k) => k.price); expect(Math.min(...p)).toBeLessThanOrEqual(150); expect(Math.max(...p)).toBeLessThanOrEqual(8000); for (const k of Object.values(PETS)) { expect(k.coats.length).toBeGreaterThanOrEqual(3); for (const c of k.coats) for (const v of ['main', 'light', 'mark', 'second', 'iris', 'nose'] as const) expect(c[v]).toMatch(/^#[0-9a-f]{6}$/); } });
});
describe('adopting', () => {
  it('costs the fee, and the pet comes along at once', () => { const p = adopt('puspin', 3, '  Itim ')!; expect(profile.getState().cash).toBe(20000 - PETS.puspin.price); expect(p).toMatchObject({ kind: 'puspin', coat: 3, name: 'Itim', home: A, with: true }); expect(follower()).toEqual(p); });
  it('is refused without the money, with a full house, or for an animal that does not exist', () => { profile.setState({ cash: 100, bank: 0 }); expect(adopt('husky', 0, 'Lobo')).toBeNull(); expect(profile.getState().cash).toBe(100); profile.setState({ cash: 1e6 }); expect(adopt('dragon', 0, 'X')).toBeNull(); expect(adopt('constructor', 0, 'X')).toBeNull(); for (let i = 0; i < MOST; i++) expect(adopt('aspin', 0, 'A' + i)).not.toBeNull(); expect(adopt('aspin', 0, 'Too many')).toBeNull(); expect(profile.getState().pets).toHaveLength(MOST); });
  it('gives a name when none is given', () => { expect(adopt('aspin', 0, '   ')!.name.length).toBeGreaterThan(1); });
});
describe('calling and sending home', () => {
  it('lets one pet go along at a time', () => { const a = adopt('aspin', 0, 'A')!, b = adopt('husky', 0, 'B')!; expect(follower()!.id).toBe(b.id); expect(call(a.id)).toBe(true); expect(follower()!.id).toBe(a.id); expect(profile.getState().pets.filter((p) => p.with)).toHaveLength(1); });
  it('sends it to its house, or to the pet shop when there is none', () => { const a = adopt('aspin', 0, 'A')!; sendHome(a.id); expect(follower()).toBeNull(); expect(sayWhere(profile.getState().pets[0])).toContain(HOMES[0].name); profile.setState({ homes: {}, pets: [] }); const b = adopt('aspin', 0, 'B')!; sendHome(b.id); expect(b.home).toBeUndefined(); expect(sayWhere(profile.getState().pets[0])).toMatch(/pet shop/i); });
  it('can move to another house of its owner, but to nobody else', () => { profile.setState((s) => ({ homes: { ...s.homes, [B]: flat } })); const a = adopt('rabbit', 1, 'A')!; expect(moveIn(a.id, B)).toBe(true); expect(profile.getState().pets[0].home).toBe(B); expect(moveIn(a.id, 'nowhere')).toBe(false); expect(profile.getState().pets[0].home).toBe(B); });
  it('can be renamed and given up', () => { const a = adopt('persian', 0, 'A')!; expect(rename(a.id, ' Reyna\u202e ')).toBe(true); expect(profile.getState().pets[0].name).toBe('Reyna'); expect(rename(a.id, ' ')).toBe(false); giveUp(a.id); expect(profile.getState().pets).toEqual([]); });
});
describe('what the city accepts', () => {
  const good = { id: 'abcd12', kind: 'puspin', coat: 3, name: 'Itim', home: A, with: true };
  it('keeps a good pet as it is', () => expect(cleanPets([good], { [A]: 1 })).toEqual([good]));
  it('drops what is not a pet and repairs the rest', () => { expect(cleanPets([null, 5, { ...good, kind: '__proto__' }, { ...good, id: '../x' }], {})).toEqual([]); expect(cleanPets('x', {})).toEqual([]); expect(cleanPets([{ ...good, coat: 99, name: 'a'.repeat(80), extra: 'x' }], {})).toEqual([{ id: 'abcd12', kind: 'puspin', coat: 0, name: 'a'.repeat(16), with: true }]); });
  it('allows only so many, no two alike, and one that goes along', () => { const l = Array.from({ length: 20 }, (_, i) => ({ ...good, id: 'pet0' + (i >> 1).toString(36) + 'x' })), r = cleanPets(l, { [A]: 1 }); expect(r).toHaveLength(MOST); expect(new Set(r.map((p) => p.id)).size).toBe(MOST); expect(r.filter((p) => p.with)).toHaveLength(1); });
  it('keeps pets in the save, and gives old saves an empty list', () => { expect(cleanSave({ started: true, homes: { [A]: flat }, pets: [good] })!.pets).toEqual([good]); expect(cleanSave({ started: true })!.pets).toEqual([]); expect(mergeProfile({ started: true } as never).pets).toEqual([]); expect(mergeProfile({ started: true, homes: { [A]: flat }, pets: [good, { bad: 1 }] } as never).pets).toEqual([good]); });
});
