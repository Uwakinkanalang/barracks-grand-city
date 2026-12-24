import { describe, expect, it } from 'vitest';
import { generateCity, groundHeight, districtAt, isWater, CURB, BRIDGE, freeSpot } from '../src/world/citymap';
import { Nav } from '../src/world/nav';

const city = generateCity(), nav = new Nav(city);

describe('city layout', () => {
  it('is identical for the same seed', () => {
    expect(JSON.stringify(generateCity())).toBe(JSON.stringify(city));
  });
  it('has every required kind of place', () => {
    const types = new Set(city.pois.map((p) => p.type));
    for (const t of ['hq', 'gun', 'clothes', 'food', 'store', 'dealer', 'garage', 'police', 'hospital', 'property', 'atm']) expect(types).toContain(t);
  });
  it('keeps doors, parking and collectibles out of buildings', () => {
    for (const p of city.pois) expect(nav.inside(p.x, p.z, 0.4), p.id).toBe(false);
    for (const s of city.slots) expect(nav.inside(s.x, s.z, 1), `${s.x},${s.z}`).toBe(false);
    for (const t of city.tags) expect(nav.inside(t.x, t.z, 0.4), `${t.x},${t.z}`).toBe(false);
  });
  it('keeps roads clear of buildings', () => {
    for (const e of city.edges) for (let t = 0; t <= e.len; t += 4) expect(nav.inside(e.x1 + e.dx * t, e.z1 + e.dz * t, 4), e.name).toBe(false);
  });
  it('has one connected road network', () => {
    const seen = new Set([0]), stack = [0];
    while (stack.length) for (const ei of city.nodes[stack.pop()!].edges) for (const n of [city.edges[ei].a, city.edges[ei].b]) if (!seen.has(n)) { seen.add(n); stack.push(n); }
    expect(seen.size).toBe(city.nodes.length);
  });
});

describe('terrain', () => {
  it('has raised sidewalks, flat roads and a sea', () => {
    expect(groundHeight(45, 0)).toBe(CURB);
    expect(groundHeight(0, 0)).toBe(0);
    expect(groundHeight(0, 45)).toBe(0);
    expect(isWater(-200, 450)).toBe(true);
    expect(isWater(-200, 340)).toBe(false);
  });
  it('separates the bridge deck from the water beneath it', () => {
    const mid = (BRIDGE.z0 + BRIDGE.z1) / 2;
    expect(groundHeight(BRIDGE.x, mid)).toBeGreaterThan(7);
    expect(groundHeight(BRIDGE.x, mid, 0)).toBeLessThan(-2);
  });
  it('names districts', () => {
    expect(districtAt(45, 0)).toBe('Downtown');
    expect(districtAt(90, 640)).toBe('Harbor Key');
  });
});

describe('navigation', () => {
  it('keeps freeway routes off the center barrier', () => {
    for (const [a, b] of [[[-418, 240], [-418, -200]], [[-200, -380], [380, -380]], [[425, -200], [425, 250]]]) {
      const r = nav.route(a[0], a[1], b[0], b[1]).slice(1, -1); expect(r.length).toBeGreaterThan(0);
      for (const p of r) if (Math.abs(p.z) < 290) expect(Math.abs(Math.abs(p.x) - 425)).toBeGreaterThan(5); else if (p.z < -350 && Math.abs(p.x) < 300) expect(Math.abs(p.z + 380)).toBeGreaterThan(5);
    }
  });
  it('leaves and enters fenced yards through the gate', () => {
    for (const y of city.yards) {
      const inX = y.e - 6, inZ = y.s - 12, gate = (r: { x: number; z: number }[]) => r.some((p, i) => i > 0 && (p.z - y.s) * (r[i - 1].z - y.s) < 0 && Math.abs(p.x + (r[i - 1].x - p.x) * ((y.s - p.z) / (r[i - 1].z - p.z)) - y.gate) < 6);
      expect(gate(nav.route(inX, inZ, -200, 45))).toBe(true); expect(gate(nav.route(-200, 45, inX, inZ))).toBe(true);
    }
    expect(city.yards.length).toBeGreaterThanOrEqual(2);
  });
  it('routes across the city and out to the island', () => {
    const r = nav.route(-300, -270, 90, 610);
    expect(r.length).toBeGreaterThan(4);
    expect(r.at(-1)).toEqual({ x: 90, z: 610 });
  });
  it('blocks sight through buildings', () => {
    expect(nav.clear(45, -40, 45, 40)).toBe(false);
    expect(nav.clear(0, -40, 0, 40)).toBe(true);
  });
  it('never shows green both ways', () => {
    for (const n of city.nodes.filter((q) => q.light)) for (let t = 0; t < 26; t += 0.5)
      expect(nav.signal(n, true, t) !== 'red' && nav.signal(n, false, t) !== 'red').toBe(false);
  });
  it('finds free ground beside a building', () => {
    const b = city.buildings.find((q) => q.w > 20)!;
    const f = freeSpot(city.buildings, b.x, b.z, 1);
    expect(nav.inside(f.x, f.z, 0.9)).toBe(false);
  });
});
