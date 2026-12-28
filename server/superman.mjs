import fs from 'node:fs';
import { num, own } from './clean.mjs';

/** How fast, how strong and how far. The game and the city read the same file, so a page cannot make up its own numbers. */
export const SUPER = JSON.parse(fs.readFileSync(new URL('../src/game/superpowers.json', import.meta.url), 'utf8'));
const ALL = SUPER.powers.map((p) => p.id), LEVELS = SUPER.levels.length;
/** Other words for the powers, as somebody would type them. */
const WORDS = { fly: 'fly', flight: 'fly', flying: 'fly', lift: 'lift', strength: 'lift', heat: 'heat', heatvision: 'heat', ice: 'ice', freeze: 'ice', breath: 'ice', jump: 'jump', superjump: 'jump', xray: 'xray' };
/** How far away it can still be seen, how high the eyes are, and how close to the line of the beam somebody has to stand. */
const SIGHT = 230, EYES = 1.6, WIDE = 0.75, /** The longest time one message counts for, in seconds. */ BEAT = 0.25;
/** The highest jump goes this fast, forward and up, in metres per second. */
const LEAP = { flat: 45, up: 40 };
const r2 = (v) => Math.round(v * 100) / 100, real = (v) => typeof v === 'number' && Number.isFinite(v), fault = (s) => s.toLowerCase().replace(/[^a-z]/g, '');

/**
 * The powers of a certain man of steel. Who has them, which ones, how strong they are and whom they reach is all decided here.
 * Admins have them, and so does everyone they gave them to. A page only hears how things stand.
 */
