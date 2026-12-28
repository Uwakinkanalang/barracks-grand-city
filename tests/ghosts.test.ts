import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { chance, seeded } from '../src/core/math';
import { ChaseBrain, TrafficBrain } from '../src/game/drivers';
import { Npc } from '../src/game/npc';
import { Physics, STEP } from '../src/game/physics';
import { Passengers } from '../src/game/passengers';
import { Traffic, filled } from '../src/game/traffic';
import { Vehicle } from '../src/game/vehicle';
import { Streets } from '../src/net/streets';
import { mint, someone, wearCap, type Look } from '../src/render/characters';
import { specOf } from '../src/render/vehicles';
import { generateCity } from '../src/world/citymap';
import { Nav } from '../src/world/nav';
import { createStreets } from '../server/streets.mjs';
import { setupCars } from './cars';
import { setup } from './people';

const city = generateCity(), nav = new Nav(city);
beforeAll(async () => { await Promise.all([setup(), setupCars()]); await RAPIER.init(); }, 60000);
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'performance'] }); vi.setSystemTime(1e12); }); afterEach(() => { vi.useRealTimers(); });
const quiet = () => new Proxy({}, { get: () => () => {} }) as any;

/** A small city in the middle, and any number of players' games around it. Every message goes through the real rules of the server. */
function town(...at: [string, number, number][]) {
  const online = new Map<string, any>(), games = new Map<string, any>(), post: [string, any][] = [], S = createStreets({ online, send: (id: string, m: any) => { post.push([id, JSON.parse(JSON.stringify(m))]); } });
  const mail = () => { for (const [id, m] of post.splice(0)) games.get(id)?.streets.hear(m); };
  for (const [id, x, z] of at) {
    const phys = new Physics({ ...city, ground: [], buildings: [], props: [] } as any, []), log: any = { boom: 0, crimes: [], shots: 0, alarms: 0, exits: 0 }, looks = new WeakMap<Vehicle, Look>();
    const g: any = { mode: 'play', time: 10, hour: 12, city, nav, phys, log, vehicles: [], npcs: [], lastOwned: null, returnTo: { x, z }, scene: new THREE.Scene(), sky: { rain: 0 }, surface: () => 0.02, hoops: { ball: null }, fx: quiet(), hud: quiet(), pickups: quiet(), audio: { ...Object.fromEntries(['yelp', 'crash', 'punch', 'whoosh', 'strike'].map((k) => [k, () => {}])), shot: () => log.shots++ }, flash() {}, stat() {}, after() {}, crime: (k: string) => log.crimes.push(k), alarm: () => log.alarms++, cam: { yaw: 0, pos: new THREE.Vector3(x, 2, z) } };
    g.drive = { nav, time: 0, obstacles: [], honk() {} }; g.player = { x, y: 0, z, interior: null, inst: '', guest: null, vehicle: null, aboard: null, alive: true, get ride() { return this.vehicle; }, get wheel() { return this.vehicle; }, exit() { log.exits++; this.vehicle = null; } };
    g.police = { units: [], heli: null, airframe: () => ({}), hover: vi.fn(), ground: vi.fn() }; g.combat = { explode: () => log.boom++ };
    g.crew = (v: Vehicle) => { let l = looks.get(v); if (!l) looks.set(v, (l = mint(someone('ped')))); return l; }; g.setCrew = (v: Vehicle, l: Look) => looks.set(v, l);
    g.spawnVehicle = (k: string, c: string, x: number, z: number, h: number) => { const v = new Vehicle(phys, specOf(k), c, x, z, h); g.vehicles.push(v); return v; }; g.removeVehicle = (v: Vehicle) => { if (v === g.player.ride || (v.ghost && !g.streets.claim(v))) return; const i = g.vehicles.indexOf(v); if (i >= 0) { g.vehicles.splice(i, 1); v.dispose(); } };
    g.net = { on: true, me: id, here: '', remotes: new Map(), send: (m: any) => (S.on as any)[m.t]?.(online.get(id), JSON.parse(JSON.stringify(m))) }; g.traffic = new Traffic(g); g.streets = new Streets(g); games.set(id, g); online.set(id, { id, state: [x, 0, z, 0, 0, 0, 0, 0, 0, 0, 0, x, z] });
  }
  const seeEachOther = () => { for (const [id, g] of games) { g.net.remotes.clear(); for (const [o, h] of games) if (o !== id && online.has(o)) g.net.remotes.set(o, { id: o, x: h.player.x, z: h.player.z, inst: '', part: (...a: any[]) => g.part?.(o, ...a) || null, car: g.drives || null }); const c = online.get(id); if (c) { c.state[0] = g.player.x; c.state[2] = g.player.z; } } };
  /** Let time go by, for everyone. */
  const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 1 / 30) { vi.advanceTimersByTime(1000 / 30); seeEachOther(); for (const [id, g] of games) if (online.has(id)) { g.time += 1 / 30; each?.(); for (let i = 0; i < 2; i++) { for (const v of g.vehicles) { if (v.brain && v.driver === 'ai') v.brain.drive(v, STEP); v.preStep(false); } g.phys.world.step(); for (const v of g.vehicles) v.postStep(); } g.streets.update(1 / 30); g.npcs = g.npcs.filter((n: Npc) => !n.gone); } if (Math.round(t * 30) % 2 === 0) S.tick(); mail(); } };
  const quit = (id: string) => { online.delete(id); S.gone(id); mail(); }; return { games, online, run, quit, S, mail, A: games.get(at[0][0]), B: games.get(at[1]?.[0]) };
}
/** A place on a road, and a car driving along it by itself. */
const road = city.edges.find((e) => e.traffic && e.len > 60 && Math.hypot(TrafficBrain.lanePoint(e, 1, 0, 20).x, TrafficBrain.lanePoint(e, 1, 0, 20).z) < 220)!, on = TrafficBrain.lanePoint(road, 1, 0, 20);
const cruise = (g: any, id = 'taxi', color = '#e0a11b') => { const v: Vehicle = g.spawnVehicle(id, color, on.x, on.z, on.heading); v.driver = 'ai'; v.brain = new TrafficBrain(g.drive, road, 1, 0, 20); v.setSpeed(6); return v; };
const two = () => town(['a', on.x + 12, on.z + 12], ['b', on.x - 14, on.z - 10]);

