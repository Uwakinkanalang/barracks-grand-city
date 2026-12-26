import { int, num, own } from './clean.mjs';

/** What players do to and with each other: blows, hugs, walking hand in hand and sharing a car. The server decides, so nobody can be hit from across town, hugged against their will or squeezed into a full car. */

/** Seats for passengers in each vehicle, besides the driver's. */
export const SEATS = { marlowe: 3, taxi: 3, cruiser: 3, pip: 3, brawler: 3, ridgeback: 3, vanta: 1, haulmark: 1, parcel: 1, medic: 1, bulwark: 1, wasp: 1, jeepney: 11, tricycle: 2 };
/** The most one blow does, and how far it carries. The distances leave room for the moment it takes to hear where someone is. */
export const BLOWS = { fists: { most: 40, reach: 7 }, bat: { most: 45, reach: 7.5 }, blade: { most: 45, reach: 7.5 }, pistol: { most: 30, reach: 100 }, smg: { most: 18, reach: 85 }, shotgun: { most: 60, reach: 42 }, rifle: { most: 36, reach: 170 } };
/** Damage somebody can deal in one go, and how much of that comes back each second. */
const BURST = 95, REFILL = 55, NEAR = 60;
export const GREETINGS = ['hug', 'kiss', 'hands'];
/** How far apart two people stand for it. */
const GAP = { hug: 0.3, kiss: 0.4 };
/** What someone can be doing and still be greeted. */
const FREE = new Set(['move', 'crouch', 'face', 'phone', 'selfie', 'eat']);

