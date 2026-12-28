import { describe, expect, it } from 'vitest';
import { coin, money } from '../src/core/math';
import { generateCity, districtAt } from '../src/world/citymap';
import { MISSIONS } from '../src/game/missions';
import { LINES, trainAt, trackAt } from '../src/world/metro';
import { cables, SAG_FLOOR } from '../src/world/wires';
import { assemble } from '../src/world/modules';
import { slums } from '../src/world/manila';

describe('Metro Manila', () => {
  const city = generateCity();
  it('lies around EDSA with the bay to the south', () => {
    const at: [number, number, string][] = [[-200, -200, 'Quezon City'], [45, -200, 'Mandaluyong'], [250, -250, 'Taguig'], [-250, 0, 'Quiapo'], [0, 180, 'Ermita'], [100, 0, 'Makati'], [300, 40, 'Pasay'], [-250, 270, 'Intramuros'], [50, 270, 'Malate'], [300, 270, 'Pasay'], [0, -380, 'EDSA'], [425, 0, 'EDSA'], [0, 400, 'Manila Bay'], [90, 640, 'Corregidor']];
    for (const [x, z, name] of at) expect(districtAt(x, z), `${x},${z}`).toBe(name);
    const roads = new Set(city.edges.map((e) => e.name)); for (const n of ['EDSA', 'Taft Ave', 'Roxas Blvd', 'España Blvd', 'Recto Ave', 'Quirino Ave', 'Shaw Blvd', 'Osmeña Hwy', 'Buendia Ave']) expect(roads.has(n), n).toBe(true);
  });
  it('counts in pesos for everybody', () => { expect(coin.sign).toBe('₱'); expect(money(1500)).toBe('₱1,500'); });
  it('has no old names left on signs, places or missions', () => {
    const old = /downtown|lantern|marlin|foundry|eastgate|coral strand|harbor key|grand loop|ironclad|threadline|stackhouse|velvet static|noodle republic|gridline|tidewater|iron tide|apex|quikstop|meridian|brannock|coppermouth|imani|pryce|\bUnion\b|garden st/i, text = [...city.signs.map((s) => s.text), ...city.pois.map((p) => p.name), ...city.edges.map((e) => e.name), ...MISSIONS.flatMap((m) => [m.name, m.who, m.goal, m.brief])];
    expect(text.filter((t) => old.test(t))).toEqual([]);
  });
});
describe('trains above the streets', () => {
  const city = generateCity(), posts = city.posts;
  it('stand on columns that leave the lanes, doors and buildings free', () => {
    expect(posts.length).toBeGreaterThan(60); const bad: string[] = [];
    for (const p of posts) { const r = Math.max(p.w, p.d) / 2;
      for (const e of city.edges) { const t = Math.max(0, Math.min(e.len, (p.x - e.x1) * e.dx + (p.z - e.z1) * e.dz)), off = Math.abs((p.x - e.x1) * -e.dz + (p.z - e.z1) * e.dx), along = Math.hypot(p.x - e.x1 - e.dx * t, p.z - e.z1 - e.dz * t); if (along > e.half + r) continue; for (const l of e.lanes) if (Math.abs(off - l) < r + 1.1) bad.push(`lane of ${e.name} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); }
      for (const b of city.buildings) if (b.solid && b.y < 2 && Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.z - b.z) < b.d / 2 + r) bad.push(`building at ${p.x},${p.z}`);
      for (const q of city.pois) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.6 + r) bad.push(`door of ${q.name}`);
      for (const q of city.props) if (Math.hypot(p.x - q.x, p.z - q.z) < 0.5 + r) bad.push(`${q.type} at ${p.x},${p.z}`);
      for (const q of city.slots) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.9 + r) bad.push(`parked car at ${p.x},${p.z}`); }
    expect(bad.join(' | ')).toBe('');
  });
  it('run high enough for everything below them', () => { for (const l of LINES) expect(l.y - l.deep).toBeGreaterThan(9); });
  it('move smoothly, stop at every station and never pass through another train', () => {
    for (const l of LINES) { const stops = new Set<string>(); let last = trainAt(l, 0, 0); for (let t = 0.25; t < l.period; t += 0.25) { const a = trainAt(l, 0, t); if (a.dir === last.dir) expect(Math.abs(a.s - last.s), `${l.id} at ${t}`).toBeLessThan(l.speed * 0.25 + 0.01); for (let k = 1; k < l.trains; k++) { const b = trainAt(l, k, t); if (a.dir === b.dir) expect(Math.abs(a.s - b.s)).toBeGreaterThan(60); } if (a.v === 0) { const n = l.stations.find((q) => Math.abs(q.s - a.s) < 0.5); if (n) stops.add(n.name); } last = a; }
      expect(stops.size).toBe(l.stations.length); const e = trainAt(l, 0, l.period), s = trainAt(l, 0, 0); expect(e.s).toBeCloseTo(s.s, 3); }
  });
  it('follow a track without jumps', () => { for (const l of LINES) { let p = trackAt(l, 0); for (let s = 1; s < l.len; s++) { const q = trackAt(l, s); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(0.9); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(1.1); p = q; } } });
});
describe('power lines', () => {
  const city = generateCity(), poles = city.props.filter((p) => p.type === 'pole'), spans = cables(city);
  it('hang between poles that are out of the way', () => {
    expect(poles.length).toBeGreaterThan(60); const bad: string[] = [];
    for (const p of poles) { for (const q of city.pois) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.8) bad.push('door of ' + q.name); for (const q of city.props) if (q !== p && q.type !== 'trafo' && Math.hypot(p.x - q.x, p.z - q.z) < 1.1) bad.push(q.type); for (const q of city.slots) if (!['side', 'toda', 'motor'].includes(q.pool) && Math.hypot(p.x - q.x, p.z - q.z) < 1.7) bad.push('parked car'); /* those at the kerb of the wider city: see kerbside.test.ts */ for (const b of city.buildings) if (b.solid && b.y < 2 && Math.abs(p.x - b.x) < b.w / 2 + 0.3 && Math.abs(p.z - b.z) < b.d / 2 + 0.3) bad.push('building'); for (const y of city.yards) if (Math.abs(p.x - y.gate) < 5 && Math.abs(p.z - y.s) < 6) bad.push('gate'); }
    expect(bad.join(' | ')).toBe('');
  });
  it('are tangled, but no cable hangs low enough to touch', () => { expect(spans.length).toBeGreaterThan(400); for (const c of spans) expect(Math.min(c.a[1], c.b[1]) - c.sag).toBeGreaterThan(SAG_FLOOR); });
});
describe('street life', () => {
  const city = generateCity(), of = (k: string) => city.props.filter((p) => p.type === k);
  it('puts food carts, plastic chairs, laundry, drums and water tanks around the city', () => { for (const [k, n] of [['cart', 40], ['monobloc', 40], ['laundry', 15], ['drum', 15], ['watertank', 10], ['trafo', 10]] as const) expect(of(k).length, k).toBeGreaterThan(n); });
  it('keeps them out of doors, driveways, parked cars, houses and roads', () => {
    const bad: string[] = [], size: Record<string, number> = { cart: 0.8, monobloc: 0.3, drum: 0.25 };
    for (const k of Object.keys(size)) for (const p of of(k)) { const r = size[k]; for (const q of city.pois) if (Math.hypot(p.x - q.x, p.z - q.z) < r + 1) bad.push(`${k}: door of ${q.name}`); for (const q of city.slots) if (Math.hypot(p.x - q.x, p.z - q.z) < r + 0.9) bad.push(`${k}: parked car`); for (const b of city.buildings) if (b.solid && b.y < 1 && Math.abs(p.x - b.x) < b.w / 2 + r * 0.6 && Math.abs(p.z - b.z) < b.d / 2 + r * 0.6) bad.push(`${k}: wall at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); for (const e of city.edges) if (e.kind !== 'freeway') { const t = (p.x - e.x1) * e.dx + (p.z - e.z1) * e.dz; if (t > 0 && t < e.len && Math.abs((p.x - e.x1) * -e.dz + (p.z - e.z1) * e.dx) < e.half + r * 0.4) bad.push(`${k}: road ${e.name}`); } for (const q of city.props) if (q !== p && q.y < 2 && Math.hypot(p.x - q.x, p.z - q.z) < 0.55) bad.push(`${k} in ${q.type}`); }
    expect(bad.join(' | ')).toBe('');
  });
});
describe('houses', () => {
  const city = generateCity(), parts = assemble(city);
  it('have window grilles and window aircons instead of dormers and wooden water towers', () => { const n = (k: string) => parts.filter((p) => p.kind === k).length; expect(n('dormer')).toBe(0); expect(n('rehas')).toBeGreaterThan(150); expect(n('cooler')).toBeGreaterThan(150); });
  it('climb the hills beyond EDSA, never onto a road', () => { const H = slums(); expect(H.length).toBeGreaterThan(300); for (const h of H) { expect(Math.max(Math.abs(h.x) - 437, -h.z - 392), `${h.x.toFixed(0)},${h.z.toFixed(0)}`).toBeGreaterThan(h.w); expect(h.y).toBeGreaterThan(-1); } });
});