export function createSuperman({ online, D, send, note, rank, nameOf, touch, log, streets, strike, began = () => {} }) {
  const F = (D.superman = { max: SUPER.most, strength: SUPER.normal, damage: SUPER.normal, off: [], locked: false, log: [], ...D.superman });
  /** What is kept about somebody. Admins have it without being given it, so only `given` counts for everyone else. */
  const file = (id) => own(own(D.people, id) || {}, 'superman'), given = (id) => file(id)?.given === true, may = (id) => !!rank(id) || given(id), nowOf = (c) => c?.superman || 0;
  const levelOf = (id) => Math.min(F.max, file(id)?.level || SUPER.usual), godOf = (id) => may(id) && (file(id)?.god ?? !!rank(id)), can = (id) => (may(id) ? ALL.filter((p) => !F.off.includes(p) && !file(id)?.off?.includes(p)) : []);
  const change = (id, k, v) => { const P = D.people[id]; (P.superman ||= {})[k] = v; touch(); };
  const view = (id) => ({ may: may(id), on: nowOf(online.get(id)), level: levelOf(id), max: F.max, god: godOf(id), can: can(id), strength: F.strength, damage: F.damage }), seen = (c) => (c.ghost ? 0 : nowOf(c));
  /** Everything that happens is kept, with who did it. */
  const write = (by, what, who = '', n) => { F.log.push({ at: Date.now(), by: by ? nameOf(by) : 'The city', what, who: who && nameOf(who), ...(n === undefined ? {} : { n }) }); F.log.splice(0, F.log.length - SUPER.kept); log(`[superman] ${by ? nameOf(by) : 'The city'}: ${what}${who ? ' ' + nameOf(who) : ''}${n === undefined ? '' : ' ' + n}`); touch(); };
  const tell = (id) => { const c = online.get(id); if (!c) return; if (c.lifts && !(nowOf(c) && can(id).includes('lift'))) drop(c); send(id, { t: 'super', ...view(id) }); }, everyone = () => { for (const id of online.keys()) if (may(id)) tell(id); };
  const show = (c) => { const n = seen(c); if (n === (c.soars || 0)) return; c.soars = n; for (const id of online.keys()) if (id !== c.id) send(id, { t: 'super', id: c.id, on: n }); };
  const page = () => ({ t: 'supers', max: F.max, strength: F.strength, damage: F.damage, off: F.off, locked: F.locked, log: F.log.slice(-60), people: Object.keys(D.people).filter((id) => online.has(id) || given(id)).map((id) => ({ id, name: nameOf(id), here: online.has(id), admin: !!rank(id), may: may(id), on: nowOf(online.get(id)), level: levelOf(id), god: godOf(id), off: file(id)?.off || [] })) }), fresh = () => { const m = page(); for (const [id, c] of online) if (c.leafs && rank(id)) send(id, m); };
  const put = (id, n, by) => { const c = online.get(id); if (!c || nowOf(c) === n) return false; const was = nowOf(c); c.superman = n; write(by, !n ? 'off' : was ? 'level' : 'on', id, n || undefined); if (n && !was) began(id, by); tell(id); show(c); return true; };
  const why = (c, s) => { note(c.id, s, 'warn'); return false; }, whole = (s) => (/^[1-9]$/.test(s) && +s <= LEVELS ? +s : 0);
  const start = (c, id) => { if (F.locked && !rank(id)) return why(c, 'Superman is switched off for everyone right now.'); return put(id, levelOf(id), c.id); };
  // ---- what the powers do
  /** Out in the city, on their feet or in the air, with this power. */
  const ready = (c, p) => { const s = c.state; return !!nowOf(c) && !!s && !s[9] && !s[13] && !s[16] && !c.tie?.startsWith('seat:') && s[14] !== 0 && can(c.id).includes(p); };
  const near = (x, z, m, r = SIGHT) => { for (const [id, q] of online) if (q.state && !q.state[9] && Math.hypot(q.state[0] - x, q.state[2] - z) < r) send(id, m); };
  const drop = (c) => { if (!c.lifts) return; streets.free(c.lifts); c.lifts = ''; };
  /** What the cold is doing to things, and until when they are frozen. */
  const cold = new Map(), frozen = new Map();
  const chill = (id, secs, x, z, now, dt) => { if ((frozen.get(id) || 0) > now) return; const q = cold.get(id), n = (q && now - q.at < 600 ? q.n : 0) + dt; if (n < SUPER.ice.soak) return void cold.set(id, { n, at: now }); cold.delete(id); frozen.set(id, now + secs * 1000); near(x, z, { t: 'iced', id, s: secs }); };
  /** The one who stands first in the way of a beam, if anyone does. */
  const first = (c, o, d, far) => { let hit = null, best = far; for (const q of online.values()) { const s = q.state; if (q === c || !s || s[9] || s[13] || s[16] || s[14] === 0) continue; const x = s[0] - o[0], z = s[2] - o[2], flat = Math.hypot(d[0], d[2]), t = flat > 0.05 ? (x * d[0] + z * d[2]) / (flat * flat) : 0; if (flat > 0.05 ? t <= 0 || t >= best : Math.hypot(x, z) > WIDE) continue; const y = o[1] + d[1] * t; if (Math.hypot(x - d[0] * t, z - d[2] * t) < WIDE && y > s[1] - 0.4 && y < s[1] + 2.3) { best = t; hit = q; } } return hit; };
  const beam = (c, m) => {
    if (m.off === true) { if (c.beam) { c.beam = 0; const s = c.state; if (s && !c.ghost) for (const id of online.keys()) if (id !== c.id) send(id, { t: 'beam', id: c.id, off: true }); } return; }
    const p = m.k === 'ice' ? 'ice' : 'heat'; if (!ready(c, p) || ![m.x, m.y, m.z].every(real)) return; const s = c.state, now = Date.now(), dt = c.beam ? (now - c.beam) / 1000 : 0; if (c.beam && dt < 0.03) return; c.beam = now; const secs = dt > BEAT * 3 ? 0 : Math.min(BEAT, dt);
    const o = [s[0], s[1] + EYES, s[2]], v = [m.x - o[0], m.y - o[1], m.z - o[2]], l = Math.hypot(...v) || 1, d = v.map((k) => k / l), far = Math.min(l, SUPER.reach[p]), e = o.map((k, i) => k + d[i] * far);
    if (!c.ghost) { const say = { t: 'beam', id: c.id, k: p, o: o.map(r2), e: e.map(r2) }; for (const [id, q] of online) if (id !== c.id && q.state && !q.state[9] && Math.hypot(q.state[0] - o[0], q.state[2] - o[2]) < SIGHT) send(id, say); }
    if (p === 'heat') { const q = first(c, o, d, far + 0.6); if (!q) return; if (c.burns !== q.id) { c.burns = q.id; c.burnt = 0; } c.burnt += SUPER.damage[F.damage - 1].heat * secs; const n = Math.floor(c.burnt); if (n >= 1) { c.burnt -= n; strike(c, q, { w: 'heat', d: n, x: d[0], z: d[2], push: 0, lift: 0, stun: 0 }); } return; }
    if (!secs) return; const inside = (x, y, z) => { const a = [x - o[0], y - o[1], z - o[2]], r = Math.hypot(...a); return r < SUPER.reach.ice && (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / (r || 1) > SUPER.ice.cone; };
    for (const t of streets.around(o[0], o[2], SUPER.reach.ice)) if (!t.keep && inside(t.x, t.y + (t.man ? 1 : 0.4), t.z)) chill(t.id, SUPER.ice.hold, t.x, t.z, now, secs);
    for (const q of online.values()) if (q !== c && q.state?.[13] && !q.state[9] && inside(q.state[0], q.state[1] + 0.6, q.state[2]) && !strike.spares(c, q)) chill('@' + q.id, SUPER.ice.driver, q.state[0], q.state[2], now, secs); if (frozen.size > 300) for (const [k, t] of frozen) if (t < now) frozen.delete(k); if (cold.size > 300) for (const [k, q] of cold) if (now - q.at > 2000) cold.delete(k);
  };
  const lift = (c, m) => {
    if (!ready(c, 'lift') || typeof m.id !== 'string') return; const no = (s) => { note(c.id, s, 'warn'); send(c.id, { t: 'lifted', id: m.id, ok: false }); }; if (c.lifts) return no('Put down what you hold first.'); const s = c.state, t = streets.around(s[0], s[2], SUPER.reach.lift).find((k) => k.id === m.id); if (!t || t.man || t.keep || t.held || Math.abs(t.y - s[1]) > SUPER.reach.lift) return no('You cannot lift that.');
    if ((own(SUPER.weights, t.spec) || 1e9) > SUPER.strength[F.strength - 1].lift) return no('That is too heavy for the strength the admins allow.'); streets.hold(t.id, c.id); c.lifts = t.id; send(c.id, { t: 'lifted', id: t.id, ok: true });
  };
  const toss = (c, m) => { if (!c.lifts || m.id !== c.lifts || !nowOf(c)) return; const id = c.lifts, v = [m.vx, m.vy, m.vz].map((k) => (real(k) ? k : 0)), l = Math.hypot(...v), most = SUPER.strength[F.strength - 1].toss, k = l > most ? most / l : 1; streets.free(id, true); c.lifts = ''; send(c.id, { t: 'tossed', id, vx: r2(v[0] * k), vy: r2(v[1] * k), vz: r2(v[2] * k) }); };
  return {
    may, view, show, SUPER, others: (id) => Object.fromEntries([...online].filter(([q, c]) => q !== id && seen(c)).map(([q, c]) => [q, seen(c)])), on: { beam, lift, toss },
    /** Whether nothing can hurt them right now. */ steel: (c) => !!nowOf(c) && godOf(c.id), active: (c) => !!nowOf(c),
    /** How hard their fists are, or nothing for everyone else. */ fists: (c) => (ready(c, 'lift') ? { most: SUPER.damage[F.damage - 1].punch, reach: SUPER.reach.punch } : null),
    /** How fast they may be, in metres per second, or nothing if they are like everyone else. */
    pace(c) { const n = nowOf(c); if (!n) return null; const l = can(c.id), v = l.includes('fly') ? SUPER.levels[n - 1].fly * 1.3 + 14 : 0, j = l.includes('jump'); return v || j ? { flat: Math.max(v, j ? LEAP.flat : 0), up: Math.max(v, j ? LEAP.up : 0) } : null; },
    /** What comes after `/superman`. `pick` finds the player somebody means, and `above` says whether they may do that to them. */
    cmd(c, a, { pick, above }) {
      const [w = '', ...rest] = a.split(' ').filter(Boolean), what = w.toLowerCase(), who = rest.join(' '), last = (rest.at(-1) || '').toLowerCase(), admin = !!rank(c.id), told = Object.keys(D.people).filter(given), target = (name, more = told) => pick(c, name, [...new Set([...online.keys(), ...more])]);
      /** Someone who has it, by name, or whoever typed it. */ const mine = (name) => { const id = name ? target(name) : c.id; if (!id || (id !== c.id && !above(c, id))) return ''; if (!may(id)) return why(c, `Give ${nameOf(id)} Superman first.`) || ''; return id; };
      if (!what || ((what === 'on' || what === 'off') && !rest.length)) { if (what === 'off' || (!what && nowOf(c))) put(c.id, 0, c.id); else start(c, c.id); return fresh(); }
      if (!admin) return why(c, 'You can use /superman on and /superman off.');
      if (what === 'all') { if (who === 'off') { for (const id of [...online.keys()]) put(id, 0, c.id); note(c.id, 'Superman is off for everyone.', 'good'); } else if (who === 'stop') { F.locked = true; write(c.id, 'stop'); for (const id of [...online.keys()]) put(id, 0, c.id); note(c.id, 'Superman is off, and only admins can switch it on until you allow it again.', 'good'); } else if (who === 'allow') { F.locked = false; write(c.id, 'allow'); note(c.id, 'Superman can be used again.', 'good'); } else return why(c, 'Say /superman all off, /superman all stop or /superman all allow.'); return fresh(); }
      if (what === 'max' || what === 'strength' || what === 'damage') { const n = whole(who); if (!n) return why(c, 'Choose a level from 1 to 5.'); F[what] = n; write(c.id, what, '', n); if (what === 'max') for (const [id, q] of online) if (nowOf(q) > n) put(id, n, c.id); everyone(); note(c.id, `${what === 'max' ? 'The highest flying level' : what === 'strength' ? 'Strength' : 'Damage'} is ${n} now.`, 'good'); return fresh(); }
      if (what === 'list') { const on = [...online].filter(([, q]) => nowOf(q)).map(([id]) => nameOf(id)); return note(c.id, `${told.length ? `May use Superman: ${told.slice(0, 20).map(nameOf).join(', ')}` : 'Nobody but the admins may use Superman'}.${on.length ? ` Using it now: ${on.slice(0, 20).join(', ')}.` : ''}`); }
      if (what === 'status') { const id = who ? target(who) : c.id; if (!id) return; const n = nowOf(online.get(id)), off = ALL.filter((p) => !can(id).includes(p)).map((p) => SUPER.powers.find((q) => q.id === p).name); return note(c.id, !may(id) ? `${nameOf(id)} may not use Superman.` : `${nameOf(id)} may use Superman, and it is ${n ? `on: level ${n}` : 'off'}. They ${godOf(id) ? 'cannot' : 'can'} be hurt.${off.length ? ` Switched off: ${off.join(', ')}.` : ''}`); }
      if (what === 'speed') { const n = whole(last); if (!n) return why(c, 'Choose a level from 1 to 5.'); if (n > F.max) return why(c, `The highest level allowed is ${F.max}. Change that with /superman max.`); const id = mine(rest.slice(0, -1).join(' ')); if (!id) return; change(id, 'level', n); if (nowOf(online.get(id))) put(id, n, c.id); else { write(c.id, 'level', id, n); tell(id); } note(c.id, `${nameOf(id)}: level ${n}, ${SUPER.levels[n - 1].name}.`, 'good'); return fresh(); }
      if (what === 'godmode' || what === 'god') { if (last !== 'on' && last !== 'off') return why(c, 'Say on or off at the end.'); const id = mine(rest.slice(0, -1).join(' ')); if (!id) return; change(id, 'god', last === 'on'); write(c.id, 'god ' + last, id); tell(id); note(c.id, `${nameOf(id)} ${last === 'on' ? 'cannot' : 'can'} be hurt as Superman.`, 'good'); return fresh(); }
      if (what === 'power') {
        const p = own(WORDS, fault(rest.at(-2) || '')), on = last === 'on', name = rest.slice(0, -2).join(' '); if (!p) return why(c, 'Choose flight, strength, heat, ice, jump or xray, and then on or off.'); if (!on && last !== 'off') return why(c, 'Say on or off at the end.'); const flip = (l) => (on ? l.filter((q) => q !== p) : [...new Set([...l, p])]), called = SUPER.powers.find((q) => q.id === p).name;
        if (name.toLowerCase() === 'all') { F.off = flip(F.off); write(c.id, `${p} ${last}`); everyone(); note(c.id, `${called} is ${last} for everyone.`, 'good'); return fresh(); } const id = mine(name); if (!id) return; change(id, 'off', flip(file(id)?.off || [])); write(c.id, `${p} ${last}`, id); tell(id); note(c.id, `${nameOf(id)}: ${called} is ${last}.`, 'good'); return fresh();
      }
      if (what === 'fly') { const id = mine(who); if (!id) return; if (!can(id).includes('fly')) return why(c, `Flight is switched off for ${nameOf(id)}.`); if (!online.has(id)) return why(c, `${nameOf(id)} is not here.`); if (!nowOf(online.get(id)) && !start(c, id)) return; send(id, { t: 'order', do: 'soar' }); if (id !== c.id) note(c.id, `${nameOf(id)} takes off.`, 'good'); return fresh(); }
      if (!['give', 'remove', 'on', 'off'].includes(what)) return why(c, 'Say /superman on, off, give, remove, fly, speed, godmode, power, strength, damage, max, status, list or all off.');
      if (!who) return why(c, 'Which player?'); if (what === 'on' || what === 'off') { const id = mine(who); if (!id) return; if (what === 'on' ? start(c, id) : put(id, 0, c.id)) note(c.id, `${nameOf(id)}: Superman is ${what}.`, 'good'); return fresh(); }
      const id = target(who, what === 'remove' ? told : []); if (!id) return; const n = nameOf(id); if (rank(id)) return note(c.id, `${n} is an admin and always has it.`);
      if (what === 'give') { if (given(id)) return note(c.id, `${n} has it already.`); D.people[id].superman = { given: true, level: Math.min(F.max, SUPER.usual), god: false, off: [] }; write(c.id, 'give', id); tell(id); note(c.id, `${n} may use Superman now.`, 'good'); } else { if (!given(id)) return why(c, `${n} does not have it.`); put(id, 0, c.id); delete D.people[id].superman; write(c.id, 'remove', id); tell(id); note(c.id, `${n} may no longer use Superman.`, 'good'); } fresh();
    },
    /** Something else takes its place. */
    halt(id, by) { if (put(id, 0, by)) fresh(); },
    /** Somebody became an admin, or stopped being one. */
    ranked(id, by) { if (!may(id)) { put(id, 0, by); delete D.people[id].superman; } tell(id); fresh(); },
    /** An admin opened the page about it, or closed it. */
    read(c, m) { c.leafs = m.off !== true; if (c.leafs && rank(c.id)) send(c.id, page()); },
    /** Nobody carries a car through a door, into another one, or once they are down. */
    moved(c) { if (c.lifts && !ready(c, 'lift')) drop(c); },
    gone(c) { drop(c); if (nowOf(c)) { c.superman = 0; write(c.id, 'off', c.id); show(c); } fresh(); },
  };
}
