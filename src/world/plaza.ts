import type { LampLight, Poi, Prop, PropType, SignDef, Slot } from './citymap';

/**
 * The event plaza by the bay, in one of the parks of Bay City: a wide paved ground with a hundred numbered tiles, and a stage in front of it.
 * Along +z lies the bay, so whoever looks at the stage has the west (-x) on their right.
 */
export const PLAZA = { x: 587, z: 255, w: 80, d: 96 };
/** The numbered tiles: rows of ten, each `size` metres wide. */
export const GRID = { x: 587, z: 256.5, size: 5 };
/** The stage: its floor `h` above the ground, its roof, how wide its steps are, and how far along its sides the side steps lie. */
export const STAGE = { x: 587, z: 295, w: 32, d: 12, h: 1.2, roof: 9.4, steps: 9, side: 1, wide: 3, run: 2.4 };
/** The arch over the way in, on the side of the city. */
export const GATEWAY = { x: 587, z: 209, half: 7, h: 5.2 };
const FRONT = STAGE.z - STAGE.d / 2, EDGE = STAGE.w / 2;
export const inPlaza = (x: number, z: number, pad = 0) => Math.abs(x - PLAZA.x) < PLAZA.w / 2 + pad && Math.abs(z - PLAZA.z) < PLAZA.d / 2 + pad;
/** Where the streets put nothing of their own: on the plaza, and in front of the way in. */
export const cleared = (type: string, x: number, z: number) => inPlaza(x, z, 1.2) || (type !== 'lamp' && Math.abs(x - GATEWAY.x) < GATEWAY.half + 0.5 && z < GATEWAY.z && z > GATEWAY.z - 14);
/** The middle of a tile. Number 1 is next to the stage, on the left of whoever looks at it, and 100 is at the back on the right. */
export function tile(n: number) { const c = (n - 1) % 10, r = Math.floor((n - 1) / 10), s = GRID.size; return { x: GRID.x + (4.5 - c) * s, z: GRID.z + (4.5 - r) * s }; }
/** The number under someone's feet, or 0 beside the tiles. */
export function tileAt(x: number, z: number) { const c = Math.floor(5 - (x - GRID.x) / GRID.size), r = Math.floor(5 - (z - GRID.z) / GRID.size); return c < 0 || c > 9 || r < 0 || r > 9 ? 0 : r * 10 + c + 1; }

