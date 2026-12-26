// The five games on the arcade machines: the same limits, odds and prizes as on B-Games and in the Barracks Discord.
// For Barracks members the bot rolls and pays in Bcash. Everyone else plays for game money by the rules below, on the city's server or, without a login, in the browser.

export const MAX_BET = 250000, TILES = 9, MINES = 3, ROUND_MS = 120000;
export const GAMES = { bslot: { name: 'B-Slot', min: 100 }, broulette: { name: 'B-Roulette', min: 1000 }, bmine: { name: 'B-Mine', min: 100 }, btalpak: { name: 'B-Talpak', min: 100 }, bcoinflip: { name: 'B-Coinflip', min: 100 } };
/** Three of a kind: what it pays, and how many spins out of 10,000 land on it. */
export const SLOTS = [{ mark: '🍆', name: 'Eggplants', pays: 1, chance: 2000 }, { mark: '❤️', name: 'Hearts', pays: 2, chance: 2000 }, { mark: '🍒', name: 'Cherries', pays: 3, chance: 500 }, { mark: '💵', name: 'Barracks cash', pays: 4, chance: 250 }, { mark: '🪖', name: 'Soldier jackpot', pays: 10, chance: 100 }];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]), EVEN = ['red', 'black', 'even', 'odd'], usd = (n) => '$' + n.toLocaleString('en-US');
export const colorOf = (n) => (n === 0 ? 'green' : REDS.has(n) ? 'red' : 'black');
/** What a mine round is worth after this many safe tiles, for each dollar bet. */
export const multiplier = (safe) => { let chance = 1; for (let i = 0; i < safe; i++) chance *= (TILES - MINES - i) / (TILES - i); return safe ? 0.97 / chance : 0; };

const str = (v) => (typeof v === 'string' ? v.slice(0, 64) : ''), num = (v) => (Number.isSafeInteger(v) ? v : 0);
/** Only the fields a bet needs, or nothing when it is not a bet at all. */
export function cleanBet(q) {
  if (!q || typeof q !== 'object' || !/^[A-Za-z0-9_-]{8,60}$/.test(str(q.id)) || !Object.hasOwn(GAMES, str(q.game)) || !(q.game === 'bmine' ? ['start', 'pick', 'cashout'] : ['play']).includes(q.action)) return null;
  return { id: q.id, game: q.game, action: q.action, bet: num(q.bet), choice: str(q.choice), betType: str(q.betType), number: num(q.number), tile: num(q.tile), roundId: str(q.roundId) };
}
/** Why a bet cannot be placed, or nothing if it can. */
export function refuse(q, have) {
  const G = GAMES[q.game]; if (q.action !== 'play' && q.action !== 'start') return ''; if (!Number.isSafeInteger(q.bet) || q.bet < G.min || q.bet > MAX_BET) return `Bet from ${usd(G.min)} up to ${usd(MAX_BET)}.`;
  if (q.game === 'bcoinflip' && !['heads', 'tails'].includes(q.choice)) return 'Choose heads or tails.'; if (q.game === 'btalpak' && !['Meron', 'Wala'].includes(q.choice)) return 'Choose Meron or Wala.';
  if (q.game === 'broulette' && q.betType !== 'number' && !EVEN.includes(q.betType)) return 'Choose what to bet on.'; if (q.game === 'broulette' && q.betType === 'number' && !(Number.isInteger(q.number) && q.number >= 0 && q.number <= 36)) return 'Choose a number from 0 to 36.';
  return q.bet > have ? 'There is not enough money in your account.' : '';
}

const spin = (rnd) => { let roll = rnd(10000); for (const s of SLOTS) { if (roll < s.chance) return { symbols: [s.mark, s.mark, s.mark], multiplier: s.pays, name: s.name, won: true }; roll -= s.chance; } let symbols; do symbols = [0, 0, 0].map(() => SLOTS[rnd(SLOTS.length)].mark); while (symbols[0] === symbols[1] && symbols[1] === symbols[2]); return { symbols, multiplier: 0, name: '', won: false }; };
const wheel = (q, rnd) => { const number = rnd(37), color = colorOf(number), won = q.betType === 'number' ? q.number === number : EVEN.indexOf(q.betType) < 2 ? q.betType === color : number > 0 && (number % 2 === 0) === (q.betType === 'even'); return { number, color, won, multiplier: won ? (q.betType === 'number' ? 36 : 2) : 0 }; };
const either = (q, rnd, a, b) => { const outcome = rnd(2) ? a : b, won = outcome === q.choice; return { outcome, won, multiplier: won ? 2 : 0 }; };

