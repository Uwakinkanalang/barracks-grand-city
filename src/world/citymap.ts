import { COURT, FENCE, GATE } from '../../server/hoops.mjs';
import LIFE from '../game/life.json';
import { plazaThings } from './plaza';
import { Rng, smooth, clamp01 } from '../core/math';
import { EDSA, LAND, RING, STREETS as LANES, coastShift, crossing, landHeight, meeting, onPavement, outside, quarterAt, riverDepth, type Quarter } from './land';
import { houses, type House } from './barrio';
import { addresses } from './addresses';
import { streetside } from './streetside';
import type { Cable } from './wires';
import { railPosts, type Post } from './metro';
import { hallPosts, inStairs, stationBoards, stationSpots } from './stations';
import { kerbside } from './kerbside';
import { placeLife, placePoles } from './wires';

/** Metres. x = east, z = south, y = up. */
export const PITCH = 90, NX = 8, NZ = 7, ROAD_HALF = 8, WALK_W = 4, CURB = 0.15;
export const BLOCK_HALF = PITCH / 2 - ROAD_HALF; // 37, includes the sidewalk
export const LOT_HALF = BLOCK_HALF - WALK_W; // 33
export const roadX = (i: number) => (i - 4) * PITCH;
export const roadZ = (j: number) => (j - 3.5) * PITCH;
export const blockX = (c: number) => (c - 3.5) * PITCH;
export const blockZ = (r: number) => (r - 3) * PITCH;
export const CITY_X = roadX(NX), CITY_Z = roadZ(NZ);
export const WATER_Y = -1.1;
export const BOUNDS = { minX: -LAND.x + 4, maxX: LAND.x - 4, minZ: LAND.north + 4, maxZ: 760 };
export const ISLAND = { x: 90, z: 625, rx: 95, rz: 75 };
export const BRIDGE = { x: 90, z0: 335, z1: 556, half: 7 };

export type RoadKind = 'avenue' | 'street' | 'freeway' | 'bridge' | 'lane' | 'boulevard' | 'road';
export interface RNode { id: number; x: number; z: number; edges: number[]; light: boolean; phase: number; r: number }
export interface REdge {
  id: number; a: number; b: number; x1: number; z1: number; x2: number; z2: number; len: number; dx: number; dz: number;
  half: number; lanes: number[]; speed: number; kind: RoadKind; name: string; traffic: boolean;
  /** Outside EDSA: which street this is a piece of, and whether that one runs north to south. */ s?: number; ns?: boolean;
}
/** Does this road run north to south, more or less? */
export const northSouth = (e: REdge) => e.ns ?? Math.abs(e.dz) > 0.5;
export type BlockType = 'H' | 'A' | 'D' | 'C' | 'I' | 'P' | 'B' | 'PD' | 'HO' | 'DL' | 'GS' | 'PK' | 'GR' | 'HQ' | 'PL' | 'SP';
export type District = 'Quezon City' | 'Mandaluyong' | 'Taguig' | 'Quiapo' | 'Ermita' | 'Makati' | 'Pasay' | 'Intramuros' | 'Malate' | 'Corregidor' | 'EDSA' | 'Manila Bay' | Quarter;

/** Facade texture layers, see render/textures.ts */
export const F = { glass: 0, darkGlass: 1, ribbon: 2, brick: 3, stucco: 4, deco: 5, stone: 6, metal: 7, siding: 8, shop: 9, plain: 10, roof: 11, garage: 12, balcony: 13, /** Corrugated roofing. */ yero: 14 } as const;

export interface Building {
  x: number; z: number; w: number; d: number; h: number; y: number; layer: number; ground: number; tint: string; seed: number;
  roof: 'flat' | 'gable' | 'none' | 'parapet'; solid: boolean; block: number; ac: boolean; /** The wall with the shop's name on it: 0 faces +z, 1 faces -z. */ front?: 0 | 1; /** Has a wide front door of this colour in the middle of its +z side. */ entry?: string;
}
export type PropType = 'lamp' | 'palm' | 'tree' | 'bush' | 'bench' | 'bin' | 'hydrant' | 'cone' | 'dumpster' | 'container' | 'tank' | 'pump' | 'barrel' | 'crate' | 'umbrella' | 'fence' | 'hedge' | 'barrier' | 'antenna' | 'watertower' | 'newsbox' | 'planter' | 'table' | 'lounger' | 'pole' | 'trafo' | 'drum' | 'cart' | 'monobloc' | 'laundry' | 'watertank' | 'atm';
export interface Prop { type: PropType; x: number; y: number; z: number; rot: number; s: number; c?: string; len?: number; /** Stands in the wider city. */ out?: boolean }
export type PoiType = 'hq' | 'gun' | 'clothes' | 'food' | 'store' | 'dealer' | 'garage' | 'police' | 'hospital' | 'property' | 'atm' | 'mission' | 'npc' | 'home' | 'hotel' | 'gym' | 'work' | 'court' | 'station' | 'salon' | 'event' | 'pets' | 'flats';
export interface Poi { id: string; type: PoiType; name: string; x: number; z: number; rot: number; /** One of many alike: on a map only close by, or once it is somebody's own. */ quiet?: boolean }
export interface Slot { x: number; z: number; rot: number; pool: 'street' | 'lot' | 'work' | 'lux' | 'side' | 'toda' | 'motor' }
export interface SignDef { text: string; x: number; y: number; z: number; rot: number; w: number; h: number; color: string; style: 'neon' | 'board' | 'road' | 'ad' | 'plate'; /** Hangs out over the pavement and is read from both sides. */ blade?: boolean; /** Drawn with a little less detail, to leave room for the others. */ small?: boolean }
export interface LampLight { x: number; y: number; z: number; color: string; size: number; reach: number }
export interface GroundRect { x: number; z: number; w: number; d: number; y: number; type: 'walk' | 'grass' | 'tile' | 'yard' | 'asphalt' | 'sand' | 'wood' | 'pool' }
export interface Ramp { x: number; z: number; rot: number; w: number; len: number; h: number }

export interface CityData {
  nodes: RNode[]; edges: REdge[]; types: BlockType[]; buildings: Building[]; props: Prop[]; pois: Poi[]; slots: Slot[];
  signs: SignDef[]; lights: LampLight[]; ground: GroundRect[]; ramps: Ramp[]; tags: { x: number; y: number; z: number }[]; yards: Yard[]; /** Columns and other bare structures, solid but without walls. */ posts: Post[]; /** The houses of the wider city, which may stand at any angle. */ houses: House[]; /** The wires along its streets. */ lines: Cable[];
}
/** A fenced block with a single way in on its south side. */
export interface Yard { w: number; e: number; n: number; s: number; gate: number }

/** The family houses for sale in the north-west: the north side of a block from west to east, then its south side. An empty one has a door of its own further down. */
const VILLAGE: [number, number, string][] = [[0, 0, 'narra molave yakal kamagong akasya banaba'], [1, 0, 'gumamela santan kalachuchi rosal - camia'], [2, 0, 'ilang dama cadena bougain talisay mahogany'], [0, 1, 'mangga santol langka bayabas kaimito duhat'], [2, 1, 'guyabano atis balimbing chico makopa aratiles'], [1, 2, 'niyog anahaw kawayan mabolo - lansones']];
const LAYOUT: BlockType[][] = [
  ['H', 'H', 'H', 'A', 'I', 'I', 'HQ', 'I'],
  ['H', 'SP', 'H', 'A', 'GS', 'I', 'I', 'I'],
  ['A', 'H', 'A', 'D', 'D', 'PK', 'I', 'GR'],
  ['C', 'C', 'PL', 'D', 'D', 'D', 'HO', 'A'],
  ['GS', 'C', 'C', 'D', 'PD', 'D', 'C', 'A'],
  ['A', 'C', 'C', 'P', 'P', 'C', 'DL', 'GS'],
  ['B', 'B', 'PK', 'B', 'B', 'B', 'C', 'B'],
];
// Metro Manila, squeezed: Manila Bay lies to the south, Quezon City to the north, and EDSA runs around it all.
const AVENUES = ['Recto Ave', 'España Blvd', 'P. Burgos Ave', 'United Nations Ave', 'Quirino Ave', 'P. Ocampo St', 'Buendia Ave', 'Libertad St', 'Arnaiz Ave'];
const STREETS = ['Shaw Blvd', 'Kalayaan Ave', 'Makati Ave', 'Chino Roces Ave', 'Osmeña Hwy', 'Taft Ave', 'Mabini St', 'Roxas Blvd'];

