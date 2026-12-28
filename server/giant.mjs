import { LIFE, int, num, word } from './clean.mjs';

/**
 * The Kapre, a giant that an admin can call into the city. Everyone sees the same one: the game of one player moves it, and the others are told where it is.
 * How strong it still is, and who gets something when it falls, is only decided here.
 */
const G = LIFE.giant, QUIET = 2500, SULK = 10000, FAR = 260, /** The most harm one player does in a second, and saves up for a big hit. */ FURY = 800;

export function createGiant({ online, send, all, awake = () => true, real = false }) {
  let b = null, count = 0, rich = -1e15; const tried = new Map(), told = (extra = {}) => ({ t: 'giant', id: b.id, hp: Math.ceil(b.hp), max: b.max, host: b.host, cash: b.cash, s: b.s, ...extra });
  /** Where a player is out in the city, or nothing if they are indoors. */
  const place = (id) => { const s = online.get(id)?.state; return s && !s[9] ? { x: s[0], z: s[2] } : null; }, gap = (id) => { const p = place(id); return p ? Math.hypot(p.x - b.s[0], p.z - b.s[1]) : 1e9; };
  const sulks = (id) => Date.now() - (tried.get(id) ?? -1e15) < SULK && !awake(id), pick = (but) => [...online.keys()].filter((id) => id !== but && place(id)).sort((p, q) => sulks(p) - sulks(q) || gap(p) - gap(q))[0];
  const give = (id) => { b.host = id; b.at = Date.now(); if (b.seen) all(told()); else send(id, told({ fresh: true })); };
  const end = (gone) => { const share = new Map(); if (gone === 'fell') for (const [id, n] of b.by) if (n >= b.max * 0.01) share.set(id, b.cash ? G.pay : 0); if (share.size && b.cash) rich = Date.now(); const id = b.id; b = null; tried.clear(); for (const q of online.keys()) send(q, { t: 'giant', id, gone, pay: share.get(q) || 0 }); };
  return {
    get here() { return !!b; },
    /** It comes to where this player is. Returns whether it has money on it. */
    come(c) {
      const s = c.state, max = Math.min(G.most, G.hp + G.more * Math.max(0, online.size - 1)), now = Date.now(); b = { id: ++count, max, hp: max, host: c.id, s: [s[11], s[12], num(s[3], -7, 7), 0, 'walk', 0], at: now, born: now, seen: false, fresh: false, hurt: false, cash: !real || now - rich > G.rest * 1000, by: new Map(), fury: new Map() }; give(c.id); return b.cash;
    },
    leave: () => { if (b) end('left'); },
    /** Someone came into the city. */
    meet: (id) => { if (b?.seen) send(id, told()); },
    on(c, m) {
      if (!b) return; const now = Date.now();
      if (Array.isArray(m.s) && c.id === b.host) { const s = m.s; if (![s[0], s[1], s[2]].every((v) => typeof v === 'number' && Number.isFinite(v))) return; if (b.seen && Math.hypot(s[0] - b.s[0], s[1] - b.s[1]) > 60) return; b.s = [num(s[0], -6000, 6000), num(s[1], -6000, 6000), num(s[2], -7, 7), num(s[3], 0, 20), word(s[4], 8) || 'walk', int(s[5], 0, 65535), ...(s[6] > 0 ? [num(s[6], 0, 90)] : [])]; b.at = now; if (!b.seen) { b.seen = true; for (const q of online.keys()) if (q !== c.id) send(q, told({ fresh: true })); } else b.fresh = true; }
      if (m.hit !== undefined && b.seen) { if (gap(c.id) > FAR) return; const f = b.fury.get(c.id) || { n: FURY, at: now }; f.n = Math.min(FURY, f.n + ((now - f.at) / 1000) * FURY); f.at = now; b.fury.set(c.id, f); const n = Math.min(num(m.hit, 0, FURY), f.n); if (n < 0.5) return; f.n -= n; b.hp -= n; b.by.set(c.id, (b.by.get(c.id) || 0) + n); b.hurt = true; if (b.hp <= 0) end('fell'); }
    },
    tick() {
      if (!b) return; const now = Date.now(); if (now - b.born > G.stay * 1000) return end('left');
      const lost = !online.has(b.host) || now - b.at > QUIET; if (lost) { tried.set(b.host, now); const id = pick(b.host) || (online.has(b.host) ? b.host : ''); if (id) give(id); } else if (!place(b.host)) { const id = pick(b.host); if (id && !sulks(id)) give(id); }
      if (b.fresh) { b.fresh = false; for (const q of online.keys()) if (q !== b.host) send(q, { t: 'giant', s: b.s }); } if (b.hurt) { b.hurt = false; all({ t: 'giant', hp: Math.ceil(b.hp) }); }
    },
  };
}
