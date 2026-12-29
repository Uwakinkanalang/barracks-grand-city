import { int, num, word } from './clean.mjs';

/**
 * The cars and people in the streets. Each of them is moved by the game of one player, its host, and everyone near it is shown that same one.
 * The server remembers who hosts what, so that a car can be taken over by whoever steals or rams it, and carries on when its host leaves.
 */
const SEEN = 260, LOST = 300, FROM = 330, HUSH = 5000, HOLD = 2000, SPOT_MS = 90000, MOST = 130;
const TAG = /^[cp][a-z0-9]{3,14}$/, HEX = /^#[0-9a-f]{6}$/i, LOOK = /^[a-z]{2,8}:\d{1,10}$/, KINDS = new Set(['ped', 'cop', 'swat', 'gang', 'boss', 'thief', 'actor']);
const tag = (v) => (typeof v === 'string' && TAG.test(v) ? v : ''), r2 = (v) => Math.round(v * 100) / 100, spot = (e) => e.length > 11 && [e[1], e[2], e[3]].every((v) => typeof v === 'number' && Number.isFinite(v)), look = (v) => (typeof v === 'string' && LOOK.test(v) ? v : '');
/** How many values change all the time. What comes after them is only sent the first time. */
const BRIEF = { c: 12, p: 13 };
/** A car: tag, x, y, z, how it is turned (4), speed, wheel, flags, health | model, colour, who drives, whether it belongs to somebody's business. */
const car = (e) => [e[0], num(e[1], -6000, 6000), num(e[2], -200, 500), num(e[3], -6000, 6000), num(e[4], -1, 1), num(e[5], -1, 1), num(e[6], -1, 1), num(e[7], -1, 1, 1), num(e[8], -120, 120), num(e[9], -1, 1), int(e[10], 0, 255), int(e[11], 0, 100), ...(e.length > 15 ? [word(e[12]) || 'marlowe', HEX.test(e[13]) ? e[13] : '#888888', look(e[14]), e[15] ? 1 : 0] : [])];
/** A person: tag, x, y, z, heading, speed, what they are up to, how they stand, weapon, aiming, how high, shots fired, health | kind, looks, whether they belong to somebody's business. */
const man = (e) => [e[0], num(e[1], -6000, 6000), num(e[2], -200, 500), num(e[3], -6000, 6000), num(e[4], -7, 7), num(e[5], 0, 20), word(e[6], 10) || 'idle', word(e[7], 10) || 'move', word(e[8], 10) || 'fists', e[9] ? 1 : 0, num(e[10], -2, 2), int(e[11], 0, 255), int(e[12], 0, 9999), ...(e.length > 15 ? [KINDS.has(e[13]) ? e[13] : 'ped', look(e[14]), e[15] ? 1 : 0] : [])];