export function bridgeY(z: number) {
  const t = clamp01((z - BRIDGE.z0) / (BRIDGE.z1 - BRIDGE.z0));
  return 0.12 + 4.2 * (1 - Math.cos(t * Math.PI * 2));
}
export function islandDist(x: number, z: number) {
  return Math.hypot((x - ISLAND.x) / ISLAND.rx, (z - ISLAND.z) / ISLAND.rz);
}
/** Height of the walkable surface. `y` picks between the bridge deck and whatever lies beneath it. */
export function groundHeight(x: number, z: number, y = 100): number {
  if (x > 1500) return 0; // interior rooms live far off the map
  if (Math.abs(x - BRIDGE.x) < BRIDGE.half && z > BRIDGE.z0 && z < BRIDGE.z1) {
    const b = bridgeY(z);
    if (y > b - 2.2) return b;
  }
  const far = outside(x, z); if (far) z -= coastShift(x);
  if (far && z < 345) return landHeight(x, z + coastShift(x), y);
  if (z > 323) {
    if (far && riverDepth(x, z + coastShift(x)) > 0) return Math.min(landHeight(x, z + coastShift(x), y), -((z - 345) / 40) * 1.1);
    const id = islandDist(x, z);
    if (id < 1.4) return 0.1 - smooth(0.86, 1.36, id) * 6;
    if (z < 345) return Math.abs(x) < 440 ? CURB : 0;
    if (z < 385) return (Math.abs(x) < 440 ? CURB : 0) - ((z - 345) / 40) * 1.1;
    return Math.max(-6, -0.95 - ((z - 385) / 55) * 5);
  }
  if (Math.abs(x) < CITY_X && Math.abs(z) < CITY_Z) {
    const fx = Math.abs(((x + CITY_X) % PITCH) - PITCH / 2), fz = Math.abs(((z + CITY_Z) % PITCH) - PITCH / 2);
    if (fx < BLOCK_HALF && fz < BLOCK_HALF) return CURB;
  }
  return 0;
}
/** Height of the surface as drawn: paving, lawns and driveways lie slightly above the slab beneath them. */
export function surfaceOf(ground: GroundRect[]) {
  const cells = new Map<number, GroundRect[]>(), key = (x: number, z: number) => Math.floor((x + CITY_X) / PITCH) * 100 + Math.floor((z + CITY_Z) / PITCH);
  for (const r of ground) if (r.type !== 'walk' && r.type !== 'wood') { const k = key(r.x, r.z); cells.set(k, [...(cells.get(k) || []), r]); }
  return (x: number, z: number, y = 100) => { const b = groundHeight(x, z, y); if (x > 1500) return 0.004; if (b === 0) return 0.011; if (b !== CURB) return b; let h = b; for (const r of cells.get(key(x, z)) || []) if (r.y > h && Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2) h = r.y; return h; };
}
export const isWater = (x: number, z: number) => x < 1500 && groundHeight(x, z) < WATER_Y - 0.25;

export function districtAt(x: number, z: number): District {
  if (islandDist(x, z) < 1.15) return 'Corregidor';
  if (z > 372) return 'Manila Bay';
  if (outside(x, z)) return quarterAt(x, z); if (Math.abs(x) > CITY_X + 20 || z < -CITY_Z - 20) return 'EDSA';
  if (z > 217) return x < -90 ? 'Intramuros' : x < 180 ? 'Malate' : 'Pasay';
  if (z < -45) return x >= 90 ? 'Taguig' : x < 0 ? 'Quezon City' : 'Mandaluyong';
  if (x < -90) return 'Quiapo';
  if (z > 90 && x < 90) return 'Ermita';
  return x < 180 ? 'Makati' : 'Pasay';
}

function buildRoads() {
  const nodes: RNode[] = [], edges: REdge[] = [];
  const node = (x: number, z: number, light = false, r = ROAD_HALF): number => {
    nodes.push({ id: nodes.length, x, z, edges: [], light, phase: 0, r });
    return nodes.length - 1;
  };
  const edge = (a: number, b: number, kind: RoadKind, name: string, traffic = true) => {
    const A = nodes[a], B = nodes[b], len = Math.hypot(B.x - A.x, B.z - A.z);
    const conf = {
      avenue: { half: 8, lanes: [2, 5.6], speed: 14 }, street: { half: 8, lanes: [2.3], speed: 11.5 },
      freeway: { half: 12, lanes: [3.4, 7.4], speed: 23 }, bridge: { half: 7, lanes: [3.2], speed: 14 }, lane: { half: 5, lanes: [2.3], speed: 8 },
      boulevard: { half: 10, lanes: [3.3, 7.1], speed: 15 }, road: { half: 5.5, lanes: [2.1], speed: 9 },
    }[kind];
    const e: REdge = { id: edges.length, a, b, x1: A.x, z1: A.z, x2: B.x, z2: B.z, len, dx: (B.x - A.x) / len, dz: (B.z - A.z) / len, kind, name, traffic, ...conf };
    edges.push(e); A.edges.push(e.id); B.edges.push(e.id);
    return e.id;
  };
  const g = (i: number, j: number) => j * (NX + 1) + i;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) node(roadX(i), roadZ(j), true);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) edge(g(i, j), g(i + 1, j), 'street', STREETS[j]);
  for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) edge(g(i, j), g(i, j + 1), 'avenue', AVENUES[i]);
  // Freeway loop around the west, north and east sides, joined to the grid in five places and to the streets outside in many more.
  const spots = new Map<number, number>(), loop = RING.map((p) => { const n = node(p.x, p.z, p.k !== undefined, p.k === undefined ? 1 : EDSA.half); if (p.k !== undefined) spots.set(p.k, n); return n; }), on = (x: number, z: number) => loop[RING.findIndex((p) => p.x === x && p.z === z)];
  for (let k = 0; k < loop.length - 1; k++) edge(loop[k], loop[k + 1], 'freeway', 'EDSA');
  edge(on(-425, 315), g(0, 7), 'street', 'Roxas Blvd'); edge(g(8, 7), on(425, 315), 'street', 'Roxas Blvd');
  edge(on(-425, 45), g(0, 4), 'street', 'Osmeña Hwy'); edge(g(8, 4), on(425, 45), 'street', 'Osmeña Hwy');
  edge(on(0, -380), g(4, 0), 'avenue', 'Quirino Ave');
  // The winding streets outside. Every bend is a small crossing of two pieces.
  const corner = (k: number) => { let n = spots.get(k); if (n === undefined) { const all = meeting(k), [x, z] = crossing(k); spots.set(k, (n = node(x, z, all.length > 2 && all.some((s) => s.kind !== 'road'), Math.max(...all.map((s) => s.half))))); } return n; };
  LANES.forEach((s, i) => { let a = corner(s.a); for (let k = 1; k < s.pts.length; k++) { const b = k < s.pts.length - 1 ? node(s.pts[k][0], s.pts[k][1], false, 1) : corner(s.b), e = edges[edge(a, b, s.kind as RoadKind, s.name)]; e.s = i; e.ns = s.ns; a = b; } });
  // Causeway and island drive carry no ambient traffic, but GPS and pursuits use them.
  const b0 = node(BRIDGE.x, BRIDGE.z1 + 6, false, 5), b1 = node(BRIDGE.x, 612, false, 5);
  edge(g(5, 7), b0, 'bridge', 'Corregidor Causeway', false); edge(b0, b1, 'lane', 'Malinta Drive', false);
  for (const n of nodes) {
    n.phase = ((Math.round(n.x / PITCH) + Math.round(n.z / PITCH)) & 1) * 13;
    if (n.edges.length < 3) n.light = false;
  }
  return { nodes, edges };
}

const PASTEL = ['#f2c9b8', '#bfe0dc', '#f4e2b8', '#e8b7c4', '#c7d7ee', '#f3efe4', '#f6cf9c'];
/** Paint on the older concrete buildings, faded by sun and rain. */
const FADED = ['#dccb9c', '#a9c4a4', '#dda489', '#9dbccb', '#d3cbb9', '#cfb06c'];
const NEON = ['#ff3d81', '#25e0ff', '#ffb020', '#9b5cff', '#3dffa2', '#ff5a36'];
const SHOP_NAMES = ['SARI-SARI NI INDAY', 'LUGAWAN SA KANTO', 'TAPSILOGAN 24 ORAS', 'PISO NET', 'BARBERYA NI MANOY', 'PANADERIA SAN ROQUE', 'UKAY-UKAY', 'VULCANIZING SHOP', 'BIGASAN NI KA TONYO', 'PARES AT MAMI', 'LOMI HOUSE', 'BULALUHAN', 'KTV BIRITAN', 'LABADA PER KILO', 'BOTIKA KALUSUGAN', 'SANGLAAN GINTO', 'ISAWAN SA KANTO', 'CARINDERIA NI MILA', 'TINDAHAN NI BEBANG', 'LOAD AT XEROX', 'KA BERTO HARDWARE', 'HOPIA HOUSE', 'TAHIAN NI ALING ROSA', 'GUPITAN BARKADA', 'SILOGAN NI KUYA', 'NGITI DENTAL CLINIC', 'MILK TEA TAMBAYAN', 'HALO-HALO CORNER', 'TARPAULIN PRINTING', 'CELLPHONE REPAIR', 'LECHON NI LOLO', 'GULAYAN SA BAYAN', 'AIRCON REPAIR'];
const CUTS: Record<string, string> = { 'BARBERYA NI MANOY': 'Barberya ni Manoy', 'GUPITAN BARKADA': 'Gupitan Barkada' };
/** The hotels along the bay: every third front is one, and the shops between them live off their guests. Ids and names are those of game/life.json. */
const HOTELS = [['sampaguita', 'Hotel Sampaguita'], ['baybayin', 'Baybayin Suites'], ['muralla', 'Casa Muralla'], ['maya', 'The Maya Hotel'], ['takipsilim', 'Hotel Takipsilim'], ['perlasinn', 'Perlas Inn']];
const BAYSIDE = ['HALO-HALO CORNER', 'ISAWAN SA KANTO', 'MILK TEA TAMBAYAN', 'KTV BIRITAN', 'PARES AT MAMI', 'BOTIKA KALUSUGAN', 'LOMI HOUSE', 'SILOGAN NI KUYA', 'BULALUHAN', 'TAPSILOGAN 24 ORAS', 'CARINDERIA NI MILA', 'LUGAWAN SA KANTO'];