describe('the same word, the same person', () => {
  it('in every game, down to the last button', () => { for (const k of ['ped', 'beach', 'cop', 'swat', 'gang', 'boss', 'rider']) for (let i = 1; i < 12; i++) { const { code: a, ...x } = mint(`${k}:${i * 7919}`), { code: b, ...y } = mint(`${k}:${i * 7919}`); expect(x).toEqual(y); expect(a).toBe(b); } });
  it('and other words give other people', () => { const l = new Set(Array.from({ length: 200 }, (_, i) => JSON.stringify([...mint(`ped:${i + 1}`).pal]))); expect(l.size).toBeGreaterThan(190); });
  it('a cap is part of the word', () => { const l = mint('ped:4242'); wearCap(l); expect(l.code).toBe('rider:4242'); expect(mint(l.code!).parts).toEqual(l.parts); expect([...mint(l.code!).pal]).toEqual([...l.pal]); });
  it('chance goes back to being chance afterwards', () => { const a = seeded(5, () => [chance(), chance()]), b = seeded(5, () => [chance(), chance()]); expect(a).toEqual(b); expect(() => seeded(5, () => { throw new Error('x'); })).toThrow(); expect(chance()).not.toBe(chance()); });
  it('everyone made up for the streets has one', () => { for (const k of ['ped', 'cop', 'gang', 'boss', 'swat', 'thief', 'actor'] as const) expect(new Npc(k, 0, 0).look.code, k).toMatch(/^[a-z]{2,8}:\d{1,10}$/); });
});

