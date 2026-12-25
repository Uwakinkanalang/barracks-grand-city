// @ts-nocheck: the project has no Node type definitions, and only tests use this.
import http from 'node:http';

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
  const wallets = new Map(), seen = new Map(), bot = { wallets, seen, down: false, /** Do the work, then lose the answer. */ deaf: 0, calls: 0, moves: [], ...(await listen(async (q, r) => {
    const json = (c, o) => r.writeHead(c, { 'content-type': 'application/json' }).end(JSON.stringify(o)); bot.calls++; if (bot.down) return json(503, { error: 'down' }); if (q.headers.authorization !== 'Bearer quiet') return json(401, {});
    const b = q.url.match(/^\/internal\/grandcity\/wallet\/(\d+)$/); if (b) return wallets.has(b[1]) ? json(200, { wallet: wallets.get(b[1]) }) : json(403, { error: 'Barracks members only' });
    if (q.url !== '/internal/grandcity/wallet/transaction') return json(404, {}); const m = JSON.parse(await read(q)), had = seen.get(m.requestId);
    if (had) return had.delta === m.delta && had.discordId === m.discordId ? json(200, { wallet: had.after, duplicate: true }) : json(409, { error: 'used' });
    if (!wallets.has(m.discordId)) return json(403, { error: 'Barracks members only' }); const after = wallets.get(m.discordId) + m.delta; if (after < 0) return json(409, { error: 'Insufficient Bcash', wallet: wallets.get(m.discordId) });
    wallets.set(m.discordId, after); seen.set(m.requestId, { ...m, after }); bot.moves.push([m.discordId, m.delta, m.reason]); if (bot.deaf > 0) { bot.deaf--; return q.socket.destroy(); } json(200, { wallet: after });
  })) };
  return bot;
}
