import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** A squeezed model file starts with this, so that plain ones still open. */
export const MARK = 0x315a4347; // "GCZ1"
interface Stream { /** Where it goes. */ to: number; count: number; stride: number; kind: 'ATTRIBUTES' | 'TRIANGLES'; size: number }
/** Open a model file: its description, and the numbers behind it laid out exactly as the sculpting tools wrote them. */
export async function unsqueeze<T>(b: ArrayBuffer): Promise<{ head: T; body: ArrayBuffer }> {
  const at = (i: number) => new DataView(b).getUint32(i, true), json = (from: number, n: number) => JSON.parse(new TextDecoder().decode(new Uint8Array(b, from, n)));
  if (at(0) !== MARK) { const n = at(0); return { head: json(4, n), body: b.slice(4 + n) }; }
  await MeshoptDecoder.ready; const n = at(4), { head, size, streams } = json(8, n) as { head: T; size: number; streams: Stream[] }, body = new ArrayBuffer(size); let from = 8 + n;
  for (const s of streams) { MeshoptDecoder.decodeGltfBuffer(new Uint8Array(body, s.to, s.count * s.stride), s.count, s.stride, new Uint8Array(b, from, s.size), s.kind); from += s.size; }
  return { head, body };
}
