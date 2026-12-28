import fs from 'node:fs';
import { LIFE, own, text } from './clean.mjs';
import { createFlash } from './flash.mjs';
import { createHeroes } from './heroes.mjs';
import { createSuperman } from './superman.mjs';

/** What admins can do to the whole city. Every command is checked and carried out here, so typing one gets nobody else anywhere. */
const LIST = JSON.parse(fs.readFileSync(new URL('../src/game/commands.json', import.meta.url), 'utf8')), KNOWN = new Map(LIST.map((c) => [c.id, c]));
const HOURS = { midnight: 0, morning: 8, noon: 12, day: 12, evening: 18.5, night: 22 }, SKIES = ['clear', 'cloudy', 'rain', 'storm', 'fog'], PULL = { normal: 1, low: 0.5, moon: 0.17 };
/** Who gifts come from. Nobody but another admin gets to know who did something, or that there are admins. */
const CITY = 'Grand City';
/** The most game money one command gives. */
const MOST = 1000000;
/** The numbers of Discord accounts, written one after another in a setting. */
export const numbersIn = (s) => String(s || '').split(/[\s,;]+/).filter((n) => /^\d{5,25}$/.test(n));
/** Whether a visitor sits at the computer the city runs on. Anyone passed on by a tunnel or an internet host does not, although they seem to come from here. */
export const isHere = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '') && !['forwarded', 'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'via'].some((h) => req.headers[h]);
/** A name as someone would type it: without signs, spaces and capitals. */
const plain = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function createCommands({ online, D, send, note, all, show, pay, touch, log, real, admins, lull, giant, window, streets, strike }) {
  const world = { weather: null, gravity: 1, zombies: false }, bans = () => (D.banned ||= {}), nameOf = (id) => D.people[id]?.name || 'Someone'; let left = 0;
  /** `host` for whoever runs the city, `admin` for those they chose, and nothing for everyone else. */
  const rank = (id) => { const p = own(D.people, id), c = online.get(id); return !p ? '' : c?.here || (p.acct && admins.includes(p.acct)) ? 'host' : p.admin === true ? 'admin' : ''; };
  const tellWorld = () => all({ t: 'world', ...world }), order = (id, what, more = {}) => send(id, { t: 'order', do: what, ...more });
  /** The player somebody means: the whole name first, then how it starts, then any part of it. */
  const find = (c, what, ids = [...online.keys()]) => { if (ids.includes(what)) return what; const w = plain(what); if (!w) return note(c.id, 'Which player?', 'warn'); for (const ok of [(n) => n === w, (n) => n.startsWith(w), (n) => n.includes(w)]) { const l = ids.filter((id) => ok(plain(nameOf(id)))); if (l.length === 1) return l[0]; if (l.length) return note(c.id, `Do you mean ${l.slice(0, 4).map(nameOf).join(' or ')}?`, 'warn'); } return note(c.id, `Nobody here is called ${text(what, 24)}.`, 'warn'); };
  /** Everyone a command is for. Without a name that is whoever typed it. */
  const crowd = (c, what) => { if (!what) return [c.id]; if (what.toLowerCase() === 'all') return [...online.keys()]; const id = find(c, what); return id ? [id] : []; };
  const others = (c, what, over) => { if (what.toLowerCase() === 'all') return [...online.keys()].filter((id) => id !== c.id && !rank(id)); const id = find(c, what); if (!id) return []; if (id === c.id) { note(c.id, 'Not to yourself.', 'warn'); return []; } return over && !above(c, id) ? [] : [id]; };
  /** Admins cannot touch each other, only whoever runs the city can. */
  const above = (c, id) => { const r = rank(id); if (!r || (r === 'admin' && rank(c.id) === 'host')) return true; note(c.id, r === 'host' ? `${nameOf(id)} runs the city.` : `${nameOf(id)} is an admin. Only whoever runs the city can do that.`, 'warn'); return false; };
  const names = (l) => (l.length === 1 ? nameOf(l[0]) : `${l.length} players`), by = (c, id) => (id === c.id || !rank(id) ? {} : { by: nameOf(c.id) });
  const each = (what, said, more = {}) => (c, a) => { const l = crowd(c, a); for (const id of l) order(id, what, { ...by(c, id), ...more }); if (l.length && !(l.length === 1 && l[0] === c.id)) note(c.id, `${names(l)}: ${said}.`, 'good'); };
  const whole = (s) => (/^\d+$/.test(s) ? +s : NaN), split = (a) => { const [n = '', ...rest] = a.split(' '); return [n, rest.join(' ')]; }, mine = (what) => (c) => order(c.id, what), times = (what) => (c, a) => { const n = parseFloat(a); order(c.id, what, Number.isFinite(n) ? { n: Math.min(5, Math.max(1, n)) } : {}); };
  const pause = (on) => (c, a) => { if (!a) return note(c.id, 'Which player?', 'warn'); const l = on ? others(c, a, true) : others(c, a); for (const id of l) { online.get(id).frozen = on; order(id, 'freeze', { on, ...by(c, id) }); } if (l.length) note(c.id, `${names(l)} ${on ? 'cannot move' : 'can move again'}.`, 'good'); };
  const out = (c, a, code, why) => { if (!a || a.toLowerCase() === 'all') return note(c.id, 'Name one player.', 'warn'); const [id] = others(c, a, true); if (!id) return ''; note(c.id, `${nameOf(id)} is out of the city.`, 'good'); return { id, go: () => online.get(id)?.ws.close(code, why) }; };
  /* one at a time: whoever switches one on, switches the other off */
  const hero = createSuperman({ online, D, send, note, rank, nameOf, touch, log, streets, strike, began: (id, by) => { flash.halt(id, by); cast.halt(id, by); } }), flash = createFlash({ online, D, send, note, rank, nameOf, touch, log, window, swift: (c) => hero.pace(c) || cast.pace(c), began: (id, by) => { hero.halt(id, by); cast.halt(id, by); } }), cast = createHeroes({ online, D, send, note, rank, nameOf, touch, log, began: (id, by) => { flash.halt(id, by); hero.halt(id, by); } });
  const does = {
    flash(c, a) { flash.cmd(c, a, { pick: find, above }); }, speed: flash.speed, superman(c, a) { hero.cmd(c, a, { pick: find, above }); }, hero(c, a) { cast.cmd(c, a, { pick: find, above }); },
    god: mine('god'), fly: mine('fly'), fix: mine('fix'), jump: times('jump'), heal: each('heal', 'full health'), armor: each('armor', 'full armor'), guns: each('guns', 'every weapon'),
    wanted(c, a) { const [n, who] = split(a), s = whole(n); if (!(s <= 5)) return note(c.id, 'Say how many stars, from 0 to 5.', 'warn'); each('wanted', s ? `${s} ${s > 1 ? 'stars' : 'star'}` : 'the police are gone', { n: s })(c, who); },
    ghost(c) { c.ghost = !c.ghost; c.fresh = c.due = !!c.state && !c.ghost; order(c.id, 'ghost', { on: c.ghost }); if (c.ghost) show(c.id, true); flash.show(c); hero.show(c); cast.show(c); },
    car(c, a) { const id = plain(a); if (!id) return note(c.id, 'Which vehicle? For example /car vanta', 'warn'); order(c.id, 'car', { id }); },
    go(c, a) { const w = plain(a), l = w ? [...online.keys()].filter((id) => id !== c.id && plain(nameOf(id)).startsWith(w)) : []; if (!l.length) return order(c.id, 'go', { to: a }); const id = find(c, a, l), s = id && online.get(id).state; if (s) order(c.id, 'put', { x: s[11], z: s[12], to: nameOf(id) }); else if (id) note(c.id, `${nameOf(id)} is only just coming in.`, 'warn'); },
    bring(c, a) { if (!a) return note(c.id, 'Which player?', 'warn'); const s = c.state; if (!s) return; const l = a.toLowerCase() === 'all' ? [...online.keys()].filter((id) => id !== c.id) : others(c, a); for (const id of l) order(id, 'put', { x: s[11], z: s[12], ...by(c, id) }); if (l.length) note(c.id, `${names(l)} on the way to you.`, 'good'); },
    time(c, a) { const m = /^(\d{1,2})(?::([0-5]\d))?$/.exec(a), h = m ? +m[1] + (+m[2] || 0) / 60 : own(HOURS, a.toLowerCase()); if (!(h >= 0 && h < 24)) return note(c.id, 'Say an hour from 0 to 23, or morning, noon, evening or night.', 'warn'); D.hour = h; all({ t: 'clock', hour: h, now: Date.now(), set: true }); },
    weather(c, a) { const w = a.toLowerCase(); if (w !== 'auto' && !SKIES.includes(w)) return note(c.id, `Choose ${SKIES.join(', ')} or auto.`, 'warn'); world.weather = w === 'auto' ? null : w; tellWorld(); },
    gravity(c, a) { const k = own(PULL, a.toLowerCase()); if (!k) return note(c.id, `Choose ${Object.keys(PULL).join(', ')}.`, 'warn'); world.gravity = k; tellWorld(); },
    zombies(c) { world.zombies = !world.zombies; tellWorld(); note(c.id, world.zombies ? 'Everyone in the streets is a zombie now. Type /zombies again to end it.' : 'Everyone is back to normal.', 'good'); },
    monster(c) { if (giant.here) { giant.leave(); return note(c.id, 'The Kapre goes back to its tree.', 'good'); } if (!c.state) return note(c.id, 'You are only just coming in.', 'warn'); if (!giant.come(c)) note(c.id, 'This one carries no money: the last one was beaten less than ten minutes ago.', 'warn'); else note(c.id, 'A Kapre is coming. Type /monster again to send it away.', 'good'); },
    say(c, a) { if (!a) return note(c.id, 'Write a message after /say.', 'warn'); all({ t: 'shout', text: a }); },
    money(c, a) { if (real) return note(c.id, 'This city pays in Bcash, the money of your Discord server. A command cannot make that.', 'warn'); const [n, who] = split(a), s = whole(n); if (!(s >= 1 && s <= MOST)) return note(c.id, `Say an amount up to ${MOST}.`, 'warn'); const l = crowd(c, who); for (const id of l) pay(id, s, 'gift', CITY); if (l.some((id) => id !== c.id)) note(c.id, `${names(l)}: ${s} each.`, 'good'); },
    freeze: pause(true), free: pause(false),
    kick(c, a) { out(c, a, 4006, 'You were removed from the city.')?.go?.(); },
    ban(c, a) { const q = out(c, a, 4007, 'You are banned from this city.'); if (!q?.id) return; bans()[D.people[q.id].key] = { name: nameOf(q.id), by: nameOf(c.id), at: Date.now() }; touch(); q.go(); },
    unban(c, a) { const l = Object.entries(bans()); if (!l.length) return note(c.id, 'Nobody is banned.'); if (!a) return note(c.id, `Banned: ${l.slice(-12).map(([, b]) => b.name).join(', ')}.`); const w = plain(a), q = l.find(([, b]) => plain(b.name) === w) || l.find(([, b]) => w && plain(b.name).includes(w)); if (!q) return note(c.id, `Nobody called ${text(a, 24)} is banned.`, 'warn'); delete bans()[q[0]]; touch(); note(c.id, `${q[1].name} can come back.`, 'good'); },
    admin(c, a) { const [id] = others(c, a); if (!id) return; if (rank(id)) return note(c.id, `${nameOf(id)} is an admin already.`); D.people[id].admin = true; touch(); send(id, { t: 'rank', rank: 'admin', by: nameOf(c.id) }); flash.ranked(id, c.id); hero.ranked(id, c.id); cast.ranked(id, c.id); note(c.id, `${nameOf(id)} is an admin now.`, 'good'); },
    unadmin(c, a) { const [id] = others(c, a, true); if (!id) return; if (rank(id) !== 'admin') return note(c.id, `${nameOf(id)} is no admin.`, 'warn'); const q = online.get(id); delete D.people[id].admin; touch(); if (q.ghost) does.ghost(q); send(id, { t: 'rank', rank: '' }); cast.ranked(id, c.id); flash.ranked(id, c.id); hero.ranked(id, c.id); note(c.id, `${nameOf(id)} is no longer an admin.`, 'good'); },
    help(c) { order(c.id, 'help'); },
  };
  return {
    rank, world, flash, hero, cast, /** Whether somebody may come in at all. */ barred: (id) => !!own(bans(), D.people[id].key) && !(D.people[id].acct && admins.includes(D.people[id].acct)),
    cmd(c, m) {
      const s = text(m.text, 160), [word, a] = split(s.replace(/^\//, '').trim()), k = KNOWN.get(word.toLowerCase()), r = rank(c.id); if (!s) return; if (!r && k?.id === 'flash' && flash.may(c.id)) return flash.cmd(c, a.trim(), {}); if (!r && k?.id === 'hero' && cast.any(c.id)) return cast.cmd(c, a.trim(), {}); if (!r && k?.id === 'superman' && hero.may(c.id)) return hero.cmd(c, a.trim(), {}); if (!r) return note(c.id, 'A message cannot start with a slash.', 'warn');
      if (!k) return note(c.id, `There is no command /${text(word, 16)}. Type /help to see them all.`, 'warn'); if (k.host && r !== 'host') return note(c.id, 'Only whoever runs the city can choose admins.', 'warn'); log(`[admin] ${nameOf(c.id)}: ${s}`); does[k.id](c, a.trim().replace(/^@/, ''));
    },
    /** Nothing an admin did to everyone lasts long after the last of them has left. */
    gone(c) { if ([...online.keys()].some((id) => rank(id))) return; left = Date.now(); for (const [id, q] of online) if (q.frozen) { q.frozen = false; order(id, 'freeze', { on: false }); } },
    sweep(now) { if (![world.weather, world.gravity !== 1, world.zombies, giant.here].some(Boolean) || [...online.keys()].some((id) => rank(id)) || now - left < lull) return; const plain = !world.weather && world.gravity === 1 && !world.zombies; world.weather = null; world.gravity = 1; world.zombies = false; if (!plain) tellWorld(); giant.leave(); },
  };
}
