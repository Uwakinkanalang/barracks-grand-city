import fs from 'node:fs';
import { own, text } from './clean.mjs';
import { GROUND } from './ground.mjs';

/** Everything about Bulkan that is the same for the city and the pages: what it can do, how fast, how far and how hard. */
export const BOSS = JSON.parse(fs.readFileSync(new URL('../src/game/bulkan.json', import.meta.url), 'utf8'));
const { acts: ACTS, pace: PACE, life: LIFE, phases: PHASES, limits: LIMITS, levels: LEVELS } = BOSS, POWERS = BOSS.powers.map((p) => p.id);
/** The height the lengths in the file are for. */ const ONE = 13.65;
/** How far it sees, how far blows against it carry, and how many seconds nobody may be around before it goes. */
const SEES = 420, FAR = 280, ALONE = 90, /** Money for Bcash players falls at most this often, in seconds. */ REST = 600, /** Higher up than this share of its height it reaches for people with its fist. */ HIGH = 0.22;
const { hypot, sin, cos, min, max, sign, abs, atan2, exp, random, ceil, round, floor, PI } = Math, r2 = (v) => round(v * 100) / 100, r1 = (v) => round(v * 10) / 10, turn = (a) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; }, rand = (a, b) => a + random() * (b - a), real = (v) => typeof v === 'number' && Number.isFinite(v), num = (n) => String(round(n)).replace(/\B(?=(\d{3})+$)/g, ',');

/**
 * Bulkan, the volcano giant: a fight for everyone in the city together. The city itself moves it, chooses whom it goes for, decides whom a blow
 * reaches and how hard, counts what it loses, and shares out the reward. The pages only draw that.
 * `maul` hurts a player and gives back how much of it counted; `pay` puts money into an account, also of somebody who has left.
 */
