// @ts-nocheck: the project has no Node type definitions, and only tests use this.
import http from 'node:http';
import { ROUND_MS, play } from '../server/wagers.mjs';

const read = (q) => new Promise((r) => { let s = ''; q.on('data', (d) => (s += d)); q.on('end', () => r(s)); });
const listen = (f) => new Promise((ok) => { const s = http.createServer((q, r) => { Promise.resolve(f(q, r)).catch(() => r.writeHead(500).end()); }); s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, stop: () => new Promise((d) => { s.close(d); s.closeAllConnections(); }) })); });

/** Behaves like the parts of Discord a login uses. The code a player comes back with is simply their number. */
export async function standinDiscord() {
  const names = {}, d = { names, asked: [], ...(await listen(async (q, r) => {
    const json = (c, o) => r.writeHead(c, { 'content-type': 'application/json' }).end(JSON.stringify(o));
    if (q.url === '/api/oauth2/token') { const b = new URLSearchParams(await read(q)); d.asked.push(Object.fromEntries(b)); return b.get('client_id') === 'app' && b.get('client_secret') === 'hush' && b.get('code') !== 'bad' && b.get('code_verifier') ? json(200, { access_token: 'key-' + b.get('code') }) : json(400, { error: 'invalid_grant' }); }
    if (q.url === '/api/v10/users/@me') { const id = String(q.headers.authorization).replace('Bearer key-', ''); return json(200, { id, username: 'user' + id.slice(-2), global_name: names[id] || null }); }
    json(404, {});
  })) };
  return d;
}

/** Behaves like the Bcash service of the Barracks bot: who is a member, what they have, and every change made once. */
export async function standinBot() {
  const wallets = new Map(), /** What members are called in the Barracks server. */ nicks = {}, banks = new Map(), seen = new Map(), purses = new Map(), bot = { wallets, nicks, seen, down: false, /** From before the arcade machines. */ old: false, /** What the dice show, in order. */ dice: [], roundMs: ROUND_MS, bets: [], banks, bankMax: 1e5, /** Says that playing has added enough. */ limit: false, /** Do the work, then lose the answer. */ deaf: 0, calls: 0, moves: [], ...(await listen(async (q, r) => {
    const json = (c, o) => r.writeHead(c, { 'content-type': 'application/json' }).end(JSON.stringify(o)); bot.calls++; if (bot.down) return json(503, { error: 'down' }); if (q.headers.authorization !== 'Bearer quiet') return json(401, {});
    const b = q.url.match(/^\/internal\/grandcity\/wallet\/(\d+)$/); if (b) return wallets.has(b[1]) ? json(200, { wallet: wallets.get(b[1]), ...(nicks[b[1]] === undefined ? {} : { name: nicks[b[1]] }), ...(bot.old ? {} : { bank: banks.get(b[1]) || 0, bankMax: bot.bankMax }) }) : json(403, { error: 'Barracks members only' });
    if (q.url === '/internal/grandcity/wager') {
      if (bot.old) return r.writeHead(404, { 'content-type': 'text/html' }).end('<pre>Cannot POST /internal/grandcity/wager</pre>'); const m = JSON.parse(await read(q)), id = m.discordId, had = seen.get(m.requestId); if (had) return json(200, { ...had, duplicate: true }); if (!wallets.has(id) && m.action !== 'pick') return json(403, { error: 'Barracks members only' });
      const p = purses.get(id) || { round: null }; purses.set(id, p); p.have = wallets.get(id); const fresh = !p.round, a = play(p, { ...m, id: m.requestId.split(':').at(-1) }, (n) => { const v = bot.dice.shift(); return v === undefined ? Math.floor(Math.random() * n) : v; }, Date.now()); if (p.round && fresh) p.round.until = Date.now() + bot.roundMs; bot.bets.push(a); if (!a.ok) return json(/not carry/.test(a.why) ? 409 : /over|open/.test(a.why) ? 409 : 400, { error: /over/.test(a.why) ? 'This B-Mine round has already ended.' : a.why, ...(/not carry/.test(a.why) ? { wallet: p.have } : {}) });
      const o = a.round, moved = p.have !== wallets.get(id); wallets.set(id, p.have); const out = { success: true, game: m.game, action: m.action, ...(moved || a.result ? { wallet: p.have } : {}), ...(a.result ? { bet: a.bet, payout: a.payout, net: a.payout - a.bet, result: a.result } : { ...(a.resumed ? { requiresPick: true } : {}), round: { id: o.id, bet: o.bet, revealed: o.revealed, status: o.status, payout: o.payout, multiplier: o.multiplier, outcome: o.outcome, mines: o.mines, ...(m.action === 'start' ? { expiresAt: new Date(p.round.until).toISOString() } : {}) } }) };
      seen.set(m.requestId, out); if (bot.deaf > 0) { bot.deaf--; return q.socket.destroy(); } return json(200, out);
    }
    const now = (id) => ({ wallet: wallets.get(id), ...(bot.old ? {} : { bank: banks.get(id) || 0, bankMax: bot.bankMax }) });
    if (q.url === '/internal/grandcity/bank') {
      if (bot.old) return r.writeHead(404, { 'content-type': 'text/html' }).end('<pre>Cannot POST</pre>'); const m = JSON.parse(await read(q)), id = m.discordId; if (seen.has(m.requestId)) return json(200, { ...now(id), duplicate: true }); if (!wallets.has(id)) return json(403, { error: 'Barracks members only' });
      const w = wallets.get(id) - m.amount, b = (banks.get(id) || 0) + m.amount; if (w < 0 || b < 0) return json(409, { error: 'Insufficient bCash', ...now(id) }); if (m.amount > 0 && b > bot.bankMax) return json(409, { error: 'The bank is full', full: true, ...now(id) });
      wallets.set(id, w); banks.set(id, b); seen.set(m.requestId, m); if (bot.deaf > 0) { bot.deaf--; return q.socket.destroy(); } return json(200, now(id));
    }
    if (q.url !== '/internal/grandcity/wallet/transaction') return json(404, {}); const m = JSON.parse(await read(q)), had = seen.get(m.requestId);
    if (had) return had.delta === m.delta && had.discordId === m.discordId ? json(200, { ...now(m.discordId), duplicate: true }) : json(409, { error: 'used' });
    if (!wallets.has(m.discordId)) return json(403, { error: 'Barracks members only' }); if (m.reason === 'deposit' && bot.limit) return json(409, { error: 'Playing cannot add more bCash right now', limit: true, wallet: wallets.get(m.discordId) }); const sum = wallets.get(m.discordId) + m.delta, card = Math.max(0, -sum), after = Math.max(0, sum); if (card && (bot.old || !m.card || card > (banks.get(m.discordId) || 0))) return json(409, { error: 'Insufficient Bcash', ...now(m.discordId) }); if (card) banks.set(m.discordId, banks.get(m.discordId) - card);
    wallets.set(m.discordId, after); seen.set(m.requestId, { ...m, after }); bot.moves.push([m.discordId, m.delta, m.reason]); if (bot.deaf > 0) { bot.deaf--; return q.socket.destroy(); } json(200, now(m.discordId));
  })) };
  return bot;
}
