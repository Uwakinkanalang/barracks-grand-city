// Log in with Discord. The game learns only which account it is and the name shown there.
import crypto from 'node:crypto';
import { text } from './clean.mjs';

const DAYS = 30, sha = (t) => crypto.createHash('sha256').update(t).digest('base64url'), secret = () => crypto.randomBytes(32).toString('base64url');
export const cookie = (req, name) => { for (const c of String(req.headers.cookie || '').split(';')) { const i = c.indexOf('='); if (c.slice(0, i).trim() === name) return c.slice(i + 1).trim(); } return ''; };

export class Login {
  /** Trips to Discord that have not come back yet. */
  trips = new Map();
  /** `sessions` is kept with the world and holds only fingerprints, so a copy of the file logs nobody in. */
  constructor({ id, secret: key, site = 'https://discord.com' }, sessions, origin, proxied, changed) { Object.assign(this, { id, key, site, sessions, origin, proxied, changed }); }
  /** The address players use. Discord only sends people back to addresses that were registered there. */
  home(req) { return this.origin || `${this.proxied ? 'https' : 'http'}://${req.headers.host}`; }
  back(req) { return this.home(req) + '/auth/discord/back'; }
  put(req, name, value, seconds) { return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${this.home(req).startsWith('https:') ? '; Secure' : ''}`; }
  user(req) { const c = cookie(req, 'gc'), s = c && Object.hasOwn(this.sessions, sha(c)) ? this.sessions[sha(c)] : null; return s && Date.now() - s.at < DAYS * 864e5 ? s : null; }

  start(req, res) {
    const now = Date.now(); for (const [k, t] of this.trips) if (now - t.at > 6e5 || this.trips.size > 2000) this.trips.delete(k); const state = secret(), proof = secret(); this.trips.set(state, { proof, at: now });
    const q = new URLSearchParams({ response_type: 'code', client_id: this.id, scope: 'identify', redirect_uri: this.back(req), state, prompt: 'none', code_challenge: sha(proof), code_challenge_method: 'S256' }); // whoever has agreed once is not asked again
    res.writeHead(302, { location: `${this.site}/oauth2/authorize?${q}`, 'cache-control': 'no-store', 'set-cookie': this.put(req, 'gc_state', state, 600) }).end();
  }
  async finish(req, res) {
    const q = new URL(req.url, 'http://x').searchParams, state = q.get('state') || '', trip = this.trips.get(state), over = this.put(req, 'gc_state', '', 0), no = () => res.writeHead(302, { location: '/?login=failed', 'cache-control': 'no-store', 'set-cookie': over }).end();
    if (!trip || cookie(req, 'gc_state') !== state || Date.now() - trip.at > 6e5) return no(); this.trips.delete(state); if (!q.get('code')) return no();
    try {
      const who = await this.whoIs(q.get('code'), trip.proof, req), c = secret(), all = Object.entries(this.sessions); for (const [k, s] of all) if (Date.now() - s.at > DAYS * 864e5) delete this.sessions[k]; if (all.length > 5000) for (const [k] of all.sort((a, b) => a[1].at - b[1].at).slice(0, 500)) delete this.sessions[k];
      this.sessions[sha(c)] = { ...who, at: Date.now() }; this.changed(); res.writeHead(302, { location: '/', 'cache-control': 'no-store', 'set-cookie': [over, this.put(req, 'gc', c, DAYS * 86400)] }).end();
    } catch (e) { console.error('Discord login:', e.message); no(); }
  }
  async whoIs(code, proof, req) {
    const headers = { 'user-agent': `DiscordBot (${this.home(req)}, 1.0)`, accept: 'application/json' }, ask = async (p, o) => { const r = await fetch(`${this.site}/api/${p}`, { ...o, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`${p} answered ${r.status}`); return r.json(); };
    const { access_token: key } = await ask('oauth2/token', { method: 'POST', headers, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.back(req), client_id: this.id, client_secret: this.key, code_verifier: proof }) });
    const me = await ask('v10/users/@me', { headers: { ...headers, authorization: `Bearer ${key}` } }); if (!/^\d{17,20}$/.test(me?.id)) throw new Error('nobody was named'); return { id: me.id, name: text(me.global_name || me.username, 16) || 'Player' }; // the key was for this one question and is forgotten
  }
  leave(req, res) { let same = false; try { same = new URL(req.headers.origin).host === req.headers.host; } catch { /* refused below */ } if (!same) return res.writeHead(403).end(); const c = cookie(req, 'gc'); if (c) { delete this.sessions[sha(c)]; this.changed(); } res.writeHead(200, { 'cache-control': 'no-store', 'set-cookie': this.put(req, 'gc', '', 0) }).end(); }
}
