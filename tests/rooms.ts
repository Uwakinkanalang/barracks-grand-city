import { vi } from 'vitest';
import { G_FENCE, G_STATIC, Physics, RAPIER, groups } from '../src/game/physics';
import { generateCity } from '../src/world/citymap';
import { buildRooms, type Room, type RoomKind } from '../src/world/interiors';
import { setup } from './people';

export const HOMES: RoomKind[] = ['studio', 'loft', 'house', 'pent'], SHOPS: RoomKind[] = ['store', 'gun', 'clothes', 'food', 'hq'], INNS: RoomKind[] = ['lobby', 'hall', 'inn', 'suite'], ALL: RoomKind[] = [...SHOPS, ...HOMES, 'gym', 'kitchen', 'arcade', 'club', 'salon', 'pets', 'flats', ...INNS];
/** Every room in the game with its real furniture and collisions, drawn on a canvas that does nothing. */
export async function furnish(kinds = ALL) {
  await setup(); await RAPIER.init(); const paint = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: () => true }); vi.stubGlobal('Path2D', class {}); vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) });
  const city = generateCity(), phys = new Physics(city, []), { rooms, group } = buildRooms(phys); for (const k of kinds) void rooms[k].kind; phys.world.step(); return { city, phys, rooms, group };
}
const BODY = groups(0xffff, G_STATIC | G_FENCE), turn = { x: 0, y: 0, z: 0, w: 1 };
/** Whether someone can stand here without touching a wall or a piece of furniture. */
export function clear(phys: Physics, x: number, z: number, r = 0.31) { return !phys.world.intersectionWithShape({ x, y: 1.08, z }, turn, new RAPIER.Capsule(0.36, r), undefined, BODY); }
const G = 0.1;
/** Every place that can be walked to from the door, on a 10 cm grid. */
export function walkable(phys: Physics, R: Room) {
  const seen = new Set<string>(), todo: [number, number][] = [[0, 0]], out: { x: number; z: number }[] = []; while (todo.length) { const [i, j] = todo.pop()!, k = i + ',' + j; if (seen.has(k)) continue; seen.add(k); const x = R.door.x + i * G, z = R.door.z + j * G; if (Math.abs(x - R.x) > 12 || Math.abs(z - R.z) > 12 || !clear(phys, x, z)) continue; out.push({ x, z }); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); } return out;
}