/** How far a sign hangs in front of its wall: just clear of the ledge and the trim above every shop. */
const PROUD = 0.38;
/** Slide posts and trees along the pavement until none stands between the street and a shop's name. */
function clearView(signs: SignDef[], props: Prop[], lights: LampLight[], pois: Poi[], slots: Slot[], posts: Post[]) {
  const wide: Partial<Record<PropType, number>> = { lamp: 0.25, palm: 0.45, tree: 2.1 }, shops = signs.filter((s) => s.style === 'neon' && s.y < 6 && !s.blade);
  for (const s of shops) for (const q of shops) { const dx = q.x - s.x, over = (s.w + q.w) / 2 + 0.25 - Math.abs(dx); if (q !== s && s.w > q.w && Math.abs(s.z - q.z) < 0.6 && over > 0) { q.w -= over; q.x += (Math.sign(dx) * over) / 2; } } // a name next to a bigger one makes room
  const hides = (p: Prop, x: number, z: number) => shops.some((s) => { const dx = x - s.x, dz = z - s.z, n = Math.sin(s.rot), c = Math.cos(s.rot), out = dx * n + dz * c; return out > 0 && out < 9 && Math.abs(dx * c - dz * n) < s.w / 2 + wide[p.type]! * p.s; });
  const taken = (p: Prop, x: number, z: number) => props.some((q) => q !== p && Math.hypot(q.x - x, q.z - z) < (p.type === 'lamp' || q.type === 'lamp' ? 1.3 : 2)) || pois.some((q) => Math.hypot(q.x - x, q.z - z) < 1.8) || slots.some((q) => Math.hypot(q.x - x, q.z - z) < 1.7) || posts.some((q) => Math.hypot(q.x - x, q.z - z) < q.w / 2 + 0.7);
  for (const p of [...props]) {
    if (!wide[p.type] || !hides(p, p.x, p.z)) continue; const s = shops.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.w / 2 + 11)!, ax = Math.abs(Math.cos(s.rot)), az = Math.abs(Math.sin(s.rot)); let to = 0;
    for (let d = 0.5; d < 13 && !to; d += 0.5) for (const e of [d, -d]) if (!to && alongBlock(p.x + e * ax) < BLOCK_HALF - 4 && !hides(p, p.x + e * ax, p.z + e * az) && !taken(p, p.x + e * ax, p.z + e * az)) to = e;
    if (!to) { if (p.type !== 'lamp') props.splice(props.indexOf(p), 1); continue; } // a street without that tree is better than a shop without a name
    if (p.type === 'lamp') for (const l of lights) if (Math.abs(Math.hypot(l.x - p.x, l.z - p.z) - 2.4) < 0.1) { l.x += to * ax; l.z += to * az; } p.x += to * ax; p.z += to * az;
  }
}
/** How far along its own block a spot on an east-west pavement lies from the middle. */
const alongBlock = (x: number) => { let b = 99; for (let c = 0; c < 8; c++) if (Math.abs(x - blockX(c)) < Math.abs(b)) b = x - blockX(c); return Math.abs(b); };

