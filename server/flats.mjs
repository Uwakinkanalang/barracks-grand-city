/** Rooms in an apartment building: each belongs to one person, and everyone can have one in each building. */
import { HOMES, own } from './clean.mjs';

const flatOf = (home) => HOMES.get(home)?.flat;
/** `D.flats` says who has which room. It is part of the shared world, so a room stays somebody's while they are away. */
export function createFlats(D) {
  D.flats ||= {}; const waiting = new Set(), of = (home) => { const id = own(D.flats, home); return id && own(D.people, id) ? id : ''; };
  return {
    /** Who lives in a room, or nothing while it is free. */
    of,
    /** Keep a free room for somebody whose payment is on its way, until `done` says whether it is theirs now. */
    hold(home, id) { D.flats[home] = id; waiting.add(home); },
    done(home, id, theirs) { waiting.delete(home); if (!theirs && own(D.flats, home) === id) delete D.flats[home]; },
    /** Go through what somebody says they own: rooms of others are taken out of `homes`, and so is a second room in the same building. What was `paid` for in this city always stays. Returns the rooms that were taken out. */
    settle(id, homes, paid = false) {
      const lost = [], kept = new Set(), rooms = Object.keys(homes).filter(flatOf).sort((a, b) => (of(b) === id) - (of(a) === id)); for (const h of rooms) { if (!paid && ((of(h) && of(h) !== id) || kept.has(flatOf(h)))) { delete homes[h]; lost.push(h); } else { kept.add(flatOf(h)); if (!of(h) || of(h) === id) D.flats[h] = id; } }
      for (const [h, o] of Object.entries(D.flats)) if (o === id && !homes[h] && !waiting.has(h)) delete D.flats[h]; return lost;
    },
  };
}