interface Block { x: number; y: number; z: number; w: number; h: number; d: number }
/** Where the towers that carry the roof stand. */
export const TOWERS = [-1, 1].flatMap((s) => [-1, 1].map((k) => ({ x: STAGE.x + s * (EDGE - 0.6), z: STAGE.z + k * (STAGE.d / 2 - 0.5) })));
export const SPEAKERS = [-1, 1].map((s) => ({ x: STAGE.x + s * (EDGE + 2.2), z: FRONT + 0.6 }));
/** Everything with straight sides that people, cars and shots cannot pass. */
export const blocks = (): Block[] => [
  { x: STAGE.x, y: 0, z: STAGE.z, w: STAGE.w, h: STAGE.h, d: STAGE.d }, { x: STAGE.x, y: 0, z: STAGE.z + STAGE.d / 2 - 0.2, w: STAGE.w, h: STAGE.roof, d: 0.4 }, { x: STAGE.x, y: STAGE.roof, z: STAGE.z - 0.2, w: STAGE.w + 1.4, h: 0.5, d: STAGE.d + 1.2 },
  ...TOWERS.map((t) => ({ ...t, y: 0, w: 0.7, h: STAGE.roof, d: 0.7 })), ...SPEAKERS.map((t) => ({ ...t, y: 0, w: 1.7, h: 3.6, d: 1.4 })), ...[-1, 1].map((s) => ({ x: GATEWAY.x + s * GATEWAY.half, y: 0, z: GATEWAY.z, w: 0.7, h: GATEWAY.h, d: 0.7 })), { x: GATEWAY.x, y: GATEWAY.h, z: GATEWAY.z, w: GATEWAY.half * 2 + 1.6, h: 1.5, d: 0.6 },
];
/** The three flights of steps: the middle of the upper edge, which way they lead down, and how wide they are. */
export const FLIGHTS = [{ x: STAGE.x, z: FRONT, dx: 0, dz: -1, w: STAGE.steps }, ...[-1, 1].map((s) => ({ x: STAGE.x + s * EDGE, z: STAGE.z + STAGE.side, dx: s, dz: 0, w: STAGE.wide }))];
/** The steps as smooth slopes with closed sides, to walk on. */
export function slopes(): { pos: Float32Array; idx: Uint32Array } {
  const pos: number[] = [], idx: number[] = []; for (const f of FLIGHTS) { const n = pos.length / 3, R = STAGE.run, P = (along: number, y: number, side: number) => pos.push(f.x + f.dx * along + f.dz * side * (f.w / 2), y, f.z + f.dz * along + f.dx * side * (f.w / 2)); for (const s of [-1, 1]) { P(-0.05, STAGE.h, s); P(R, 0, s); P(-0.05, 0, s); } idx.push(n, n + 1, n + 4, n, n + 4, n + 3, n, n + 1, n + 2, n + 3, n + 4, n + 5); }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
/** What people in the streets walk around. */
export const standing = () => [...blocks().filter((b) => b.y === 0), ...FLIGHTS.map((f) => ({ x: f.x + (f.dx * STAGE.run) / 2, z: f.z + (f.dz * STAGE.run) / 2, w: f.dx ? STAGE.run : f.w, d: f.dx ? f.w : STAGE.run }))];

/** The beds of grass along both sides, each with a tree. */
export const BEDS = [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, k) => ({ x: PLAZA.x + s * 34.5, z: PLAZA.z - 40 + k * 14, w: 7, d: 7 })));
/** Where strings of little flags hang. */
export const LAMPS = [-1, 1].flatMap((s) => [0, 2, 4].map((k) => ({ x: PLAZA.x + s * 31, z: PLAZA.z - 33 + k * 14, s })));
export function plazaThings(): { props: Prop[]; lights: LampLight[]; slots: Slot[]; signs: SignDef[]; pois: Poi[] } {
  const props: Prop[] = [], lights: LampLight[] = [], X = PLAZA.x, N = PLAZA.z - PLAZA.d / 2, put = (type: PropType, x: number, z: number, rot = 0, s = 1, c?: string) => props.push({ type, x, y: 0, z, rot, s, out: true, ...(c ? { c } : {}) });
  BEDS.forEach((b, i) => put(i % 3 === 1 ? 'palm' : 'tree', b.x, b.z, i * 1.3, 0.95 + (i % 4) * 0.09));
  for (const l of LAMPS) { put('lamp', l.x, l.z, (-l.s * Math.PI) / 2); lights.push({ x: l.x - l.s * 2.4, y: 7.1, z: l.z, color: '#f3f0ff', size: 1.7, reach: 21 }); }
  for (const s of [-1, 1]) for (const k of [1, 2, 3, 4]) put('bench', X + s * 30.2, PLAZA.z - 40 + k * 14, (-s * Math.PI) / 2);
  for (const s of [-1, 1]) for (const k of [0, 1, 2]) { put('cart', X + s * (12.5 + k * 6), N + 5.4, 0, 1); if (k < 2) { const x = X + s * (14.5 + k * 7), z = N + 12.4; put('umbrella', x, z, k, 1, ['#2b4a8f', '#c8372c', '#2f8f57', '#e0a02e'][(s > 0 ? 2 : 0) + k]); put('table', x, z, k * 0.7); } }
  for (const s of [-1, 1]) { put('bin', X + s * 29.6, N + 12); put('bin', X + s * 29.6, PLAZA.z + 24); put('planter', X + s * 9.8, N + 2.6); }
  for (const z of [N + 9, GRID.z]) for (const s of z === GRID.z ? [-1, 1] : [0]) lights.push({ x: GRID.x + s * 13, y: 12, z, color: '#dfe6ff', size: 0.01, reach: 20 }); // the light of the stage and the lamps meets over the tiles
  for (const s of [-1, 0, 1]) lights.push({ x: STAGE.x + s * 9.5, y: 8.6, z: STAGE.z - 2, color: s ? '#ffd9b0' : '#ffeedd', size: 1.3, reach: 15 });
  const signs: SignDef[] = [Math.PI, 0].map((rot) => ({ text: 'EVENT PLAZA', x: GATEWAY.x, y: GATEWAY.h + 0.75, z: GATEWAY.z + (rot ? -0.36 : 0.36), rot, w: 10.5, h: 1.1, color: '#ffb020', style: 'neon' as const })); signs.push({ text: 'BARRACKS LIVE', x: STAGE.x, y: STAGE.roof + 0.95, z: FRONT - 0.72, rot: Math.PI, w: 13, h: 1.4, color: '#ff5a36', style: 'neon' });
  lights.push({ x: GATEWAY.x, y: 5.6, z: GATEWAY.z - 1.4, color: '#ffb020', size: 2, reach: 11 });
  return { props, lights, signs, slots: [-1, 1].map((s) => ({ x: X + s * 25.5, z: N + 14.5, rot: (s * Math.PI) / 2, pool: 'toda' as const })), pois: [{ id: 'plaza', type: 'event', name: 'Barracks Event Plaza', x: GATEWAY.x, z: GATEWAY.z + 3, rot: Math.PI }] };
}
