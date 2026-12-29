// Players who logged in: their progress, their money and what they own. Every change of money goes through here, once.
import { randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Away } from './bcash.mjs';
import { HOMES, LIFE, SHOPS, cleanSave, own, word } from './clean.mjs';
import { fromBot, play } from './wagers.mjs';

const HOUR = 3600e3, B = LIFE.bank, whole = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max, usd = (n) => '₱' + n.toLocaleString('en-US');
const REASON = { spend: 'purchase', home: 'purchase', biz: 'purchase', up: 'purchase', in: 'deposit', out: 'withdrawal', sell: 'sale', wire: 'transfer_out' };
const FULL = 'Your Bcash bank is full. A bank upgrade in Discord makes it bigger.';
/** What the business safe gains in one in-game hour. */
const income = (id, level) => Math.round(SHOPS.get(id).income * (1 + (level - 1) * LIFE.incomeBonus));
/**
 * For everyone who plays with game money, `cash` is what they carry and `bank` what they have in the bank.
 * Barracks members carry their Bcash: `wallet` and `vault` are their wallet and bank in Discord as last seen, and the bot has the last word.
 * Their `cash` is pay that is not Bcash yet, or a debt when it is below zero. `paying` is the part that is on its way to the bot.
 */
const blank = (id) => ({ v: 1, id, kind: 'new', /** What a member is called in the Barracks server. */ nick: '', cash: 250, bank: 0, wallet: 0, vault: 0, vaultMax: 0, paying: null, homes: {}, biz: {}, valve: { left: B.earnBurst, at: Date.now() }, ins: [], done: [], due: [], open: null, save: null, /** Bets with game money: the last answers and the mine round that is running. `mine` is any running round, also one the bot keeps. */ bets: [], round: null, mine: null });

