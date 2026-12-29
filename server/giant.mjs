import { randomInt } from 'node:crypto';
import { LIFE, int, num, word } from './clean.mjs';

/**
 * The Kapre, a giant that an admin can call into the city. Everyone sees the same one: the game of one player moves it, and the others are told where it is.
 * How strong it still is, how much money it carries and who gets which part of it is only decided here.
 */
const G = LIFE.giant, QUIET = 2500, SULK = 10000, FAR = 260, /** The most harm one player does in a second, and saves up for a big hit. */ FURY = 800, /** How far from the money somebody can stand and still pick it up. Every game moves it off the houses first. */ GRAB = 14, r1 = (v) => Math.round(v * 10) / 10;

/** `pay` puts money into somebody's account, also when they are not playing. */
export function createGiant({ online, send, all, awake = () => true, real = false, pay = () => {}, /** When a giant last paid out, shared with Bulkan. */ till = { rich: -1e15 } }) {
  /** Money lying in the street, by its number. With `to` it is somebody's share, and only they are told about it. */ const piles = new Map(); let last = 0;
  let b = null, count = 0; const tried = new Map(), told = (extra = {}) => ({ t: 'giant', id: b.id, hp: Math.ceil(b.hp), max: b.max, host: b.host, cash: b.cash, ...(b.cash ? { purse: b.purse } : {}), s: b.s, ...extra });
  /** Where a player is out in the city, or nothing if they are indoors. */
  const place = (id) => { const s = online.get(id)?.state; return s && !s[9] ? { x: s[0], z: s[2] } : null; }, gap = (id) => { const p = place(id); return p ? Math.hypot(p.x - b.s[0], p.z - b.s[1]) : 1e9; };
  const sulks = (id) => Date.now() - (tried.get(id) ?? -1e15) < SULK && !awake(id), pick = (but) => [...online.keys()].filter((id) => id !== but && place(id)).sort((p, q) => sulks(p) - sulks(q) || gap(p) - gap(q))[0];
  const give = (id) => { b.host = id; b.at = Date.now(); if (b.seen) all(told()); else send(id, told({ fresh: true })); };
  const shown = (p) => [p.id, p.n, p.x, p.z, p.to ? 1 : 0];
  /** Money falls down next to it. */
  const drop = (n, r, to = '') => { const a = randomInt(6283) / 1000, k = r * (0.85 + randomInt(400) / 1000), p = { id: ++last, n, x: r1(b.s[0] + Math.sin(a) * k), z: r1(b.s[1] + Math.cos(a) * k), at: Date.now(), to }; piles.set(p.id, p); return p; };
  /** The street gets a part of what it carries, a little each time it has lost another piece of its strength. The rest is for those who beat it. */
  const spill = () => { const each = Math.floor((b.purse * G.street) / G.piles), l = []; while (b.cash && b.spilt < Math.min(G.piles, Math.floor((1 - b.hp / b.max) * G.piles + 1e-9)) && b.hp > 0) { b.spilt++; b.left -= each; till.rich = Date.now(); l.push(shown(drop(each, 3.6))); } if (l.length) all({ t: 'giant', piles: l }); };
  /** What each of those who beat it gets, by how much they did. Whoever did next to nothing gets nothing. */
  const shares = (by) => { const l = [...by].filter(([, n]) => n >= b.max * 0.01).sort((p, q) => q[1] - p[1]), sum = l.reduce((s, [, n]) => s + n, 0), out = new Map(l.map(([id, n]) => [id, Math.floor((b.left * n) / sum)])); if (l.length) out.set(l[0][0], out.get(l[0][0]) + b.left - [...out.values()].reduce((s, n) => s + n, 0)); return out; };
  const end = (gone) => {
    const share = gone === 'fell' && b.cash ? shares(b.by.size ? b.by : []) : new Map(), id = b.id, own = new Map(); if (share.size) till.rich = Date.now();
    for (const [q, n] of share) if (!online.has(q)) pay(q, n); else { const k = Math.min(6, n), each = Math.floor(n / k), l = []; for (let i = 0; i < k; i++) l.push(shown(drop(i ? each : n - each * (k - 1), 4.6, q))); own.set(q, l); }
    b = null; tried.clear(); for (const q of online.keys()) { send(q, { t: 'giant', id, gone, pay: share.get(q) || 0 }); if (own.has(q)) send(q, { t: 'giant', piles: own.get(q) }); }
  };
  /** Somebody picks money up. */
  const take = (c, k) => { const p = piles.get(k), s = c.state, at = place(c.id); if (!p || (p.to && p.to !== c.id)) return; if (!at || s[14] === 0 || Math.hypot(at.x - p.x, at.z - p.z) > GRAB) return send(c.id, { t: 'giant', piles: [shown(p)] }); piles.delete(k); pay(c.id, p.n); if (!p.to) all({ t: 'giant', took: [k] }); };
  /** Nobody came for it. A share still reaches its owner, the rest is swept up. */
  const sweep = (now) => { const l = []; for (const p of piles.values()) if (now - p.at > G.lie * 1000) { piles.delete(p.id); if (p.to) { pay(p.to, p.n); send(p.to, { t: 'giant', took: [p.id] }); } else l.push(p.id); } if (l.length) all({ t: 'giant', took: l }); };
  return {
    get here() { return !!b; },
    /** It comes to where this player is. Returns whether it has money on it. */
    come(c) {
      const s = c.state, max = Math.min(G.most, G.hp + G.more * Math.max(0, online.size - 1)), now = Date.now(); b = { id: ++count, max, hp: max, host: c.id, s: [s[11], s[12], num(s[3], -7, 7), 0, 'walk', 0], at: now, born: now, seen: false, fresh: false, hurt: false, cash: !real || now - till.rich > G.rest * 1000, by: new Map(), fury: new Map(), purse: 0, left: 0, spilt: 0, healed: now, said: now }; b.purse = b.left = b.cash ? randomInt(G.purse[0] / 1000, G.purse[1] / 1000 + 1) * 1000 : 0; give(c.id); return b.cash;
    },
    leave: () => { if (b) end('left'); },
    /** Someone came into the city. */
    meet: (id) => { if (b?.seen) send(id, told()); const l = [...piles.values()].filter((p) => !p.to || p.to === id).map(shown); if (l.length) send(id, { t: 'giant', piles: l }); },
    on(c, m) {
      if (m.take !== undefined) return take(c, m.take); if (!b) return; const now = Date.now();
      if (Array.isArray(m.s) && c.id === b.host) { const s = m.s; if (![s[0], s[1], s[2]].every((v) => typeof v === 'number' && Number.isFinite(v))) return; if (b.seen && Math.hypot(s[0] - b.s[0], s[1] - b.s[1]) > 60) return; b.s = [num(s[0], -6000, 6000), num(s[1], -6000, 6000), num(s[2], -7, 7), num(s[3], 0, 20), word(s[4], 8) || 'walk', int(s[5], 0, 65535), ...(s[6] > 0 ? [num(s[6], 0, 90)] : [])]; b.at = now; if (!b.seen) { b.seen = true; for (const q of online.keys()) if (q !== c.id) send(q, told({ fresh: true })); } else b.fresh = true; }
      if (m.hit !== undefined && b.seen) { if (gap(c.id) > FAR) return; const f = b.fury.get(c.id) || { n: FURY, at: now }; f.n = Math.min(FURY, f.n + ((now - f.at) / 1000) * FURY); f.at = now; b.fury.set(c.id, f); const n = Math.min(num(m.hit, 0, FURY), f.n); if (n < 0.5) return; f.n -= n; b.hp -= n; b.by.set(c.id, (b.by.get(c.id) || 0) + n); b.hurt = true; if (b.hp <= 0) end('fell'); else spill(); }
    },
    tick() {
      const now = Date.now(); if (piles.size) sweep(now); if (!b) return; if (now - b.born > G.stay * 1000) return end('left');
      const lost = !online.has(b.host) || now - b.at > QUIET; if (lost) { tried.set(b.host, now); const id = pick(b.host) || (online.has(b.host) ? b.host : ''); if (id) give(id); } else if (!place(b.host)) { const id = pick(b.host); if (id && !sulks(id)) give(id); }
      /* its wounds close, slowly */ if (b.hp < b.max) { b.hp = Math.min(b.max, b.hp + (b.max * G.heal * (now - b.healed)) / 1000); if (now - b.said > 1000 || b.hp === b.max) b.hurt = true; } b.healed = now;
      if (b.fresh) { b.fresh = false; for (const q of online.keys()) if (q !== b.host) send(q, { t: 'giant', s: b.s }); } if (b.hurt) { b.hurt = false; b.said = now; all({ t: 'giant', hp: Math.ceil(b.hp) }); }
    },
  };
}
