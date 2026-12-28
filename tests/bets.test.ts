import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bet, Settled } from '../server/wagers.mjs';
import { newProfile, profile } from '../src/core/store';
import { Bets } from '../src/game/bets';
import { gameAt } from '../src/game/machines';
import { teller } from '../src/game/teller';

const won = (q: Bet, o: Partial<Settled> = {}): Settled => ({ id: q.id, ok: true, why: '', game: q.game, action: q.action, bet: q.bet, payout: 2 * q.bet, result: { won: true, multiplier: 2, outcome: 'heads' }, ...o });
const bank = () => profile.getState().cash, flip = { game: 'bcoinflip', action: 'play', bet: 100, choice: 'heads' } as const;
beforeEach(() => { vi.useFakeTimers(); teller.live = false; profile.setState({ ...newProfile(), cash: 5000 }, true); });

describe('betting without an account', () => {
  it('takes the bet out of the pocket and pays into it', async () => { const b = new Bets({ ask: async () => null }); for (let i = 0; i < 12; i++) { const had = bank(), a = await b.place(flip); expect(a.ok).toBe(true); expect(bank()).toBe(had - 100 + a.payout); } expect(profile.getState().ledger[0].what).toBe('B-Coinflip'); });
  it('never takes more than there is', async () => { const b = new Bets({ ask: async () => null }); profile.setState({ bank: 900, cash: 60 }); expect((await b.place(flip)).ok).toBe(false); expect(bank()).toBe(60); });
  it('finishes a mine round the player walked away from', async () => { const b = new Bets({ ask: async () => null }), a = await b.place({ game: 'bmine', action: 'start', bet: 400 }); expect(a.round!.status).toBe('active'); expect(bank()).toBe(4600); expect(b.round!.id).toBe(a.round!.id); await vi.advanceTimersByTimeAsync(125000); expect(bank()).toBe(5000); expect(b.round).toBeNull(); });
});

describe('betting with an account', () => {
  it('leaves the money to the city, and only writes it on the statement', async () => { teller.live = true; const b = new Bets({ ask: async (q) => won(q) }); await b.place(flip); expect(bank()).toBe(5000); expect(profile.getState().ledger[0]).toMatchObject({ what: 'B-Coinflip', n: 100 }); });
  it('keeps asking for the same bet until somebody knows what became of it', async () => { teller.live = true; const asked: string[] = [], slow = vi.fn(), b = new Bets({ ask: async (q) => { asked.push(q.id); return asked.length === 1 ? null : asked.length === 2 ? won(q, { ok: false, unsure: true }) : won(q); } }), p = b.place(flip, slow); await vi.advanceTimersByTimeAsync(20000); expect(await p).toMatchObject({ ok: true, payout: 200 }); expect(asked).toHaveLength(3); expect(new Set(asked).size).toBe(1); expect(slow).toHaveBeenCalled(); });
  it('gives up in the end and says so', async () => { teller.live = true; const b = new Bets({ ask: async () => null }), p = b.place(flip); await vi.advanceTimersByTimeAsync(120000); expect(await p).toMatchObject({ ok: false, unsure: true, why: expect.stringMatching(/not answering/) }); });
  it('does not ask at all about a bet that breaks the rules', async () => { teller.live = true; const ask = vi.fn(async () => null), b = new Bets({ ask }); expect((await b.place({ ...flip, bet: 5 })).ok).toBe(false); expect((await b.place({ ...flip, bet: 5100 })).ok).toBe(false); expect(ask).not.toHaveBeenCalled(); });
});

it('puts every game on a cabinet', () => { const all = [...Array(10).keys()].map((i) => gameAt('m' + i)); for (const g of ['flyuwak', 'runsoldier', 'bbomber', 'bsnake', 'bslot', 'broulette', 'bmine', 'btalpak', 'bcoinflip']) expect(all, g).toContain(g); expect(gameAt('desk')).toBeNull(); expect(gameAt('atm')).toBeNull(); });
