/** Parties: up to six players who cannot hurt each other. They last only as long as their members stay connected. */
export const PARTY_MAX = 6;
export function createParties(send) {
  const of = new Map(); // player id -> the Set of their party, the leader first
  const tell = (party) => { for (const id of party) send(id, { t: 'party', members: [...party] }); };
  const leave = (id) => {
    const party = of.get(id); if (!party) return; party.delete(id); of.delete(id); send(id, { t: 'party', members: [] });
    if (party.size < 2) { for (const q of party) { of.delete(q); send(q, { t: 'party', members: [] }); } } else tell(party);
  };
  return {
    leave,
    same: (a, b) => !!of.get(a)?.has(b),
    full: (id) => (of.get(id)?.size || 0) >= PARTY_MAX,
    /** `from` asked and `to` said yes. */
    join(from, to) {
      if (of.get(from)?.has(to)) return true;
      if ((of.get(from)?.size || 0) >= PARTY_MAX) return false;
      leave(to); const party = of.get(from) || new Set([from]); party.add(to); of.set(from, party); of.set(to, party); tell(party); return true;
    },
  };
}
