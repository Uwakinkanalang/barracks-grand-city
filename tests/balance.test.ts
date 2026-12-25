import { beforeEach, describe, expect, it } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { HOMES, MAX_LEVEL, PROPERTIES, WORK, buyHome, homeLock, incomePerHour, upgradeCost, wageAt, type WorkId } from '../src/game/economy';
import LIFE from '../src/game/life.json';
import { MISSIONS, courierFare, prize, taxiFare } from '../src/game/missions';

// What an active member makes in Discord: /work pays about 4,600 at level 20 and can be used every 30 minutes.
const DISCORD = 9200, hourly = (pay: number, minutes: number) => (pay * 60) / minutes;
beforeEach(() => profile.setState(newProfile(), true));

describe('pay compared with Discord', () => {
  /** Minutes one round takes, including getting there and starting again. */
  const ROUND: Record<string, number> = { plates: 3, lap: 3.5, sprint: 2, dash: 2 };
  it('pays about the same for an hour of any mission that can be repeated', () => { for (const m of MISSIONS.filter((q) => q.repeat && ROUND[q.id])) { const h = hourly(prize(m, m.reward, false), ROUND[m.id]); expect(h, m.id).toBeGreaterThan(DISCORD * 0.6); expect(h, m.id).toBeLessThan(DISCORD * 1.1); } });
  it('still pays the full prize the first time', () => { for (const m of MISSIONS) expect(prize(m, m.reward, true)).toBe(m.reward); });
  it('pays fares and parcels at the same rate', () => { for (const [n, min] of [[taxiFare(300), 0.7], [courierFare(500), 1.7]]) { expect(hourly(n, min)).toBeGreaterThan(DISCORD * 0.6); expect(hourly(n, min)).toBeLessThan(DISCORD * 1.1); } });
  it('makes a shift for the city worth less than a mission, but not pointless', () => { for (const id of Object.keys(WORK) as WorkId[]) if (id !== 'freight') { const h = hourly(wageAt(id, 1, false), id === 'depot' ? 0.75 : 0.42); expect(h, id).toBeGreaterThan(DISCORD * 0.4); expect(h, id).toBeLessThan(DISCORD); } });
  it('lets every business together, fully expanded, earn about one hour of play, and no more than the limit allows', () => { const all = PROPERTIES.reduce((a, p) => a + incomePerHour(p, MAX_LEVEL) * 60, 0); expect(all).toBeGreaterThan(DISCORD * 0.8); expect(all).toBeLessThan(LIFE.bank.hour * 1.1); });
  it('makes no business a much better buy than another', () => { const back = PROPERTIES.map((p) => p.price / (p.income * 60)); expect(Math.max(...back) / Math.min(...back)).toBeLessThan(1.5); for (const p of PROPERTIES) expect(upgradeCost(p, 1)).toBeGreaterThan(0); });
  it('limits what playing can add to about what an hour and a day in Discord pay', () => { expect(LIFE.bank.hour).toBeGreaterThanOrEqual(DISCORD); expect(LIFE.bank.hour).toBeLessThan(DISCORD * 1.3); expect(LIFE.bank.day).toBe(LIFE.bank.hour * 3); });
});
describe('the most expensive homes', () => {
  it('cannot be bought with money alone', () => { profile.setState({ cash: 5e6 }); const [ridge, spire] = [HOMES.find((h) => h.id === 'ridge')!, HOMES.find((h) => h.id === 'spire')!]; expect(homeLock('spire')).toMatch(/6 different missions/); expect(buyHome('spire')).toBe(false); expect(profile.getState().cash).toBe(5e6); profile.setState({ missions: ['boots', 'plates', 'photos'] }); expect(homeLock('ridge')).toBe(''); expect(buyHome('ridge')).toBe(true); expect(ridge.price).toBeLessThan(spire.price); });
  it('leave the first three open to anyone', () => { for (const id of ['lodge', 'loft', 'bungalow']) expect(homeLock(id)).toBe(''); });
  it('need no more missions than there are', () => { for (const h of HOMES) expect(h.needs || 0).toBeLessThan(MISSIONS.length - 2); });
});
