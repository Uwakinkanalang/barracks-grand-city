import * as THREE from 'three';
import { MeshBuilder, U, patch } from '../render/shared';
import { groundTextures, makeCanvas } from '../render/textures';
import { Flags } from './flags';
import { BEDS, FLIGHTS, GATEWAY, GRID, LAMPS, PLAZA, SPEAKERS, STAGE, TOWERS, tile } from './plaza';
import { cyl } from './props';

const RED = '#8f2a24', DEEP = '#5e1b1a', INK = '#1a1b20', STEEL = '#8f959b', GOLD = '#d9a83a', HUES = ['#ff5a36', '#ffb020', '#4fd6c0', '#6a8cff', '#ff6ab0'];
/** Ten digits and one plain square, white on nothing, in a sheet of four by three. */
function digits() {
  const [cv, c] = makeCanvas(1024, 768); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 250px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  for (let d = 0; d < 10; d++) { const x = (d % 4) * 256 + 128, y = Math.floor(d / 4) * 256 + 128, m = c.measureText(String(d)), w = m.width || 120, up = m.actualBoundingBoxAscent || 90, down = m.actualBoundingBoxDescent || 90, k = 232 / (up + down); c.save(); c.translate(x, y); c.scale(Math.min(1.35, 200 / w), k); c.fillText(String(d), 0, (up - down) / 2); c.restore(); }
  c.fillRect(2 * 256, 2 * 256, 256, 256); const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; return t;
}
/** Lines and numbers on the ground, all in one piece. */
function numbers() {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], C = new THREE.Color(), s = GRID.size, half = s * 5;
  // `u` runs to the right of whoever looks at the stage, `v` towards it.
  const quad = (x: number, z: number, w: number, d: number, cell: number, c: string, a: number, y = 0) => { const n = pos.length / 3, cx = cell % 4, cy = 2 - Math.floor(cell / 4); C.set(c); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(x - (u - 0.5) * w, y, z + (v - 0.5) * d); nor.push(0, 1, 0); uv.push(cell === 10 ? 0.625 : (cx + 0.1 + u * 0.8) / 4, cell === 10 ? 1 / 6 : (cy + 0.02 + v * 0.96) / 3); col.push(C.r, C.g, C.b, a); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let n = 1; n <= 100; n++) { const t = tile(n), k = (n * 37 + Math.floor((n - 1) / 10) * 11) % 7; quad(t.x, t.z, s, s, 10, k < 4 ? '#ffffff' : '#20242c', k < 4 ? 0.05 + k * 0.03 : 0.03 + (k - 4) * 0.03); }
  for (let k = 0; k <= 10; k++) { const o = -half + k * s, w = k % 10 ? 0.17 : 0.34; quad(GRID.x + o, GRID.z, w, half * 2 + 0.34, 10, '#2c2f35', 0.94); quad(GRID.x, GRID.z + o, half * 2 + 0.34, w, 10, '#2c2f35', 0.94); }
  for (let n = 1; n <= 100; n++) { const t = tile(n), l = String(n), W = 1.36; for (let i = 0; i < l.length; i++) quad(t.x - (i - (l.length - 1) / 2) * W, t.z, W * 0.96, 2.5, Number(l[i]), '#2f3238', 0.9); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); return g;
}
/** The picture on the screen behind the stage. */
function show() {
  const [cv, c] = makeCanvas(1024, 400), g = c.createLinearGradient(0, 0, 1024, 400); g.addColorStop(0, '#2a0d2e'); g.addColorStop(0.5, '#7a1f2a'); g.addColorStop(1, '#e0702a'); c.fillStyle = g; c.fillRect(0, 0, 1024, 400);
  for (let i = 0; i < 18; i++) { c.save(); c.translate(512, 420); c.rotate(((i - 8.5) / 18) * Math.PI); c.fillStyle = i % 2 ? 'rgba(255,190,90,.13)' : 'rgba(255,255,255,.04)'; c.beginPath(); c.moveTo(-14, 0); c.lineTo(-95, -900); c.lineTo(95, -900); c.lineTo(14, 0); c.fill(); c.restore(); }
  c.lineJoin = 'miter'; c.strokeStyle = '#ffb020'; c.lineWidth = 20; for (const y of [58, 98, 138]) { c.beginPath(); c.moveTo(442, y + 26); c.lineTo(512, y - 14); c.lineTo(582, y + 26); c.stroke(); } // the stripes of the Barracks
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff6e4'; c.font = '800 128px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; c.fillText('BARRACKS', 512, 238, 900); c.fillStyle = '#ffcf6a'; c.font = '700 58px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; c.fillText('E V E N T   P L A Z A', 512, 334, 900);
  c.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 0; x < 1024; x += 64) c.fillRect(x, 0, 2, 400); for (let y = 0; y < 400; y += 57) c.fillRect(0, y, 1024, 2); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** A square tower or beam of steel tubes, `len` long, standing up or lying along x. */
