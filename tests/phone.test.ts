import { beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings, mergeProfile, mergeSettings, newProfile, profile } from '../src/core/store';
import { FORECAST_HOURS, SLOT_MS, degrees, forecast, weatherIn } from '../src/core/forecast';
import { SITS_A_DAY, WIRE_MAX, breathe, calm, deposit, focusBand, focusSlow, pendingWires, receive, spend, walk, wire, wired, withdraw } from '../src/game/economy';

beforeEach(() => profile.setState({ ...newProfile(), cash: 400, bank: 1000 }, true));
const S = () => profile.getState(), wallet = () => [S().cash, S().bank], lines = () => S().ledger.map((l) => [l.what, l.n]);

describe('weather', () => {
  it('is the same for everyone at the same moment', () => { for (let i = 0; i < 50; i++) expect(weatherIn(990000 + i)).toBe(weatherIn(990000 + i)); });
  it('forecasts exactly what will happen', () => {
    const now = SLOT_MS * 9911200 + 61000, f = forecast(now, 9, 8); expect(f).toHaveLength(8); f.forEach((s, i) => expect(s.weather).toBe(weatherIn(9911200 + i)));
    expect(f[0].minutes).toBe(0); expect(f[1].minutes).toBeCloseTo((SLOT_MS - 61000) / 60000); expect(f[1].hour).toBeCloseTo((9 + f[1].minutes) % 24); // an hour in the city is a minute outside it
    expect(f[2].minutes - f[1].minutes).toBeCloseTo(FORECAST_HOURS);
  });
  it('has all kinds of weather, mostly good, and never jumps from clear sky to a storm', () => {
    const n: Record<string, number> = {}, N = 20000; for (let i = 0; i < N; i++) { const w = weatherIn(5000000 + i); n[w] = (n[w] || 0) + 1; if (w === 'storm') expect(['rain', 'storm', 'cloudy']).toContain(weatherIn(5000000 + i - 1)); }
    expect(Object.keys(n).sort()).toEqual(['clear', 'cloudy', 'fog', 'rain', 'storm']); expect((n.clear + n.cloudy) / N).toBeGreaterThan(0.6); for (const k in n) expect(n[k] / N, k).toBeGreaterThan(0.015);
  });
  it('is warmest in the afternoon and cooler in the rain', () => { expect(degrees('clear', 14)).toBeGreaterThan(degrees('clear', 4)); expect(degrees('rain', 14)).toBeLessThan(degrees('clear', 14)); });
});

describe('Bcash', () => {
  it('keeps a statement of everything that moves the bank balance', () => {
    deposit(300); withdraw(50); spend(100, 'Food'); expect(wallet()).toEqual([50, 1250]); spend(200, 'Gridline Cabs'); expect(wallet()).toEqual([0, 1100]);
    expect(lines()).toEqual([['Gridline Cabs', -150], ['Cash withdrawal', -50], ['Cash deposit', 300]]); // paid in cash, so the meal is not on it
    deposit(0); withdraw(-4); expect(S().ledger).toHaveLength(3); for (let i = 0; i < 90; i++) { deposit(0); withdraw(1); } expect(S().ledger.length).toBeLessThanOrEqual(40);
  });
  it('sends only money that is in the bank', () => {
    for (const bad of [0, -5, 1001, 1.5, NaN, Infinity, WIRE_MAX + 1]) expect(wire('p2', 'Kai', bad, 'home')).toBeNull(); expect(wallet()).toEqual([400, 1000]);
    const w = wire('p2', 'Kai', 600, 'home')!; expect(wallet()).toEqual([400, 400]); expect(lines()[0]).toEqual(['To Kai', -600]); expect(pendingWires('home')).toEqual([w]); expect(wire('p2', 'Kai', 600, 'home')).toBeNull();
  });
  it('never loses or doubles a transfer, however often the answer arrives', () => {
    const a = wire('p2', 'Kai', 600, 'home')!, b = wire('p3', 'Nova', 100, 'home')!; expect(a.id).not.toBe(b.id); expect(wired(a.id, true)).toBe(true); expect(wired(a.id, true)).toBe(false); expect(wired(a.id, false)).toBe(false); expect(S().bank).toBe(300);
    expect(wired(b.id, false)).toBe(true); expect(wired(b.id, false)).toBe(false); expect(S().bank).toBe(400); expect(lines()[0]).toEqual(['Returned from Nova', 100]); expect(pendingWires('home')).toEqual([]);
  });
  it('keeps a transfer for the city it was made in', () => { const w = wire('p2', 'Kai', 100, 'home')!; expect(pendingWires('elsewhere')).toEqual([]); const later = mergeProfile(JSON.parse(JSON.stringify(S()))); expect(later.wires).toEqual([w]); });
  it('lists money received by who sent it', () => { expect(receive('m1', 250, true, 'From Kai')).toBe(true); expect(receive('m1', 250, true, 'From Kai')).toBe(false); expect(S().bank).toBe(1250); expect(lines()).toEqual([['From Kai', 250]]); });
});

describe('fitness tracking', () => {
  it('builds focus with breathing, a little at a time', () => {
    const base = [focusBand(), focusSlow()]; expect(base).toEqual([1, 1]); let total = 0; for (let i = 0; i < SITS_A_DAY; i++) total += breathe(1); expect(total).toBeGreaterThan(5); expect(S().fit.focus).toBeCloseTo(total, 0); expect(calm()).toBe(0); expect(breathe(1)).toBe(0);
    profile.setState({ day: S().day + 1 }); expect(calm()).toBe(SITS_A_DAY); expect(breathe(0)).toBeGreaterThan(0); expect(focusBand()).toBeGreaterThan(1); expect(focusSlow()).toBeGreaterThan(1);
    profile.setState((s) => ({ fit: { ...s.fit, focus: 100 } })); expect(breathe(1)).toBe(0); expect(focusBand()).toBeLessThanOrEqual(1.41);
  });
  it('counts how far you walk each day', () => { walk(120); walk(30); expect(S().fit.walked).toBe(150); expect(S().stats.walked).toBe(150); profile.setState({ day: 2 }); walk(10); expect(S().fit.walked).toBe(10); expect(S().stats.walked).toBe(160); });
});

describe('older saves', () => {
  it('get a phone without losing anything', () => {
    const old = JSON.parse(JSON.stringify(newProfile())); delete old.ledger; delete old.wires; delete old.fit.focus; delete old.fit.walked; delete old.stats.walked; old.fit.power = 42; const p = mergeProfile(old); expect(p.ledger).toEqual([]); expect(p.wires).toEqual([]); expect(p.fit).toMatchObject({ focus: 0, walked: 0, power: 42 }); expect(p.stats.walked).toBe(0);
    expect(mergeProfile({ ...old, ledger: 'x', wires: [null, { id: 5 }, { id: 'a', to: 'p2', name: 'Kai', amount: 5, city: 'c' }], fit: { focus: 900 } } as never)).toMatchObject({ ledger: [], wires: [{ id: 'a' }], fit: { focus: 100 } });
    const s = mergeSettings({ music: 0.2, phone: { ring: 2, plugins: { torch: false } } } as never), d = defaultSettings(); expect(s.music).toBe(0.2); expect(s.phone.ring).toBe(2); expect(s.phone.wall).toBe(d.phone.wall); expect(s.phone.plugins).toEqual({ ...d.phone.plugins, torch: false }); expect(mergeSettings(null)).toEqual(d);
  });
});
