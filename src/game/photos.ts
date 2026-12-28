/** Bytes of a photo in one message, small enough that the city takes it as an ordinary one. */
export const PART = 5700;
const LONG = 640, HEAVY = 88000;

/** The part of a picture that fits a frame of this shape, and how large to draw it. Tall pictures lose more at the bottom than at the top. */
export function crop(w: number, h: number, shape: number) { const cw = Math.min(w, h * shape), ch = Math.min(h, w / shape), k = Math.min(1, LONG / Math.max(cw, ch)); return { x: (w - cw) / 2, y: (h - ch) * 0.35, w: cw, h: ch, W: Math.max(16, Math.round(cw * k)), H: Math.max(16, Math.round(ch * k)) }; }

/** A picture from this device, cut to the shape of its frame and made small. Drawing it anew also leaves behind where it was taken. */
export async function shrink(file: Blob, shape: number): Promise<Uint8Array | string> {
  let pic: ImageBitmap; try { pic = await createImageBitmap(file); } catch { return 'This browser cannot open that picture. Try a JPG or PNG.'; } if (pic.width < 16 || pic.height < 16) return 'That picture is too small.'; const c = crop(pic.width, pic.height, shape), cv = document.createElement('canvas'); cv.width = c.W; cv.height = c.H; const x = cv.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.W, c.H); x.imageSmoothingQuality = 'high'; x.drawImage(pic, c.x, c.y, c.w, c.h, 0, 0, c.W, c.H); pic.close();
  for (const q of [0.86, 0.76, 0.64, 0.5, 0.35]) { const b = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', q)); if (b?.type === 'image/jpeg' && b.size <= HEAVY) return new Uint8Array(await b.arrayBuffer()); } return 'That picture could not be made small enough.';
}

export interface Posted { id?: string; why?: string }
/** Hands a photo to the city piece by piece. */
export class Post {
  private parts: string[] = []; private done: ((r: Posted) => void) | null = null; private late: ReturnType<typeof setTimeout> | undefined;
  constructor(private say: (m: object) => void) {}
  get busy() { return !!this.done; }
  send(b: Uint8Array): Promise<Posted> { this.finish({ why: 'Another photo came first.' }); this.parts = []; for (let i = 0; i < b.length; i += PART) this.parts.push(btoa(String.fromCharCode(...b.subarray(i, i + PART)))); return new Promise((r) => { this.done = r; this.next(0); }); }
  private next(i: number) { clearTimeout(this.late); this.late = setTimeout(() => this.finish({ why: 'The city did not answer. Try again.' }), 9000); this.say({ t: 'photo', i, of: this.parts.length, d: this.parts[i] }); }
  heard(m: { i?: number; id?: string; why?: string }) { if (!this.done) return; if (m.id || m.why) return this.finish(m.id ? { id: m.id } : { why: m.why }); const i = (m.i ?? 0) + 1; if (i < this.parts.length) setTimeout(() => this.done && this.next(i), 110); }
  private finish(r: Posted) { clearTimeout(this.late); const f = this.done; this.done = null; f?.(r); }
}
