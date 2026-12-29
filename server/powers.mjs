import fs from 'node:fs';
import { own } from './clean.mjs';
import { gale } from './gale.mjs';
import { BOOK } from './library.mjs';

/** How far, how strong and how heavy. The game and the city read the same file, so a page cannot make up its own numbers. */
export const SUPER = JSON.parse(fs.readFileSync(new URL('../src/game/superpowers.json', import.meta.url), 'utf8'));
/** How far away it can still be seen, how high eyes and hands are, and how close to the line of a beam somebody has to stand. */
const SIGHT = 230, EYES = 1.6, HANDS = 1.3, WIDE = 0.75, /** The longest time one message counts for, in seconds. */ BEAT = 0.25, /** A fight is over this long after the last blow, in milliseconds. */ GRUDGE = 8000;
/** Somebody who gathers energy says so again and again. After this many milliseconds without a word it is over. */
export const SILENT = 700;
/** How far they may drift meanwhile, in metres, and how long a blow keeps them from it, in milliseconds. */
const DRIFT = 1.2, SORE = 400, GATHER = BOOK.powers.find((p) => p.id === 'charge');
const r2 = (v) => Math.round(v * 100) / 100, real = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * What the powers of heroes do to others. Whom they reach, how hard and for how long is all decided here, from where the city knows everyone to be.
 * `hero` answers who somebody is and what they may do: `now`, `can`, `might`, `free`, `spend`, `drain`, `tough` and `hard`.
 */