describe('a car somebody wants to lift', () => {
  it('is known to the city at once, also when nobody else is around, and for as long as it is held', () => { const t = town(['a', on.x + 12, on.z + 12]), g = t.A, v = g.spawnVehicle('marlowe', '#c33', on.x + 14, on.z + 12, 0), ids = () => t.S.around(v.x, v.z, 9).map((k: any) => k.id); t.run(0.5); expect(ids()).toEqual([]); const id = g.streets.announce(v); expect(id).toBe(v.tag); expect(ids()).toEqual([id]); g.feats = { load: v }; t.run(1); expect(ids()).toEqual([id]); g.feats.load = null; t.run(2); expect(ids()).toEqual([]); });
  it('may be one that is parked', () => { const t = town(['a', 20, 10], ['b', 45, -15]); t.A.time = 0; for (let i = 0; i < 60; i++) (t.A.traffic as any).parked(); const v = t.A.vehicles.find((q: Vehicle) => t.A.traffic.still(q))!; t.run(0.3); const id = t.A.streets.announce(v); t.run(0.3); expect(t.S.around(v.x, v.z, 3).map((k: any) => k.id)).toContain(id); });
});
describe('parked cars', () => {
  it('are in the same spots for everyone, without a word being said', () => {
    const t = town(['a', 20, 10], ['b', 45, -15]), list = (g: any) => new Map<string, string>(g.vehicles.map((v: Vehicle) => [`${v.x.toFixed(0)},${v.z.toFixed(0)}`, v.spec.id + v.color])); for (const g of [t.A, t.B]) { g.time = 0; for (let i = 0; i < 60; i++) (g.traffic as any).parked(); }
    const a = list(t.A), b = list(t.B); expect(a.size).toBeGreaterThan(15); let both = 0; for (const [k, v] of a) if (b.has(k)) { both++; expect(b.get(k)).toBe(v); } expect(both).toBeGreaterThan(a.size * 0.6); // the nearest ones, and both stand near each other
    const near = (g: any) => [...list(g).keys()].filter((k) => { const [x, z] = k.split(',').map(Number); return Math.hypot(x - 32, z + 2) < 60; }).sort(); expect(near(t.A)).toEqual(near(t.B)); expect(near(t.A).length).toBeGreaterThan(1);
  });
  it('fill about half of the spots', () => { const n = city.slots.filter((_, i) => filled(i)).length / city.slots.length; expect(n).toBeGreaterThan(0.48); expect(n).toBeLessThan(0.62); });
  it('one that is driven away leaves its spot in every game, and is seen driving', () => {
    const t = town(['a', 20, 10], ['b', 45, -15]); for (const g of [t.A, t.B]) { g.time = 0; for (let i = 0; i < 60; i++) (g.traffic as any).parked(); g.time = 10; } t.run(0.5); expect(t.B.streets.ghosts.size).toBe(0); // nobody needs to be told about cars that just stand there
    const v = t.A.vehicles.find((q: Vehicle) => Math.hypot(q.x - 32, q.z + 2) < 60 && q.spec.kind !== 'moto')!, x = v.x, z = v.z, at = (g: any) => g.vehicles.filter((q: Vehicle) => Math.hypot(q.x - x, q.z - z) < 2).length; expect(at(t.B)).toBe(1);
    v.teleport(on.x, on.z, on.heading); (t.A.traffic as any).parked(); t.run(1.5); expect(at(t.A)).toBe(0); expect(at(t.B)).toBe(0); expect(t.B.streets.ghosts.size).toBe(1); (t.B.traffic as any).parked(); expect(at(t.B)).toBe(0); const q = [...t.B.streets.ghosts.values()][0] as any; expect(Math.hypot(q.car.x - on.x, q.car.z - on.z)).toBeLessThan(1); expect(q.car.driver).toBe('none');
  });
});

