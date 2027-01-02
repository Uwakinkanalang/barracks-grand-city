import { int, num, own } from './clean.mjs';
import { DISHES, FOODS } from './pantry.mjs';
import { SEATS } from './rides.mjs';

/** What players do to and with each other: blows, hugs, walking hand in hand, handing over food, and sharing a car or a bed. The server decides, so nobody can be hit from across town, hugged against their will or squeezed into a full car. */

/** The most one blow does, and how far it carries. The distances leave room for the moment it takes to hear where someone is. */
export const BLOWS = { fists: { most: 40, reach: 7 }, bat: { most: 45, reach: 7.5 }, blade: { most: 45, reach: 7.5 }, pistol: { most: 30, reach: 100 }, smg: { most: 18, reach: 85 }, shotgun: { most: 60, reach: 42 }, rifle: { most: 36, reach: 170 } };
/** Damage somebody can deal in one go, and how much of that comes back each second. */
const BURST = 95, REFILL = 55, NEAR = 60;
/** The last two are for people who already lie next to each other. */
export const GREETINGS = ['hug', 'kiss', 'hands', 'cuddle', 'smooch', 'wave', 'princess', 'piggy', 'askprincess', 'askpiggy'];
/** What the question says. `ask…` means the sender wants to be carried; without it, the sender does the carrying. */
const WORDS = { hug: 'for a hug', kiss: 'for a kiss', hands: 'to hold hands', wave: 'to wave hello', princess: 'if you want to be carried', piggy: 'if you want a piggyback', askprincess: 'to carry you in their arms', askpiggy: 'for a piggyback' };
/** The other half of a tie. */
const BACK = (kind) => (kind.startsWith('carry-') ? 'held-' + kind.slice(6) : kind.startsWith('held-') ? 'carry-' + kind.slice(5) : kind);
/** Everything that only happens once the other one says yes. */
export const WISHES = [...GREETINGS, 'bed', 'treat'];
/** How far apart two people stand for it. */
const GAP = { hug: 0.3, kiss: 0.4 };
/** What someone can be doing and still be greeted. */
const FREE = new Set(['move', 'crouch', 'face', 'phone', 'selfie', 'eat']);
/** Sitting down is fine for getting something to eat. */
const TABLE = new Set([...FREE, 'lounge', 'recline', 'dine']);
/** A kiss also works sitting down: next to each other, or with one of them bending over to the other. */
const SEATED = 'lounge', KISSABLE = new Set([...FREE, SEATED]), ELBOW = 0.95;
const LYING = new Set(['lounge', 'abed', 'asleep']);