function truss(m: MeshBuilder, x: number, y: number, z: number, len: number, along: boolean, s = 0.6) {
  const b = (u: number, v: number, w: number, lu: number, lv: number, lw: number) => (along ? m.box(x + v, y + u, z + w, lv, lu, lw, STEEL, { bottom: true }) : m.box(x + u, y + v, z + w, lu, lv, lw, STEEL)), h = s / 2 - 0.03; for (const p of [-h, h]) for (const q of [-h, h]) along ? b(p, 0, q, 0.06, len, 0.06) : b(p, 0, q, 0.06, len, 0.06);
  for (let k = 0.3; k < len; k += 0.75) { const v = along ? k - len / 2 : k; for (const p of [-h, h]) if (along) { b(-h, v, p, s - 0.06, 0.04, 0.04); b(p, v, 0, 0.04, 0.04, s - 0.06); } else { b(0, v, p, s - 0.06, 0.04, 0.04); b(p, v, 0, 0.04, 0.04, s - 0.06); } }
}
/** A star lantern, as hung out for Christmas, facing both ways. */
function parol(m: MeshBuilder, x: number, y: number, z: number, r: number, c: string, d: string) { for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.2832, p = (t: number, q: number, o = 0) => [x + Math.sin(t) * q, y + Math.cos(t) * q, z + o]; for (const s of [-1, 1]) { const l = p(a - 0.628, r * 0.42), t = p(a, r), e = p(a + 0.628, r * 0.42), o = [x, y, z + s * 0.16]; if (s > 0) m.quad(o, e, t, l, [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], k % 2 ? c : d); else m.quad(o, l, t, e, [0, 0, -1], [0, 0, 1, 0, 1, 1, 0, 1], k % 2 ? c : d); } } }
function build() {
  const m = new MeshBuilder(), lit = new MeshBuilder(), S = STAGE, F = S.z - S.d / 2, B = S.z + S.d / 2, E = S.w / 2;
  m.box(S.x, 0, S.z, S.w, S.h - 0.02, S.d, INK, { noTop: true }); for (let k = 0; k < 16; k++) m.flat(S.x, F + ((k + 0.5) * S.d) / 16, S.w, S.d / 16 - 0.02, S.h, k % 3 === 0 ? '#5c4636' : k % 3 === 1 ? '#654e3c' : '#574232'); m.flat(S.x, S.z, S.w, S.d, S.h - 0.02, '#1d1713'); m.box(S.x, S.h - 0.1, F - 0.03, S.w + 0.1, 0.12, 0.08, GOLD, { bottom: true });
  for (let x = -E + 0.25; x < E; x += 0.5) if (Math.abs(x) > S.steps / 2) m.box(S.x + x, 0, F - 0.05 - (Math.round(x * 2) % 2 ? 0.05 : 0), 0.46, S.h - 0.1, 0.1, Math.round(x * 2) % 2 ? RED : DEEP); // a curtain along the front
  for (const f of FLIGHTS) for (let k = 0; k < 6; k++) { const o = ((k + 0.5) * S.run) / 6, h = S.h * (1 - (k + 0.5) / 6), w = f.dx ? S.run / 6 : f.w, d = f.dx ? f.w : S.run / 6; m.box(f.x + f.dx * o, 0, f.z + f.dz * o, w, h, d, '#77746d', { topColor: '#8f8c84' }); const e = ((k + 1) * S.run) / 6 - 0.03; m.box(f.x + f.dx * e, h - 0.01, f.z + f.dz * e, f.dx ? 0.05 : f.w, 0.02, f.dx ? f.w : 0.05, '#e6cf74'); }
  m.box(S.x, 0, B - 0.2, S.w, S.roof, 0.4, INK); for (const s of [-1, 1]) { const x = S.x + s * 12.6; m.box(x, 1.7, B - 0.46, 5, 7.2, 0.08, RED, { bottom: true }); m.box(x, 1.7, B - 0.51, 5, 0.25, 0.04, GOLD, { bottom: true }); m.box(x, 8.65, B - 0.51, 5, 0.25, 0.04, GOLD, { bottom: true }); for (const y of [3.4, 4.6, 5.8]) for (const k of [-1, 1]) m.quad([x + k * 1.9, y, B - 0.52], [x, y + 1.2, B - 0.52], [x, y + 0.6, B - 0.52], [x + k * 1.9, y - 0.6, B - 0.52].map((v) => v), [0, 0, -1], [0, 0, 1, 0, 1, 1, 0, 1], GOLD); }
  m.box(S.x, S.roof, S.z - 0.2, S.w + 1.4, 0.5, S.d + 1.2, DEEP, { bottom: true, topColor: RED }); m.box(S.x, S.roof - 0.35, F - 0.86, S.w + 1.5, 1, 0.14, RED, { bottom: true }); m.box(S.x, S.roof - 0.4, F - 0.88, S.w + 1.5, 0.1, 0.18, GOLD, { bottom: true });
  for (const t of TOWERS) { truss(m, t.x, 0, t.z, S.roof, false); m.box(t.x, 0, t.z, 0.9, S.h + 0.06, 0.9, INK); } truss(m, S.x, S.roof - 0.9, F + 0.9, S.w - 2, true, 0.45); truss(m, S.x, S.roof - 0.9, S.z + 1.6, S.w - 2, true, 0.45);
  for (let k = 0; k < 12; k++) { const x = S.x - 13.2 + k * 2.4; m.box(x, S.roof - 1.62, F + 0.9, 0.3, 0.36, 0.42, INK, { bottom: true }); lit.box(x, S.roof - 1.6, F + 0.66, 0.24, 0.28, 0.04, HUES[k % 5], { bottom: true }); lit.box(x, S.roof - 1.64, F + 0.9, 0.22, 0.03, 0.3, HUES[k % 5], { bottom: true }); }
  for (const t of SPEAKERS) for (let k = 0; k < 5; k++) { m.box(t.x, k * 0.72, t.z, 1.7, 0.69, 1.4, '#17181c'); m.box(t.x, k * 0.72 + 0.07, t.z - 0.71, 1.52, 0.55, 0.03, '#2b2d33'); for (const s of [-0.38, 0.38]) m.box(t.x + s, k * 0.72 + 0.16, t.z - 0.735, 0.38, 0.38, 0.02, '#0f1013'); }
  cyl(m, S.x, S.h, F + 2, 0.17, 0.15, 0.04, INK, 10); cyl(m, S.x, S.h, F + 2, 0.015, 0.015, 1.48, '#3a3d42', 5); m.box(S.x, S.h + 1.46, F + 1.95, 0.06, 0.06, 0.16, '#0f1013', { bottom: true }); for (const s of [-1, 1]) m.box(S.x + s * 2.4, S.h, F + 0.7, 0.8, 0.34, 0.5, '#1c1d22');
  const G = GATEWAY; for (const s of [-1, 1]) { const x = G.x + s * G.half; m.box(x, 0, G.z, 0.7, G.h, 0.7, RED); m.box(x, 0, G.z, 0.95, 0.5, 0.95, '#4a4742'); for (const y of [1.6, 3.2, 4.8]) m.box(x, y, G.z, 0.76, 0.12, 0.76, GOLD, { bottom: true }); parol(lit, x, G.h + 2.35, G.z, 0.85, '#ff5a36', '#ffd23d'); }
  m.box(G.x, G.h, G.z, G.half * 2 + 1.6, 1.5, 0.5, '#23252b', { bottom: true }); for (const y of [G.h - 0.02, G.h + 1.42]) m.box(G.x, y, G.z, G.half * 2 + 1.7, 0.1, 0.62, GOLD, { bottom: true });
  for (const b of BEDS) for (const [x, z, w, d] of [[0, -b.d / 2, b.w + 0.2, 0.2], [0, b.d / 2, b.w + 0.2, 0.2], [-b.w / 2, 0, 0.2, b.d], [b.w / 2, 0, 0.2, b.d]]) m.box(b.x + x, 0, b.z + z, w, 0.13, d, '#b7b3a8'); return { m, lit };
}

