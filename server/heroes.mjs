import fs from 'node:fs';
import { num, own } from './clean.mjs';
import { createPowers } from './powers.mjs';

/** Every hero, form and power. A new one is a new entry in this file: nothing here knows any of them by name. */
export const BOOK = JSON.parse(fs.readFileSync(new URL('../src/game/heroes.json', import.meta.url), 'utf8'));
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Turning somebody into a hero and back. Who may become whom, and what they can do then, is only decided here; a page just hears how things stand.
 * Nothing about the player themselves changes, so their name, money, things and own looks are all there when it ends.
 */
export function createHeroes({ online, D, send, note, rank, nameOf, touch, log, streets, strike, began = () => {} }) {
  const F = (D.heroes = { off: [], shut: {}, locked: false, log: [], ...D.heroes, tune: { ...BOOK.tune, ...D.heroes?.tune } }), heroOf = (id) => BOOK.heroes.find((h) => h.id === id), formOf = (h, id) => h.forms.find((f) => f.id === id) || h.forms[0], powerOf = (s) => BOOK.powers.find((p) => p.id === plain(s) || plain(p.name) === plain(s));
  const file = (id) => own(own(D.people, id) || {}, 'heroes'), given = (id) => (file(id)?.may || []).filter(heroOf), may = (id) => (rank(id) ? BOOK.heroes.map((h) => h.id) : given(id)), nowOf = (c) => c?.hero || null, keep = (id) => (D.people[id].heroes ||= { may: [], off: [] });
  const can = (id) => { const n = nowOf(online.get(id)); if (!n) return []; const h = heroOf(n.id), no = [...F.off, ...(own(F.shut, n.id) || []), ...(file(id)?.off || [])]; return [...h.powers, ...(formOf(h, n.form).adds || [])].filter((p) => !no.includes(p)); };
  const view = (id) => { const n = nowOf(online.get(id)); return { may: may(id), on: n?.id || '', form: n?.form || '', can: can(id), tough: file(id)?.tough === true, tune: F.tune }; }, seen = (c) => (c.ghost ? null : nowOf(c)), word = (n) => (n ? `${n.id} ${n.form}` : '');
  const write = (by, what, who = '') => { F.log.push({ at: Date.now(), by: by ? nameOf(by) : 'The city', what, who: who && nameOf(who) }); F.log.splice(0, F.log.length - BOOK.most.kept); log(`[hero] ${by ? nameOf(by) : 'The city'}: ${what}${who ? ' ' + nameOf(who) : ''}`); touch(); };
  const tell = (id) => { if (!online.has(id)) return; P.moved(online.get(id)); send(id, { t: 'hero', ...view(id) }); }, everyone = () => { for (const [id, c] of online) if (nowOf(c)) tell(id); };
  const show = (c) => { const n = seen(c), w = word(n); if (w === (c.heroShown || '')) return; c.heroShown = w; for (const id of online.keys()) if (id !== c.id) send(id, { t: 'hero', id: c.id, on: n?.id || '', form: n?.form || '' }); };
  const page = () => ({ t: 'heroes', off: F.off, shut: F.shut, locked: F.locked, tune: F.tune, log: F.log.slice(-60), people: Object.keys(D.people).filter((id) => online.has(id) || given(id).length).map((id) => ({ id, name: nameOf(id), here: online.has(id), admin: !!rank(id), may: given(id), on: nowOf(online.get(id))?.id || '', form: nowOf(online.get(id))?.form || '', off: file(id)?.off || [], tough: file(id)?.tough === true })) }), fresh = () => { const m = page(); for (const [id, c] of online) if (c.heroPage && rank(id)) send(id, m); };
  const put = (id, n, by) => { const c = online.get(id); if (!c || word(nowOf(c)) === word(n)) return false; const was = nowOf(c); c.hero = n; if (n?.id !== was?.id) P.ended(c); write(by, n ? word(n) : 'off', id); if (n && !was) began(id, by); tell(id); show(c); return true; };
  const why = (c, s) => { note(c.id, s, 'warn'); return false; };
  /** A hero at the end of what was typed, with a form if one is named, and the words before it. */
  const tail = (words) => { for (let i = 0; i < words.length; i++) { const s = plain(words.slice(i).join('')); for (const h of BOOK.heroes) { if (!s.startsWith(h.id)) continue; const r = s.slice(h.id.length), f = r ? h.forms.find((k) => k.id === r || plain(k.name) === r) : h.forms[0]; if (f) return { n: { id: h.id, form: f.id }, h, f, rest: words.slice(0, i).join(' ') }; } } return null; };
  // ---- using a power
  const real = (v) => typeof v === 'number' && Number.isFinite(v), r2 = (v) => Math.round(v * 100) / 100, /** How far away it can still be seen, and how high the hands are. */ SIGHT = 230, HANDS = 1.3;
  /** Out in the city, on their feet or in the air. */
  const free = (c) => { const s = c.state; return !!nowOf(c) && !!s && !s[9] && !s[13] && !s[16] && !c.tie?.startsWith('seat:') && s[14] !== 0; };
  /** What is left of somebody's energy right now. */
  const energy = (c, now = Date.now()) => { const e = (c.energy ||= { n: BOOK.most.energy, at: now }); e.n = Math.min(BOOK.most.energy, e.n + ((now - e.at) / 1000) * BOOK.refill * (F.tune.energy / 100)); e.at = now; return e; };
  const near = (c, m) => { const s = c.state; if (!c.ghost) for (const [id, q] of online) if (id !== c.id && q.state && !q.state[9] && Math.hypot(q.state[0] - s[0], q.state[2] - s[2]) < SIGHT) send(id, m); };
  /** Somebody uses a power. Gives back which one and where it goes, or nothing if they may not. */
  const use = (c, m, quiet = false) => {
    const p = BOOK.powers.find((q) => q.id === m.p); if (!p || !free(c) || !can(c.id).includes(p.id)) return null; const now = Date.now(), e = energy(c, now), rest = (c.rests ||= {}), no = (why) => { if (!quiet) send(c.id, { t: 'used', p: p.id, ok: false, why, e: r2(e.n) }); return null; };
    let to = null; if (p.reach) { if (![m.x, m.y, m.z].every(real)) return null; const s = c.state, o = [s[0], s[1] + HANDS, s[2]], v = [m.x - o[0], m.y - o[1], m.z - o[2]], l = Math.hypot(...v), k = l > p.reach ? p.reach / l : 1; to = { x: r2(o[0] + v[0] * k), y: r2(num(o[1] + v[1] * k, -60, 500)), z: r2(o[2] + v[2] * k) }; }
    /* a little early is fine: the way here is not always equally long */ if (now < (rest[p.id] || 0) - 120) return no('rest'); if (e.n < p.cost) return no('energy'); e.n -= p.cost; rest[p.id] = now + p.wait * 10 * F.tune.rest; send(c.id, { t: 'used', p: p.id, ok: true, e: r2(e.n), ...to }); near(c, { t: 'used', id: c.id, p: p.id, ...to, ...(typeof m.to === 'string' && online.has(m.to) ? { to: m.to } : {}) }); return { p, to };
  };
  /** A beam takes energy for as long as it lasts. */
  const drain = (c, id, secs) => { const p = BOOK.powers.find((q) => q.id === id), e = energy(c), dry = (c.dry || 0) > Date.now(); if (dry || e.n < p.drain * secs + 0.5) { if (!dry) { c.dry = Date.now() + 1200; send(c.id, { t: 'used', p: id, ok: false, why: 'energy', e: r2(e.n) }); } return false; } e.n -= p.drain * secs; return true; };
  const P = createPowers({ online, send, note, streets, strike, hero: { now: nowOf, can, free, spend: use, drain, might: (c) => { const n = nowOf(c); return n ? formOf(heroOf(n.id), n.form).might : 1; }, tough: (id) => file(id)?.tough === true, tune: () => F.tune } });
  return {
    on: P.on, steel: P.steel, fists: P.fists, dodge: P.dodge, moved: P.moved, active: (c) => !!nowOf(c),
    BOOK, view, show, can, /** How fast they may be, in metres per second, or nothing if they are like everyone else. */ pace(c) { const n = nowOf(c); if (!n) return null; const l = can(c.id), k = F.tune.speed / 100, W = BOOK.pace, m = formOf(heroOf(n.id), n.form).might, v = l.includes('fly') ? (W.fly + W.flies * m) * k : 0, r = l.includes('run') ? (W.run + W.runs * m) * k : 0, j = ['jump', 'dash', 'line', 'climb', 'blink'].some((p) => l.includes(p)); return v || r || j ? { flat: Math.max(v, r) * 1.3 + 14 + (j ? W.flat : 0), up: Math.max(v ? v * 1.3 + 14 : 0, j ? W.up : 0, 13) } : null; }, /** Whether somebody has any hero to choose, or is one now. */ any: (id) => may(id).length > 0 || !!nowOf(online.get(id)), others: (id) => Object.fromEntries([...online].filter(([q, c]) => q !== id && seen(c)).map(([q, c]) => [q, seen(c)])),
    /** What comes after `/hero`. `pick` finds the player somebody means, and `above` says whether they may do that to them. */
    cmd(c, a, { pick, above }) {
      const words = a.split(' ').filter(Boolean), what = (words[0] || '').toLowerCase(), rest = words.slice(1), admin = !!rank(c.id);
      if (what === 'off' && !rest.length) { put(c.id, null, c.id); return fresh(); }
      const own1 = tail(words); if (own1 && !own1.rest) { if (!may(c.id).includes(own1.h.id)) return why(c, `${own1.h.name} is not yours.`); if (F.locked && !admin) return why(c, 'Heroes are switched off for everyone right now.'); put(c.id, own1.n, c.id); return fresh(); }
      if (!admin) return why(c, `You can use ${may(c.id).map((h) => `/hero ${h}`).concat('/hero off').join(', ')}.`);
      const target = (name) => pick(c, name, [...new Set([...online.keys(), ...Object.keys(D.people).filter((id) => given(id).length)])]);
      if (what === 'all') { const s = rest.join(' '); if (!['off', 'stop', 'allow'].includes(s)) return why(c, 'Say /hero all off, /hero all stop or /hero all allow.'); if (s !== 'off') { F.locked = s === 'stop'; write(c.id, s); } if (s !== 'allow') for (const id of [...online.keys()]) put(id, null, c.id); note(c.id, s === 'off' ? 'Everyone is themselves again.' : s === 'stop' ? 'Heroes are off, and only admins can use them until you allow it again.' : 'Heroes can be used again.', 'good'); return fresh(); }
      if (what === 'power') {
        const on = (rest.at(-1) || '').toLowerCase(), p = powerOf(rest.at(-2) || ''), name = rest.slice(0, -2).join(' '); if (!p || !name || (on !== 'on' && on !== 'off')) return why(c, 'For example: /hero power Kai heat off. Instead of a player you can name a hero, or say all.'); const flip = (l) => (on === 'on' ? l.filter((q) => q !== p.id) : [...new Set([...l, p.id])]), h = heroOf(plain(name));
        if (plain(name) === 'all') F.off = flip(F.off); else if (h) F.shut[h.id] = flip(own(F.shut, h.id) || []); else { const id = target(name); if (!id || (id !== c.id && !above(c, id))) return; const k = keep(id); k.off = flip(k.off || []); write(c.id, `${p.id} ${on}`, id); tell(id); note(c.id, `${nameOf(id)}: ${p.name} is ${on}.`, 'good'); return fresh(); }
        write(c.id, `${p.id} ${on} for ${h ? h.id : 'all'}`); everyone(); note(c.id, `${p.name} is ${on} for ${h ? h.name : 'everyone'}.`, 'good'); return fresh();
      }
      if (what === 'set') { const k = plain(rest[0] || ''), v = /^\d{1,3}%?$/.test(rest[1] || '') ? parseInt(rest[1], 10) : 0; if (own(F.tune, k) === undefined || v < 25 || v > 300) return why(c, 'Say damage, energy, rest or speed, and a number from 25 to 300. 100 is normal.'); F.tune[k] = v; write(c.id, `${k} ${v}`); everyone(); note(c.id, `${k[0].toUpperCase() + k.slice(1)} of heroes is ${v} percent now.`, 'good'); return fresh(); }
      if (what === 'tough') { const on = (rest.at(-1) || '').toLowerCase(), id = on === 'on' || on === 'off' ? target(rest.slice(0, -1).join(' ')) : ''; if (!id) return on === 'on' || on === 'off' ? undefined : why(c, 'For example: /hero tough Kai on'); if (id !== c.id && !above(c, id)) return; keep(id).tough = on === 'on'; write(c.id, 'tough ' + on, id); tell(id); note(c.id, `${nameOf(id)} ${on === 'on' ? 'cannot' : 'can'} be hurt as a hero.`, 'good'); return fresh(); }
      if (what === 'undo') { const id = target(rest.join(' ')); if (!id || (id !== c.id && !above(c, id))) return; if (put(id, null, c.id)) note(c.id, `${nameOf(id)} is themselves again.`, 'good'); return fresh(); }
      if (!['give', 'remove', 'make'].includes(what)) return why(c, 'Say /hero and a name, or off, give, remove, make, undo, power, set, tough or all off.');
      const t = tail(rest); if (!t || !t.rest) return why(c, `For example: /hero ${what} Kai ${BOOK.heroes[0].id}`); const id = target(t.rest); if (!id || (id !== c.id && !above(c, id))) return; const n = nameOf(id);
      if (what === 'make') { if (!online.has(id)) return why(c, `${n} is not here.`); if (put(id, t.n, c.id)) note(c.id, `${n} is ${t.h.name} now: ${t.f.name}.`, 'good'); return fresh(); }
      if (rank(id)) return note(c.id, `${n} is an admin and always has every hero.`); const k = keep(id), has = k.may.includes(t.h.id); if (what === 'give' ? has : !has) return why(c, what === 'give' ? `${n} has ${t.h.name} already.` : `${n} does not have ${t.h.name}.`);
      if (what === 'give') k.may.push(t.h.id); else k.may = k.may.filter((h) => h !== t.h.id); write(c.id, `${what} ${t.h.id}`, id); if (what === 'give' || nowOf(online.get(id))?.id !== t.h.id || !put(id, null, c.id)) tell(id); note(c.id, `${n} may ${what === 'give' ? 'be' : 'no longer be'} ${t.h.name}${what === 'give' ? ' now' : ''}.`, 'good'); fresh();
    },
    /** Something else takes its place. */
    halt(id, by) { if (put(id, null, by)) fresh(); },
    /** Somebody became an admin, or stopped being one. */
    ranked(id, by) { const n = nowOf(online.get(id)); if (n && !may(id).includes(n.id)) put(id, null, by); tell(id); fresh(); },
    /** An admin opened the page about it, or closed it. */
    read(c, m) { c.heroPage = m.off !== true; if (c.heroPage && rank(c.id)) send(c.id, page()); },
    gone(c) { P.ended(c); if (nowOf(c)) { c.hero = null; write(c.id, 'off', c.id); show(c); } fresh(); },
  };
}