/** Settle one bet from a purse of game money. `rnd(n)` gives a whole number below n. */
export function play(purse, q, rnd, now) {
  const base = { id: q.id, ok: true, why: '', game: q.game, action: q.action, bet: q.bet, payout: 0 }, no = (why) => ({ ...base, ok: false, why });
  if (q.game !== 'bmine') { const why = refuse(q, purse.have); if (why) return no(why); const result = q.game === 'bslot' ? spin(rnd) : q.game === 'broulette' ? wheel(q, rnd) : q.game === 'btalpak' ? either(q, rnd, 'Meron', 'Wala') : either(q, rnd, 'heads', 'tails'), payout = q.bet * result.multiplier; purse.have += payout - q.bet; return { ...base, payout, result }; }
  let r = purse.round; const over = () => r && now >= r.until, safe = () => r.revealed.length, worth = () => Math.floor(r.bet * multiplier(safe()));
  const tell = (status, outcome, payout = 0) => { const done = status !== 'active'; if (done) { purse.have += payout; purse.round = null; } return { ...base, bet: r.bet, payout, round: { id: r.id, bet: r.bet, revealed: [...r.revealed], status, outcome, payout, multiplier: multiplier(safe()), ...(done ? { mines: r.mines } : { left: r.until - now }) } }; }, late = () => tell('expired', 'expired', safe() ? worth() : r.bet);
  if (q.action === 'start') {
    if (over()) late(); else if (r) return { ...tell('active', ''), resumed: true }; const why = refuse(q, purse.have); if (why) return no(why); const mines = []; while (mines.length < MINES) { const t = rnd(TILES); if (!mines.includes(t)) mines.push(t); }
    purse.have -= q.bet; r = purse.round = { id: 'r-' + q.id, bet: q.bet, mines, revealed: [], until: now + ROUND_MS }; return tell('active', '');
  }
  if (!r || r.id !== q.roundId) return no('That round is over.'); if (over()) return late();
  if (q.action === 'cashout') return safe() ? tell('cashed_out', 'cashout', worth()) : no('Open a safe tile before you cash out.');
  if (q.tile < 0 || q.tile >= TILES) return no('That is not a tile.'); if (r.revealed.includes(q.tile)) return no('That tile is already open.'); if (r.mines.includes(q.tile)) return tell('lost', 'mine');
  r.revealed.push(q.tile); return safe() === TILES - MINES ? tell('won', 'cleared', worth()) : tell('active', 'safe');
}

/** The bot's answer, in the same words as the ones above. Its clock says when a mine round ends, so it is turned into the time that is left. */
export function fromBot(q, r, now) {
  const base = { id: q.id, ok: true, why: '', game: q.game, action: q.action, bet: q.bet, payout: 0 };
  if (r.status !== 200) return { ...base, ok: false, why: r.status === 403 ? 'Only members of the Barracks Discord can bet Bcash.' : r.status === 409 && Number.isSafeInteger(r.wallet) ? 'There is not enough Bcash in your account.' : r.status === 404 || /already ended/.test(r.error) ? 'That round is over.' : str(r.error) || 'The machine did not take that bet.' };
  if (!r.round) { const s = r.result || {}; return { ...base, bet: r.bet, payout: r.payout, result: { ...s, won: r.payout > 0, multiplier: r.payout / r.bet } }; }
  const o = r.round, until = Date.parse(o.expiresAt); return { ...base, bet: o.bet, payout: o.payout || 0, ...(r.requiresPick ? { resumed: true } : {}), round: { id: o.id, bet: o.bet, revealed: o.revealed, status: o.status, outcome: o.outcome || '', payout: o.payout || 0, multiplier: multiplier(o.revealed.length), ...(o.status !== 'active' ? { mines: o.mines || [] } : until ? { left: Math.max(0, until - now) } : {}) } };
}
