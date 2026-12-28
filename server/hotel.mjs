import { HOTELS, LIFE, own } from './clean.mjs';

/** Sharing a hotel room. Whoever paid for it decides who gets a key card, and nobody else can come in, whatever their game says. */

/** How many others can be let into one room. */
export const ROOMMATES = LIFE.roommates;
/** How long a room waits for a guest who dropped out of the city. */
const AWAY = 300000;
/** The room somebody says they paid for, or nothing. */
export const cleanStay = (s) => (s && typeof s === 'object' && HOTELS.has(s.id) && Number.isInteger(s.no) && s.no > 200 && s.no < 9999 ? { id: s.id, no: s.no, plus: s.plus === true } : null);
const nameOf = (id) => LIFE.hotels.find((h) => h.id === id)?.name || 'the hotel';

export function createRooms({ online, D, send, note, ask, blocks, show, goes, dark }) {
  /** By the number of the player who pays: which room it is, and who has a key card for it. */
  const rooms = new Map(), who = (id) => D.people[id]?.name || 'Someone', key = (owner) => `${rooms.get(owner)?.id}:${owner}`, apart = (a, b) => blocks(a, b) || blocks(b, a);
  /** Tell somebody which rooms they can go into, and who can come into theirs. */
  const keys = (id, why) => send(id, { t: 'keys', list: [...rooms].filter(([, r]) => r.mates.has(id)).map(([owner, r]) => ({ owner, id: r.id, no: r.no, plus: r.plus })), mates: [...(rooms.get(id)?.mates || [])], ...(why ? { why } : {}) });
  const shut = (owner, id, why) => { const r = rooms.get(owner), c = online.get(id); if (!r?.mates.delete(id)) return; if (c?.guest === `${r.id}:${owner}`) goes(c); keys(id, why); };
  const close = (owner, why) => { const r = rooms.get(owner); if (!r) return; for (const id of [...r.mates]) shut(owner, id, why); dark(`${r.id}:${owner}`); rooms.delete(owner); };
  const full = (r) => r.mates.size >= ROOMMATES;
  return {
    /** Whether somebody may be in a place with this name. */
    enters: (id, hotel, owner) => owner === id || !!(rooms.get(owner)?.id === hotel && rooms.get(owner).mates.has(id)),
    /** What others may know: which hotel, and which door to knock on. */
    of: (id) => { const r = rooms.get(id); return r ? { id: r.id, no: r.no } : null; }, keys,
    /** Somebody's game says which room they have now, or that they gave it up. It says nothing at first when their progress is still on its way. */
    stay(c, m) { const s = cleanStay(m), r = rooms.get(c.id); if (r) r.gone = 0; if (m === undefined || (r && s && r.id === s.id && r.no === s.no)) { if (s) r.plus = s.plus; return; } if (r) { close(c.id, `${who(c.id)} checked out of ${nameOf(r.id)}.`); if (!s) keys(c.id); } if (s) rooms.set(c.id, { ...s, mates: new Set(), gone: 0 }); },
    room(c, m) {
      const mine = rooms.get(c.id);
      if (m.k === 'invite') { if (!mine || typeof m.to !== 'string' || !own(D.people, m.to) || m.to === c.id) return; if (mine.mates.has(m.to)) return note(c.id, `${who(m.to)} already has a key card.`); if (!online.has(m.to)) return note(c.id, `${who(m.to)} is away right now.`, 'warn'); if (full(mine)) return note(c.id, 'The room is full.', 'warn'); if (blocks(c.id, m.to)) return; note(c.id, ask(m.to, c.id, 'room', { hotel: mine.id, no: mine.no }) ? `You invited ${who(m.to)} to your room.` : `${who(m.to)} has not answered yet.`); }
      else if (m.k === 'knock') { const l = [...rooms].filter(([o, r]) => o !== c.id && r.id === m.hotel && r.no === m.no && online.has(o) && !r.mates.has(c.id) && !blocks(c.id, o)); if (!l.length) return note(c.id, 'Nobody opens.', 'warn'); for (const [o, r] of l) note(c.id, ask(o, c.id, 'knock', { hotel: r.id, no: r.no }) ? `You knocked on room ${r.no}. Waiting for an answer.` : 'They have not answered yet.'); }
      else if (m.k === 'drop') { if (mine?.mates.has(m.who)) { shut(c.id, m.who, `${who(c.id)} asked for the key card back.`); keys(c.id); } }
      else if (m.k === 'in') { if (typeof m.owner === 'string' && m.owner !== c.id && rooms.get(m.owner)?.mates.has(c.id)) { goes(c); c.guest = key(m.owner); } else keys(c.id); }
    },
    /** They said yes: to an invitation, or to someone at the door. */
    accept(a) { const [owner, id] = a.kind === 'room' ? [a.from, a.to] : [a.to, a.from], r = rooms.get(owner); if (!r || r.id !== a.hotel || r.no !== a.no || !online.has(id) || apart(owner, id)) return note(a.to, 'That room is no longer taken.', 'warn'); if (full(r)) return note(a.to, 'The room is full.', 'warn'); r.mates.add(id); keys(id); keys(owner); note(owner, `${who(id)} has a key card for your room.`, 'good'); },
    gone(id) { const r = rooms.get(id); if (r) r.gone = Date.now(); },
    /** Rooms of people who did not come back. */
    sweep(now = Date.now()) { for (const [o, r] of [...rooms]) if (r.gone && now - r.gone > AWAY) close(o, `${who(o)} left the city.`); },
  };
}