export function createTogether({ online, D, send, note, ask, blocks, show, truce = 8000 }) {
  const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), name = (id) => D.people[id]?.name || 'Someone', up = (s) => typeof s[14] !== 'number' || s[14] > 0, apart = (a, b) => blocks(a, b) || blocks(b, a);
  /** Tie someone to another player, or let them go. `hand:<who leads>` or `seat:<driver>:<number>`. */
  const tie = (c, to) => { const was = c.tie || ''; if (was === to) return; c.tie = to; send(c.id, { t: 'tie', tie: to }); for (const [t, on] of [[was, false], [to, true]]) if (t.startsWith('hand:')) send(t.slice(5), { t: 'tie', led: on ? c.id : '' }); mark(c); };
  /** Everyone learns about it along with where that person is. */
  const mark = (c) => { const s = c.state; if (!s) return; if (c.tie) { while (s.length < 15) s.push(null); s[15] = c.tie; } else s.length = Math.min(s.length, 15); c.fresh = true; };
  const of = (id, kind) => [...online.values()].filter((c) => c.tie?.startsWith(`${kind}:${id}`)), let_ = (id) => { for (const c of of(id, 'hand')) tie(c, ''); }, out = (id) => { for (const c of of(id, 'seat')) tie(c, ''); };
  const meet = (a, b, reach) => a.state && b.state && a !== b && a.state[9] === b.state[9] && a.state[9] !== 'hidden' && far(a.state, b.state) < reach && [a, b].every((c) => !c.state[13] && up(c.state) && FREE.has(c.state[5]) && !c.tie?.startsWith('seat:'));
  return {
    hit(c, m) {
      const w = own(BLOWS, m.w), q = online.get(m.to), a = c.state, b = q?.state, now = Date.now(); if (!w || !a || !b || q === c || a[9] || b[9] || !up(a) || !up(b) || b[13] || q.tie?.startsWith('seat:') || far(a, b) > w.reach) return; const d = num(m.d, 0, w.most); if (!d || apart(c.id, q.id)) return;
      if (c.calm || q.calm) { if (now - (c.told || 0) > 8000) { c.told = now; note(c.id, c.calm ? 'You turned off fights with other players. You can change that in the settings.' : `${name(q.id)} keeps out of fights.`); } return; } if (now < (q.truce || 0)) return; c.truce = 0;
      c.force = Math.min(BURST, (c.force ?? BURST) + ((now - (c.struck || now)) / 1000) * REFILL); c.struck = now; const n = Math.round(Math.min(d, c.force)); if (n < 1) return; c.force -= n; const x = num(m.x, -1, 1), z = num(m.z, -1, 1), l = Math.hypot(x, z) || 1, o = { t: 'hit', from: c.id, to: q.id, w: m.w, d: n, x: x / l, z: z / l, push: num(m.push, 0, 10), lift: num(m.lift, 0, 10), stun: num(m.stun, 0, 2) }; q.by = { id: c.id, at: now };
      for (const [id, k] of online) if (id !== c.id && k.state && !k.state[9] && far(k.state, b) < NEAR) send(id, o);
    },
    /** Keep out of fights altogether: nobody can hit them, and they can hit nobody. */
    calm(c, m) { const on = m.on === true; if (!!c.calm === on) return; c.calm = on; show(c.id); },
    greet(c, m) {
      const q = online.get(m.to); if (!q || !GREETINGS.includes(m.kind)) return; if (!meet(c, q, 4)) return note(c.id, `${name(m.to)} is too far away or busy.`, 'warn'); const word = m.kind === 'hug' ? 'for a hug' : m.kind === 'kiss' ? 'for a kiss' : 'to hold hands'; note(c.id, ask(m.to, c.id, m.kind) ? `You asked ${name(m.to)} ${word}.` : `${name(m.to)} has not answered yet.`);
    },
    /** They said yes. */
    accept(a) {
      const c = online.get(a.from), q = online.get(a.to); if (!c || !q || !meet(c, q, 8)) { for (const id of [a.from, a.to]) note(id, 'You are too far apart now.', 'warn'); return; } if (a.kind === 'hands') { for (const p of [c, q]) { tie(p, ''); let_(p.id); } tie(q, `hand:${c.id}`); return; }
      const s = c.state, e = q.state, l = far(s, e), h = l > 0.05 ? Math.atan2(e[0] - s[0], e[2] - s[2]) : s[3], g = GAP[a.kind] / 2, /* seconds to walk up to each other */ wait = Math.round(Math.min(2.2, Math.max(0.5, 0.35 + l / 4.8)) * 100) / 100, x = (s[0] + e[0]) / 2, z = (s[2] + e[2]) / 2; for (const [p, o, k] of [[c, q, 1], [q, c, -1]]) { tie(p, ''); let_(p.id); send(p.id, { t: 'greet', kind: a.kind, with: o.id, wait, x: x - Math.sin(h) * g * k, z: z - Math.cos(h) * g * k, h: k > 0 ? h : h > 0 ? h - Math.PI : h + Math.PI }); }
    },
    ride(c, m) {
      const q = online.get(m.of), a = c.state, b = q?.state; if (!a || !b || q === c || a[9] || b[9] || a[13] || !b[13] || !up(a) || far(a, b) > 10 || apart(c.id, q.id)) return; if (Math.abs(b[13][6]) > 4) return note(c.id, 'Wait until they stop.', 'warn'); const n = own(SEATS, b[13][0]) || 0, taken = new Set(of(q.id, 'seat').filter((k) => k !== c).map((k) => int(k.tie.split(':')[2], 0, 99) || Number(k.tie.split(':')[2]))); let i = 1; while (taken.has(i)) i++; if (i > n) return note(c.id, 'That one is full.', 'warn');
      let_(c.id); tie(c, `seat:${q.id}:${i}`); note(q.id, `${name(c.id)} is riding with you.`, 'good');
    },
    eject(c, m) { const q = online.get(m.who); if (!q?.tie?.startsWith(`seat:${c.id}:`)) return; tie(q, ''); note(q.id, `${name(c.id)} asked you to get out.`, 'warn'); },
    loose(c) { tie(c, ''); let_(c.id); },
    /** A new state came in: `s` replaces what was known about this person. */
    moved(c, s) {
      const was = c.state, now = Date.now(); if (!was) c.truce = now + truce; else if (!up(was) && up(s)) c.truce = now + truce; else if (up(was) && !up(s)) { if (c.by && now - c.by.at < 5000) note(c.by.id, `You knocked out ${name(c.id)}.`, 'good'); c.by = null; } c.state = s; mark(c); if (was?.[13] && !s[13]) out(c.id);
      const lead = c.tie?.startsWith('hand:') ? online.get(c.tie.slice(5)) : null, bad = (q) => !q.state || !!q.state[13] || !up(q.state); if (lead && (bad(c) || bad(lead) || lead.state[9] !== s[9] || far(lead.state, s) > 14)) tie(c, ''); for (const k of of(c.id, 'hand')) if (bad(c) || (k.state && k.state[9] !== s[9])) tie(k, '');
    },
    gone(id) { out(id); let_(id); },
  };
}
