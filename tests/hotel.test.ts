import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanSave } from '../server/clean.mjs';
import { newProfile, profile } from '../src/core/store';
import { HOTELS, bookNight, hotelOf, staying } from '../src/game/economy';
import { Life } from '../src/game/life';
import { generateCity } from '../src/world/citymap';

const city = generateCity(), hotel = HOTELS[2], at = (day: number, hour: number) => ({ day, hour });
beforeEach(() => profile.setState({ ...newProfile(), cash: 1000 }, true));
describe('a night in a hotel', () => {
  it('has a front door for every hotel, and a hotel for every front door', () => { for (const h of HOTELS) expect(city.pois.filter((p) => p.id === h.id && p.type === 'hotel').length, h.id).toBe(1); for (const p of city.pois) if (p.type === 'hotel') expect(hotelOf(p.id), p.id).toBeTruthy(); });
  it('costs the price of one night and lasts a whole day', () => { profile.setState(at(3, 22)); expect(staying(hotel.id, 22)).toBe(0); expect(bookNight(hotel.id, 22)).toBe(true); expect(profile.getState().cash).toBe(1000 - hotel.night); expect(staying(hotel.id, 22)).toBe(24); profile.setState(at(4, 21)); expect(staying(hotel.id, 21)).toBe(1); profile.setState(at(4, 23)); expect(staying(hotel.id, 23)).toBe(0); });
  it('is only for that hotel', () => { profile.setState(at(3, 10)); bookNight(hotel.id, 10); expect(staying(HOTELS[0].id, 10)).toBe(0); });
  it('is not for sale to someone without the money, or somewhere that is not a hotel', () => { profile.setState({ cash: 5, bank: 0 }); expect(bookNight(hotel.id, 10)).toBe(false); expect(bookNight('spire', 10)).toBe(false); expect(profile.getState().cash).toBe(5); });
  it('is kept with the character', () => { expect(cleanSave({ started: true, stay: { id: 'hotel1', till: 94 } })!.stay).toEqual({ id: 'hotel1', till: 94 }); expect(cleanSave({ started: true })!.stay).toBeNull(); expect(cleanSave({ started: true, stay: { id: 'nowhere', till: 9 } })!.stay).toBeNull(); });
});
describe('at the desk and in the room', () => {
  const make = (inst = '') => { const said: Record<string, { text: string; act: () => void }> = {}, g: any = { hour: 20, city, wanted: { stars: 0 }, player: { x: 0, z: 0, inst, interior: inst ? 'loft' : null, rig: {} }, net: { on: false, people: new Map() }, audio: { ui: vi.fn() }, hud: { banner: vi.fn(), toast: vi.fn() }, menus: { panel: vi.fn(), close: vi.fn() }, enterRoom: vi.fn(), seats: { near: () => undefined }, hosts: { welcome: false }, kitchen: { bite: () => null }, tv: { offer: 'Turn on the TV', watch: vi.fn() }, slumber: { prompt: 'Sleep', want: vi.fn() }, interact: { wardrobe: () => ({}) } }; return { g, said, life: new Life(g), add: (k: string, text: string, act: () => void) => { said[k] = { text, act }; } }; }, door = city.pois.find((p) => p.id === hotel.id)!;
  it('offers a night to someone new, and the room to someone who has paid', () => {
    const s = make(); expect(s.life.door(door, s.add as any)).toBe(true); expect(s.said.interact.text).toContain(hotel.name); s.said.interact.act(); const P = s.g.menus.panel.mock.calls[0][0], rows = typeof P.rows === 'function' ? P.rows() : P.rows; expect(rows[0].price).toContain(String(hotel.night)); rows[0].act(); expect(staying(hotel.id, 20)).toBe(24); expect(s.g.enterRoom.mock.calls[0][0]).toBe(hotel.room); expect(s.g.enterRoom.mock.calls[0][2]).toBe(`stay:${hotel.id}:me`);
    s.life.door(door, s.add as any); expect(s.said.interact.text).toContain('your room'); s.said.interact.act(); expect(s.g.enterRoom).toHaveBeenCalledTimes(2);
  });
  it('turns away someone the police are after', () => { const s = make(); s.g.wanted.stars = 2; s.life.door(door, s.add as any); s.said.interact.act(); expect(s.g.menus.panel).not.toHaveBeenCalled(); expect(s.g.enterRoom).not.toHaveBeenCalled(); });
  it('has a bed, a wardrobe and a television that work, but is not for sale', () => { const spot = (k: string) => { const s = make(`stay:${hotel.id}:me`), R: any = { kind: 'loft', spots: { [k]: { x: 0, z: 0 } }, seats: [] }; expect(s.life.inside(R, s.add as any, (x, z, r) => Math.hypot(x, z) < r)).toBe(true); return s.said.interact?.text || ''; }; expect(spot('bed')).toBe('Sleep'); expect(spot('closet')).toBe('Open wardrobe'); expect(spot('tv')).toBe('Turn on the TV'); expect(spot('desk')).toBe(''); expect(spot('fridge')).toBe(''); });
});