export function createTogether({ online, D, send, note, ask, blocks, show, truce = 8000, /** How hard somebody with special powers hits, and whether nothing can hurt them. */ fists = () => null, steel = () => false, /** Slips past a blow, if they can. */ dodge = () => false, /** Whether two players are in one party. */ party = () => false }) {
  const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), name = (id) => D.people[id]?.name || 'Someone', up = (s) => typeof s[14] !== 'number' || s[14] > 0, apart = (a, b) => blocks(a, b) || blocks(b, a);
  /** Tie someone to another player, or let them go. `hand:<who leads>`, `seat:<driver>:<number>`, `kiss:<who>` and `hug:<who>` for both of them while it lasts, or `bed:<half>`, followed by whom they cuddle with, and `:kiss` for as long as they kiss. */
  const tie = (c, to) => { const was = c.tie || ''; if (was === to) return; c.tie = to; send(c.id, { t: 'tie', tie: to }); for (const [t, on] of [[was, false], [to, true]]) if (t.startsWith('hand:')) send(t.slice(5), { t: 'tie', led: on ? c.id : '' }); mark(c); };
  /** Everyone learns about it along with where that person is. */
  const mark = (c) => { const s = c.state; if (!s) return; if (c.tie) { while (s.length < 15) s.push(null); s[15] = c.tie; } else if (s.length > 16) s[15] = null; else s.length = Math.min(s.length, 15); c.fresh = true; };
  const of = (id, kind) => [...online.values()].filter((c) => c.tie?.startsWith(`${kind}:${id}`)), let_ = (id) => { for (const c of of(id, 'hand')) tie(c, ''); }, out = (id) => { for (const c of of(id, 'seat')) tie(c, ''); };
  const meet = (a, b, reach, free = FREE) => a.state && b.state && a !== b && a.state[9] === b.state[9] && a.state[9] !== 'hidden' && far(a.state, b.state) < reach && [a, b].every((c) => !c.state[13] && up(c.state) && free.has(c.state[5]) && !c.tie?.startsWith('seat:'));
  // ---- hugs and kisses. Both are tied to each other, so that everyone sees who belongs together, and it ends for both at once.
  const paired = (c) => /^(kiss|hug|wave|(carry|held)-(princess|piggy)):/.test(c.tie || ''), other = (c) => (paired(c) ? online.get(c.tie.slice(c.tie.indexOf(':') + 1)) : null), split = (c) => { if (!paired(c)) return; const q = other(c), back = `${BACK(c.tie.split(':')[0])}:${c.id}`; tie(c, ''); if (q?.tie === back) tie(q, ''); };
  // ---- beds. Half 0 is the side people get in from. Whoever was there first moves over to half 1.
  const inBed = (c) => !!c.tie?.startsWith('bed:'), half = (c) => Number(c.tie.split(':')[1]), held = (c) => (inBed(c) && c.tie.split(':')[2]) || '', /* how close they are: 0 side by side, 1 in each other's arms, 2 kissing */ close = (c) => (!held(c) ? 0 : c.tie.endsWith(':kiss') ? 2 : 1), beside = (c) => [...online.values()].filter((k) => k !== c && inBed(k) && k.state && k.state[9] === c.state[9]);
  /** Let go of whoever they cuddle with. Both stay in bed. */
  const part = (c, id = held(c)) => { const q = online.get(id); if (held(c)) tie(c, `bed:${half(c)}`); if (q && held(q) === c.id) tie(q, `bed:${half(q)}`); };
  const rise = (c) => { const q = online.get(held(c)); tie(c, ''); if (q && held(q) === c.id) tie(q, `bed:${half(q)}`); }, lie = (c, k) => { let_(c.id); if (k && !half(k)) tie(k, held(k) ? `bed:1:${held(k)}` : 'bed:1'); c.abed = Date.now(); tie(c, 'bed:0'); };
  const snug = (c, q) => c !== q && !!c.state && !!q.state && inBed(c) && inBed(q) && c.state[9] === q.state[9] && [c, q].every((k) => k.state[5] === 'asleep' || k.state[5] === 'abed');
  /** Whether somebody cannot be harmed by this player: they keep out of fights, only just arrived, or nothing hurts them. */
  const spares = (c, q) => !!(party(c.id, q.id) || c.calm || q.calm || apart(c.id, q.id) || steel(q) || Date.now() < (q.truce || 0));
  /** One player hurts another. All that is asked here is whether that is allowed and how much of it counts, so check first whether it can reach. */
  const strike = (c, q, m) => {
    const a = c.state, b = q?.state, now = Date.now(); if (!a || !b || q === c || a[9] || b[9] || !up(a) || !up(b) || b[13] || q.tie?.startsWith('seat:') || !m.d || apart(c.id, q.id) || party(c.id, q.id)) return;
    if (c.calm || q.calm) { if (now - (c.told || 0) > 8000) { c.told = now; note(c.id, c.calm ? 'You turned off fights with other players. You can change that in the settings.' : `${name(q.id)} keeps out of fights.`); } return; } if (steel(q) || now < (q.truce || 0)) return; c.truce = 0; if (dodge(q, c)) return;
    c.force = Math.min(BURST, (c.force ?? BURST) + ((now - (c.struck || now)) / 1000) * REFILL); c.struck = now; /* what the city worked out by itself needs no such limit, but nobody falls from full health at once */ const n = Math.round(Math.min(m.d, m.sure ? BURST : c.force)); if (n < 1) return; if (!m.sure) c.force -= n; const l = Math.hypot(m.x, m.z) || 1, o = { t: 'hit', from: c.id, to: q.id, w: m.w, d: n, x: m.x / l, z: m.z / l, push: m.push, lift: m.lift, stun: m.stun }; q.by = { id: c.id, at: now, w: m.w };
    for (const [id, k] of online) if (id !== c.id && k.state && !k.state[9] && far(k.state, b) < NEAR) send(id, o);
  };
  strike.spares = spares;
  /** Something that is no player hurts somebody. Gives back how much of it counts, which is nothing for those who cannot be hurt or slip away. */
  const maul = (q, n, at) => { const s = q?.state; if (!s || s[9] || !up(s) || q.tie?.startsWith('seat:') || steel(q) || Date.now() < (q.truce || 0) || dodge(q, { id: '', state: [at.x, at.y, at.z] })) return 0; return Math.min(BURST, Math.max(0, Math.round(n))); };
  // ---- food on its way from one to the other
  const gifts = new Map(), known = (k) => typeof k === 'string' && !!(own(FOODS, k) || own(DISHES, k)); let gift = 1;
  return {
    hit(c, m) {
      const w = m.w === 'super' ? fists(c) : own(BLOWS, m.w), q = online.get(m.to), a = c.state, b = q?.state; if (!w || !a || !b || far(a, b) > w.reach) return; strike(c, q, { w: m.w, d: num(m.d, 0, w.most), x: num(m.x, -1, 1), z: num(m.z, -1, 1), push: num(m.push, 0, 10), lift: num(m.lift, 0, 10), stun: num(m.stun, 0, 2) });
    },
    strike, maul,
    /** Keep out of fights altogether: nobody can hit them, and they can hit nobody. */
    calm(c, m) { const on = m.on === true; if (!!c.calm === on) return; c.calm = on; show(c.id); },
    greet(c, m) {
      const q = online.get(m.to); if (!q || !GREETINGS.includes(m.kind)) return; if (m.kind === 'cuddle' || m.kind === 'smooch') { if (snug(c, q) && close(c) < (m.kind === 'smooch' ? 2 : 1)) note(c.id, ask(m.to, c.id, m.kind) ? `You asked ${name(m.to)} ${m.kind === 'smooch' ? 'for a kiss' : 'to cuddle'}.` : `${name(m.to)} has not answered yet.`); return; } if (paired(c) || paired(q) || !meet(c, q, 4, m.kind === 'kiss' ? KISSABLE : FREE)) return note(c.id, `${name(m.to)} is too far away or busy.`, 'warn'); if (m.kind === 'kiss' && c.state[5] === SEATED && q.state[5] === SEATED && far(c.state, q.state) > ELBOW) return note(c.id, `Sit right next to ${name(m.to)} first.`, 'warn'); const word = WORDS[m.kind]; note(c.id, ask(m.to, c.id, m.kind) ? `You asked ${name(m.to)} ${word}.` : `${name(m.to)} has not answered yet.`);
    },
    /** They said yes. */
    accept(a) {
      const c = online.get(a.from), q = online.get(a.to); if (c && q && a.kind === 'bed') { const l = c.state && q.state && inBed(q) && c.state[9] === q.state[9] ? beside(c) : []; if (l.length !== 1 || inBed(c) || !up(c.state)) return note(c.id, 'That did not work out.', 'warn'); return lie(c, q); }
      if (a.kind === 'cuddle' || a.kind === 'smooch') { const to = a.kind === 'smooch' ? 2 : 1; if (!c || !q || !snug(c, q) || close(c) >= to) return; for (const [p, o] of [[c, q], [q, c]]) tie(p, `bed:${half(p)}:${o.id}${to > 1 ? ':kiss' : ''}`); return; }
      if (c && q && a.kind === 'treat' && meet(c, q, 8, TABLE)) { const id = 'g' + gift++; gifts.set(id, { from: a.from, to: a.to, k: a.k }); if (gifts.size > 200) gifts.delete(gifts.keys().next().value); return send(a.from, { t: 'treat', id, k: a.k, to: a.to }); }
      if (!c || !q || a.kind === 'treat' || paired(c) || paired(q) || !meet(c, q, 8, a.kind === 'kiss' ? KISSABLE : FREE)) { for (const id of [a.from, a.to]) note(id, 'You are too far apart now.', 'warn'); return; } if (a.kind === 'hands') { for (const p of [c, q]) { tie(p, ''); let_(p.id); } tie(q, `hand:${c.id}`); return; }
      const carry = /^(ask)?(princess|piggy)$/.exec(a.kind); if (carry || a.kind === 'wave') { for (const p of [c, q]) { tie(p, ''); let_(p.id); p.bound = Date.now(); } if (!carry) { tie(c, `wave:${q.id}`); tie(q, `wave:${c.id}`); return; } const [who, load] = carry[1] ? [q, c] : [c, q]; tie(who, `carry-${carry[2]}:${load.id}`); tie(load, `held-${carry[2]}:${who.id}`); return; }
      const sits = [c, q].filter((p) => p.state[5] === SEATED), bond = (p, o) => { tie(p, ''); let_(p.id); tie(p, `${a.kind}:${o.id}`); p.bound = Date.now(); }; if (sits.length) { if (sits.length > 1 && far(c.state, q.state) > ELBOW) { for (const id of [a.from, a.to]) note(id, 'Sit right next to each other first.', 'warn'); return; } bond(c, q); bond(q, c); for (const [p, o] of [[c, q], [q, c]]) send(p.id, { t: 'greet', kind: a.kind, with: o.id, wait: 0, sit: sits.length > 1 ? 'both' : sits[0] === p ? 'me' : 'them' }); return; }
      const s = c.state, e = q.state, l = far(s, e), h = l > 0.05 ? Math.atan2(e[0] - s[0], e[2] - s[2]) : s[3], g = GAP[a.kind] / 2, /* seconds to walk up to each other */ wait = Math.round(Math.min(2.2, Math.max(0.5, 0.35 + l / 4.8)) * 100) / 100, x = (s[0] + e[0]) / 2, z = (s[2] + e[2]) / 2; bond(c, q); bond(q, c); for (const [p, o, k] of [[c, q, 1], [q, c, -1]]) { send(p.id, { t: 'greet', kind: a.kind, with: o.id, wait, mx: x, mz: z, x: x - Math.sin(h) * g * k, z: z - Math.cos(h) * g * k, h: k > 0 ? h : h > 0 ? h - Math.PI : h + Math.PI }); }
    },
    /** Lie down in the bed of the room they are in. Someone who is already there is asked first, unless the bed belongs to whoever comes. */
    bed(c, m) {
      const s = c.state, inst = s?.[9] || '', none = () => { note(c.id, 'That bed is taken.', 'warn'); send(c.id, { t: 'bed' }); }; if (!s || s[13] || !up(s) || inBed(c) || c.tie?.startsWith('seat:') || !(inst === 'hq' || /^(home|stay):/.test(inst))) return;
      const l = beside(c), k = l[0]; if (l.length > 1 || (k && apart(c.id, k.id))) return none(); if (!k || m.again === true || inst.endsWith(':' + c.id)) return lie(c, k); note(c.id, ask(k.id, c.id, 'bed') ? `You asked ${name(k.id)} to move over.` : `${name(k.id)} has not answered yet.`);
    },
    apart(c) { part(c); },
    /** Offer someone a portion of food. It stays with the giver until the other one has said yes. */
    treat(c, m) { const q = online.get(m.to); if (!q || q === c || !known(m.k)) return; if (!meet(c, q, 4, TABLE)) return note(c.id, `${name(m.to)} is too far away or busy.`, 'warn'); note(c.id, ask(m.to, c.id, 'treat', { k: m.k }) ? `You offered ${name(m.to)} some food.` : `${name(m.to)} has not answered yet.`); },
    /** The giver took it out of their bag, or no longer had it. */
    handed(c, m) {
      const g = gifts.get(m.id); if (!g || g.from !== c.id) return; gifts.delete(m.id); const q = online.get(g.to); if (m.ok !== true) { if (q) note(g.to, `${name(c.id)} no longer has it.`, 'warn'); return; } if (!q) return send(c.id, { t: 'treat', k: g.k, back: true });
      send(g.to, { t: 'treat', k: g.k, from: c.id }); for (const [id, k] of online) if (k.state && c.state && k.state[9] === c.state[9] && far(k.state, c.state) < NEAR) send(id, { t: 'passed', from: c.id, to: g.to, k: g.k });
    },
    ride(c, m) {
      const q = online.get(m.of), a = c.state, b = q?.state; if (!a || !b || q === c || a[9] || b[9] || a[13] || !b[13] || !up(a) || far(a, b) > 10 || apart(c.id, q.id)) return; if (Math.abs(b[13][6]) > 4) return note(c.id, 'Wait until they stop.', 'warn'); const n = own(SEATS, b[13][0]) || 0, taken = new Set(of(q.id, 'seat').filter((k) => k !== c).map((k) => int(k.tie.split(':')[2], 0, 99) || Number(k.tie.split(':')[2]))); let i = 1; while (taken.has(i)) i++; if (i > n) return note(c.id, 'That one is full.', 'warn');
      let_(c.id); tie(c, `seat:${q.id}:${i}`); note(q.id, `${name(c.id)} is riding with you.`, 'good');
    },
    eject(c, m) { const q = online.get(m.who); if (!q?.tie?.startsWith(`seat:${c.id}:`)) return; tie(q, ''); note(q.id, `${name(c.id)} asked you to get out.`, 'warn'); },
    loose(c) { split(c); rise(c); let_(c.id); },
    /** A new state came in: `s` replaces what was known about this person. */
    moved(c, s) {
      const was = c.state, now = Date.now(); if (!was) c.truce = now + truce; else if (!up(was) && up(s)) c.truce = now + truce; else if (up(was) && !up(s)) { if (c.by && now - c.by.at < 5000) note(c.by.id, `You knocked out ${name(c.id)}.`, 'good'); c.by = null; } c.state = s; mark(c); if (was?.[13] && !s[13]) out(c.id); if (paired(c)) { const q = other(c), b = q?.state, d = b ? far(b, s) : 99; /* a carried player goes wherever the carrier goes, and their news lags behind at speed, so distance ends nothing there */ if (!b || q.tie !== `${BACK(c.tie.split(':')[0])}:${c.id}` || b[9] !== s[9] || s[13] || !up(s) || (!/^(carry|held)-/.test(c.tie) && d > (now - c.bound > 9000 ? 1.8 : 10))) split(c); } if (inBed(c) && (was?.[9] !== s[9] || s[13] || !up(s) || (!LYING.has(s[5]) && now - c.abed > 4000))) rise(c);
      const lead = c.tie?.startsWith('hand:') ? online.get(c.tie.slice(5)) : null, bad = (q) => !q.state || !!q.state[13] || !up(q.state); if (lead && (bad(c) || bad(lead) || lead.state[9] !== s[9] || far(lead.state, s) > 14)) tie(c, ''); for (const k of of(c.id, 'hand')) if (bad(c) || (k.state && k.state[9] !== s[9])) tie(k, '');
    },
    gone(id) { out(id); let_(id); for (const c of online.values()) if (paired(c) && c.tie.endsWith(':' + id)) tie(c, ''); for (const c of online.values()) if (held(c) === id) tie(c, `bed:${half(c)}`); },
  };
}
