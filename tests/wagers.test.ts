import { describe, expect, it } from 'vitest';
import { GAMES, MAX_BET, MINES, ROUND_MS, SLOTS, TILES, cleanBet, colorOf, multiplier, play, type Purse, type Bet } from '../server/wagers.mjs';

/** Rolls these numbers, one after another. */
const rolls = (...n: number[]) => (max: number) => { const v = n.shift(); if (v === undefined || v >= max) throw new Error(`rolled ${v} of ${max}`); return v; };
let n = 0; const bet = (o: Partial<Bet>): Bet => ({ id: 'test-bet-' + ++n, game: 'bcoinflip', action: 'play', bet: 1000, choice: 'heads', betType: '', number: 0, tile: 0, roundId: '', ...o });
const purse = (have = 5000): Purse => ({ have, round: null });
let seed = 7; const dice = (max: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * max); };

describe('the machines in the arcade', () => {
  it('has the five games, with the limits of B-Games', () => { expect(Object.keys(GAMES).sort()).toEqual(['bcoinflip', 'bmine', 'broulette', 'bslot', 'btalpak']); expect(GAMES.broulette.min).toBe(1000); expect(GAMES.bslot.min).toBe(100); expect(MAX_BET).toBe(250000); });
  it('flips a coin for double or nothing', () => { const p = purse(), a = play(p, bet({ choice: 'heads' }), rolls(1), 0); expect(a).toMatchObject({ ok: true, payout: 2000, result: { outcome: 'heads', won: true } }); expect(p.have).toBe(6000); const b = play(p, bet({ choice: 'heads' }), rolls(0), 0); expect(b).toMatchObject({ ok: true, payout: 0, result: { outcome: 'tails', won: false } }); expect(p.have).toBe(5000); });
  it('lets Meron or Wala win the cockfight', () => { const p = purse(); expect(play(p, bet({ game: 'btalpak', choice: 'Wala' }), rolls(0), 0)).toMatchObject({ payout: 2000, result: { outcome: 'Wala', won: true } }); expect(play(p, bet({ game: 'btalpak', choice: 'Wala' }), rolls(1), 0)).toMatchObject({ payout: 0, result: { outcome: 'Meron' } }); });
  it('pays the slots by their table', () => {
    let from = 0; for (const s of SLOTS) { const p = purse(), a = play(p, bet({ game: 'bslot' }), rolls(from + s.chance - 1), 0); expect(a.payout, s.name).toBe(1000 * s.pays); expect(a.result!.symbols).toEqual([s.mark, s.mark, s.mark]); from += s.chance; }
    const a = play(purse(), bet({ game: 'bslot' }), rolls(from, 1, 1, 1, 0, 1, 1), 0); expect(a.payout).toBe(0); expect(new Set(a.result!.symbols).size).toBeGreaterThan(1);
  });
  it('spins a wheel with one zero, which loses every even bet', () => {
    const on = (betType: string, roll: number, number = 0) => play(purse(), bet({ game: 'broulette', betType, number }), rolls(roll), 0).payout; expect(on('red', 1)).toBe(2000); expect(on('black', 1)).toBe(0); expect(on('black', 2)).toBe(2000); expect(on('even', 2)).toBe(2000); expect(on('odd', 2)).toBe(0); for (const t of ['red', 'black', 'even', 'odd']) expect(on(t, 0), t).toBe(0); expect(on('number', 17, 17)).toBe(36000); expect(on('number', 17, 16)).toBe(0); expect(on('number', 0, 0)).toBe(36000);
    expect([...Array(37).keys()].filter((q) => colorOf(q) === 'red')).toHaveLength(18); expect(colorOf(0)).toBe('green');
  });
  it('gives back about what the odds promise', () => { const back = (o: Partial<Bet>, k: number) => { let paid = 0; for (let i = 0; i < k; i++) paid += play(purse(1e6), bet(o), dice, 0).payout / 1000; return paid / k; }; expect(back({ game: 'bslot' }, 40000)).toBeCloseTo(0.95, 1); expect(back({ game: 'broulette', betType: 'red' }, 40000)).toBeCloseTo(36 / 37, 1); expect(back({}, 40000)).toBeCloseTo(1, 1); });
});