export function generateCity(seed = 7741): CityData {
  const rng = new Rng(seed), { nodes, edges } = buildRoads();
  const buildings: Building[] = [], props: Prop[] = [], pois: Poi[] = [], slots: Slot[] = [], signs: SignDef[] = [], lights: LampLight[] = [], ground: GroundRect[] = [], ramps: Ramp[] = [], yards: Yard[] = [];
  const types: BlockType[] = LAYOUT.flat();
  let shopIdx = 0, hotelIdx = 0;
  const B = (x: number, z: number, w: number, d: number, h: number, layer: number, tint: string, o: Partial<Building> = {}) => {
    const b: Building = { x, z, w, d, h, y: CURB, layer, ground: layer, tint, seed: rng.next(), roof: 'parapet', solid: true, block: -1, ac: h > 7, ...o };
    buildings.push(b);
    return b;
  };
  const P = (type: PropType, x: number, z: number, rot = 0, s = 1, y = CURB, extra: Partial<Prop> = {}) => props.push({ type, x, z, y, rot, s, ...extra });
  const sign = (text: string, x: number, y: number, z: number, rot: number, w: number, h: number, color: string, style: SignDef['style'] = 'neon', blade = false) => {
    signs.push({ text, x, y, z, rot, w, h, color, style, ...(blade ? { blade } : {}) });
    if (style === 'neon') lights.push({ x: x + Math.sin(rot) * 1.6, y, z: z + Math.cos(rot) * 1.6, color, size: Math.min(w * 0.5, 4), reach: 11 });
  };
  const poi = (id: string, type: PoiType, name: string, x: number, z: number, rot: number) => pois.push({ id, type, name, x, z, rot });
  const fenceRun = (x1: number, z1: number, x2: number, z2: number, type: 'fence' | 'hedge' | 'barrier', y = CURB) =>
    P(type, (x1 + x2) / 2, (z1 + z2) / 2, Math.atan2(x2 - x1, z2 - z1), 1, y, { len: Math.hypot(x2 - x1, z2 - z1) });

  for (let r = 0; r < NZ; r++) for (let c = 0; c < NX; c++) {
    const type = LAYOUT[r][c], bx = blockX(c), bz = blockZ(r), id = r * NX + c, start = buildings.length;
    const L = LOT_HALF, N = bz - L, S = bz + L, W = bx - L, E = bx + L;
    ground.push({ x: bx, z: bz, w: BLOCK_HALF * 2, d: BLOCK_HALF * 2, y: CURB, type: 'walk' });
    const pad = (t: GroundRect['type'], w = L * 2, d = L * 2, x = bx, z = bz) => ground.push({ x, z, w, d, y: CURB + 0.02, type: t });
    switch (type) {
      case 'D': {
        pad('tile');
        const tints = ['#8fa3b5', '#a9b4bb', '#c9c2b4', '#7d8a99', '#b9a68c', '#9fb2ae'];
        const landmark = c === 4 && r === 3;
        if (landmark) {
          B(bx, bz, 52, 52, 14, F.stone, '#d8cbb0', { ground: F.shop });
          B(bx, bz, 36, 36, 92, F.ribbon, '#cfc2a4', { y: CURB + 14 });
          B(bx, bz, 26, 26, 42, F.ribbon, '#d8ccb0', { y: CURB + 106 });
          B(bx, bz, 15, 15, 20, F.deco, '#efe3c4', { y: CURB + 148 });
          P('antenna', bx, bz, 0, 2.2, CURB + 168);
          sign('TALA TOWER', bx, 11, bz + 26 + PROUD, 0, 18, 2.6, '#ffce6b');
        } else if (rng.chance(0.4)) {
          const h = rng.range(85, 140), la = rng.pick([F.glass, F.darkGlass, F.glass]), t = rng.pick(tints);
          B(bx, bz, 56, 54, rng.range(7, 11), F.stone, '#c4beb0', { ground: F.shop });
          B(bx + rng.range(-5, 5), bz + rng.range(-5, 5), 34, 32, h, la, t, { y: CURB + 7 });
          if (rng.chance(0.6)) B(bx, bz, 20, 18, 16, la, t, { y: CURB + 7 + h });
          P('antenna', bx, bz, 0, 1.4, CURB + 7 + h);
        } else {
          for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const w = rng.range(23, 28), d = rng.range(23, 28), h = rng.range(26, 78), la = rng.pick([F.glass, F.ribbon, F.stone, F.darkGlass, F.ribbon]);
            const x = bx + sx * (L - w / 2), z = bz + sz * (L - d / 2);
            B(x, z, w, d, h, la, rng.pick(tints), { ground: F.shop });
            if (h > 45 && rng.chance(0.6)) B(x, z, w * 0.62, d * 0.62, rng.range(8, 18), la, rng.pick(tints), { y: CURB + h });
            if (rng.chance(0.7)) sign(rng.pick(SHOP_NAMES), x, 4.6, z + sz * (d / 2 + PROUD), sz > 0 ? 0 : Math.PI, 9, 1.3, rng.pick(NEON));
          }
        }
        break;
      }
      case 'C': {
        pad('yard');
        for (const sz of [-1, 1]) {
          let x = W;
          while (x < E - 8) {
            const w = Math.min(rng.range(13, 19), E - x), h = rng.range(7.5, 17), d = rng.range(17, 21);
            const ww = E - (x + w) < 9 ? E - x : w;
            const la = rng.pick([F.brick, F.brick, F.stucco, F.stone]);
            const cx = x + ww / 2, cz = bz + sz * (L - d / 2), face = bz + sz * (L + PROUD);
            B(cx, cz, ww - 0.2, d, h, la, la === F.stucco ? rng.pick(PASTEL) : la === F.stone ? '#c8bda6' : rng.pick(FADED), { ground: F.shop });
            sign(SHOP_NAMES[shopIdx++ % SHOP_NAMES.length], cx, 4.5, face, sz > 0 ? 0 : Math.PI, Math.min(ww - 2, 11), 1.35, rng.pick(NEON));
            if (rng.chance(0.45)) sign(rng.pick(['KAINAN', '24 ORAS', 'KTV', 'PARES', 'LUGAW', 'MAMI', 'GUPIT', 'LOAD']), cx + ww / 2 - 1.2, 7, face + sz * 1.25, sz > 0 ? Math.PI / 2 : -Math.PI / 2, 2.4, 1.2, rng.pick(NEON), 'neon', true);
            x += ww;
          }
        }
        for (let k = 0; k < 4; k++) P('dumpster', W + 8 + k * 16, bz + (k % 2 ? 9.5 : -9.5), k % 2 ? Math.PI : 0);
        for (let k = 0; k < 4; k++) slots.push({ x: bx - 18 + k * 12, z: bz, rot: rng.chance(0.5) ? 0 : Math.PI, pool: 'work' });
        P('crate', bx + 26, bz - 8); P('crate', bx + 27.4, bz - 8.3, 0.4); P('barrel', bx - 27, bz + 8);
        break;
      }
      case 'A': {
        pad('grass');
        const n = rng.chance(0.5) ? 2 : 3, w = (L * 2 - (n - 1) * 7) / n;
        for (let k = 0; k < n; k++) for (const sz of [-1, 1]) {
          const h = rng.int(4, 8) * 3.4, d = 24, la = rng.pick([F.brick, F.balcony, F.brick, F.balcony, F.stucco]);
          B(W + w / 2 + k * (w + 7), bz + sz * (L - d / 2), w, d, h, la, la === F.brick ? rng.pick(FADED) : rng.pick(PASTEL), {});
        }
        for (let k = 0; k < 5; k++) P('tree', W + 7 + k * 13, bz + rng.range(-3, 3), rng.next() * 6, rng.range(0.8, 1.1));
        P('bench', bx - 6, bz + 5.5, Math.PI); P('bench', bx + 8, bz - 5.5);
        break;
      }
      case 'H': {
        pad('grass');
        for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) {
          const hx = W + 11 + k * 22, hz = bz + sz * 17, w = rng.range(10.5, 12.5), d = rng.range(9, 11), two = rng.chance(0.45), h = two ? 6.2 : 3.4;
          const t = rng.pick(['#efdfa8', '#b4dcc4', '#f0bb95', '#9fcbe0', '#efece0', '#e6aeb0']);
          B(hx - 1.5, hz, w, d, h, F.siding, t, { roof: 'gable', ac: false });
          B(hx + w / 2 + 1.4, hz + sz * 1.4, 5.6, 6.6, 3, F.siding, t, { ground: F.garage, roof: 'gable', ac: false });
          ground.push({ x: hx + w / 2 + 1.4, z: hz + sz * 10.4, w: 4.6, d: 11.4, y: CURB + 0.05, type: 'asphalt' });
          if (rng.chance(0.75)) slots.push({ x: hx + w / 2 + 1.4, z: hz + sz * 9.4, rot: sz > 0 ? 0 : Math.PI, pool: 'lot' });
          P(rng.chance(0.4) ? 'palm' : 'tree', hx - 7.6, hz + sz * 11, rng.next() * 6, rng.range(0.7, 1));
          P('bush', hx - 4, hz + sz * (d / 2 + 1), 0, 0.9); P('bush', hx - 1, hz + sz * (d / 2 + 1), 1, 0.7);
          if (k < 2) fenceRun(hx + 12.4, hz - sz * 12, hx + 12.4, hz + sz * 5, 'fence'); // midway between the widest garage and the next house, so nobody gets wedged beside it
        }
        fenceRun(W, bz, E, bz, 'fence');
        break;
      }
      case 'I': {
        pad('yard');
        const big = rng.chance(0.5);
        const wt = ['#8e9aa0', '#9a8f7c', '#7b8b86', '#a4774f', '#87929b'];
        if (big) {
          B(bx - 8, bz - 12, 44, 32, 11, F.metal, rng.pick(wt), { ground: F.garage, roof: 'gable' });
          B(bx - 20, bz + 20, 22, 18, 8, F.brick, rng.pick(FADED));
        } else {
          B(bx - 17, bz - 17, 30, 28, 9, F.metal, rng.pick(wt), { ground: F.garage, roof: 'gable' });
          B(bx + 17, bz - 17, 28, 28, 10.5, F.metal, rng.pick(wt), { ground: F.garage, roof: 'gable' });
          B(bx - 19, bz + 20, 24, 20, 7.5, F.metal, rng.pick(wt), { ground: F.garage });
        }
        const cc = ['#b5432e', '#2f6f9f', '#3f7d54', '#c78a2c', '#6b6f77'];
        for (let k = 0; k < 5; k++) {
          const x = bx + 4 + (k % 3) * 9.4, z = bz + 14 + Math.floor(k / 3) * 9;
          P('container', x, z, Math.PI / 2, 1, CURB, { c: rng.pick(cc) });
          if (rng.chance(0.45)) P('container', x, z, Math.PI / 2, 1, CURB + 2.6, { c: rng.pick(cc) });
        }
        P('tank', E - 6, N + 6, 0, 1); P('barrel', bx, bz + 7); P('barrel', bx + 1, bz + 7.6); P('crate', bx + 3, bz + 6.5, 0.3);
        slots.push({ x: bx + 28, z: bz + 4, rot: Math.PI / 2, pool: 'work' }, { x: bx - 30, z: bz + 5, rot: 0, pool: 'work' });
        fenceRun(W, S, W + 22, S, 'fence'); fenceRun(E - 20, S, E, S, 'fence'); yards.push({ w: W, e: E, n: N, s: S, gate: bx + 1 });
        break;
      }
      case 'P': {
        pad('grass');
        ground.push({ x: bx, z: bz, w: 5, d: L * 2, y: CURB + 0.04, type: 'tile' }, { x: bx, z: bz, w: L * 2, d: 5, y: CURB + 0.045, type: 'tile' });
        if (c === 3) { ground.push({ x: bx - 17, z: bz + 16, w: 20, d: 18, y: CURB + 0.05, type: 'pool' }); }
        for (let k = 0; k < 22; k++) {
          const x = rng.range(W + 2, E - 2), z = rng.range(N + 2, S - 2);
          if (Math.abs(x - bx) < 5 || Math.abs(z - bz) < 5 || (c === 3 && x < bx - 5 && z > bz + 5)) continue;
          const kind = rng.chance(0.8) ? 'tree' : 'palm', rot = rng.next() * 6, size = rng.range(0.8, 1.35); if (c === 3 && Math.hypot(x - MONUMENT.x, z - MONUMENT.z + 6) < 19) continue; if (c !== 4 || Math.abs(x - COURT.x) > FENCE.x + 1.3 || Math.abs(z - COURT.z) > FENCE.z + 2.3) P(kind, x, z, rot, size);
        }
        if (c === 4) { // the basketball court takes the corner towards Mabini St
          ground.push({ x: COURT.x, z: COURT.z, w: FENCE.x * 2 + 0.3, d: FENCE.z * 2 + 0.3, y: COURT_Y, type: 'asphalt' }); for (const s of [-1, 1]) { P('bench', COURT.x + s * 4.2, COURT.z + FENCE.z + 1.1, Math.PI); for (const t of [-1, 1]) { P('lamp', COURT.x + s * 7.5, COURT.z + t * (FENCE.z + 1), t < 0 ? 0 : Math.PI, 1); lights.push({ x: COURT.x + s * 7.5, y: 7, z: COURT.z + t * (FENCE.z - 1.4), color: '#eef3ff', size: 1.7, reach: 17 }); } }
          sign('BARANGAY COURT', COURT.x, 4, COURT.z + FENCE.z + 0.12, 0, 7, 0.9, '#ffb020'); poi('court', 'court', 'Barangay Court', COURT.x, COURT.z + FENCE.z + 1.8, 0);
        }
        for (const s of [-1, 1]) { P('bench', bx + s * 9, bz + 3.6, Math.PI); if (c !== 4 || s > 0) P('bench', bx + 3.6, bz + s * 12, -Math.PI / 2); P('bin', bx + s * 12, bz + 3.6); }
        for (const [x, z] of [[-12, -4], [12, 4], [-4, 14], [c === 4 ? -4 : 4, -14]]) { P('lamp', bx + x, bz + z, 0, 0.6); lights.push({ x: bx + x, y: 4.2, z: bz + z, color: '#ffd9a0', size: 1.2, reach: 12 }); }
        break;
      }
      case 'SP': {
        pad('asphalt');
        ground.push({ x: bx - 14, z: bz - 4, w: 28, d: 17, y: CURB + 0.05, type: 'tile' }, { x: bx + 17, z: bz - 4, w: 28, d: 17, y: CURB + 0.05, type: 'tile' });
        ramps.push({ x: bx - 20, z: bz + 22, rot: Math.PI / 2, w: 6, len: 8, h: 1.8 }, { x: bx + 14, z: bz + 22, rot: -Math.PI / 2, w: 6, len: 8, h: 1.8 });
        for (let k = 0; k < 7; k++) P('tree', W + 3 + k * 10, N + 3, k, 0.9);
        for (const x of [-26, 26]) P('bench', bx + x, bz + 8);
        fenceRun(W, N + 7, E, N + 7, 'fence');
        break;
      }
      case 'PL': {
        pad('tile');
        { const C = CHURCH, o = { roof: 'none' as const, ac: false }; B(C.x, C.z, C.w, C.d, C.h, F.plain, '#efe2bd', o); for (const s of [-1, 1]) B(C.x + s * (C.w + C.tower) / 2, C.z + (C.d - C.tower) / 2, C.tower, C.tower, C.towerH, F.plain, '#efe2bd', o); }
        for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; if (Math.sin(a) > -0.1) P('palm', bx + Math.cos(a) * 19, bz + Math.sin(a) * 19, a, 1.1); }
        for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.78; if (Math.sin(a) > 0) P('bench', bx + Math.cos(a) * 11, bz + Math.sin(a) * 11, -a - Math.PI / 2); P('umbrella', bx + Math.cos(a) * 27, bz + Math.sin(a) * 27, 0, 1, CURB, { c: rng.pick(NEON) }); P('table', bx + Math.cos(a) * 27, bz + Math.sin(a) * 27); }
        sign('PLAZA MIRANDA', CHURCH.x, 9.4, CHURCH.z + CHURCH.d / 2 + 0.42, 0, 7, 0.8, '#ffb020');
        break;
      }
      case 'PK': {
        const inn = c === 2 && r === 6, front = REDHOTEL.z + REDHOTEL.d / 2; pad('asphalt');
        for (const row of [-21, -5, 11, 26]) for (let k = 0; k < 15; k++) if (rng.chance(0.42) && !(inn && row > -21 && W + 5 + k * 4.05 < REDHOTEL.x + REDHOTEL.w / 2 + 2)) slots.push({ x: W + 5 + k * 4.05, z: bz + row, rot: row < 0 ? 0 : Math.PI, pool: 'lot' });
        for (const [x, z] of [[-16, -13], [16, -13], inn ? [-11.6, 29.5] : [-16, 18], [16, 18]]) { P('lamp', bx + x, bz + z, 0, 1); lights.push({ x: bx + x, y: 7, z: bz + z, color: '#fff0d0', size: 1.6, reach: 17 }); }
        for (const x of inn ? [-9.3, 2.7] : [3, 5]) P('cone', bx + x, inn ? front + 1 : bz - 13); if (inn) redLot({ buildings, sign, poi, lights, ground });
        break;
      }
      case 'GS': {
        pad('asphalt');
        const n = 'SUKI 24 ' + (c === 0 ? 'WEST' : c === 4 ? 'NORTH' : 'EAST');
        B(bx + 14, bz - 21, 30, 16, 5, F.stucco, '#e8e3d6', { ground: F.shop });
        sign('SUKI 24', bx + 14, 4.3, bz - 12.8, 0, 12, 1.5, '#3dffa2');
        poi('store' + c, 'store', n, bx + 14, bz - 11.2, 0);
        for (const [x, z] of [[-20, 0], [4, 0], [-20, 16], [4, 16]]) B(bx + x, bz + z, 0.7, 0.7, 5.2, F.plain, '#d8d8d8', { roof: 'none', ac: false });
        B(bx - 8, bz + 8, 30, 22, 0.9, F.plain, '#e9e9e4', { y: CURB + 5.2, solid: false, roof: 'flat', ac: false });
        sign('FUEL', bx - 8, 5.8, bz + 19.2, 0, 7, 0.8, '#ffb020');
        for (const x of [-14, -2]) for (const z of [4, 12]) P('pump', bx + x, bz + z);
        lights.push({ x: bx - 14, y: 5, z: bz + 8, color: '#eaffff', size: 2.2, reach: 16 }, { x: bx - 2, y: 5, z: bz + 8, color: '#eaffff', size: 2.2, reach: 16 });
        slots.push({ x: bx - 8, z: bz + 4, rot: 0, pool: 'lot' }, { x: bx + 24, z: bz - 5, rot: Math.PI / 2, pool: 'lot' });
        for (let k = 0; k < 4; k++) P('palm', W + 3 + k * 9, N + 3, k, 0.9);
        break;
      }
      case 'PD': {
        pad('tile');
        B(bx, bz - 12, 58, 34, 17, F.ribbon, '#aeb6bf', { ground: F.stone });
        B(bx, bz + 8, 22, 8, 9, F.stone, '#c9ced4', {});
        sign('GRAND CITY POLICE', bx, 10.6, bz + 12.3, 0, 18, 1.8, '#5aa2ff');
        poi('police', 'police', 'Grand City Police HQ', bx, bz + 15, 0);
        for (let k = 0; k < 5; k++) P('planter', bx - 24 + k * 12, bz + 27);
        break;
      }
      case 'HO': {
        pad('tile');
        B(bx - 8, bz - 10, 48, 38, 24, F.ribbon, '#e6e9ea', { ground: F.stucco });
        B(bx + 22, bz + 6, 18, 26, 12, F.stucco, '#dfe6e6', {});
        sign('SAN BRANO HOSPITAL', bx - 8, 8.4, bz + 9.3, 0, 22, 1.9, '#ff5a5a');
        poi('hospital', 'hospital', 'San Brano Hospital', bx - 8, bz + 13, 0);
        for (let k = 0; k < 4; k++) P('tree', bx - 28 + k * 10, bz + 28, k, 0.8);
        slots.push({ x: bx + 6, z: bz + 23, rot: Math.PI / 2, pool: 'work' });
        break;
      }
      case 'DL': {
        pad('asphalt');
        B(bx, bz - 18, 50, 24, 8, F.glass, '#c7d6de', { ground: F.shop });
        sign('MAHARLIKA MOTORS', bx, 6.6, bz - 5.8, 0, 20, 2, '#25e0ff');
        poi('dealer', 'dealer', 'Maharlika Motors', bx, bz - 3.6, 0);
        for (let k = 0; k < 7; k++) slots.push({ x: bx - 24 + k * 8, z: bz + 15, rot: 0.5, pool: 'lux' });
        for (const x of [-26, 0, 26]) { P('lamp', bx + x, bz + 24, 0, 1); lights.push({ x: bx + x, y: 7, z: bz + 24, color: '#ffffff', size: 1.8, reach: 18 }); }
        break;
      }
      case 'GR': {
        pad('yard');
        B(bx - 8, bz - 16, 44, 28, 8.5, F.brick, '#7d6a5c', { ground: F.garage });
        sign("RUCKUS CUSTOMS", bx - 8, 6.4, bz - 1.8, 0, 17, 1.9, '#ff5a36');
        poi('garage', 'garage', 'Ruckus Customs', bx - 8, bz + 5, 0);
        for (let k = 0; k < 3; k++) P('container', bx + 26, bz - 22 + k * 8, 0, 1, CURB, { c: '#6b6f77' });
        for (let k = 0; k < 4; k++) slots.push({ x: bx - 24 + k * 9, z: bz + 24, rot: Math.PI, pool: 'work' });
        P('barrel', bx + 16, bz - 1); P('crate', bx + 17.5, bz - 1.4);
        break;
      }
      case 'HQ': {
        pad('yard');
        B(bx, bz - 17, 52, 24, 9.5, F.brick, '#5f6650', { ground: F.garage, roof: 'gable' });
        B(bx - 24, bz + 10, 12, 18, 5, F.metal, '#59634a', { roof: 'gable' });
        sign('THE BARRACKS', bx, 7.2, bz - 4.8, 0, 17, 2.2, '#ffb020');
        poi('hq', 'hq', 'The Barracks', bx, bz - 2.6, 0);
        P('watertower', bx + 25, bz - 26, 0, 1);
        for (const x of [-12, 16]) P('container', bx + x, bz + 24, Math.PI / 2, 1, CURB, { c: '#4f5a3f' });
        P('crate', bx + 9, bz - 3); P('crate', bx + 10.5, bz - 3.2, 0.5); P('barrel', bx - 11, bz - 3);
        fenceRun(W, S, W + 22, S, 'fence'); fenceRun(E - 22, S, E, S, 'fence'); yards.push({ w: W, e: E, n: N, s: S, gate: bx }); fenceRun(W, N + 14, W, S, 'fence'); fenceRun(E, N + 14, E, S, 'fence');
        lights.push({ x: bx - 14, y: 6, z: bz - 3, color: '#ffc36b', size: 1.4, reach: 15 }, { x: bx + 14, y: 6, z: bz - 3, color: '#ffc36b', size: 1.4, reach: 15 });
        break;
      }
      case 'B': {
        pad('tile');
        const n = rng.int(2, 3), w = (L * 2 - (n - 1) * 8) / n;
        for (let k = 0; k < n; k++) {
          const x = W + w / 2 + k * (w + 8), h = rng.int(5, 13) * 3.4, la = rng.pick([F.deco, F.balcony, F.deco]);
          B(x, bz - 8, w, 34, h, la, rng.pick(PASTEL), { ground: F.shop });
          B(x, bz + 14, w * 0.7, 9, 4.2, F.stucco, rng.pick(PASTEL), { ground: F.shop, ac: false });
          const k3 = hotelIdx++, own = k3 % 3 ? null : HOTELS[k3 / 3]; sign(own ? own[1].toUpperCase() : BAYSIDE[k3 - Math.ceil(k3 / 3)], x, 5.4, bz + 18.8, 0, Math.min(w * 0.66, 13), 1.7, rng.pick(NEON)); if (own) poi(own[0], 'hotel', own[1], x, bz + 18.5 + 1.4, 0);
          for (const s of [-1, 1]) P('palm', x + s * w * 0.42, bz + 24, rng.next() * 6, rng.range(1, 1.3));
          for (let u = 0; u < 2; u++) { P('umbrella', x - 4 + u * 8, bz + 24, 0, 1, CURB, { c: rng.pick(NEON) }); P('table', x - 4 + u * 8, bz + 24); }
        }
        break;
      }
    }
    for (let k = start; k < buildings.length; k++) buildings[k].block = id;
    // Street furniture around every block.
    for (let side = 0; side < 4; side++) {
      const nx = [0, 1, 0, -1][side], nz = [-1, 0, 1, 0][side], tx = -nz, tz = nx, off = BLOCK_HALF - 0.9;
      for (const t of [-24, 0, 24]) {
        const x = bx + nx * off + tx * t, z = bz + nz * off + tz * t;
        if (t !== 0 || side % 2 === 1) {
          P('lamp', x, z, Math.atan2(nx, nz), 1);
          lights.push({ x: x + nx * 2.4, y: 7, z: z + nz * 2.4, color: type === 'D' || type === 'B' ? '#ffe3b8' : '#ffc27a', size: 1.5, reach: 16 });
        }
      }
      for (const t of [-14, 13]) {
        const x = bx + nx * (off - 0.1) + tx * t, z = bz + nz * (off - 0.1) + tz * t;
        if (type === 'B' || type === 'C' && side % 2 === 0) P('palm', x, z, rng.next() * 6, rng.range(0.85, 1.15));
        else if (type === 'D' || type === 'A' || type === 'H') P('tree', x, z, rng.next() * 6, rng.range(0.55, 0.75));
      }
      if (rng.chance(0.55)) P('hydrant', bx + nx * off + tx * 7, bz + nz * off + tz * 7);
      if (rng.chance(0.6)) P('bin', bx + nx * off + tx * -7, bz + nz * off + tz * -7);
      if (rng.chance(0.35)) P('newsbox', bx + nx * off + tx * 18, bz + nz * off + tz * 18, Math.atan2(nx, nz), 1, CURB, { c: rng.pick(['#c23b2e', '#2d6bb3', '#d9a32b']) });
      // Parked cars line the two-lane streets.
      if (nz !== 0) for (const t of [-27, -20.5, -14, 14, 20.5, 27]) if (rng.chance(0.36)) slots.push({ x: bx + t, z: bz + nz * (BLOCK_HALF + 1.5), rot: nz < 0 ? Math.PI / 2 : -Math.PI / 2, pool: 'street' });
    }
  }

  // Named shops take over a storefront on their block.
  const shopfront = (id: string, type: PoiType, name: string, label: string, c: number, r: number, side: 1 | -1, off: number, color: string) => {
    const x = blockX(c) + off, z = blockZ(r) + side * (LOT_HALF + 1.4), rot = side > 0 ? 0 : Math.PI;
    for (let k = signs.length - 1; k >= 0; k--) if (signs[k].style === 'neon' && Math.abs(signs[k].x - x) < 11 && Math.abs(signs[k].z - z) < 3) signs.splice(k, 1);
    sign(label, x, 4.6, blockZ(r) + side * (LOT_HALF + PROUD), rot, 12, 1.8, color);
    poi(id, type, name, x, z, rot);
  };
  shopfront('diner', 'food', "Kusina ni Odette", "KUSINA NI ODETTE", 1, 3, 1, -8, '#ff3d81');
  shopfront('gun1', 'gun', 'Sandata Outfitters', 'SANDATA OUTFITTERS', 2, 4, 1, 6, '#ffb020');
  shopfront('gun2', 'gun', 'Sandata Outfitters Pasay', 'SANDATA OUTFITTERS', 6, 4, -1, -10, '#ffb020');
  shopfront('clothes1', 'clothes', 'Habi', 'HABI', 1, 5, -1, 8, '#9b5cff');
  shopfront('clothes2', 'clothes', 'Habi Baywalk', 'HABI', 6, 6, 1, -8, '#9b5cff');
  shopfront('burger', 'food', 'Burger Barkada', 'BURGER BARKADA', 5, 5, 1, 4, '#ff5a36');
  shopfront('salon0', 'salon', 'Salon Marikit', 'SALON MARIKIT', 2, 5, 1, 26, '#ff7ab8');
  for (const [k, s] of signs.filter((q) => CUTS[q.text]).entries()) poi('salon' + (k + 1), 'salon', CUTS[s.text], s.x, s.z + Math.cos(s.rot) * (1.4 - PROUD), s.rot); // every front that says barber is one
  shopfront('pets0', 'pets', 'Alaga Pet Shop', 'ALAGA PET SHOP', 5, 5, 1, -22, '#ffb84a');
  shopfront('club', 'property', 'Club Magdamag', 'CLUB MAGDAMAG', 0, 3, 1, 6, '#ff3d81');
  shopfront('noodle', 'property', 'Pancit Republic', 'PANCIT REPUBLIC', 6, 4, 1, 8, '#ff5a36');
  shopfront('arcade', 'property', 'Pixel Tambayan Arcade', 'PIXEL TAMBAYAN ARCADE', 1, 4, 1, -6, '#25e0ff');
  shopfront('carwash', 'property', 'Bula Car Wash', 'BULA CAR WASH', 2, 5, -1, 4, '#25e0ff');
  shopfront('depot', 'property', 'Biyahe Cab Depot', 'BIYAHE CABS', 5, 5, -1, -6, '#ffb020');
  // Homes for sale, the gym and the freight yard.
  shopfront('lodge', 'home', 'Tahimik Lodge', 'TAHIMIK LODGE', 1, 3, -1, -6, '#3dffa2'); shopfront('gym', 'gym', 'Bakal Gym', 'BAKAL GYM', 2, 4, -1, -4, '#ffb020');
  const door = (id: string, type: PoiType, name: string, x: number, z: number, rot: number) => { const f = freeSpot(buildings, x, z, 0.5); poi(id, type, name, f.x, f.z, rot); };
  door('loft', 'home', 'Kamuning Lofts', blockX(3) - 22, blockZ(1) + LOT_HALF + 1.3, 0); sign('KAMUNING LOFTS', blockX(3) - 22, 5.4, blockZ(1) + LOT_HALF + PROUD, 0, 5.6, 0.8, '#ffb020');
  door('bungalow', 'home', 'Sampaguita Bungalow', blockX(1) - LOT_HALF + 31, blockZ(2) + 25, 0); door('ridge', 'home', 'Katipunan Ridge House', blockX(1) - LOT_HALF + 31, blockZ(0) + 25, 0);
  for (const [c, r, ids] of VILLAGE) { const l = buildings.filter((b) => b.block === r * NX + c && b.ground !== F.garage); ids.split(' ').forEach((id, i) => { const b = l[i], s = i < 3 ? -1 : 1, h = LIFE.homes.find((q) => q.id === id); if (!h) return; door(id, 'home', h.name, b.x, b.z + s * (b.d / 2 + 1.5), s > 0 ? 0 : Math.PI); pois[pois.length - 1].quiet = true; signs.push({ text: h.name.replace(/ (House|Bungalow)$/, '').toUpperCase(), x: b.x, y: b.y + 2.42, z: b.z + s * (b.d / 2 + 0.585), rot: s > 0 ? 0 : Math.PI, w: 1.15, h: 0.32, color: '#f2e6c8', style: 'plate' }); }); }
  { const b = buildings.filter((q) => q.block === 2 * NX + 2).reduce((p, q) => (q.w * q.d * q.h >= p.w * p.d * p.h && q.z >= p.z ? q : p)), z = b.z + b.d / 2; b.entry = '#8a3a2a'; door('pinto', 'flats', 'Sampung Pinto', b.x, z + 1.4, 0); signs.push({ text: 'SAMPUNG PINTO', x: b.x, y: b.y + 3.36, z: z + PROUD, rot: 0, w: 4.6, h: 0.66, color: '#ffb25a', style: 'neon', small: true }); } // the apartment with ten rooms
  door('spire', 'home', 'Tala Tower', blockX(4) + 8, blockZ(3) + 27.4, 0); door('freight', 'work', 'Bodega Freight', blockX(4) + 6, blockZ(0) + 1.5, 0);
  // Cash machines sit against building fronts across the map.
  [[3, 3, 1, 14], [1, 3, -1, 12], [4, 5, 1, 0], [7, 2, 1, 18], [3, 6, -1, 0], [2, 0, 1, 0], [6, 6, -1, 10], [0, 4, 1, 10]].forEach(([c, r, s, o], k) =>
    poi('atm' + k, 'atm', 'Bangko Perlas ATM', blockX(c) + o, blockZ(r) + s * (LOT_HALF + 0.9), s > 0 ? 0 : Math.PI));

  // Promenade, beach and pier furniture.
  ground.push({ x: 0, z: 334, w: 880, d: 22, y: CURB, type: 'wood' });
  for (let x = -350; x <= 350; x += 25) {
    if (Math.abs(x - BRIDGE.x) < 14) continue;
    P('palm', x + rng.range(-3, 3), 326.5, rng.next() * 6, rng.range(1, 1.35));
    if ((x / 25) % 2 === 0) { P('lamp', x + 9, 325, Math.PI, 1); lights.push({ x: x + 9, y: 7, z: 322.6, color: '#ffe3b8', size: 1.5, reach: 16 }); P('bench', x - 8, 341, 0); }
    for (let k = 0; k < 2; k++) {
      const ux = x + rng.range(-9, 9), uz = rng.range(350, 368);
      P('umbrella', ux, uz, 0, 1.1, groundHeight(ux, uz), { c: rng.pick(['#ff5a36', '#25a0c8', '#ffce54', '#ff3d81', '#f5f1e6']) });
      P('lounger', ux + 1.4, uz, Math.PI, 1, groundHeight(ux + 1.4, uz), { c: '#f5f1e6' });
    }
    if (rng.chance(0.5)) P('palm', x + 10, rng.range(348, 356), rng.next() * 6, rng.range(0.8, 1.1), groundHeight(x + 10, 352));
  }
  // Freeway furniture.
  for (const s of [-1, 1]) {
    for (let z = -280; z < 300; z += 42) { P('lamp', s * 425, z, s * Math.PI / 2, 1.25, 0); lights.push({ x: s * 425 + s * 2.8, y: 8.6, z, color: '#ffd9a0', size: 1.8, reach: 21 }); }
    for (let z = -290; z < 300; z += 46) if (Math.abs(z - 45) > 26) P('palm', s * 405 + rng.range(-4, 4), z, rng.next() * 6, rng.range(1, 1.4), 0);
  }
  for (let x = -330; x <= 330; x += 44) if (Math.abs(x) > 14) { P('lamp', x, -380, Math.PI, 1.25, 0); lights.push({ x, y: 8.6, z: -382.8, color: '#ffd9a0', size: 1.8, reach: 21 }); P('tree', x + 12, -346 + rng.range(-8, 8), rng.next() * 6, rng.range(0.9, 1.4), 0); }
  signs.push({ text: 'MAKATI|QUIAPO', x: -418, y: 7.2, z: 78, rot: 0, w: 11, h: 3.2, color: '#1f6b4a', style: 'road' },
    { text: 'TAGUIG|PASAY', x: 418, y: 7.2, z: 12, rot: Math.PI, w: 11, h: 3.2, color: '#1f6b4a', style: 'road' },
    { text: 'QUIRINO AVE|MANILA BAY', x: -34, y: 7.2, z: -374, rot: -Math.PI / 2, w: 11, h: 3.2, color: '#1f6b4a', style: 'road' },
    { text: 'CORREGIDOR|CAUSEWAY', x: 101, y: 5, z: 326, rot: Math.PI, w: 7, h: 2.4, color: '#1f6b4a', style: 'road' });
  // Rooftop and roadside billboards for made-up brands.
  const ads: [string, number, number, number, number, string][] = [
    ['VOLTA COLA|GISING, MAYNILA!', -180, 24, -52, 0, '#d8262f'], ['MAHARLIKA MOTORS|HULUGAN? KAYA MO YAN', 150, 22, 218, Math.PI, '#0b5c8a'],
    ['RADIO STATIC 98.6|MAS MALAKAS SA VIDEOKE', -396, 13, -140, Math.PI / 2, '#5a2a9c'], ['SAN BRANO|MAS MALALA PA ANG NAKITA NAMIN', 396, 13, 150, -Math.PI / 2, '#14785a'],
    ['HABI|PORMA BAGO TAKAS', -120, 13, -357, 0, '#c2487a'], ['SUKI 24|BUKAS. PALAGI. KAHIT BAGYO.', 170, 13, -357, 0, '#1c8f58'],
  ];
  for (const [text, x, y, z, rot, color] of ads) signs.push({ text, x, y, z, rot, w: 16, h: 7, color, style: 'ad' });

  // Corregidor: villa, lighthouse and boathouse.
  const iy = 0.1;
  B(ISLAND.x, 648, 34, 18, 8.5, F.glass, '#e7e2d6', { y: iy, block: 1000 }); B(ISLAND.x - 22, 640, 12, 14, 5, F.stucco, '#efe9dc', { y: iy, block: 1000 });
  B(ISLAND.x + 58, 640, 7, 7, 22, F.plain, '#f3efe6', { y: iy, roof: 'flat', block: 1000, ac: false }); B(ISLAND.x + 58, 640, 4.5, 4.5, 4, F.glass, '#d33b2f', { y: iy + 22, block: 1000, ac: false });
  B(ISLAND.x - 55, 628, 16, 12, 5, F.siding, '#a8b7bd', { y: iy, roof: 'gable', block: 1000 });
  lights.push({ x: ISLAND.x + 58, y: 25, z: 640, color: '#fff3c4', size: 6, reach: 30 }, { x: ISLAND.x - 10, y: 5, z: 636, color: '#ffd9a0', size: 1.6, reach: 18 }, { x: ISLAND.x + 12, y: 5, z: 636, color: '#ffd9a0', size: 1.6, reach: 18 });
  for (let k = 0; k < 26; k++) { const a = rng.next() * 6.283, d = rng.range(0.5, 0.82), x = ISLAND.x + Math.cos(a) * ISLAND.rx * d, z = ISLAND.z + Math.sin(a) * ISLAND.rz * d; if (Math.abs(x - 90) > 24 || z > 662) P('palm', x, z, a, rng.range(0.9, 1.4), iy); }
  P('crate', 78, 628, 0.2, 1, iy); P('crate', 102, 630, 0.7, 1, iy); P('crate', 70, 618, 0.2, 1, iy); P('container', 116, 622, 0.3, 1, iy, { c: '#6b6f77' });
  ramps.push({ x: -250, z: 338, rot: Math.PI / 2, w: 6, len: 9, h: 2.1 }, { x: 250, z: 338, rot: -Math.PI / 2, w: 6, len: 9, h: 2.1 }, { x: blockX(5) + 2, z: blockZ(2) + 3, rot: Math.PI / 2, w: 5, len: 7, h: 1.7 });

  // Dog tag collectibles in out-of-the-way corners.
  const tagSpots: [number, number][] = [[blockX(6) - 24, blockZ(0) + 22], [blockX(1), blockZ(1) - 20], [blockX(2), blockZ(3) + 8], [blockX(3) - 6, blockZ(5) - 20], [blockX(0) + 29, blockZ(3)], [blockX(2) + 29, blockZ(4)], [blockX(6) - 29, blockZ(4) + 1], [blockX(4) + 28, blockZ(4) + 25],
    [-330, 362], [0, 366], [320, 360], [ISLAND.x - 66, 632], [ISLAND.x + 52, 634], [-404, -300], [404, -300], [blockX(5) - 28, blockZ(0) + 4], [blockX(7) + 29, blockZ(1) + 6], [blockX(0), blockZ(5)], [blockX(7), blockZ(3)], [blockX(2) + 28, blockZ(6) + 5]];
  const tags = tagSpots.map(([x, z]) => {
    const f = freeSpot(buildings, x, z, 0.8);
    return { x: f.x, y: groundHeight(f.x, f.z) + 1, z: f.z };
  });
  const posts = [...railPosts(), ...hallPosts(), ...landmarkPosts()]; clearView(signs, props, lights, pois, slots, posts); for (const s of signs) if (s.style === 'neon' && s.y < 6 && !s.blade) { const b = buildings.find((q) => Math.abs(s.x - q.x) < q.w / 2 && Math.abs(Math.abs(s.z - q.z) - q.d / 2) < 0.7 && s.y > q.y && s.y < q.y + q.h); if (b) b.front = s.z > b.z ? 0 : 1; }
  for (const q of stationBoards()) signs.push({ ...q, style: 'board' }); for (const q of stationSpots()) pois.push({ ...q, type: 'station' });
  const city = { yards, nodes, edges, types, buildings, props, pois, slots, signs, lights, ground, ramps, tags }; props.push(...placePoles(city, posts)); props.push(...placeLife(city, posts)); const H = houses(), own = addresses(H); city.pois.push(...own.pois); city.signs.push(...own.signs); for (const q of city.pois) if (q.type === 'atm') { const x = q.x - Math.sin(q.rot) * 0.64, z = q.z - Math.cos(q.rot) * 0.64, out = outside(x, z); props.push({ type: 'atm', x, y: out && !onPavement(x, z) ? 0 : CURB, z, rot: q.rot, s: 1, out }); } const wide = streetside(own.signs); props.push(...wide.props); lights.push(...wide.lights); makeWay(props, lights); slots.push(...kerbside()); { const e = plazaThings(); props.push(...e.props); lights.push(...e.lights); slots.push(...e.slots); city.signs.push(...e.signs); city.pois.push(...e.pois); } return { ...city, posts, houses: H, lines: wide.lines };
}

