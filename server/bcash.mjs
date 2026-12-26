// Talks to the Bcash service of the Barracks bot, which holds every balance. This program only asks it to change one.
import { nick } from './clean.mjs';

export class Away extends Error {}

export class Bcash {
  constructor(o) { this.on = !!(o?.url && o?.secret); if (!this.on) return; const u = new URL(o.url); if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|.*\.railway\.internal)$/.test(u.hostname)) throw new Error('BCASH_API_URL has to start with https://, or the secret would travel unprotected.'); this.url = o.url.replace(/\/+$/, ''); this.key = o.secret; }
  async send(path, body) { try { const r = await fetch(`${this.url}/internal/grandcity/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) }), s = await r.text(); let j = null; try { j = JSON.parse(s); } catch { /* not from the service itself */ } return { status: r.status, j }; } catch (e) { throw new Away(e.message); } }
  async ask(path, body) { const { status, j } = await this.send('wallet/' + path, body); if (!j || status >= 500 || [401, 404, 408, 429].includes(status)) throw new Away(`${status}`); return { ...j, status }; }
  static wallet(r) { if (!Number.isSafeInteger(r.wallet) || r.wallet < 0) throw new Away('no balance in the answer'); return r.wallet; }
  /** The bank, if this bot tells about it: what is in it and how much fits. */
  static bank(r) { const ok = (n) => Number.isSafeInteger(n) && n >= 0; return ok(r.bank) && ok(r.bankMax) ? { bank: r.bank, bankMax: r.bankMax } : {}; }
  /** What a member carries and has in the bank. Anyone who is not in the Barracks Discord has none. */
  async balance(id) { const r = await this.ask(id); return r.status === 200 ? { member: true, name: nick(r.name), wallet: Bcash.wallet(r), ...Bcash.bank(r) } : { member: false, name: '', wallet: 0 }; }
  /** One change, named by `rid`. Asking again with the same name never makes it twice. Throws Away when it is not known whether it was made. With `card` the bank covers what the wallet lacks. */
  async move(id, rid, delta, reason, note, card = false) { const r = await this.ask('transaction', { discordId: id, requestId: rid, delta, reason, note: note.slice(0, 60), ...(card ? { card } : {}) }); if (r.status === 200) return { ok: true, wallet: Bcash.wallet(r), ...Bcash.bank(r) }; return { ...Bcash.bank(r), ok: false, member: r.status !== 403, limit: r.limit === true, wallet: Number.isSafeInteger(r.wallet) && r.wallet >= 0 ? r.wallet : null }; }
  /** Into the bank, or out of it when `n` is negative. `off` means this bot does not lend out its bank yet. */
  async store(id, rid, n) { const { status, j } = await this.send('bank', { discordId: id, requestId: rid, amount: n }); if (status === 404 && !j) return { ok: false, off: true, wallet: null }; if (!j || status >= 500 || [401, 404, 408, 429].includes(status)) throw new Away(`${status}`); return { ok: status === 200, full: j.full === true, member: status !== 403, wallet: Number.isSafeInteger(j.wallet) && j.wallet >= 0 ? j.wallet : null, ...Bcash.bank(j) }; }
  /** A bet on an arcade machine. The bot rolls and pays, and never settles the same `rid` twice. `off` means it does not know these machines yet. */
  async wager(id, rid, { id: _, ...bet }) { const { status, j } = await this.send('wager', { ...bet, discordId: id, requestId: rid }); if (status === 404 && !j) return { off: true }; if (!j || status >= 500 || [401, 408, 429].includes(status)) throw new Away(`${status}`); return { ...j, status }; }
}