/** The event plaza as it looks: ground, numbers, stage, screen, flags, and at night the beams over the crowd. */
export class PlazaMesh {
  readonly group = new THREE.Group(); private screen: THREE.MeshStandardMaterial; private beams = new THREE.Group(); private glow: THREE.MeshBasicMaterial;
  constructor() {
    const G = this.group, wet = 'roughnessFactor=mix(roughnessFactor,.28,uWet);', add = (g: THREE.BufferGeometry, mat: THREE.Material, name: string, shade = false) => { const o = new THREE.Mesh(g, mat); o.name = name; o.castShadow = shade; o.receiveShadow = true; o.matrixAutoUpdate = false; G.add(o); return o; };
    const world = (g: THREE.BufferGeometry, k: number) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / k, p.getZ(i) / k); return g; }, ground = (kind: 'tile' | 'grass', key: string, o: THREE.MeshStandardMaterialParameters) => { const t = groundTextures(kind); for (const x of [t.map, t.normalMap]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; } return patch(new THREE.MeshStandardMaterial({ ...t, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.85, polygonOffset: true, ...o }), { key, fragRough: wet }); };
    add(world(new THREE.PlaneGeometry(PLAZA.w, PLAZA.d).rotateX(-Math.PI / 2).translate(PLAZA.x, 0.02, PLAZA.z), 5), ground('tile', 'plaza', { color: '#d3d8e2', polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'plaza');
    const beds = new MeshBuilder(); for (const b of BEDS) beds.flat(b.x, b.z, b.w, b.d, 0.07); add(world(beds.geometry(), 4), ground('grass', 'plazabeds', { polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 'plaza-beds');
    const n = add(numbers().translate(0, 0.024, 0), patch(new THREE.MeshStandardMaterial({ map: digits(), vertexColors: true, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { key: 'plazanumbers', fragRough: wet }), 'plaza-numbers'); n.renderOrder = 1;
    const { m, lit } = build(); add(m.geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.08 }), { key: 'solid' }), 'plaza-stage', true); add(lit.geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: THREE.DoubleSide }), { key: 'plazalit', fragEmissive: 'totalEmissiveRadiance+=vColor.rgb*mix(.22,1.7,uNight);' }), 'plaza-lamps');
    this.screen = new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.4, emissive: '#ffffff', emissiveMap: show() }); add(new THREE.PlaneGeometry(18.4, 7.2).rotateY(Math.PI).translate(STAGE.x, 5.3, STAGE.z + STAGE.d / 2 - 0.44), this.screen, 'plaza-screen');
    const f = new Flags(), at = (l: { x: number; z: number }): [number, number, number] => [l.x, 6.7, l.z], [w, e] = [LAMPS.filter((l) => l.s < 0), LAMPS.filter((l) => l.s > 0)], g = [-1, 1].map((s): [number, number, number] => [GATEWAY.x + s * GATEWAY.half, GATEWAY.h + 1.4, GATEWAY.z]); for (const l of [w, e]) for (let k = 1; k < l.length; k++) f.string(at(l[k - 1]), at(l[k]), 1.3); f.string(g[0], at(w[0]), 1); f.string(g[1], at(e[0]), 1); f.string(at(w[0]), g[1], 1.2); f.string(at(e[0]), g[0], 1.2); G.add(f.mesh());
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); for (let k = 0; k < 6; k++) { const L = 34, c = new THREE.ConeGeometry(2.6, L, 14, 1, true).translate(0, -L / 2, 0), p = c.attributes.position, col = new Float32Array(p.count * 3), q = new THREE.Color(HUES[k % 5]); for (let i = 0; i < p.count; i++) { const a = p.getY(i) < -1 ? 0 : 0.34; col.set([q.r * a, q.g * a, q.b * a], i * 3); } c.setAttribute('color', new THREE.BufferAttribute(col, 3)); const o = new THREE.Mesh(c, this.glow); o.position.set(STAGE.x - 12 + k * 4.8, STAGE.roof - 1.4, STAGE.z - STAGE.d / 2 + 0.7); o.renderOrder = 6; this.beams.add(o); } G.add(this.beams);
  }
  /** `clock` in seconds, the same for every player, so that everyone sees the beams sweep alike. */
  update(clock: number, cam: THREE.Vector3, fine = true) {
    const night = U.night.value, d = Math.hypot(cam.x - PLAZA.x, cam.z - PLAZA.z); this.screen.emissiveIntensity = 0.75 + night * 0.5; this.beams.visible = fine && night > 0.25 && d < 320; if (!this.beams.visible) return; this.glow.opacity = Math.min(1, (night - 0.25) * 2);
    this.beams.children.forEach((o, k) => o.rotation.set(0.95 + Math.sin(clock * 0.5 + k * 1.3) * 0.22, 0, Math.sin(clock * 0.37 + k * 0.9) * 0.55));
  }
}