export class Accounts {
  /** `told` hears about every account whose money changed. `pause` is the wait before the bot is asked again. */
  constructor(dir, bot, told, pause = 500) { this.dir = dir && path.join(dir, 'accounts'); this.bot = bot; this.told = told; this.pause = pause; this.all = new Map(); this.closed = false; if (this.dir) { fs.mkdirSync(this.dir, { recursive: true }); for (const f of fs.readdirSync(this.dir)) if (/^\d+\.json$/.test(f)) { const a = this.open(f.slice(0, -5)); if (a.d.open || a.d.due.length || a.d.mine) this.line(a, async () => { await this.finish(a); await this.lapse(a); }); else this.all.delete(a.d.id); } } }
  open(id) {
    let a = this.all.get(id); if (a) { a.idle = false; return a; } let d = blank(id); const f = this.dir && path.join(this.dir, id + '.json');
    if (f && fs.existsSync(f)) try { d = { ...d, ...JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch { fs.copyFileSync(f, f + '.damaged'); console.error(`An account could not be read. A copy was kept as ${id}.json.damaged.`); }
    a = { d, away: false, asked: 0, waiting: 0, tail: Promise.resolve(), timer: null, fuse: null, wage: null, full: 0, idle: false }; this.all.set(id, a); return a;
  }
  /** Written next to the old file and swapped in whole, so a crash cannot leave it half written. */
  keep(a) { clearTimeout(a.timer); a.timer = null; if (!this.dir || this.done) return; const f = path.join(this.dir, a.d.id + '.json'); fs.writeFileSync(f + '.new', JSON.stringify(a.d)); fs.renameSync(f + '.new', f); }
  soon(a) { a.timer ||= setTimeout(() => this.keep(a), 3000); }
  /** One thing at a time for each account, in the order it was asked for. */
  line(a, f) { a.waiting++; const p = a.tail.then(f).finally(() => a.waiting--); a.tail = p.catch((e) => { if (!(e instanceof Away)) console.error('An account change failed:', e); }); return p; }
  /** Ask the bot until it answers. Whether a change was made must never be guessed. */
  async ask(a, f) { for (let i = 0; ; i++) { if (this.closed) throw new Away('closing'); try { const r = await f(); a.away = false; return r; } catch (e) { if (!(e instanceof Away)) throw e; if (!a.away) { a.away = true; this.told(a.d.id); } await new Promise((r) => { const t = setTimeout(r, Math.min(15000, this.pause * 2 ** Math.min(i, 6))); t.unref?.(); }); } } }

  // ---------------------------------------------------------------- balances
  /** Look up what the player has in Discord right now. */
  refresh(id) { const a = this.open(id); return this.line(a, async () => { const d = a.d; await this.finish(a); await this.lapse(a); if (!this.bot.on) { if (d.kind === 'new') this.game(d); a.away = d.kind === 'bcash'; return this.keep(a); } let r; try { r = await this.bot.balance(id); } catch (e) { if (!(e instanceof Away)) throw e; a.away = true; return; } a.away = false; d.nick = r.name; if (r.member) { if (d.kind !== 'bcash') { d.cash += d.bank; d.bank = 0; } d.kind = 'bcash'; this.seen(d, r); } else if (d.kind !== 'game') this.game(d); this.keep(a); await this.payday(a); }).then(() => a); }
  game(d) { d.bank = d.kind === 'new' ? d.bank + 1200 : 0; d.kind = 'game'; d.wallet = d.vault = d.vaultMax = 0; d.paying = null; }
  /** What the bot just said a member has. */
  seen(d, r) { if (r.wallet !== null && r.wallet !== undefined) d.wallet = r.wallet; if (r.bank !== undefined) { d.vault = r.bank; d.vaultMax = r.bankMax; } }
  /** How much Bcash playing may still add right now. */
  room(d) { const now = Date.now(); d.ins = d.ins.filter((q) => now - q.at < 24 * HOUR); const sum = (t) => d.ins.reduce((s, q) => s + (now - q.at < t ? q.n : 0), 0); return Math.max(0, Math.min(B.hour - sum(HOUR), B.day - sum(24 * HOUR))); }
  /** The part of a member's pay that can become Bcash now. */
  ready(a) { const d = a.d; return Math.floor(Math.max(0, Math.min(d.cash, Date.now() < a.full ? d.paying?.n || 0 : Math.max(this.room(d), d.paying?.n || 0)))); }
  /** Turn pay into Bcash, as far as the limits allow. Each payment is named and written down before the bot hears of it, so it is never made twice. */
  async payday(a) {
    const d = a.d; if (d.kind !== 'bcash' || !this.bot.on || this.closed) return; if (!d.paying) { const n = this.ready(a); if (n < 1) return; d.paying = { id: 'pay' + randomBytes(9).toString('hex'), n }; this.keep(a); } const p = d.paying; let r;
    try { r = await this.bot.move(d.id, `gc:${d.id}:${p.id}`, p.n, 'deposit', 'Earned in the city'); } catch (e) { if (!(e instanceof Away)) throw e; if (!a.away) { a.away = true; this.told(d.id); } return this.soonPaid(a, 30); }
    a.away = false; this.seen(d, r); d.paying = null; if (r.ok) { d.cash -= p.n; d.ins.push({ at: Date.now(), n: p.n }); } else a.full = Date.now() + 5 * 60e3; this.keep(a); this.told(d.id); if (a.idle) this.rest(d.id);
  }
  /** Small amounts are paid together, a moment after the first. */
  soonPaid(a, k = 4) { if (a.d.kind !== 'bcash' || this.closed) return; a.wage ||= setTimeout(() => { a.wage = null; this.line(a, () => this.payday(a)).catch(() => {}); }, this.pause * k); a.wage.unref?.(); }
  view(id) { const a = this.open(id), d = a.d, homes = {}, biz = {}, real = d.kind === 'bcash', ready = real ? this.ready(a) : 0; for (const h of Object.keys(d.homes)) homes[h] = {}; for (const [b, o] of Object.entries(d.biz)) biz[b] = { level: o.level, stored: o.stored }; return { cash: real ? d.wallet + ready : d.cash, bank: real ? d.vault : d.bank, real, away: a.away, space: real ? Math.max(0, d.vaultMax - d.vault) : null, held: real ? Math.max(0, d.cash) - ready : 0, owed: real ? Math.max(0, -d.cash) : 0, homes, biz }; }
  /** Wages and staff earnings, worked out by the server itself. */
  grant(id, n) { const a = this.open(id); a.d.cash += n; this.keep(a); this.soonPaid(a); this.told(id); }
  /** Time passes for the businesses of someone who is playing. */
  earned(id, hours) { const a = this.open(id); for (const [b, o] of Object.entries(a.d.biz)) { const r = income(b, o.level); o.stored = Math.min(o.stored + r * hours, r * 24); } if (Object.keys(a.d.biz).length) this.soon(a); }
  save(id, s) { const c = cleanSave(s), a = this.open(id); if (c) { a.d.save = c; a.d.saved = Date.now(); this.soon(a); } }

  // ---------------------------------------------------------------- changes
  /** Carry out one change. The same id always gets the same answer, so it is safe to ask again. */
  run(id, op) { const a = this.open(id); if (a.waiting > 200) return Promise.reject(new Away('too much at once')); return this.line(a, async () => { const had = a.d.done.find((q) => q.id === op.id); if (had) return { ...had, again: true }; await this.finish(a); const now = a.d.done.find((q) => q.id === op.id); if (now) return { ...now, again: true }; if (['spend', 'fee', 'home', 'biz', 'up', 'in', 'wire'].includes(op.k)) await this.payday(a); const r = await this.carry(a, this.plan(a.d, op)); if (a.d.cash > 0) this.soonPaid(a); return r; }); }
  /** What a restart interrupted. */
  async finish(a) { if (a.d.open) await this.carry(a, a.d.open); while (a.d.due.length) { const q = a.d.due[0], r = this.bot.on && a.d.kind === 'bcash' ? await this.ask(a, () => this.bot.move(a.d.id, q.rid, q.n, 'transfer_in', q.note)) : { ok: false }; if (r.ok) this.seen(a.d, r); else a.d.cash += q.n; a.d.due.shift(); this.keep(a); this.told(a.d.id); } }
  /** Work out what a change means, or say `no` with the reason. With game money `c` is for the pocket and `b` for the bank. For members `c` is pay that is not Bcash yet, `b` is Bcash and `v` what goes into their bank. */
  plan(d, op) {
    const { id, k, n, x } = op, real = d.kind === 'bcash', have = real ? d.wallet + d.vault : d.bank, pay0 = d.cash - (real ? d.paying?.n || 0 : 0), P = { id, k, n: 0, c: 0, b: 0, x, note: op.note || '', real }, no = (why) => ({ ...P, no: why });
    /** What is carried first, then the bank card. Only the bot knows for sure what a member has, so it decides about Bcash. */
    const pay = (price) => { const c = Math.min(Math.max(pay0, 0), price); if (real || price - c <= have) return { ...P, n: price, c: -c, b: c - price, card: true }; return k === 'spend' ? { ...P, n: price, c: have - price, b: -have } : no('Not enough money'); };
    switch (k) {
      case 'earn': { if (!whole(n, B.earnMax)) return no('That amount is not right.'); const v = d.valve, now = Date.now(); v.left = Math.min(B.earnBurst, v.left + ((now - v.at) / HOUR) * B.earnHour); v.at = now; const give = Math.min(n, Math.floor(v.left)); v.left -= give; return { ...P, n: give, c: give }; }
      case 'fee': return whole(n, 1e6) ? (real ? { ...P, n, b: -Math.min(n, d.wallet) } : { ...P, n, c: -Math.min(n, Math.max(0, d.cash)) }) : no('That amount is not right.');
      case 'spend': return whole(n, 1e6) ? pay(n) : no('That amount is not right.');
      case 'home': { const h = HOMES.get(x), did = d.save?.missions.length || 0; return op.no ? no(op.no) : !h || own(d.homes, x) ? no('That home is not for sale.') : h.flat && Object.keys(d.homes).some((q) => HOMES.get(q)?.flat === h.flat) ? no('You already have a room there. Sell it first.') : did < (h.needs || 0) ? no(`Finish ${h.needs} different missions first.`) : pay(h.price); }
      case 'sell': { const h = own(d.homes, x); if (!h) return no('That is not your home.'); const c = Math.floor(h.c * LIFE.resale), b = Math.floor(h.b * LIFE.resale); return h.real === real ? { ...P, n: c + b, c, b } : { ...P, n: c + b, c: c + b }; }
      case 'biz': return !SHOPS.has(x) || own(d.biz, x) ? no('That business is not for sale.') : pay(SHOPS.get(x).price);
      case 'up': { const o = own(d.biz, x); return !o || o.level >= LIFE.maxLevel ? no('That cannot be expanded.') : pay(Math.round(SHOPS.get(x).price * LIFE.upgrade * o.level)); }
      case 'take': { const o = own(d.biz, x), t = Math.floor(o?.stored || 0); return o ? { ...P, n: t, c: t } : no('That is not your business.'); }
      case 'in': { if (!whole(n, 1e9) || n > (real ? d.wallet : d.cash)) return no('You do not carry that much.'); if (!real) return { ...P, n, c: -n, b: n }; const v = Math.min(n, Math.max(0, d.vaultMax - d.vault)); return v < 1 ? no(FULL) : { ...P, n: v, v }; }
      case 'out': return !whole(n, 1e6) || n > (real ? d.vault : d.bank) ? no('There is not that much in your bank.') : real ? { ...P, n, v: -n } : { ...P, n, c: n, b: -n };
      case 'wire': return op.no ? no(op.no) : !whole(n, LIFE.wire.max) || (!real && n > d.cash) ? no('You do not carry that much.') : { ...P, n, ...(real ? { b: -n } : { c: -n }), to: op.to };
      default: return no('That is not possible.');
    }
  }
  async carry(a, p) {
    const d = a.d; let why = p.no || ''; if (!why && p.real && (p.b || p.v)) {
      d.open = p; this.keep(a); const rid = `gc:${d.id}:${p.id}`, r = await this.ask(a, () => (p.v ? this.bot.store(d.id, rid, p.v) : this.bot.move(d.id, rid, p.b, REASON[p.k], p.note, p.card))); this.seen(d, r);
      if (!r.ok && p.k === 'fee') p.n = 0; else if (!r.ok) { why = r.off ? 'Your Bcash bank cannot be reached right now.' : r.full ? FULL : r.member ? 'You do not have enough Bcash.' : 'Your Bcash account cannot be used right now.'; if (p.k === 'spend') { d.cash += p.c + p.b; why += ` You owe ${usd(-p.b)}.`; } } // the goods are already in the player's hands, so what is missing becomes a debt
    }
    if (!why) {
      d.cash += p.c; if (!p.real) d.bank += p.b;
      if (p.k === 'home') d.homes[p.x] = { c: -p.c, b: -p.b, real: p.real }; else if (p.k === 'sell') delete d.homes[p.x]; else if (p.k === 'biz') d.biz[p.x] = { level: 1, stored: 0 }; else if (p.k === 'up') d.biz[p.x].level++; else if (p.k === 'take') d.biz[p.x].stored -= p.n;
      if (p.k === 'wire') this.credit(p.to, `gc:${d.id}:${p.id}:in`, p.n, p.real, p.note);
    }
    const r = { id: p.id, ok: !why, why, n: p.n }; d.open = null; d.done.push(r); d.done = d.done.slice(-300); this.keep(a); return r;
  }
  /** A bet on an arcade machine. Members bet Bcash: the bot rolls, pays and remembers. Everyone else bets game money, right here. */
  wager(id, q) { const a = this.open(id); if (a.waiting > 200) return Promise.reject(new Away('too much at once')); return this.line(a, async () => { await this.finish(a); await this.payday(a); return this.bet(a, q); }); }
  async bet(a, q) {
    const d = a.d, had = d.bets.find((r) => r.id === q.id); if (had) return { ...had, again: true }; const no = (why, more) => ({ id: q.id, ok: false, why, game: q.game, action: q.action, bet: q.bet, payout: 0, ...more }); let r;
    if (d.kind === 'bcash') {
      let b = null; for (let i = 0; !b && i < 3 && this.bot.on && !this.closed; i++) try { b = await this.bot.wager(d.id, `gc:${d.id}:${q.id}`, q); } catch (e) { if (!(e instanceof Away)) throw e; await new Promise((ok) => setTimeout(ok, this.pause * 2 ** i)); }
      if (!b) return no('The bank has not answered yet.', { unsure: true }); if (b.off) return no('These machines are out of order right now. Nothing was bet.'); if (Number.isSafeInteger(b.wallet) && b.wallet >= 0) d.wallet = b.wallet; r = fromBot(q, b, Date.now());
    } else { const p = { have: d.cash, round: d.round }; r = play(p, q, randomInt, Date.now()); d.cash = p.have; d.round = p.round; if (r.ok) d.bets = [...d.bets.slice(-39), r]; }
    if (r.round) { if (r.round.status !== 'active') d.mine = null; else if (r.round.left !== undefined) d.mine = { id: r.round.id, until: Date.now() + r.round.left }; this.watch(a); } this.keep(a); return r;
  }
  /** Come back when the time of a mine round is up, in case the player does not. */
  watch(a) { clearTimeout(a.fuse); a.fuse = a.d.mine && !this.closed ? setTimeout(() => { a.fuse = null; this.line(a, () => this.lapse(a)).catch(() => {}); }, Math.max(0, a.d.mine.until - Date.now()) + 250) : null; a.fuse?.unref?.(); }
  /** Pay out a mine round that ran out of time. */
  async lapse(a) { const m = a.d.mine; if (!m) return; if (Date.now() < m.until) return this.watch(a); const r = await this.bet(a, { id: 'late-' + m.id, game: 'bmine', action: 'cashout', bet: 0, choice: '', betType: '', number: 0, tile: 0, roundId: m.id }); if (r.unsure) { m.until = Date.now() + 30000; return this.watch(a); } a.d.mine = null; this.keep(a); this.told(a.d.id); if (a.idle) this.rest(a.d.id); }
  /** Money from another player. Kept in writing until the bot has it. */
  credit(id, rid, n, real, note) { const t = this.open(id); if (!real) t.d.cash += n; else if (!t.d.due.some((q) => q.rid === rid)) t.d.due.push({ rid, n, note }); this.keep(t); if (real) this.line(t, () => this.finish(t)).catch(() => {}); else this.told(id); }
  async stop() { this.closed = true; await Promise.race([Promise.all([...this.all.values()].map((a) => a.tail)), new Promise((r) => setTimeout(r, 2000))]); for (const a of this.all.values()) this.keep(a); this.done = true; }
  /** Nobody is playing with it any more, so it can be read from its file again next time. */
  rest(id) { const a = this.all.get(id); if (!a) return; a.idle = true; this.keep(a); a.tail.then(() => { if (this.dir && !a.waiting && !a.timer && !a.fuse && !a.wage && a.idle && this.all.get(id) === a) this.all.delete(id); }); }
}
export const cleanOp = (o) => (o && word(o.id, 60).length >= 8 && typeof o.k === 'string' ? { id: word(o.id, 60), k: o.k, n: o.n, x: word(o.x, 24), what: o.what } : null);
