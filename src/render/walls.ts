import * as THREE from 'three';

/** The pictures of tools/walls.py: every kind of wall is one tile of an atlas, and its number says which (F in world/citymap.ts). */
export const ACROSS = 4, LAYERS = 15;
/** The same for the ground, made by tools/ground.py, in rows of four. */
export const GROUNDS = ['asphalt', 'walk', 'grass', 'tile', 'yard', 'sand', 'wood'] as const;
export type GroundTex = (typeof GROUNDS)[number];
type Read = (x: number, y: number, w: number, h: number) => Uint8ClampedArray;
/** Take the atlas apart into layers, turned upside down as the graphics card wants them. alpha reads where there is glass. */
export function cut(read: Read, R: number, alpha?: Read): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(R * R * 4 * LAYERS);
  for (let l = 0; l < LAYERS; l++) { const x = (l % ACROSS) * R, y = Math.floor(l / ACROSS) * R, a = read(x, y, R, R), g = alpha?.(x, y, R, R); for (let j = 0; j < R; j++) { const s = (R - 1 - j) * R * 4, d = (l * R * R + j * R) * 4; out.set(a.subarray(s, s + R * 4), d); for (let i = 0; i < R * 4; i += 4) out[d + i + 3] = g ? g[s + i] : 255; } }
  return out;
}
/** An atlas of these, as the shader reads them. */
export function wallArray(d: Uint8Array<ArrayBuffer>, s: number, anisotropy = 4): THREE.DataArrayTexture { const t = new THREE.DataArrayTexture(d, s, s, d.length / (s * s * 4)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t; }

type Art = { color: THREE.DataArrayTexture; relief: THREE.DataArrayTexture };
let art: Art | null = null;
/** What loadWalls brought, or nothing if it did not get here: then the walls are painted on the spot (render/textures.ts). */
export const bakedWalls = () => art;
const fetched = (urls: string[]) => Promise.all(urls.map(async (u) => { const im = new Image(); im.src = u; await im.decode(); return im; }));
let floor: HTMLImageElement[] | null = null; const laid = new Map<GroundTex, Ground>();
type Ground = { map: THREE.Texture; normalMap: THREE.Texture };
/** Fetch the ground. */
export async function loadGround(color: string, relief: string) { try { floor = await fetched([color, relief]); } catch (e) { console.warn('The ground is painted instead', e); } }
/** One kind of ground, or nothing if the pictures did not arrive. Everyone gets the same two textures, so clone them before changing how often they repeat. */
export function bakedGround(kind: GroundTex): Ground | null {
  if (!floor) return null; const have = laid.get(kind); if (have) return have; const i = GROUNDS.indexOf(kind), [map, normalMap] = floor.map((im) => { const R = im.naturalWidth / ACROSS, q = document.createElement('canvas'); q.width = q.height = R; q.getContext('2d')!.drawImage(im, (i % ACROSS) * R, Math.floor(i / ACROSS) * R, R, R, 0, 0, R, R); const t = new THREE.CanvasTexture(q); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; });
  map.colorSpace = THREE.SRGBColorSpace; const out = { map, normalMap }; laid.set(kind, out); return out;
}
/** Fetch the walls. The colour picture comes in two sizes. */
export async function loadWalls(color: string, relief: string, glass: string) {
  try {
    const [c, r, g] = await fetched([color, relief, glass]), reader = (im: HTMLImageElement, R: number): Read => { const q = document.createElement('canvas'), k = im.naturalWidth / (R * ACROSS); q.width = q.height = R; const x = q.getContext('2d', { willReadFrequently: true })!; return (a, b, w, h) => { x.clearRect(0, 0, w, h); x.drawImage(im, a * k, b * k, w * k, h * k, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }; };
    const R = c.naturalWidth / ACROSS, N = r.naturalWidth / ACROSS, a = wallArray(cut(reader(c, R), R, reader(g, R)), R); a.colorSpace = THREE.SRGBColorSpace; art = { color: a, relief: wallArray(cut(reader(r, N), N), N) };
  } catch (e) { console.warn('The walls are painted instead', e); }
}