describe('one street for two players', () => {
  it('a car one game drives is the same car in the other: model, colour, driver and place', () => { const t = two(), v = cruise(t.A); let off = 0; t.run(1); t.run(3, () => { const w = t.B.vehicles[0]; if (w) off = Math.max(off, Math.hypot(w.x - v.x, w.z - v.z)); }); expect(t.B.vehicles).toHaveLength(1); const w = t.B.vehicles[0]; expect([w.spec.id, w.color, w.driver]).toEqual(['taxi', '#e0a11b', 'ai']); expect(t.B.crew(w).code).toBe(t.A.crew(v).code); expect(Math.hypot(v.x - on.x, v.z - on.z)).toBeGreaterThan(8); expect(off).toBeLessThan(5); /* a quarter of a second behind */ expect(w.speed).toBeCloseTo(v.speed, -1); expect(t.A.vehicles).toHaveLength(1); });
  it('moves smoothly, without jumps', () => { const t = two(); cruise(t.A); t.run(1.5); let last = -1, x = 0, z = 0, worst = 0; t.run(3, () => { const w = t.B.vehicles[0]; if (last === t.B.time) return; const d = Math.hypot(w.x - x, w.z - z); if (last >= 0) worst = Math.max(worst, d); last = t.B.time; x = w.x; z = w.z; }); expect(worst).toBeLessThan(0.9); });
  it('people look the same and walk along', () => { const t = two(), n = new Npc('ped', on.x + 6, on.z); n.state = 'walk'; n.rig.speed = 1.4; t.A.npcs.push(n); t.run(4, () => { n.x += 1.4 / 60; }); const q = t.B.npcs[0]; expect(t.B.npcs).toHaveLength(1); expect(q.look.code).toBe(n.look.code); expect(Math.hypot(q.x - n.x, q.z - n.z)).toBeLessThan(1); expect(q.state).toBe('walk'); expect(q.rig.speed).toBeCloseTo(1.4); });
  it('a police chase is there for everyone: siren, car, officers, their guns', () => {
    const t = two(), v = cruise(t.A, 'cruiser', '#20242c'); v.siren = 1; v.brain = Object.assign(Object.create(ChaseBrain.prototype), { drive() {} }); const n = new Npc('cop', on.x + 5, on.z + 3); n.weapon = n.rig.weapon = 'pistol'; n.state = 'fight'; n.rig.aim = 1; t.A.npcs.push(n); t.run(1.5); const w = t.B.vehicles[0], q = t.B.npcs[0]; expect([w.spec.id, w.siren]).toEqual(['cruiser', 1]); expect([q.kind, q.weapon, q.rig.aim, q.look.code]).toEqual(['cop', 'pistol', 1, n.look.code]);
    n.shots++; t.run(1); expect(t.B.log.shots).toBe(1); n.shots++; n.shots++; t.run(1); expect(t.B.log.shots).toBeGreaterThan(1); expect(t.A.log.shots).toBe(0);
  });
  it('the helicopter too, until it flies off', () => { const t = two(); t.A.police.heli = { x: on.x, y: 40, z: on.z, h: 0, tx: 0, ty: 0, tz: 0 }; t.run(1); expect(t.B.streets.helis.size).toBe(1); expect(t.B.police.hover).toHaveBeenCalled(); expect(t.B.police.hover.mock.lastCall[1][1]).toBeCloseTo(40); t.A.police.heli = null; t.run(1); expect(t.B.streets.helis.size).toBe(0); expect(t.B.police.ground).toHaveBeenCalledTimes(1); });
  it('says nothing while nobody is near, and forgets what was far away', () => { const t = town(['a', on.x + 12, on.z + 12], ['b', on.x + 900, on.z]), sent: any[] = [], was = t.A.net.send; t.A.net.send = (m: any) => { sent.push(m); was(m); }; cruise(t.A); t.run(2.5); expect(sent.length).toBeLessThan(5); expect(sent.every((m) => m.t === 'w' && !m.e)).toBe(true); t.B.player.x = on.x; t.run(1.5); expect(t.B.vehicles).toHaveLength(1); t.B.player.x = on.x + 900; t.run(1.5); expect(t.B.vehicles).toHaveLength(0); expect(t.A.vehicles).toHaveLength(1); });
  it('what disappears for one disappears for the other', () => { const t = two(), v = cruise(t.A), n = new Npc('ped', on.x + 6, on.z); t.A.npcs.push(n); t.run(1.5); expect([t.B.vehicles.length, t.B.npcs.length]).toEqual([1, 1]); t.A.removeVehicle(v); n.gone = true; t.run(1.5); expect([t.B.vehicles.length, t.B.npcs.length]).toEqual([0, 0]); });
  it('a burning car blows up once in each game', () => { const t = two(), v = cruise(t.A); t.run(1.5); v.hp = 0; t.run(0.8); expect(t.B.vehicles[0].hp).toBe(0); v.dead = true; t.run(1); expect(t.B.vehicles[0].dead).toBe(true); expect(t.B.log.boom).toBe(1); t.run(1); expect(t.B.log.boom).toBe(1); });
});