export function createPowers({ online, send, note, streets, strike, hero }) {
  const up = (q) => { const s = q.state; return !!s && !s[9] && !s[13] && !s[16] && s[14] !== 0; }, near = (x, z, m, r = SIGHT) => { for (const [id, q] of online) if (q.state && !q.state[9] && Math.hypot(q.state[0] - x, q.state[2] - z) < r) send(id, m); };
  /** Someone who can use this power right now. */ const ready = (c, p) => hero.free(c) && hero.can(c.id).includes(p), level = (c) => Math.min(5, Math.max(1, Math.round(hero.might(c) * 1.7))), scale = (c) => hero.hard(c);
  /** How hard a power hits in these hands. */ const force = (c, p) => p.dmg * (0.7 + 0.3 * hero.might(c)) * scale(c);
  const blow = (c, q, w, d, x, z, push = 0, lift = 0, stun = 0) => strike(c, q, { w, d, x, z, push, lift, stun, sure: true });
  /** Do something a little later, unless the hero is gone by then. */
  const later = (c, secs, fn) => { const n = hero.now(c); setTimeout(() => { if (online.get(c.id) === c && hero.now(c)?.id === n?.id && c.state) try { fn(); } catch (e) { console.error('A power failed:', e); } }, secs * 1000).unref?.(); };
  /** Everybody standing along a line, nearest first, and how far along it they are. */
  const along = (c, o, d, far, wide) => { const l = [], flat = Math.hypot(d[0], d[2]); for (const q of online.values()) { if (q === c || !up(q)) continue; const s = q.state, x = s[0] - o[0], z = s[2] - o[2], t = flat > 0.05 ? (x * d[0] + z * d[2]) / (flat * flat) : 0; if (flat > 0.05 ? t <= 0 || t >= far : Math.hypot(x, z) > wide) continue; const y = o[1] + d[1] * t; if (Math.hypot(x - d[0] * t, z - d[2] * t) < wide && y > s[1] - 0.4 - (wide - WIDE) && y < s[1] + 2.3 + (wide - WIDE)) l.push({ q, t }); } return l.sort((a, b) => a.t - b.t); };
  const from = (c, high = HANDS) => [c.state[0], c.state[1] + high, c.state[2]], aim = (o, to) => { const v = [to.x - o[0], to.y - o[1], to.z - o[2]], l = Math.hypot(...v) || 1; return { d: v.map((k) => k / l), l }; };
  /** Something bursts. Further out it hurts less. */
  const burst = (c, p, to, w) => { for (const q of online.values()) { if (q === c || !up(q)) continue; const s = q.state, x = s[0] - to.x, z = s[2] - to.z, l = Math.hypot(x, Math.max(0, Math.abs(s[1] + 0.9 - to.y) - 1), z); if (l < p.wide) { const k = 1 - 0.65 * (l / p.wide); blow(c, q, w, force(c, p) * k, x || 0.01, z, 8 * k, 5 * k, 1); } } };

  // ---- beams, cold and strong arms
  const cold = new Map(), frozen = new Map();
  const chill = (id, secs, x, z, now, dt) => { if ((frozen.get(id) || 0) > now) return; const q = cold.get(id), n = (q && now - q.at < 600 ? q.n : 0) + dt; if (n < SUPER.ice.soak) return void cold.set(id, { n, at: now }); cold.delete(id); frozen.set(id, now + secs * 1000); near(x, z, { t: 'iced', id, s: secs }); };
  const still = (c) => { if (!c.beam) return; c.beam = 0; const s = c.state; if (s && !c.ghost) for (const id of online.keys()) if (id !== c.id) send(id, { t: 'beam', id: c.id, off: true }); };
  const beam = (c, m) => {
    if (m.off === true) return still(c); const p = m.k === 'ice' ? 'ice' : 'heat'; if (!ready(c, p) || ![m.x, m.y, m.z].every(real)) return; const now = Date.now(), dt = c.beam ? (now - c.beam) / 1000 : 0; if (c.beam && dt < 0.03) return; const secs = dt > BEAT * 3 ? 0 : Math.min(BEAT, dt); if (!hero.drain(c, p, secs)) return still(c); c.beam = now;
    const o = from(c, EYES), { d, l } = aim(o, m), far = Math.min(l, SUPER.reach[p]), e = o.map((k, i) => k + d[i] * far);
    if (!c.ghost) { const say = { t: 'beam', id: c.id, k: p, o: o.map(r2), e: e.map(r2) }; for (const [id, q] of online) if (id !== c.id && q.state && !q.state[9] && Math.hypot(q.state[0] - o[0], q.state[2] - o[2]) < SIGHT) send(id, say); }
    if (p === 'heat') { const q = along(c, o, d, far + 0.6, WIDE)[0]?.q; if (!q) return; if (c.burns !== q.id) { c.burns = q.id; c.burnt = 0; } c.burnt += SUPER.damage[level(c) - 1].heat * scale(c) * secs; const n = Math.floor(c.burnt); if (n >= 1) { c.burnt -= n; blow(c, q, 'heat', n, d[0], d[2]); } return; }
    if (!secs) return; const inside = (x, y, z) => { const a = [x - o[0], y - o[1], z - o[2]], r = Math.hypot(...a); return r < SUPER.reach.ice && (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / (r || 1) > SUPER.ice.cone; };
    for (const t of streets.around(o[0], o[2], SUPER.reach.ice)) if (!t.keep && inside(t.x, t.y + (t.man ? 1 : 0.4), t.z)) chill(t.id, SUPER.ice.hold, t.x, t.z, now, secs);
    for (const q of online.values()) if (q !== c && q.state?.[13] && !q.state[9] && inside(q.state[0], q.state[1] + 0.6, q.state[2]) && !strike.spares(c, q)) chill('@' + q.id, SUPER.ice.driver, q.state[0], q.state[2], now, secs); if (frozen.size > 300) for (const [k, t] of frozen) if (t < now) frozen.delete(k); if (cold.size > 300) for (const [k, q] of cold) if (now - q.at > 2000) cold.delete(k);
  };
  // ---- gathering energy
  const others = (c, m) => { const s = c.state; if (s && !c.ghost) for (const [id, q] of online) if (id !== c.id && q.state && !q.state[9] && Math.hypot(q.state[0] - s[0], q.state[2] - s[2]) < SIGHT) send(id, m); };
  /** It is over: what came in until now is theirs. */
  const calm = (c) => { if (!c.gather) return; hero.energy(c); c.gather = null; others(c, { t: 'charge', id: c.id, off: true }); };
  const charge = (c, m) => {
    if (m.on !== true || !ready(c, 'charge')) return calm(c); const now = Date.now(), s = c.state, hit = c.by?.at || 0; if (c.gather && now - c.gather.at > SILENT) calm(c); if (now - hit < SORE || (c.gather && hit >= c.gather.from)) { calm(c); return send(c.id, { t: 'used', p: 'charge', ok: false, why: 'hit', e: r2(hero.energy(c).n) }); }
    if (c.gather && now - c.gather.at < 60) return; hero.energy(c, now); if (c.gather) c.gather.at = now; else c.gather = { from: now, at: now, x: s[0], y: s[1], z: s[2], more: GATHER.more }; others(c, { t: 'charge', id: c.id });
  };
  const drop = (c) => { if (!c.lifts) return; streets.free(c.lifts); c.lifts = ''; };
  const lift = (c, m) => {
    if (!ready(c, 'lift') || typeof m.id !== 'string') return; const no = (s) => { note(c.id, s, 'warn'); send(c.id, { t: 'lifted', id: m.id, ok: false }); }; if (c.lifts) return no('Put down what you hold first.'); const s = c.state, t = streets.around(s[0], s[2], SUPER.reach.lift).find((k) => k.id === m.id); if (!t || t.man || (t.keep && t.host !== c.id) || t.held || Math.abs(t.y - s[1]) > SUPER.reach.lift) return no('You cannot lift that.');
    if ((own(SUPER.weights, t.spec) || 1e9) > SUPER.strength[level(c) - 1].lift) return no('That is too heavy for you in this form.'); streets.hold(t.id, c.id); c.lifts = t.id; send(c.id, { t: 'lifted', id: t.id, ok: true });
  };
  const toss = (c, m) => { if (!c.lifts || m.id !== c.lifts || !ready(c, 'lift')) return; const id = c.lifts, v = [m.vx, m.vy, m.vz].map((k) => (real(k) ? k : 0)), l = Math.hypot(...v), most = SUPER.strength[level(c) - 1].toss, k = l > most ? most / l : 1; streets.free(id, true); c.lifts = ''; send(c.id, { t: 'tossed', id, vx: r2(v[0] * k), vy: r2(v[1] * k), vz: r2(v[2] * k) }); };

  // ---- everything that is done once and then has to rest
  const foe = (c, q) => { const now = Date.now(); return (c.by?.id === q.id && now - c.by.at < GRUDGE) || (q.by?.id === c.id && now - q.by.at < GRUDGE && q.by.w !== 'twins'); };
  const ACTS = {
    bolt(c, p, to) { const o = from(c), { d, l } = aim(o, to), hit = along(c, o, d, l + 0.6, 0.8)[0]; if (hit) later(c, hit.t / p.goes, () => { if (up(hit.q)) blow(c, hit.q, 'bolt', force(c, p), d[0], d[2], 1.5, 0, 0.15); }); },
    ray(c, p, to) { later(c, p.after, () => { const o = from(c), { d, l } = aim(o, to); for (const { q } of along(c, o, d, l + 1, 1.7)) blow(c, q, 'ray', force(c, p), d[0], d[2], 9, 4, 1.2); }); },
    orb(c, p, to) { later(c, p.after, () => later(c, aim(from(c), to).l / p.goes, () => burst(c, p, to, 'orb'))); },
    disc(c, p, to) { later(c, p.after, () => later(c, aim(from(c), to).l / p.goes, () => burst(c, p, to, 'disc'))); },
    rocket(c, p, to, who) { const q = online.get(who), o = from(c); later(c, aim(o, to).l / p.goes, () => { /* it turned after them on the way, but only so far */ const s = q && q !== c && up(q) && Math.hypot(q.state[0] - to.x, q.state[2] - to.z) < 24 ? q.state : null; burst(c, p, s ? { x: s[0], y: s[1] + 0.9, z: s[2] } : to, 'rocket'); }); },
    palms(c, p, to) { const n = 6; for (let i = 0; i < n; i++) later(c, 0.12 + i * 0.16, () => { const s = c.state, { d } = aim(from(c), to), f = Math.hypot(d[0], d[2]) || 1; for (const q of online.values()) { if (q === c || !up(q)) continue; const x = q.state[0] - s[0], z = q.state[2] - s[2], l = Math.hypot(x, z); if (l > p.reach || Math.abs(q.state[1] - s[1]) > 2.5 || (l > 0.4 && (x * d[0] + z * d[2]) / (l * f) < 0.5)) continue; blow(c, q, 'palms', force(c, p) / n, x || 0.01, z, i === n - 1 ? 8 : 0.4, i === n - 1 ? 3.5 : 0, 0.3); } }); },
    /** One beat of the wings: whoever stands in front is thrown back, less the further away they are. */
    gust(c, p, to) { later(c, p.after, () => { const s = c.state, { d } = aim(from(c), to), now = Date.now(); for (const q of online.values()) { if (q === c || !q.state || q.state[9]) continue; const x = q.state[0] - s[0], z = q.state[2] - s[2], k = gale(d, p.reach, x, q.state[1] - s[1], z), l = Math.hypot(x, z) || 1; if (!k) continue;
      /* whoever drives is thrown together with the car, by their own game */ if (q.state[13]) { if (!strike.spares(c, q)) send(q.id, { t: 'blow', id: '@' + q.id, n: Math.round(force(c, p) * k * 0.3), vx: (x / l) * p.push * k * 0.75, vz: (z / l) * p.push * k * 0.75, vy: p.lift * k * 0.75 }); continue; }
      if (!up(q)) continue; if (!strike.spares(c, q)) q.flung = now; blow(c, q, 'gust', force(c, p) * k, x || 0.01, z, p.push * k, p.lift * k, 0.8 * k); } }); },
    dome(c, p) { c.domed = Date.now() + p.lasts * 1000; for (const q of online.values()) if (q !== c && up(q) && Math.hypot(q.state[0] - c.state[0], q.state[2] - c.state[2]) < 3.2 && foe(c, q)) blow(c, q, 'dome', 4, q.state[0] - c.state[0] || 0.01, q.state[2] - c.state[2], 9, 3, 0.4); },
    twins(c, p) { const end = (c.twins = Date.now() + p.lasts * 1000), again = () => later(c, 0.9, () => { if (c.twins !== end || Date.now() > end) return; if (up(c)) { const s = c.state, q = [...online.values()].filter((k) => k !== c && up(k) && foe(c, k) && Math.hypot(k.state[0] - s[0], k.state[2] - s[2]) < 9).sort((a, b) => Math.hypot(a.state[0] - s[0], a.state[2] - s[2]) - Math.hypot(b.state[0] - s[0], b.state[2] - s[2]))[0]; if (q) blow(c, q, 'twins', 3 * p.count * scale(c), q.state[0] - s[0] || 0.01, q.state[2] - s[2], 1, 0, 0.2); } again(); }); again(); },
    snare(c, p, to) { later(c, aim(from(c), to).l / p.goes, () => { const at = (x, y, z) => Math.hypot(x - to.x, (y - to.y) * 0.5, z - to.z), l = [...online.values()].filter((q) => q !== c && up(q) && !strike.spares(c, q)).map((q) => ({ id: '@' + q.id, l: at(q.state[0], q.state[1] + 1, q.state[2]) })).concat(streets.around(to.x, to.z, 3).filter((t) => t.man && !t.keep).map((t) => ({ id: t.id, l: at(t.x, t.y + 1, t.z) }))).filter((t) => t.l < 1.8).sort((a, b) => a.l - b.l)[0]; if (l) near(to.x, to.z, { t: 'iced', id: l.id, s: p.lasts, k: 'net' }); }); },
    dash(c, p, to) { const o = from(c, 1), { d, l } = aim(o, { ...to, y: o[1] }); for (const { q } of along(c, o, d, l + 1, 1.5)) blow(c, q, 'dash', force(c, p), d[0], d[2], 5, 3.2, 0.6); },
    /** They shoot past, and whoever is there when they do is hit, once. */
    rush(c, p, to) { const o = from(c, 1), { d, l } = aim(o, to), hit = new Set(), long = p.goes * 0.06; for (let i = 0; i * long < l; i++) later(c, p.after + i * 0.06, () => { for (const { q, t } of along(c, o, d, Math.min(l + 1, (i + 1) * long + 0.5), 1.5)) { if (hit.has(q.id) || t < i * long - 0.5) continue; hit.add(q.id); blow(c, q, 'rush', force(c, p), d[0], d[2] || 0.01, 9, 4.5, 0.9); } }); },
  };
  return {
    SUPER, on: { beam, charge, lift, toss, power(c, m) { const u = hero.spend(c, m); if (u) calm(c); if (u && own(ACTS, u.p.id)) ACTS[u.p.id](c, u.p, u.to, typeof m.to === 'string' ? m.to : ''); } },
    /** Whether nothing can hurt them right now. */ steel: (c) => !!hero.now(c) && (hero.tough(c.id) || (c.domed || 0) > Date.now()),
    /** Somebody is about to be hit. Gives back whether they slipped away. */
    dodge(q, a) { return hero.free(q) && hero.can(q.id).includes('sense') && !!hero.spend(q, { p: 'sense', x: a.state[0], y: a.state[1], z: a.state[2] }, true); },
    /** How hard their fists are, or nothing for everyone else. */ fists: (c) => (ready(c, 'lift') || ready(c, 'brawn') ? { most: Math.round(SUPER.damage[level(c) - 1].punch * scale(c)), reach: SUPER.reach.punch } : null),
    /** Nobody carries a car through a door, into another one, or once they are down. */
    moved(c) { const G = c.gather, s = c.state; if (G && (!ready(c, 'charge') || Math.hypot(s[0] - G.x, s[1] - G.y, s[2] - G.z) > DRIFT)) calm(c); if (c.lifts && !ready(c, 'lift')) drop(c); if (c.beam && !hero.free(c)) still(c); if (c.domed && !hero.can(c.id).includes('dome')) c.domed = 0; if (c.twins && !hero.can(c.id).includes('twins')) c.twins = 0; },
    /** They are themselves again, or somebody else. */
    ended(c) { drop(c); still(c); calm(c); c.domed = c.twins = 0; },
  };
}
