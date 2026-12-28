// How someone has furnished a home, as one short text: "sofa1,-120,85,6;tv1;frame.2,625,10,18,<photo>".
// Each piece has centimetres from the middle of the room and the way it faces in steps of 15 degrees. A piece with only a name is put away.
// Things that came with the home are called sofa1, things that were added frame.2. The game decides where a piece may really stand; this only keeps out what is not a layout.
/** How many things can be added to one home, on top of what it came with. */
export const EXTRAS = 16;
const OWN = 48, PIECE = /^([a-z]{2,12})(\.?)[1-9]\d?(?:,(-?\d{1,3}|-?1\d{3}),(-?\d{1,3}|-?1\d{3}),(\d|1\d|2[0-3])(?:,[a-f0-9]{20})?)?$/;
export function cleanPlan(v) {
  if (typeof v !== 'string' || v.length > 4000) return ''; const seen = new Set(), out = []; let own = 0, more = 0;
  for (const q of v.split(';')) { const m = PIECE.exec(q), id = q.split(',')[0]; if (!m || seen.has(id) || (m[2] ? m[3] === undefined || more >= EXTRAS : own >= OWN)) continue; seen.add(id); if (m[2]) more++; else own++; out.push(q); } return out.join(';');
}
/** Every photo that hangs in a layout. */
export const photosIn = (plan) => [...String(plan || '').matchAll(/,([a-f0-9]{20})(?=;|$)/g)].map((m) => m[1]);