describe('taking over', () => {
  it('stealing a car the other game looked after: still one car, now moved from here', () => { const t = two(), v = cruise(t.A); t.run(1.5); const w = t.B.vehicles[0]; expect(t.B.streets.claim(w)).toBe(true); expect(w.remote).toBe(''); expect(w.brain).toBeInstanceOf(TrafficBrain); expect(w.speed).toBeGreaterThan(1); t.run(0.3); expect(v.remote).toBe('b'); expect(v.brain).toBeNull(); w.driver = 'none'; w.brain = null; w.teleport(on.x + 3, on.z + 1, 0); t.run(1.5); expect(t.A.vehicles).toEqual([v]); expect(t.B.vehicles).toEqual([w]); expect(Math.hypot(v.x - w.x, v.z - w.z)).toBeLessThan(0.2); expect(v.driver).toBe('none'); });
  it('everyone knows whose game moves it', () => { const t = two(); cruise(t.A); t.A.npcs.push(new Npc('ped', on.x + 5, on.z)); t.run(1); expect(t.B.vehicles[0].remote).toBe('a'); expect([...t.B.streets.ghosts.values()].map((q: any) => q.host)).toEqual(['a', 'a']); });
  it('a car its thief gets into goes on as that player\'s car, and never blinks', () => { const t = two(), v = cruise(t.A); t.run(1.5); const w: Vehicle = t.B.vehicles[0]; w.driver = 'none'; t.B.streets.claim(w); w.brain = null; w.setSpeed(0); t.B.player.x = w.x + 1; t.B.player.z = w.z; t.run(1); w.driver = 'player'; t.B.player.vehicle = w; t.run(0.3); expect(t.A.vehicles).toEqual([v]); /* their own message about the car may come a moment later */ expect(t.A.streets.hand('b', v.spec, v.color, w.x, w.z)).toBe(v); expect(v.ghost).toBeNull(); expect(v.driver).toBe('ai'); t.run(2); expect(t.A.vehicles).toEqual([v]); });
  it('a car that is gone for good is not kept for them', () => { const t = two(), v = cruise(t.A); void v; t.run(1.5); const w: Vehicle = t.B.vehicles[0]; w.driver = 'none'; t.B.streets.claim(w); w.brain = null; t.run(1); t.B.removeVehicle(w); t.run(1.5); expect(t.A.vehicles).toEqual([]); });
  it('a car a player got out of stays the one car it was', () => { const t = two(), left: Vehicle = t.B.spawnVehicle('taxi', '#e0a11b', on.x, on.z, 0); left.puppet('a'); left.driver = 'none'; let asked: any[] = []; t.B.part = (...a: any[]) => { asked = a; return left; }; const v: Vehicle = t.A.spawnVehicle('taxi', '#e0a11b', on.x, on.z, 0); v.stolen = true; t.run(1.5); expect(asked.slice(0, 3)).toEqual(['a', 'taxi', '#e0a11b']); expect(t.B.vehicles).toEqual([left]); expect(left.ghost).not.toBeNull(); });
  it('also when the news of the car comes before the news that they got out', () => { const t = two(), left: Vehicle = t.B.spawnVehicle('taxi', '#e0a11b', on.x, on.z, 0); left.puppet('a'); t.B.drives = left; const v: Vehicle = t.A.spawnVehicle('taxi', '#e0a11b', on.x, on.z, 0); v.stolen = true; t.run(0.5); expect(t.B.vehicles).toEqual([left]); t.B.drives = null; t.B.part = () => left; t.run(0.5); expect(t.B.vehicles).toEqual([left]); expect(left.ghost).not.toBeNull(); });
  it('an officer in a chase stays with their own game, which hears of the blow', () => { const t = two(), n = new Npc('cop', on.x + 5, on.z + 3); n.weapon = 'pistol'; n.state = 'fight'; n.persistent = true; t.A.npcs.push(n); t.run(1.5); const q: Npc = t.B.npcs[0], hp = n.hp; q.hurt(t.B, 20, 'player', 1, 0); expect(q.ghost).not.toBeNull(); expect(t.B.log.crimes).toEqual(['officer']); t.run(1); expect(n.hp).toBeCloseTo(hp - 20, 0); expect(q.hp).toBe(Math.ceil(n.hp)); });
  it('a gang in the street fights back at whoever hits them, also when another game looked after them, and their friends help', () => {
    const t = two(), crew = [0, 2, 4].map((d) => { const n = new Npc('gang', on.x + 5 + d, on.z + 3); n.persistent = n.loose = true; return n; }); t.A.npcs.push(...crew); t.run(1.5); const own = t.B.npcs as Npc[]; expect(own.map((n) => [n.state, !!n.ghost])).toEqual([['guard', true], ['guard', true], ['guard', true]]); own[0].hurt(t.B, 10, 'player', 1, 0); t.run(1.5);
    expect(own.map((n) => [n.state, n.alerted, !!n.ghost]), 'now with the one who hit them').toEqual([['fight', true, false], ['fight', true, false], ['fight', true, false]]); expect(own[0].hp).toBe(70); expect(crew.every((n) => !!n.ghost), 'and not with the other').toBe(true); expect([t.A.npcs.length, t.B.npcs.length]).toEqual([3, 3]); for (const n of own) n.hurt(t.B, 500, 'player', 1, 0); t.run(1.5); expect(crew.map((n) => n.state), 'so the event they belong to knows how it ended').toEqual(['dead', 'dead', 'dead']);
  });
  it('a gang in somebody\'s mission stays there', () => { const t = two(), n = new Npc('gang', on.x + 5, on.z + 3); n.persistent = true; t.A.npcs.push(n); t.run(1.5); const q: Npc = t.B.npcs[0]; q.hurt(t.B, 10, 'player', 1, 0); t.run(1); expect(q.ghost).not.toBeNull(); expect(n.hp).toBeCloseTo(70, 0); });
  it('someone who is hit is hurt once, and falls in both games', () => { const t = two(), n = new Npc('ped', on.x + 5, on.z + 3); t.A.npcs.push(n); t.run(1.5); const q: Npc = t.B.npcs[0]; q.hurt(t.B, 500, 'player', 1, 0); expect(q.ghost).toBeNull(); expect(q.state).toBe('dead'); t.run(1.5); expect(n.ghost).not.toBeNull(); expect(n.state).toBe('dead'); expect([t.A.npcs.length, t.B.npcs.length]).toEqual([1, 1]); });
  it('when a player leaves the city, the cars around the others drive on', () => { const t = two(), v = cruise(t.A), n = new Npc('ped', on.x - 6, on.z); n.state = 'walk'; t.A.npcs.push(n); t.run(1.5); void v; t.quit('a'); t.run(1); const w = t.B.vehicles[0]; expect(w.remote).toBe(''); expect(w.brain).toBeInstanceOf(TrafficBrain); expect(w.speed).toBeGreaterThan(1); expect(t.B.npcs[0].ghost).toBeNull(); expect(t.B.streets.ghosts.size).toBe(0); });
  it('a car nobody here looks at any more goes to a player who does', () => { const t = two(), v = cruise(t.A); t.run(1.5); expect(t.A.streets.pass(v)).toBe(true); t.run(0.3); expect(v.remote).toBe('b'); expect(t.B.vehicles[0].remote).toBe(''); const alone = town(['a', on.x, on.z], ['b', on.x + 900, on.z]), u = cruise(alone.A); alone.run(1); expect(alone.A.streets.pass(u)).toBe(false); });
  it('driving into one makes it part of this game just before the two touch', () => {
    const t = two(), v: Vehicle = t.A.spawnVehicle('marlowe', '#336699', on.x, on.z, 0); v.driver = 'none'; v.stolen = true; t.run(1.5); const w: Vehicle = t.B.vehicles[0], me: Vehicle = t.B.spawnVehicle('brawler', '#aa2222', on.x, on.z - 16, 0); me.driver = 'player'; t.B.player.vehicle = me; let gap = 0, was = true; me.setSpeed(14);
    t.run(1.6, () => { const ghost = !!w.ghost; if (was && !ghost) { gap = w.z - me.z - (w.spec.len + me.spec.len) / 2; } was = ghost; }); expect(was).toBe(false); expect(gap).toBeGreaterThan(0); expect(gap).toBeLessThan(5); expect(w.z - on.z).toBeGreaterThan(1); t.run(1); expect(Math.hypot(v.x - w.x, v.z - w.z)).toBeLessThan(0.6);
  });
  it('one that cannot be taken over is hit from a distance', () => { const t = two(), v: Vehicle = t.A.spawnVehicle('cruiser', '#20242c', on.x, on.z, 0); v.persistent = true; t.run(1.5); const w: Vehicle = t.B.vehicles[0], hp = v.hp; expect(t.B.streets.claim(w)).toBe(false); t.B.streets.strike(w, 30); t.run(0.6); expect(v.hp).toBeLessThan(hp - 25); expect(w.ghost).not.toBeNull(); });
  it('leaving the city clears the street of everyone else\'s things', () => { const t = two(), own = cruise(t.B, 'pip', '#ffffff'); cruise(t.A); t.A.npcs.push(new Npc('ped', on.x + 6, on.z)); t.run(1.5); expect(t.B.vehicles.length).toBe(2); t.B.streets.reset(); t.B.npcs = t.B.npcs.filter((n: Npc) => !n.gone); expect(t.B.vehicles).toEqual([own]); expect(t.B.npcs).toEqual([]); });
});

describe('who rides along', () => {
  it('the same people sit in the back of a jeepney in both games', () => { const t = two(), v = cruise(t.A, 'jeepney', '#c8372c'); t.run(1.5); const on_ = (g: any, q: Vehicle) => new Passengers((k) => g.crew(k).code || '').on(q).map((p) => [p.who.look.code, p.seat.x, p.seat.z]); const a = on_(t.A, v); expect(a.length).toBeGreaterThan(1); expect(on_(t.B, t.B.vehicles[0])).toEqual(a); });
});