export function createStreets({ online, send, truce = HOLD, hush = HUSH }) {
  const things = new Map(), eyes = new Map(), helis = new Map(), spots = new Map(); let turn = 0;
  /** What one connection already knows, and when its game last spoke. */
  const eye = (id) => { let q = eyes.get(id); if (!q) eyes.set(id, (q = { known: new Set(), gone: [], choppers: new Set(), at: 0, fury: 150, told: 0 })); return q; };
  /** Where somebody is in the city. Someone indoors counts as standing at the door. */
  const place = (c) => { const s = c?.state; return s ? (s[9] ? { x: s[11], z: s[12], in: true } : { x: s[0], z: s[2], in: false }) : null; }, gap = (p, x, z) => Math.hypot(p.x - x, p.z - z);
  const forget = (t) => { things.delete(t.e[0]); for (const q of eyes.values()) if (q.known.delete(t.e[0])) q.gone.push(t.e[0]); };
  /** From now on `t` is moved by the game of `by`. */
  const give = (t, by) => { t.held = false; const was = t.host, id = t.e[0], m = { t: 'taken', id, by }; t.host = by; t.since = t.at = Date.now(); eye(by).known.delete(id); if (online.has(was)) { eye(was).known.add(id); send(was, m); } for (const [q, k] of eyes) if (q !== was && (q === by || k.known.has(id))) send(q, m); };
  /** Whoever is nearest and awake enough to look after it. */
  const heir = (t) => { let best = '', far = t.man ? 110 : 225; const now = Date.now(); for (const [id, c] of online) { const p = place(c), d = p && !p.in && id !== t.host && now - eye(id).at < 2600 ? gap(p, t.e[1], t.e[3]) : 1e9; if (d < far) { far = d; best = id; } } return best; };
  const living = (t) => !t.keep && (t.man ? t.e[6] !== 'dead' && t.e[6] !== 'down' : !(t.e[10] & 24)), let_ = (id) => { for (const t of [...things.values()]) if (t.host === id) { const by = living(t) ? heir(t) : ''; if (by) give(t, by); else forget(t); } if (helis.delete(id)) for (const q of eyes.values()) if (q.choppers.delete(id)) q.gone.push('@' + id); };
  return {
    /** Whether somebody's game has said something in the last moments. One that is minimised does not. */
    awake: (id) => Date.now() - (eyes.get(id)?.at || 0) < 2600,
    /** What stands or drives around here. */
    around: (x, z, r) => [...things.values()].filter((t) => Math.hypot(t.e[1] - x, t.e[3] - z) < r).map((t) => ({ id: t.e[0], x: t.e[1], y: t.e[2], z: t.e[3], man: t.man, keep: t.keep, host: t.host, held: t.held, spec: t.man ? '' : t.e[12] })),
    /** Into somebody's hands. Nobody else can take it until they let go. */
    hold(id, by) { const t = things.get(id); if (!t) return; if (t.host !== by) give(t, by); t.held = true; },
    /** Out of their hands again. While it flies, it stays theirs for a moment. */
    free(id, flies) { const t = things.get(id); if (!t) return; t.held = false; t.since = flies ? Date.now() : 0; },
    slots() { const now = Date.now(); for (const [i, s] of spots) if (s.until < now) spots.delete(i); return [...spots].map(([i, s]) => [i, Math.ceil((s.until - now) / 1000)]); },
    on: {
      w(c, m) {
        const q = eye(c.id), p = place(c), now = Date.now(); q.at = now; if (!p) return; let ask = false, mine = 0; for (const t of things.values()) if (t.host === c.id) mine++;
        for (const e of Array.isArray(m.e) ? m.e.slice(0, MOST) : []) {
          if (!Array.isArray(e) || !tag(e[0]) || !spot(e) || gap(p, e[1], e[3]) > FROM) continue; const human = e[0][0] === 'p', o = (human ? man : car)(e), t = things.get(o[0]), n = BRIEF[o[0][0]];
          if (t) { if (t.host !== c.id) continue; t.e = o.length > n ? o : [...o, ...t.e.slice(n)]; t.keep = !!t.e[15]; t.at = now; t.fresh = true; } else if (o.length <= n) ask = true; else if (mine++ < MOST) things.set(o[0], { host: c.id, e: o, man: human, keep: !!o[15], at: now, since: 0, fresh: true });
        }
        for (const id of Array.isArray(m.x) ? m.x.slice(0, 200) : []) { const t = things.get(tag(id)); if (t?.host === c.id) forget(t); }
        if (Array.isArray(m.b)) { q.fury = Math.min(150, q.fury + (now - (q.hot || 0)) * 0.12); q.hot = now; for (const b of m.b.slice(0, 8)) { const t = Array.isArray(b) && things.get(tag(b[0])); if (!t || t.host === c.id || p.in || gap(p, t.e[1], t.e[3]) > 190) continue; const n = Math.min(num(b[1], 0, 150), q.fury); if (n < 1) continue; q.fury -= n; send(t.host, { t: 'blow', id: b[0], n: r2(n), vx: num(b[2], -40, 40), vz: num(b[3], -40, 40), ...(b[4] > 0 ? { vy: num(b[4], 0, 15) } : {}) }); } }
        if (Array.isArray(m.h) && m.h.length > 6 && m.h.slice(0, 7).every((v) => typeof v === 'number' && Number.isFinite(v)) && gap(p, m.h[0], m.h[2]) < 500) helis.set(c.id, { h: m.h.slice(0, 7).map((v) => num(v, -6000, 6000)), at: now, fresh: true }); else if (m.h === 0 && helis.delete(c.id)) for (const k of eyes.values()) if (k.choppers.delete(c.id)) k.gone.push('@' + c.id);
        if (ask && now - q.told > 400) { q.told = now; send(c.id, { t: 'anew' }); }
      },
      take(c, m) { const id = tag(m.id), t = things.get(id), p = place(c), q = eye(c.id); if (!t) { if (id) q.gone.push(id); return; } if (t.host === c.id) return; if (!p || p.in || t.keep || t.held || gap(p, t.e[1], t.e[3]) > 120 || Date.now() - t.since < truce) return send(c.id, { t: 'taken', id, by: t.host }); give(t, c.id); },
      drop(c, m) { for (const k of Array.isArray(m.l) ? m.l.slice(0, 200) : []) { const t = things.get(tag(k)); if (t?.host !== c.id || t.held || !living(t)) continue; const by = heir(t); if (by) give(t, by); } },
      din(c, m) { const p = place(c), x = num(m.x, -6000, 6000), z = num(m.z, -6000, 6000), r = num(m.r, 1, 100, 40); if (!p || p.in || gap(p, x, z) > 200) return; const to = new Set(); for (const t of things.values()) if (t.host !== c.id && !to.has(t.host) && gap({ x, z }, t.e[1], t.e[3]) < r) to.add(t.host); for (const id of to) send(id, { t: 'din', x, z, r }); },
      slot(c, m) { if (!Number.isInteger(m.i) || m.i < 0 || m.i > 7999) return; const now = Date.now(), s = spots.get(m.i); if (s && s.until > now) return send(c.id, { t: 'slot', i: m.i, by: s.by, left: Math.ceil((s.until - now) / 1000) }); spots.set(m.i, { by: c.id, until: now + SPOT_MS }); for (const id of online.keys()) send(id, { t: 'slot', i: m.i, by: c.id, left: SPOT_MS / 1000 }); },
    },
    /** Tell everyone what changed near them. Every few turns it is also checked who came near or went away. */
    tick() {
      const wide = ++turn % 4 === 0, now = Date.now(); if (turn % 15 === 0) { const quiet = new Set(); for (const t of things.values()) if (now - eye(t.host).at > hush) quiet.add(t.host); for (const id of quiet) let_(id); }
      const moved = [...things.values()].filter((t) => t.fresh);
      for (const [id, c] of online) {
        const q = eyes.get(id), p = place(c); if (!q || !p) continue; const n = [], m = [], h = []; if (p.in) { for (const k of q.known) q.gone.push(k); q.known.clear(); }
        else for (const t of wide ? things.values() : moved) { if (t.host === id) continue; const k = t.e[0], d = gap(p, t.e[1], t.e[3]), had = q.known.has(k); if (had && d > LOST) { q.known.delete(k); q.gone.push(k); } else if (!had && d < SEEN) { q.known.add(k); n.push([...t.e, t.host]); } else if (had && t.fresh) m.push(t.e.slice(0, BRIEF[k[0]])); }
        for (const [k, l] of helis) { if (k === id) continue; const near = !p.in && gap(p, l.h[0], l.h[2]) < 600; if (near && (l.fresh || !q.choppers.has(k))) { q.choppers.add(k); h.push([k, ...l.h]); } else if (!near && q.choppers.delete(k)) h.push([k]); }
        const x = q.gone.splice(0), lost = x.filter((k) => k[0] === '@'), away = x.filter((k) => k[0] !== '@' && !q.known.has(k)); for (const k of lost) h.push([k.slice(1)]); if (n.length || m.length || away.length || h.length) send(id, { t: 'w', ...(n.length ? { n } : {}), ...(m.length ? { m } : {}), ...(away.length ? { x: away } : {}), ...(h.length ? { h } : {}) });
      }
      for (const t of moved) t.fresh = false; for (const l of helis.values()) l.fresh = false;
    },
    /** Someone left the city. Call it once they are no longer in `online`. */
    gone(id) { let_(id); eyes.delete(id); },
  };
}
