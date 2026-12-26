import { beforeEach, describe, expect, it } from 'vitest';
import { mergeProfile, newProfile, profile } from '../src/core/store';
import { HOMES, PROPERTIES, SETS_A_DAY, SHARES, WORK, accrue, buyHome, buyProperty, collectIncome, deposit, earn, fee, freshLegs, jobValue, punchPower, receive, sellHome, setHome, setHiring, spend, tireRate, toughness, train, upgradeProperty, wageAt, withdraw } from '../src/game/economy';

beforeEach(() => profile.setState({ ...newProfile(), cash: 100, bank: 500 }, true));
const wallet = () => { const s = profile.getState(); return [s.cash, s.bank]; };

describe('economy', () => {
  it('spends cash before the bank balance', () => { expect(spend(150)).toBe(true); expect(wallet()).toEqual([0, 450]); });
  it('refuses purchases that cannot be covered', () => { expect(spend(601)).toBe(false); expect(wallet()).toEqual([100, 500]); });
  it('refuses negative prices', () => { expect(spend(-50)).toBe(false); expect(wallet()).toEqual([100, 500]); });
  it('moves money between wallet and bank without creating any', () => { deposit(1000); expect(wallet()).toEqual([0, 600]); withdraw(250); expect(wallet()).toEqual([250, 350]); withdraw(-5); expect(wallet()).toEqual([250, 350]); });
  it('buys, accrues, caps and collects from a business', () => {
    earn(5000); expect(buyProperty('carwash')).toBe(true); expect(buyProperty('carwash')).toBe(false);
    const rate = PROPERTIES.find((p) => p.id === 'carwash')!.income; accrue(2); expect(profile.getState().properties.carwash.stored).toBe(rate * 2);
    accrue(1000); expect(profile.getState().properties.carwash.stored).toBe(rate * 24);
    const before = profile.getState().cash; expect(collectIncome('carwash')).toBe(rate * 24); expect(profile.getState().cash).toBe(before + rate * 24);
  });
  it('stops upgrading at the top level', () => { earn(99999); buyProperty('carwash'); expect(upgradeProperty('carwash')).toBe(true); expect(upgradeProperty('carwash')).toBe(true); expect(upgradeProperty('carwash')).toBe(false); });
  it('never charges a fee beyond carried cash', () => { expect(fee(500)).toBe(100); expect(wallet()).toEqual([0, 500]); });
});
describe('homes', () => {
  it('can be bought once, painted and sold for less than they cost', () => { expect(buyHome('lodge')).toBe(false); earn(5000); expect(buyHome('lodge')).toBe(true); expect(buyHome('lodge')).toBe(false); expect(buyHome('castle')).toBe(false); setHome('lodge', { wall: 3, open: 'all' }); expect(profile.getState().homes.lodge).toEqual({ wall: 3, accent: 0, open: 'all' }); const b = profile.getState().cash; expect(sellHome('lodge')).toBe(840); expect(profile.getState().cash).toBe(b + 840); expect(profile.getState().homes).toEqual({}); expect(sellHome('lodge')).toBe(0); });
  it('start at a price a new player can pay', () => { const p = newProfile(); expect(Math.min(...HOMES.map((h) => h.price))).toBeLessThanOrEqual(p.cash + p.bank); });
});
describe('work', () => {
  it('pays more at bigger businesses, and everything to the owner', () => { expect(jobValue('noodle', 3)).toBeGreaterThan(jobValue('noodle', 1)); expect(wageAt('noodle', 1, true)).toBe(WORK.noodle.pay); expect(wageAt('noodle', 1, false)).toBe(Math.round(WORK.noodle.pay * 0.5)); });
  it('never makes a job for another player worse than the same job for the house', () => { for (const id of Object.keys(WORK) as (keyof typeof WORK)[]) if (id !== 'freight') for (const share of SHARES) for (const level of [1, 2, 3]) expect(jobValue(id, level) * share).toBeGreaterThanOrEqual(wageAt(id, 1, false) - 0.5); });
  it('never counts an online payment twice, or accepts a silly one', () => { expect(receive('m1', 50, false)).toBe(true); expect(receive('m1', 50, false)).toBe(false); for (const n of [-5, 0, NaN, Infinity, 1e12]) expect(receive('x' + n, n, true)).toBe(false); expect(receive('m2', 30, true)).toBe(true); expect(wallet()).toEqual([180, 500]); });
  it('only offers cuts the server understands', () => { setHiring('club', { on: true, share: 0.99 }); expect(profile.getState().hiring.club).toEqual({ on: true, share: 0.6 }); });
});
describe('fitness', () => {
  it('improves with good form, up to a daily limit', () => { const good = train('power', 1), poor = train('power', 0.2); expect(good).toBeGreaterThan(poor); for (let i = 0; i < 20; i++) train('stamina', 1); expect(freshLegs()).toBe(0); expect(train('grit', 1)).toBe(0); expect(profile.getState().fit.sets).toBe(SETS_A_DAY); profile.setState({ day: 2 }); expect(freshLegs()).toBe(SETS_A_DAY); expect(train('grit', 1)).toBeGreaterThan(0); });
  it('stops at 100 and gives a real but limited edge', () => { for (let d = 2; d < 60; d++) { profile.setState({ day: d }); for (let i = 0; i < 6; i++) train('power', 1); } const f = profile.getState().fit.power; expect(f).toBeGreaterThan(90); expect(f).toBeLessThanOrEqual(100); expect(punchPower()).toBeLessThanOrEqual(1.6); expect(tireRate()).toBeGreaterThan(0.4); expect(toughness()).toBeGreaterThan(0.7); });
});
describe('save loading', () => {
  it('opens a save made before homes, gyms and online play existed', () => { const { homes: _h, fit: _f, hiring: _g, paid: _p, ...old } = newProfile(); const p = mergeProfile({ ...old, cash: 777, properties: { noodle: { level: 2, stored: 5 } } } as never); expect(p.cash).toBe(777); expect(p.properties.noodle.level).toBe(2); expect(p.homes).toEqual({}); expect(p.fit.power).toBe(0); expect(p.paid).toEqual([]); });
  it('fills in missing fields and repairs bad values', () => {
    const p = mergeProfile({ cash: -5, bank: NaN, weapon: 'rifle' } as never);
    expect([p.cash, p.bank, p.weapon]).toEqual([0, 0, 'fists']); expect(p.look.hair).toBeDefined();
  });
  it('starts fresh from an empty save', () => expect(mergeProfile(null)).toEqual(newProfile()));
});