export function createBulkan({ online, D, send, all, note, rank, nameOf, touch, pay = () => {}, maul = () => 0, real: bcash = false, till = { rich: -1e15 } }) {
  let b = null, count = 0; const reads = new Set();
  // ---- what admins chose, for this one and the next
  const fair = (k, v) => real(v) && v >= LIMITS[k][0] && v <= LIMITS[k][1];
  const set = (() => { const s = D.bulkan && typeof D.bulkan === 'object' ? D.bulkan : {}, o = structuredClone(BOSS.start); for (const k of Object.keys(LIMITS)) if (fair(k, s[k])) o[k] = s[k]; if (own(LEVELS, s.level)) o.level = s.level; if (Array.isArray(s.off)) o.off = POWERS.filter((p) => s.off.includes(p)); return o; })();
  const keep = () => { D.bulkan = structuredClone(set); touch(); tell(); };
  const page = () => ({ t: 'bulkan', set: structuredClone(set), here: b ? { hp: ceil(b.hp), max: b.max, x: round(b.x), z: round(b.z), phase: b.phase, frozen: b.frozen, since: Date.now() - b.born, top: top(8) } : null }), tell = (id) => { for (const q of id ? [id] : reads) if (online.has(q) && rank(q)) send(q, page()); else reads.delete(q); };
  // ---- how it is right now
  const size = () => b.tall / ONE, long = (a) => ACTS[a].dur / PACE, state = () => [r2(b.x), r2(b.z), r2(turn(b.h)), r2(b.v), b.act, b.n, ...(b.act === 'walk' ? [] : [Date.now() - b.did])];
  const full = () => ({ t: 'bulkan', id: b.id, hp: ceil(b.hp), max: b.max, tall: b.tall, phase: b.phase, purse: b.purse, frozen: b.frozen, s: state() });
  const top = (n = 10) => [...b.by].sort((p, q) => q[1] - p[1]).slice(0, n).map(([id, k]) => [id, b.names.get(id) || 'Someone', round(k)]);
  const strength = () => set.health || min(LIFE.most, LIFE.alone + LIFE.each * max(0, online.size - 1));
  /** Somebody it can see and hurt: out in the street, on their feet, and not hidden. */
  const prey = (c) => { const s = c.state; return !!s && !s[9] && !c.ghost && s[14] !== 0 && !s[16]; };
  const begin = (act, more) => { b.act = act; b.did = Date.now(); b.n = (b.n + 1) % 60000; b.v = 0; b.plan = []; b.fresh = false; all({ t: 'bulkan', s: state(), ...more }); };
  /** The place in front of it where a blow lands. */
  const spot = (a) => { const k = size(), x = (a.x || 0) * k, z = (a.z || 0) * k; return { x: b.x + x * cos(b.h) + z * sin(b.h), z: b.z - x * sin(b.h) + z * cos(b.h) }; };
  const force = () => (set.damage / 100) * LEVELS[set.level].dmg * PHASES[b.phase].dmg;
  /** A blow reaches everyone within `r` metres: hard in the middle, softer at the edge. `y` is how high it is, or nothing for the ground. */
  const blow = (k, x, z, r, n, y, push = 1) => { if (n <= 0) return; for (const c of online.values()) { if (!prey(c) || c.state[13]) continue; const s = c.state, dx = s[0] - x, dz = s[2] - z, d = hypot(dx, dz, y === undefined ? 0 : max(0, abs(s[1] + 1 - y) - 1)); if (d > r || (y === undefined && s[1] > 4.5)) continue; const l = hypot(dx, dz) || 1, did = maul(c, max(1, round(n * (1 - 0.55 * (d / r)))), { x: b.x, y: b.tall * 0.8, z: b.z }); if (did) send(c.id, { t: 'bulkan', hurt: did, k, x: r2(dx / l), z: r2(dz / l), push }); } };
  /** Something happens later in what it does, unless it is stopped before. */ const later = (secs, go) => b.plan.push({ at: Date.now() + secs * 1000, go });
  const strike = (k, p) => {
    const a = ACTS[k], z = size(), hits = force() * (a.dmg || 0), t = (a.t || 0) / PACE;
    if (k === 'throw') { begin(k); return later(t, () => { const s = p.state && prey(p) ? p.state : null; if (!s) return; const lead = min(2.2, 0.5 + hypot(s[0] - b.x, s[2] - b.z) / 60), v = s[4] || 0, to = { x: s[0] + sin(s[3]) * v * lead * 0.6, y: max(0, s[1]), z: s[2] + cos(s[3]) * v * lead * 0.6 }, r = max(5, a.r * z); b.rocks.push({ at: Date.now() + lead * 1000, ...to, r, n: hits }); all({ t: 'bulkan', rock: [b.n, r2(to.x), r2(to.y), r2(to.z), r2(lead), r1(r)] }); }); }
    if (k === 'steam') { begin(k, { r: r1(a.r * z) }); b.steam = Date.now() + rand(11, 16) * 1000; const n = floor((a.to - a.t) / PACE / 0.5), hot = (set.steam / 100) * force() * a.dmg * 0.5; for (let i = 0; i < n; i++) later(t + i * 0.5, () => blow('steam', b.x, b.z, a.r * z, hot, undefined, 0)); return; }
    const at = spot(a), y = k === 'jab' ? min(b.tall * 0.95, max(b.tall * 0.3, p.state[1] + 1)) : undefined; begin(k, a.r ? { hit: [r2(at.x), y === undefined ? 0 : r2(y), r2(at.z), r1(a.r * z)] } : {}); if (a.r) later(t, () => blow(k, at.x, at.z, a.r * z, hits, y));
  };
  // ---- its mind
  const can = (p) => !set.off.includes(p), breath = () => LEVELS[set.level].rest * PHASES[b.phase].rest;
  const choose = () => { let best = null, least = SEES; const sum = b.max * 0.25; for (const c of online.values()) { if (!prey(c)) continue; const d = hypot(c.state[0] - b.x, c.state[2] - b.z), w = d - (c.id === b.prey ? 20 : 0) - 45 * min(1, (b.by.get(c.id) || 0) / sum); if (w < least) { least = w; best = c; } } b.prey = best?.id || ''; return best; };
  const think = (dt, now) => {
    const p = choose(), k = size(), rest = (s) => { b.wait = now + (long(b.act) + s * breath()) * 1000; }; if (p) b.met = now;
    if (!p) { b.v += -b.v * (1 - exp(-2 * dt)); if (can('roar') && now > b.roar) { b.roar = now + rand(25, 40) * 1000; strike('roar'); rest(1); } return; }
    const s = p.state, d = hypot(s[0] - b.x, s[2] - b.z), at = atan2(s[0] - b.x, s[2] - b.z), off = abs(turn(at - b.h)), up = s[1] > b.tall * HIGH, ready = now > b.wait, face = (to, rate) => { const e = turn(to - b.h); b.h += sign(e) * min(abs(e), rate * dt); return abs(e); };
    if (ready) {
      if (can('roar') && now > b.roar && d < 130) { b.roar = now + rand(28, 45) * 1000; strike('roar', p); return rest(0.3); } const l = [];
      if (up) { if (can('punch') && d < 10 * k && off < 0.6 && s[1] < b.tall * 1.15) l.push('jab'); } else { if (can('stomp') && d < 7 * k && off < 1) l.push('stomp'); if (can('punch') && d > 3 * k && d < 9.4 * k && off < 0.6) l.push('punch'); if (can('smash') && d > 1.5 * k && d < 10 * k && off < 0.8) l.push('smash'); if (can('steam') && now > b.steam && d < ACTS.steam.r * k * 0.9) l.push('steam', 'steam'); }
      if (can('throw') && now > b.stone && off < 0.7 && d < 170 && (up || (d > 11 * k && GROUND.clear(b.x, b.z, s[0], s[2], 1)))) l.push('throw'); const what = l.filter((a) => a !== b.last || l.length === 1); if (what.length) { const a = what[floor(random() * what.length)]; b.last = a; if (a === 'throw') b.stone = now + rand(up ? 3 : 6, up ? 6 : 11) * 1000 * breath(); strike(a, p); return rest(rand(1, 2)); }
    }
    const near = up ? 7 * k : 4.6 * k; if (d < near) { b.v += -b.v * (1 - exp(-3 * dt)); face(at, 1.1); return; }
    if (now > b.look) { b.look = now + 1400; b.way = GROUND.route(b.x, b.z, s[0], s[2]); } while (b.way.length && hypot(b.way[0].x - b.x, b.way[0].z - b.z) < 0.5) b.way.shift(); const w = b.way[0]; if (!w) { b.v += -b.v * (1 - exp(-3 * dt)); face(at, 1.1); return; }
    const e = face(atan2(w.x - b.x, w.z - b.z), 1.3), most = BOSS.walk * (set.speed / 100) * PHASES[b.phase].speed * (d > 90 ? 1.15 : 1), want = most * max(0, 1 - e / 1.2); b.v += (want - b.v) * (1 - exp(-2.2 * dt)); const l = hypot(w.x - b.x, w.z - b.z) || 1, go = min(l, b.v * dt), x = b.x + ((w.x - b.x) / l) * go, z = b.z + ((w.z - b.z) / l) * go, open = (u, v) => GROUND.at(u, v) < 2 || GROUND.at(b.x, b.z) > 1; /* along the wall, if that is as far as it goes */ if (open(x, z)) { b.x = x; b.z = z; } else if (open(x, b.z)) b.x = x; else if (open(b.x, z)) b.z = z; else { b.v = 0; b.look = min(b.look, now + 300); }
  };
  const heat = () => { let n = 0; while (n < PHASES.length - 1 && b.hp <= b.max * PHASES[n + 1].from) n++; if (n === b.phase) return; const worse = n > b.phase; b.phase = n; all({ t: 'bulkan', phase: n }); if (worse && b.up && !b.frozen && b.hp > 0) { strike('roar'); b.wait = Date.now() + long('roar') * 1000 + 300; b.roar = Date.now() + 30000; } tell(); };
  // ---- coming and going
  /** Whether there is a short way from one place to another, so that it does not stand in a yard without a way out. */
  const reaches = (a, to) => { const l = GROUND.route(a.x, a.z, to.x, to.z), e = l.at(-1); return !!e && l.length < 6 && hypot(e.x - to.x, e.z - to.z) < 24; };
  const come = (c, at, far) => {
    const k = far ? rand(0, 6.28) : 0; let q = null; if (!far) q = GROUND.near(at.x, at.z, 60); else for (const r of [62, 78, 50, 95, 40]) { for (let i = 0; i < 10 && !q; i++) { const a = k + (i / 10) * 2 * PI, o = GROUND.near(at.x + sin(a) * r, at.z + cos(a) * r, 16), d = o ? hypot(o.x - at.x, o.z - at.z) : 0; if (o && d > 34 && d < 120 && reaches(o, at)) q = o; } if (q) break; } if (!q && far) q = GROUND.near(at.x, at.z, 90); if (!q) return note(c.id, 'There is no room for it there. Try a wide street or an open place.', 'warn');
    const now = Date.now(), hp = strength(), poor = bcash && now - till.rich < REST * 1000; b = { id: ++count, x: q.x, z: q.z, h: atan2(at.x - q.x, at.z - q.z), v: 0, tall: set.height, hp, max: hp, phase: 0, act: 'rise', did: now, n: 0, plan: [], rocks: [], up: false, born: now, met: now, hit: now, by: new Map(), names: new Map(), fury: new Map(), purse: poor ? 0 : set.reward, frozen: false, prey: '', last: '', wait: 0, steam: 0, stone: 0, roar: 0, look: 0, way: [], beat: now, said: now, fresh: false, hurt: false };
    all({ ...full(), fresh: true }); note(c.id, poor ? `${BOSS.name} is coming, but it carries no money: a giant paid out less than ten minutes ago.` : `${BOSS.name} is coming. It stands in ${round(long('rise'))} seconds.`, poor ? 'warn' : 'good'); tell();
  };
  const end = (gone) => {
    const { id, max: most, purse } = b, l = top(), sum = [...b.by.values()].reduce((s, n) => s + n, 0), secs = round((Date.now() - b.born) / 1000), pays = new Map(); if (gone === 'fell' && purse > 0) { const good = [...b.by].filter(([, n]) => n >= most * 0.01).sort((p, q) => q[1] - p[1]), all_ = good.reduce((s, [, n]) => s + n, 0); let left = purse; for (const [q, n] of good) { const k = floor((purse * n) / all_); pays.set(q, k); left -= k; } if (good.length) { pays.set(good[0][0], pays.get(good[0][0]) + left); till.rich = Date.now(); } }
    b = null; for (const q of online.keys()) send(q, { t: 'bulkan', id, gone, ...(gone === 'fell' ? { top: l, sum: round(sum), secs, pay: pays.get(q) || 0 } : {}) }); for (const [q, n] of pays) if (n > 0) pay(q, n); tell();
  };
  /** It loses strength. With `c` it counts for them. */
  const lose = (n, c) => { n = min(n, b.hp); b.hp -= n; b.hurt = true; b.hit = Date.now(); if (c) { b.by.set(c.id, (b.by.get(c.id) || 0) + n); b.names.set(c.id, nameOf(c.id)); } if (b.hp <= 0.001) end('fell'); else heat(); };
  // ---- commands of admins
  const whole = (s) => (/^\d{1,9}%?$/.test(s) ? parseInt(s, 10) : NaN), WORDS = 'spawn, despawn, status, health, height, damage, steam, speed, difficulty, reward, ability, freeze, unfreeze, heal, hurt or reset';
  const DO = {
    spawn(c, a, { pick }) {
      if (b) return note(c.id, `${BOSS.name} is already here. Type /bulkan despawn to send it away.`, 'warn'); const p = /^(-?\d{1,5})[ ,]+(-?\d{1,5})$/.exec(a); if (p) return come(c, { x: +p[1], z: +p[2] }, false); const id = a ? pick(c, a) : c.id, s = id && online.get(id)?.state; if (!id) return; if (!s) return note(c.id, 'They are only just coming in.', 'warn'); come(c, { x: s[11], z: s[12] }, true);
    },
    despawn(c) { if (!b) return none(c); end('left'); note(c.id, `${BOSS.name} sinks back into the ground.`, 'good'); },
    status(c) { if (!b) return none(c); note(c.id, `${BOSS.name} has ${num(ceil(b.hp))} of ${num(b.max)} health, ${PHASES[b.phase].name.toLowerCase()}${b.frozen ? ', frozen' : ''}, ${b.by.size} ${b.by.size === 1 ? 'player' : 'players'} fighting.`); },
    health: (c, a) => value(c, 'health', a, (n) => { if (b) { b.max = b.hp = n; all({ t: 'bulkan', hp: n, max: n }); heat(); } }), height: (c, a) => value(c, 'height', a, (n) => { if (b) { b.tall = n; all({ t: 'bulkan', tall: n }); } }), damage: (c, a) => value(c, 'damage', a), speed: (c, a) => value(c, 'speed', a), reward: (c, a) => value(c, 'reward', a, (n) => { if (b && b.purse) { b.purse = n; all({ t: 'bulkan', purse: n }); } }),
    steam: (c, a) => (/^(on|off)$/i.test(a) ? DO.ability(c, `steam ${a}`) : value(c, 'steam', a)),
    difficulty(c, a) { const l = a.toLowerCase(); if (!own(LEVELS, l)) return note(c.id, `Choose ${Object.keys(LEVELS).join(', ')}.`, 'warn'); set.level = l; keep(); note(c.id, `${BOSS.name} is on ${LEVELS[l].name.toLowerCase()} now.`, 'good'); },
    ability(c, a) { const [p, on] = a.toLowerCase().split(' '); if (!POWERS.includes(p) || !/^(on|off)$/.test(on || '')) return note(c.id, `Choose ${POWERS.join(', ')}, and then on or off.`, 'warn'); set.off = POWERS.filter((q) => (q === p ? on === 'off' : set.off.includes(q))); keep(); note(c.id, `${BOSS.powers.find((q) => q.id === p).name} is ${on}.`, 'good'); },
    freeze: (c) => ice(c, true), unfreeze: (c) => ice(c, false),
    heal(c, a) { if (!b) return none(c); const n = a ? whole(a) : b.max; if (!(n > 0)) return note(c.id, 'Say how much health.', 'warn'); b.hp = min(b.max, b.hp + n); b.hurt = true; heat(); tell(); }, hurt(c, a) { if (!b) return none(c); const n = whole(a); if (!(n > 0)) return note(c.id, 'Say how much health it loses.', 'warn'); if (!b.up) return note(c.id, 'It is still rising.', 'warn'); lose(n); tell(); },
    reset(c) { Object.assign(set, structuredClone(BOSS.start)); keep(); note(c.id, `Everything about ${BOSS.name} is as it was at first.`, 'good'); },
  };
  const none = (c) => note(c.id, `${BOSS.name} is not here. Type /bulkan spawn to call it.`, 'warn'), ice = (c, on) => { if (!b) return none(c); if (!b.up) return note(c.id, 'It is still rising.', 'warn'); b.frozen = on; if (on) { b.plan = []; b.act = 'walk'; b.v = 0; b.n++; b.wait = 0; } all({ t: 'bulkan', frozen: on, s: state() }); note(c.id, on ? `${BOSS.name} stands still.` : `${BOSS.name} moves again.`, 'good'); tell(); };
  const value = (c, k, a, now = () => {}) => { const n = /^auto$/i.test(a) && k === 'health' ? 0 : whole(a), [lo, hi] = LIMITS[k]; if (!(n === 0 && k === 'health') && !(n >= lo && n <= hi)) return note(c.id, `Say a number from ${num(lo)} to ${num(hi)}.`, 'warn'); set[k] = n; keep(); if (n || k !== 'health') now(n); note(c.id, `${k[0].toUpperCase() + k.slice(1)}: ${k === 'health' && !n ? 'by the number of players' : num(n)}${['damage', 'steam', 'speed'].includes(k) ? ' percent' : k === 'height' ? ' metres' : ''}.`, 'good'); };
  return {
    get here() { return !!b; }, view: () => (b ? { x: b.x, z: b.z, h: b.h, hp: b.hp, max: b.max, act: b.act, phase: b.phase, tall: b.tall, up: b.up } : null),
    leave: () => { if (b) end('left'); }, /** Someone came into the city. */ meet: (id) => { if (b) send(id, full()); },
    /** Admins only: whoever calls this has checked that already. */
    cmd(c, a, help) { const s = text(a, 80).trim(), [w = '', ...rest] = s.split(/\s+/), k = w.toLowerCase() || (b ? 'status' : 'spawn'); if (!own(DO, k)) return note(c.id, `After /bulkan type ${WORDS}.`, 'warn'); DO[k](c, rest.join(' '), help); },
    on(c, m) {
      if (m.ask === true) { if (!rank(c.id)) return; reads.add(c.id); return tell(c.id); } if (m.ask === false) return void reads.delete(c.id);
      if (m.hit === undefined || !b?.up || !real(m.hit) || m.hit <= 0) return; const s = c.state, now = Date.now(); if (!s || s[9] || s[14] === 0 || hypot(s[0] - b.x, s[2] - b.z) > FAR) return; const f = b.fury.get(c.id) || { n: BOSS.fury, at: now }; f.n = min(BOSS.fury, f.n + ((now - f.at) / 1000) * BOSS.fury); f.at = now; b.fury.set(c.id, f); const n = min(m.hit, f.n); if (n < 0.5) return; f.n -= n; lose(n, c);
    },
    tick() {
      if (!b) return; const now = Date.now(), dt = min(0.25, (now - b.beat) / 1000); b.beat = now;
      if (now - b.met > ALONE * 1000 && !online.size) return end('left'); if (now - max(b.hit, b.met) > LIFE.stay * 1000 || now - b.hit > LIFE.stay * 2000) return end('left');
      for (const r of b.rocks.filter((q) => now >= q.at)) blow('rock', r.x, r.z, r.r, r.n, r.y + 1); b.rocks = b.rocks.filter((q) => now < q.at);
      if (!b.up) { if (now - b.did < long('rise') * 1000) return; b.up = true; b.act = 'walk'; b.n++; b.roar = now + 8000; b.steam = now + 5000; b.stone = now + 3000; b.wait = now + 600; b.fresh = true; }
      for (const p of b.plan.filter((q) => now >= q.at)) p.go(); if (!b) return; b.plan = b.plan.filter((q) => now < q.at); const was = [b.x, b.z, b.h];
      if (!b.frozen) { if (b.act !== 'walk' && now - b.did >= long(b.act) * 1000) { b.act = 'walk'; b.n++; b.fresh = true; } if (b.act === 'walk') think(dt, now); }
      if (b.act === 'walk' && (abs(b.x - was[0]) + abs(b.z - was[1]) > 0.004 || abs(b.h - was[2]) > 0.002)) b.fresh = true;
      if (b.hp < b.max && now - b.hit > LIFE.calm * 1000) { b.hp = min(b.max, b.hp + b.max * LIFE.heal * dt); if (now - b.said > 900 || b.hp === b.max) b.hurt = true; heat(); }
      if (b.fresh && now - (b.sent || 0) > 110) { b.fresh = false; b.sent = now; all({ t: 'bulkan', s: state() }); } if (b.hurt && now - b.said > 180) { b.hurt = false; b.said = now; all({ t: 'bulkan', hp: ceil(b.hp), top: top(3) }); if (now - (b.paged || 0) > 1000) { b.paged = now; tell(); } }
    },
  };
}
