import { GAMES, ROUND_MS, cleanBet, play, refuse, type Bet, type GameId, type MineRound, type Purse, type Settled } from '../../server/wagers.mjs';
import { profile, saveGame } from '../core/store';
import { wagered } from './economy';
import { opId, teller } from './teller';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An even random number below n. */
const rnd = (n: number) => { const top = Math.floor(2 ** 32 / n) * n, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= top); return b[0] % n; };

/** Bets on the arcade machines. With an account the city's server settles them, in Bcash for Barracks members. Without one they are settled here with game money. */
export class Bets {
  /** What to show as the balance while a result is still a secret. */
  held: number | null = null;
  /** The mine round that is running, and when its time is up. */
  round: (MineRound & { until: number }) | null = null; private purse: Purse = { have: 0, round: null };
  constructor(private city: { ask(q: Bet): Promise<Settled | null> }) {}
  /** Place a bet, or make a move in a mine round. `slow` is called when the answer takes a while. */
  async place(o: Partial<Bet> & { game: GameId; action: Bet['action'] }, slow = () => {}): Promise<Settled> {
    const q = cleanBet({ ...o, id: opId('b') })!, bank = profile.getState().bank, why = refuse(q, bank); if (why) return { id: q.id, ok: false, why, game: q.game, action: q.action, bet: q.bet, payout: 0 };
    let a: Settled; if (teller.live) { a = await this.ask(q, slow); if (a.ok) wagered(GAMES[q.game].name, a.payout - (q.action === 'play' || (q.action === 'start' && !a.resumed) ? a.bet : 0)); } else { this.purse.have = bank; a = play(this.purse, q, rnd, Date.now()); wagered(GAMES[q.game].name, this.purse.have - bank); saveGame(); }
    const r = a.round; if (r) { const until = r.left === undefined ? this.round?.until || Date.now() + ROUND_MS : Date.now() + r.left; this.round = r.status === 'active' ? { ...r, until } : null; if (q.action === 'start' && this.round && !teller.live) setTimeout(() => { if (this.purse.round?.id === r.id) void this.place({ game: 'bmine', action: 'cashout', roundId: r.id }); }, r.left! + 500); } else if (a.why === 'That round is over.') this.round = null;
    return a;
  }
  /** The same bet with the same name, until it is known what became of it. The server never settles a name twice. */
  private async ask(q: Bet, slow: () => void): Promise<Settled> { for (let i = 0; i < 8; i++) { const a = await this.city.ask(q); if (a && !a.unsure) return a; slow(); await sleep(a ? 1500 : 500); } return { id: q.id, ok: false, unsure: true, why: 'The bank is not answering. If your bet was taken, its result will show in your balance.', game: q.game, action: q.action, bet: q.bet, payout: 0 }; }
}