/** Clears away what would stand in the stairs of a station, and the light of any lamp that goes. */
function makeWay(props: Prop[], lights: LampLight[]) {
  const TALL: Partial<Record<PropType, number>> = { lamp: 12, tree: 12, palm: 12, pole: 12 }; for (let i = props.length - 1; i >= 0; i--) { const p = props[i]; if (p.y > 2 || !inStairs(p.x, p.z, TALL[p.type] ?? 1.2)) continue; props.splice(i, 1); if (p.type !== 'lamp') continue; let k = -1, d = 3.2; lights.forEach((l, j) => { const q = Math.hypot(l.x - p.x, l.z - p.z); if (q < d) { d = q; k = j; } }); if (k >= 0) lights.splice(k, 1); }
}

/** Quiapo church on Plaza Miranda, the monument and flag in Rizal Park, the arch into Binondo and the wheel by the bay. */
export const CHURCH = { x: blockX(2), z: -18, w: 17, d: 26, h: 11, tower: 5, towerH: 17 }, MONUMENT = { x: blockX(3), z: blockZ(5) }, FLAG = { x: blockX(3), z: blockZ(5) - 14 }, ARCH = { x: roadX(1), z: 78 }, WHEEL = { x: 385, z: 353, r: 17, y: 20 };
const landmarkPosts = (): Post[] => [{ ...MONUMENT, w: 6.4, d: 6.4, h: 0.5 }, { ...MONUMENT, w: 4.4, d: 4.4, h: 1.3 }, { ...MONUMENT, w: 2.4, d: 2.4, h: 14 }, { ...FLAG, w: 1.6, d: 1.6, h: 0.9 }, { ...FLAG, w: 0.26, d: 0.26, h: 16 }, ...[-1, 1].map((k) => ({ x: ARCH.x + k * 8.8, z: ARCH.z, w: 0.95, d: 0.95, h: 9 })), ...[-1, 1].flatMap((k) => [-1, 1].map((q) => ({ x: WHEEL.x + k * 7, z: WHEEL.z + q * 3.4, w: 0.8, d: 0.8, h: 5 })))];