describe('B-Mine', () => {
  const start = (p: Purse, ...mines: number[]) => play(p, bet({ game: 'bmine', action: 'start' }), rolls(...mines), 0), on = (p: Purse, action: Bet['action'], tile = 0, now = 10) => play(p, bet({ game: 'bmine', action, tile, roundId: p.round?.id || 'gone' }), rolls(), now);
  it('hides three mines and never says where while the round runs', () => { const p = purse(), a = start(p, 4, 4, 0, 8); expect(p.have).toBe(4000); expect(p.round!.mines.sort()).toEqual([0, 4, 8]); expect(p.round!.mines).toHaveLength(MINES); expect(a.round).toMatchObject({ status: 'active', bet: 1000, revealed: [] }); expect(JSON.stringify(a)).not.toContain('mines'); expect(JSON.stringify(on(p, 'pick', 1))).not.toContain('mines'); });
  it('is worth more with every safe tile', () => { expect(multiplier(1)).toBeCloseTo(0.97 * 1.5); for (let i = 1; i < TILES - MINES; i++) expect(multiplier(i + 1)).toBeGreaterThan(multiplier(i)); });
  it('pays when cashed out, once', () => { const p = purse(); start(p, 0, 1, 2); expect(on(p, 'cashout')).toMatchObject({ ok: false, why: expect.stringMatching(/safe tile/) }); on(p, 'pick', 5); on(p, 'pick', 6); const a = on(p, 'cashout'); expect(a.round).toMatchObject({ status: 'cashed_out', outcome: 'cashout', payout: Math.floor(1000 * multiplier(2)), mines: [0, 1, 2] }); expect(p.have).toBe(4000 + a.round!.payout); expect(p.round).toBeNull(); expect(on(p, 'cashout').ok).toBe(false); });
  it('ends on a mine', () => { const p = purse(); start(p, 0, 1, 2); expect(on(p, 'pick', 1).round).toMatchObject({ status: 'lost', outcome: 'mine', payout: 0, mines: [0, 1, 2] }); expect(p.have).toBe(4000); expect(p.round).toBeNull(); });
  it('pays by itself when every safe tile is open', () => { const p = purse(); start(p, 0, 1, 2); for (const t of [3, 4, 5, 6, 7]) expect(on(p, 'pick', t).round!.status).toBe('active'); expect(on(p, 'pick', 8).round).toMatchObject({ status: 'won', outcome: 'cleared', payout: Math.floor(1000 * multiplier(6)) }); });
  it('opens a tile only once', () => { const p = purse(); start(p, 0, 1, 2); on(p, 'pick', 3); expect(on(p, 'pick', 3).ok).toBe(false); expect(p.round!.revealed).toEqual([3]); });
  it('continues the round that is still running instead of betting again', () => { const p = purse(); start(p, 0, 1, 2); on(p, 'pick', 3); const a = start(p); expect(a).toMatchObject({ ok: true, resumed: true, round: { revealed: [3] } }); expect(p.have).toBe(4000); });
  it('pays what the round was worth when time runs out, or gives the bet back', () => { const p = purse(); start(p, 0, 1, 2); expect(on(p, 'cashout', 0, ROUND_MS + 1).round).toMatchObject({ status: 'expired', payout: 1000 }); expect(p.have).toBe(5000); start(p, 0, 1, 2); on(p, 'pick', 3); expect(on(p, 'pick', 4, ROUND_MS + 1).round).toMatchObject({ status: 'expired', payout: Math.floor(1000 * multiplier(1)) }); });
});

describe('bets that cannot be made', () => {
  it('says why and takes nothing', () => { for (const [o, why] of [[{ bet: 99 }, /from \$100/], [{ bet: MAX_BET + 1 }, /up to \$250,000/], [{ game: 'broulette', betType: 'red', bet: 999 }, /from \$1,000/], [{ bet: 6000 }, /not enough/i], [{ choice: 'edge' }, /heads or tails/i], [{ game: 'btalpak', choice: 'heads' }, /Meron or Wala/], [{ game: 'broulette', betType: 'number', number: 37 }, /0 to 36/], [{ game: 'broulette', betType: 'blue' }, /what to bet on/]] as [Partial<Bet>, RegExp][]) { const p = purse(), a = play(p, bet(o), rolls(), 0); expect(a.ok, JSON.stringify(o)).toBe(false); expect(a.why).toMatch(why); expect(p.have).toBe(5000); } });
  it('reads only what a bet needs from what a browser sends', () => { expect(cleanBet({ id: 'abcdefgh1', game: 'bslot', action: 'play', bet: 100, evil: 1, choice: {} })).toEqual({ id: 'abcdefgh1', game: 'bslot', action: 'play', bet: 100, choice: '', betType: '', number: 0, tile: 0, roundId: '' }); for (const q of [null, 7, {}, { id: 'short', game: 'bslot', action: 'play' }, { id: 'abc def gh!', game: 'bslot', action: 'play' }, { id: 'abcdefgh1', game: 'constructor', action: 'play' }, { id: 'abcdefgh1', game: 'bslot', action: 'win' }, { id: 'abcdefgh1', game: 'bslot', action: 'start' }]) expect(cleanBet(q), JSON.stringify(q)).toBeNull(); });
});
