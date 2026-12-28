/** How a drawn thing holds: `firm` stops everything, `ledge` stops and carries people only. Cameras, shots and cars pass a ledge, so an awning never gets in their way. */
export type Hold = 'firm' | 'ledge';
/** One solid piece: a box, or a four-cornered face where `corners` is given. */
export interface Lump { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot: number; ledge: boolean; corners?: number[] }

/**
 * Collects what is solid while things are being drawn. The code that draws a roof, a parapet or a balcony also says how it holds, so what can be
 * seen and what can be stood on never drift apart. It can also take the place of the pen itself: then nothing is drawn, and only the solid pieces are kept.
 */
export class Mould {
  list: Lump[] = []; /** Everything drawn from now on holds like this, as far as it reaches higher than `over`. */ all?: Hold; over = -Infinity; private fx = 0; private fz = 0; private rot = 0; private c = 1; private s = 0;
  clear() { this.list = []; }
  /** What follows is measured from here: `u` to its right, `v` out of its front. */
  frame(x: number, z: number, rot: number) { this.fx = x; this.fz = z; this.rot = rot; this.c = Math.cos(rot); this.s = Math.sin(rot); }
  /** A solid box standing on y. */
  block(u: number, y: number, v: number, w: number, h: number, d: number, hold: Hold = 'firm', turn = 0) { this.list.push({ x: this.fx + u * this.c + v * this.s, y: y + h / 2, z: this.fz - u * this.s + v * this.c, hx: w / 2, hy: h / 2, hz: d / 2, rot: this.rot + turn, ledge: hold === 'ledge' }); }
  /** A solid face between four corners. */
  skin(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], hold: Hold = 'firm') { const p = [a, b, c, d].flatMap((q) => [this.fx + q[0] * this.c + q[2] * this.s, q[1], this.fz - q[0] * this.s + q[2] * this.c]); this.list.push({ x: (p[0] + p[3] + p[6] + p[9]) / 4, y: (p[1] + p[4] + p[7] + p[10]) / 4, z: (p[2] + p[5] + p[8] + p[11]) / 4, hx: 0, hy: 0, hz: 0, rot: 0, ledge: hold === 'ledge', corners: p }); }
  box(u: number, y: number, v: number, w: number, h: number, d: number, _color: string, o: { hold?: Hold } = {}) { if (o.hold) this.block(u, y, v, w, h, d, o.hold); }
  quad() {} side() {} flat() {}
}