/** The red and white hotel on the boulevard: five floors, with a drive-in under the rooms on its east side and three places in it for the cars of guests. */
export const REDHOTEL = { x: blockX(2) - 15, z: blockZ(6) + 4, w: 34, d: 24, ground: 4.2, bay: 10.5, h: 19.2, door: blockX(2) - 22 };
export const BAYS: { x: number; z: number; h: number }[] = [-7.6, -1.2, 5.2].map((k) => ({ x: REDHOTEL.x + REDHOTEL.w / 2 - 1.9, z: REDHOTEL.z + k, h: Math.PI }));
/** What people and cars bump into; world/redhotel.ts draws it. */
function redLot(o: { buildings: Building[]; sign: (text: string, x: number, y: number, z: number, rot: number, w: number, h: number, color: string) => void; poi: (id: string, type: PoiType, name: string, x: number, z: number, rot: number) => void; lights: LampLight[]; ground: GroundRect[] }) {
  const { x, z, w, d, ground: g, bay, h, door } = REDHOTEL, E = x + w / 2, S = z + d / 2;
  const add = (bx: number, bw: number, y: number, bh: number, solid: boolean) => o.buildings.push({ x: bx, z, w: bw, d, h: bh, y, layer: F.plain, ground: F.plain, tint: '#f1eee6', seed: 0.5, roof: 'none', solid, block: -1, ac: false }); add(x - bay / 2, w - bay, CURB, g, true); add(E - 0.2, 0.4, CURB, g, true); add(x, w, CURB + g, h - g, false); // no dice are thrown here, so the rest of the city stays as it was
  o.poi('pahinga', 'hotel', 'Usap Lang', door, S + 1.4, 0); o.sign('HOTEL USAP LANG', door, 3.45, S + 0.2, 0, 4.6, 0.7, '#ffb020');
  o.lights.push({ x: door, y: 3.8, z: S + 3, color: '#ffd9a0', size: 1.2, reach: 12 }, { x: E - bay / 2, y: 3.9, z: z + 5, color: '#fff0d0', size: 1.4, reach: 12 }, { x: E - bay / 2, y: 3.9, z: z - 6, color: '#fff0d0', size: 1.4, reach: 12 }, { x: E + 1.2, y: 13, z: S + 0.5, color: '#ff5a46', size: 3.4, reach: 15 });
  for (const q of [E - bay / 2, -116]) o.ground.push({ x: q, z: 305, w: 7, d: 4.2, y: CURB + 0.02, type: 'asphalt' });
}

/** The basketball court lies just above the grass of the park around it. */
export const COURT_Y = CURB + 0.05;
/** The fence around the court, a run at a time, with a gate in the south and one in the west, clear of the hoop. */
export function courtFence() {
  const { x, z } = COURT, w = x - FENCE.x, e = x + FENCE.x, n = z - FENCE.z, s = z + FENCE.z, run = (x1: number, z1: number, x2: number, z2: number) => ({ x1, z1, x2, z2 }); return [run(w, n, e, n), run(e, n, e, s), run(e, s, x + GATE, s), run(x - GATE, s, w, s), run(w, s, w, z + 5 + GATE), run(w, z + 5 - GATE, w, n)];
}
/** Nearest point to (x, z) that is clear of every building by `r` metres. */
export function freeSpot(buildings: Building[], x: number, z: number, r: number) {
  const hit = (px: number, pz: number) => buildings.some((b) => b.solid && b.y < 2 && Math.abs(px - b.x) < b.w / 2 + r && Math.abs(pz - b.z) < b.d / 2 + r);
  if (!hit(x, z)) return { x, z };
  for (let d = 1; d < 40; d += 1) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!hit(px, pz)) return { x: px, z: pz };
  }
  return { x, z };
}
