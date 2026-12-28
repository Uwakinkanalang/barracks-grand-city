import type { Room } from './interiors';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => void;
/** A flat screen on a bracket, for shops and other places anyone can walk into. `x` and `z` are on the wall, measured from the middle of the room, `y` is its lower edge, and `stand` is where the remote is offered. */
export function wallTv(box: Box, room: Room, x: number, y: number, z: number, w: number, rot: number, stand: [number, number]) {
  const h = (w * 9) / 16, s = Math.round(Math.sin(rot)), c = Math.round(Math.cos(rot)), put = (out: number, low: number, wide: number, tall: number, deep: number, color: string) => box(room.x + x + s * out, low, z + c * out, c ? wide : deep, tall, c ? deep : wide, color);
  put(0.05, y + h * 0.3, w * 0.3, h * 0.4, 0.1, '#24272b'); put(0.115, y - 0.03, w + 0.06, h + 0.06, 0.05, '#131416'); put(0.141, y, w, h, 0.004, '#07080b');
  room.tv = { x: room.x + x + s * 0.144, z: z + c * 0.144, rot, w, h, y }; (room.spots ??= {}).tv = { x: room.x + stand[0], z: stand[1], h: rot + Math.PI };
}
