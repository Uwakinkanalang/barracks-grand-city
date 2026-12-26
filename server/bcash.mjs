// Talks to the Bcash service of the Barracks bot, which holds every balance. This program only asks it to change one.
export class Away extends Error {}

export class Bcash {
  constructor(o) { this.on = !!(o?.url && o?.secret); if (!this.on) return; const u = new URL(o.url); if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|.*\.railway\.internal)$/.test(u.hostname)) throw new Error('BCASH_API_URL has to start with https://, or the secret would travel unprotected.'); this.url = o.url.replace(/\/+$/, ''); this.key = o.secret; }
  async send(path, body) { try { const r = await fetch(`${this.url}/internal/grandcity/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) }), s = await r.text(); let j = null; try { j = JSON.parse(s); } catch { /* not from the service itself */ } return { status: r.status, j }; } catch (e) { throw new Away(e.message); } }
  async ask(path, body) { const { status, j } = await this.send('wallet/' + path, body); if (!j || status >= 500 || [401, 404, 408, 429].includes(status)) throw new Away(`${status}`); return { ...j, status }; }
  static wallet(r) { if (!Number.isSafeInteger(r.wallet) || r.wallet < 0) throw new Away('no balance in the answer'); return r.wallet; }
  /** What a member has. Anyone who is not in the Barracks Discord has none. */
  async balance(id) { const r = await this.ask(id); return r.status === 200 ? { member: true, wallet: Bcash.wallet(r) } : { member: false, wallet: 0 }; }
  /** One change, named by `rid`. Asking again with the same name never makes it twice. Throws Away when it is not known whether it was made. */
  async move(id, rid, delta, reason, note) { const r = await this.ask('transaction', { discordId: id, requestId: rid, delta, reason, note: note.slice(0, 60) }); if (r.status === 200) return { ok: true, wallet: Bcash.wallet(r) }; return { ok: false, member: r.status !== 403, limit: r.limit === true, wallet: Number.isSafeInteger(r.wallet) && r.wallet >= 0 ? r.wallet : null }; }
  /** A bet on an arcade machine. The bot rolls and pays, and never settles the same `rid` twice. `off` means it does not know these machines yet. */
  async wager(id, rid, { id: _, ...bet }) { const { status, j } = await this.send('wager', { ...bet, discordId: id, requestId: rid }); if (status === 404 && !j) return { off: true }; if (!j || status >= 500 || [401, 408, 429].includes(status)) throw new Away(`${status}`); return { ...j, status }; }
}
