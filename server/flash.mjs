import fs from 'node:fs';
import { own } from './clean.mjs';

/** How fast each level is. The game and the city read the same file, so a page cannot make up its own numbers. */
export const FLASH = JSON.parse(fs.readFileSync(new URL('../src/game/flashlevels.json', import.meta.url), 'utf8'));
/** The fastest anyone gets on foot without Flash, in metres per second, with room for a shove or a dodge. */
const LEGS = 14, /** Farther than this in one go is a door, a train or a hospital, not running. */ LEAP = 45, /** The fastest anyone rises without any power: a jump, or a blow that throws them up. */ RISE = 13;

/**
 * The power to run like lightning. Who has it, who uses it and how fast is all decided here.
 * Admins have it, and so does everyone they gave it to. A page only hears how things stand.
 */
export function createFlash({ online, D, send, note, rank, nameOf, touch, log, window = 1500, /** Something else that makes somebody fast: how fast, or nothing. */ swift = () => null, began = () => {} }) {
  const F = (D.flash = { max: FLASH.most, locked: false, log: [], ...D.flash }), levels = FLASH.levels.length;
  const given = (id) => own(own(D.people, id) || {}, 'flash'), may = (id) => !!rank(id) || !!given(id), levelOf = (id) => Math.min(F.max, given(id)?.level || online.get(id)?.pick || FLASH.usual), nowOf = (c) => c?.flash || 0;
  const view = (id) => ({ may: may(id), on: nowOf(online.get(id)), level: levelOf(id), max: F.max }), seen = (c) => (c.ghost ? 0 : nowOf(c));
  /** Everything that happens is kept, with who did it. */
  const write = (by, what, who = '', n) => { F.log.push({ at: Date.now(), by: by ? nameOf(by) : 'The city', what, who: who && nameOf(who), ...(n === undefined ? {} : { n }) }); F.log.splice(0, F.log.length - FLASH.kept); log(`[flash] ${by ? nameOf(by) : 'The city'}: ${what}${who ? ' ' + nameOf(who) : ''}${n === undefined ? '' : ' ' + n}`); touch(); };
  const tell = (id) => { if (online.has(id)) send(id, { t: 'flash', ...view(id) }); }, show = (c) => { const n = seen(c); if (n === (c.shown || 0)) return; c.shown = n; for (const id of online.keys()) if (id !== c.id) send(id, { t: 'flash', id: c.id, on: n }); };
  /** Admins who look at the page about it are kept up to date. */
  const page = () => ({ t: 'flashes', max: F.max, locked: F.locked, log: F.log.slice(-60), people: Object.keys(D.people).filter((id) => online.has(id) || given(id)).map((id) => ({ id, name: nameOf(id), here: online.has(id), admin: !!rank(id), may: may(id), on: nowOf(online.get(id)), level: levelOf(id) })) }), fresh = () => { const m = page(); for (const [id, c] of online) if (c.reads && rank(id)) send(id, m); };
  const put = (id, n, by) => { const c = online.get(id); if (!c || nowOf(c) === n) return false; const was = nowOf(c); c.flash = n; write(by, !n ? 'off' : was ? 'level' : 'on', id, n || undefined); if (n && !was) began(id, by); tell(id); show(c); return true; };
  const why = (c, s) => { note(c.id, s, 'warn'); return false; }, whole = (s) => (/^[1-9]$/.test(s) && +s <= levels ? +s : 0);
  const start = (c, id) => { if (F.locked && !rank(id)) return why(c, 'Flash is switched off for everyone right now.'); return put(id, levelOf(id), c.id); };
  /** Choose a level. Whoever is running changes speed at once. */
  const level = (c, id, s) => { const n = whole(s); if (!n) return why(c, 'Choose a level from 1 to 5.'); if (n > F.max) return why(c, `The highest level allowed is ${F.max}. Change that with /flash max.`); const g = given(id); if (g) g.level = n; const q = online.get(id); if (q) q.pick = n; if (nowOf(q)) put(id, n, c.id); else { write(c.id, 'level', id, n); tell(id); } return true; };
  const all = (by) => { for (const id of [...online.keys()]) put(id, 0, by); };
  return {
    may, view, show, FLASH, others: (id) => Object.fromEntries([...online].filter(([q, c]) => q !== id && seen(c)).map(([q, c]) => [q, seen(c)])),
    /** `/speed` is a short way for admins to say the same. */
    speed(c, a) { if (!a) { if (nowOf(c)) put(c.id, 0, c.id); else start(c, c.id); } else if (level(c, c.id, a)) start(c, c.id); fresh(); },
    /** What comes after `/flash`. `pick` finds the player somebody means, and `above` says whether they may do that to them. */
    cmd(c, a, { pick, above }) {
      const [w = '', ...rest] = a.split(' ').filter(Boolean), what = w.toLowerCase(), who = rest.join(' '), admin = !!rank(c.id), target = (name, more = []) => pick(c, name, [...new Set([...online.keys(), ...more])]), told = Object.keys(D.people).filter(given);
      if (!what || ((what === 'on' || what === 'off') && !rest.length)) { if (what === 'off' || (!what && nowOf(c))) put(c.id, 0, c.id); else start(c, c.id); return fresh(); }
      if (!admin) return why(c, 'You can use /flash on and /flash off.');
      if (what === 'all') { if (who === 'off') { all(c.id); note(c.id, 'Flash is off for everyone.', 'good'); } else if (who === 'stop') { F.locked = true; write(c.id, 'stop'); all(c.id); note(c.id, 'Flash is off, and only admins can switch it on until you allow it again.', 'good'); } else if (who === 'allow') { F.locked = false; write(c.id, 'allow'); note(c.id, 'Flash can be used again.', 'good'); } else return why(c, 'Say /flash all off, /flash all stop or /flash all allow.'); return fresh(); }
      if (what === 'max') { const n = whole(who); if (!n) return why(c, 'Choose a level from 1 to 5.'); F.max = n; write(c.id, 'max', '', n); for (const [id, q] of online) { if (nowOf(q) > n) put(id, n, c.id); else if (may(id)) tell(id); } note(c.id, `The highest level is ${n} now.`, 'good'); return fresh(); }
      if (what === 'list') { const on = [...online].filter(([, q]) => nowOf(q)).map(([id]) => nameOf(id)); return note(c.id, `${told.length ? `May use Flash: ${told.slice(0, 20).map(nameOf).join(', ')}` : 'Nobody but the admins may use Flash'}.${on.length ? ` Running now: ${on.slice(0, 20).join(', ')}.` : ''}`); }
      if (what === 'speed') { const n = rest.at(-1), name = rest.slice(0, -1).join(' '); if (!n) return why(c, 'Choose a level from 1 to 5.'); const id = name ? target(name, told) : c.id; if (!id || (id !== c.id && !above(c, id))) return; if (!may(id)) return why(c, `Give ${nameOf(id)} Flash first.`); if (level(c, id, n)) note(c.id, `${nameOf(id)}: level ${n}, ${FLASH.levels[n - 1].name}.`, 'good'); return fresh(); }
      if (what === 'status') { const id = who ? target(who, told) : c.id; if (!id) return; const n = nowOf(online.get(id)); return note(c.id, `${nameOf(id)} ${may(id) ? 'may' : 'may not'} use Flash${n ? `, and it is on: level ${n}` : may(id) ? ', and it is off' : ''}.`); }
      if (!['give', 'remove', 'on', 'off'].includes(what)) return why(c, 'Say /flash on, off, give, remove, speed, status, list, max or all off.');
      if (!who) return why(c, 'Which player?'); const id = target(who, what === 'remove' ? told : []); if (!id) return; const n = nameOf(id);
      if (what === 'give' || what === 'remove') { if (rank(id)) return note(c.id, `${n} is an admin and always has it.`); const P = D.people[id]; if (what === 'give') { if (P.flash) return note(c.id, `${n} has it already.`); P.flash = { level: Math.min(F.max, FLASH.usual) }; write(c.id, 'give', id); tell(id); note(c.id, `${n} may use Flash now.`, 'good'); } else { if (!P.flash) return why(c, `${n} does not have it.`); put(id, 0, c.id); delete P.flash; write(c.id, 'remove', id); tell(id); note(c.id, `${n} may no longer use Flash.`, 'good'); } return fresh(); }
      if (id !== c.id && !above(c, id)) return; if (!may(id)) return why(c, `Give ${n} Flash first.`); if (what === 'on' ? start(c, id) : put(id, 0, c.id)) note(c.id, `${n}: Flash is ${what}.`, 'good'); fresh();
    },
    /** Something else takes its place. */
    halt(id, by) { if (put(id, 0, by)) fresh(); },
    /** Somebody became an admin, or stopped being one. */
    ranked(id, by) { if (!may(id)) put(id, 0, by); tell(id); fresh(); },
    /** An admin opened the page about it, or closed it. */
    read(c, m) { c.reads = m.off !== true; if (c.reads && rank(c.id)) send(c.id, page()); },
    gone(c) { if (nowOf(c)) { c.flash = 0; write(c.id, 'off', c.id); show(c); } fresh(); },
    /** Runs with every step somebody takes. Whoever keeps going faster than they may is sent back to where that began. */
    moved(c, s) {
      const t = Date.now(), foot = !s[9] && !s[13] && !s[16] && !c.tie && s[0] < 1500, w = c.pace; if (!foot || rank(c.id) || !w) { c.pace = foot && !rank(c.id) ? { t, x: s[0], z: s[2], y: s[1], d: 0, up: 0, hops: 0, hot: 0, ok: [s[0], s[2]] } : null; return; }
      const d = Math.hypot(s[0] - w.x, s[2] - w.z); const rise = s[1] - w.y; w.x = s[0]; w.z = s[2]; w.y = s[1]; if (d > LEAP) w.hops++; else { w.d += d; if (rise > 0 && rise < LEAP) w.up += rise; } if (t - w.t < window) return;
      const L = FLASH.levels[nowOf(c) - 1], S = swift(c), most = Math.max(L ? L.run * 1.3 + 14 : LEGS, S?.flat || 0), high = Math.max(L ? L.run * 1.3 + 14 : RISE, S?.up || 0), secs = (t - w.t) / 1000, fast = w.d / secs > most || w.up / secs > high || w.hops > 2; w.t = t; w.d = w.up = w.hops = 0; if (!fast) { w.hot = 0; w.ok = [s[0], s[2]]; return; }
      if (++w.hot < 2) return; w.hot = 0; w.x = w.ok[0]; w.z = w.ok[1]; log(`[flash] ${nameOf(c.id)} moved faster than they may and was put back`); send(c.id, { t: 'order', do: 'put', x: w.ok[0], z: w.ok[1] });
    },
  };
}
