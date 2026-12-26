import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARC, BALL, BOARD, CORNER, COURT, FENCE, HOOPS, RIM } from '../../server/hoops.mjs';
import { patch } from '../render/shared';
import { groundTextures, makeCanvas } from '../render/textures';
import { COURT_Y, courtFence } from './citymap';

const PX = 72, W = FENCE.x * 2, D = FENCE.z * 2, LINE = 0.055;
/** The painted ground, drawn in metres from the middle of the court. */
function paint() {
  const [cv, c] = makeCanvas(Math.round(W * PX), Math.round(D * PX)); c.translate(cv.width / 2, cv.height / 2); c.scale(PX, PX); const { half: H, side: S } = COURT, box = (x: number, z: number, w: number, d: number, f: string) => { c.fillStyle = f; c.fillRect(x, z, w, d); };
  box(-W / 2, -D / 2, W, D, '#34503f'); box(-H, -S, H * 2, S * 2, '#3f6d86'); c.lineWidth = LINE; c.strokeStyle = '#f2efe6';
  for (const h of HOOPS) { const s = h.s, key = 5.8, wide = 2.45, x = s * H; box(Math.min(x, x - s * key), -wide, key, wide * 2, '#c25a30'); c.strokeRect(Math.min(x, x - s * key), -wide, key, wide * 2); c.beginPath(); c.arc(x - s * key, 0, 1.8, 0, Math.PI * 2); c.stroke();
    const reach = Math.sqrt(ARC * ARC - CORNER * CORNER), a = Math.asin(CORNER / ARC); c.beginPath(); c.moveTo(x, -CORNER); c.lineTo(h.x - s * reach, -CORNER); if (s > 0) c.arc(h.x, 0, ARC, Math.PI + a, Math.PI - a, true); else c.arc(h.x, 0, ARC, -a, a); c.lineTo(x, CORNER); c.stroke();
    c.beginPath(); if (s > 0) c.arc(h.x, 0, 1.25, -Math.PI / 2, Math.PI / 2, true); else c.arc(h.x, 0, 1.25, -Math.PI / 2, Math.PI / 2); c.stroke(); for (const k of [1.75, 2.6, 3.45, 4.3]) for (const q of [-1, 1]) box(x - s * k - LINE / 2, q > 0 ? wide : -wide - 0.12, LINE, 0.12, '#f2efe6'); }
  c.fillStyle = '#e0a02e'; c.beginPath(); c.arc(0, 0, 1.8, 0, Math.PI * 2); c.fill(); c.stroke(); c.strokeRect(-H, -S, H * 2, S * 2); c.beginPath(); c.moveTo(0, -S); c.lineTo(0, S); c.stroke();
  c.fillStyle = '#1d2b2b'; c.beginPath(); c.arc(0, 0, 1.52, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#e0a02e'; c.lineWidth = 0.26; c.lineJoin = 'miter'; for (const y of [-0.62, 0, 0.62]) { c.beginPath(); c.moveTo(-0.8, y + 0.22); c.lineTo(0, y - 0.22); c.lineTo(0.8, y + 0.22); c.stroke(); } // the stripes of the Barracks
  c.fillStyle = 'rgba(242,239,230,.92)'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 1px "Barlow Condensed", "Arial Narrow", sans-serif'; for (const s of [-1, 1]) { c.save(); c.translate(0, s * 5.2); c.scale(1.5, 1.35); c.fillText('G A R D E N   S T R E E T', 0, 0, 9); c.restore(); }
  c.setTransform(1, 0, 0, 1, 0, 0); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9000; i++) { const x = rnd() * cv.width, y = rnd() * cv.height, q = rnd(); c.fillStyle = q < 0.55 ? `rgba(20,24,24,${0.05 + rnd() * 0.1})` : `rgba(235,230,215,${0.03 + rnd() * 0.07})`; c.beginPath(); c.ellipse(x, y, 1 + rnd() * 7, 1 + rnd() * 3, rnd() * 3, 0, 7); c.fill(); }
  for (let i = 0; i < 9; i++) { let x = rnd() * cv.width, y = rnd() * cv.height, a = rnd() * 6.28; c.strokeStyle = 'rgba(18,22,22,.4)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 26; k++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 13; y += Math.sin(a) * 13; c.lineTo(x, y); } c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** White steel with the shooter's square. */
function boardFace() { const [cv, c] = makeCanvas(512, 300), k = 512 / (BOARD.w * 2); c.fillStyle = '#e9e8e2'; c.fillRect(0, 0, 512, 300); c.strokeStyle = '#d2562a'; c.lineWidth = k * 0.05; c.strokeRect(k * 0.045, k * 0.045, 512 - k * 0.09, 300 - k * 0.09); c.strokeRect(256 - k * 0.295, 300 - k * (0.15 + 0.45), k * 0.59, k * 0.45); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(90,70,50,${0.03 + (i % 5) * 0.015})`; c.beginPath(); c.arc((i * 137) % 512, (i * 71) % 300, 5 + (i % 7) * 3, 0, 7); c.fill(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function mesh() { const [cv, c] = makeCanvas(128, 128); c.strokeStyle = '#fff'; c.lineWidth = 3.4; for (let i = -4; i < 9; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 128, 128); c.moveTo(i * 32 + 128, 0); c.lineTo(i * 32, 128); c.stroke(); } const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
/** Leather with its seams: two rings around the ball and one on either side. */
function leather() {
  const [cv, c] = makeCanvas(512, 256), im = c.createImageData(512, 256), S = 0.028; for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) { const th = ((y + 0.5) / 256) * Math.PI, ph = (x / 512) * Math.PI * 2, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph), bow = Math.abs(nx) - 0.66 + ny * ny * 0.12, d = Math.min(Math.abs(ny), Math.abs(nx), Math.abs(bow) / 0.75), k = Math.min(1, Math.max(0, (d - S * 0.55) / (S * 0.5))), g = 0.93 + 0.07 * Math.sin(x * 1.57) * Math.sin(y * 1.57), i = (y * 512 + x) * 4; im.data[i] = 22 + (199 * g - 22) * k; im.data[i + 1] = 18 + (92 * g - 18) * k; im.data[i + 2] = 16 + (38 * g - 16) * k; im.data[i + 3] = 255; void nz; }
  c.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 8) => { const d = b.clone().sub(a), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, sides, 1).translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return g.translate(a.x, a.y, a.z); };
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A net hanging from a rim at the origin: cords that cross on their way down. */
function net() { const n = 12, rows = 6, out: THREE.BufferGeometry[] = [], at = (i: number, j: number) => { const t = j / rows, r = RIM.r * (1 - 0.46 * Math.sin(t * 1.75)), a = ((i + (j % 2) / 2) / n) * Math.PI * 2; return v3(Math.cos(a) * r, -t * 0.43, Math.sin(a) * r); }; for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { out.push(rod(at(i, j), at(i, j + 1), 0.0042, 4), rod(at(i, j), at(i + (j % 2 ? 1 : -1), j + 1), 0.0042, 4)); } return mergeGeometries(out); }

/** Everything standing on the basketball court except the balls. */
export class CourtMesh {
  readonly group = new THREE.Group(); private nets: { m: THREE.Mesh; t: number }[] = [];
  constructor() {
    const G = this.group, wet = 'roughnessFactor=mix(roughnessFactor,.28,uWet);', add = (g: THREE.BufferGeometry, m: THREE.Material, shade = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shade; o.receiveShadow = true; G.add(o); return o; }; G.position.set(COURT.x, COURT_Y, COURT.z);
    const normalMap = groundTextures('asphalt').normalMap.clone(); normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(9, 9 * (D / W)); add(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2).translate(0, 0.004, 0), patch(new THREE.MeshStandardMaterial({ map: paint(), normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'court', fragColor: 'diffuseColor.rgb*=.86;', fragRough: wet }), false);
    const steel = patch(new THREE.MeshStandardMaterial({ color: '#23292a', roughness: 0.45, metalness: 0.6 }), { key: 'courtsteel', fragRough: wet }), orange = new THREE.MeshStandardMaterial({ color: '#d8481a', roughness: 0.42, metalness: 0.35 }), pad = patch(new THREE.MeshStandardMaterial({ color: '#d99a28', roughness: 0.7 }), { key: 'courtpad' }), cord = new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.9 }), cordNet = net(), frame: THREE.BufferGeometry[] = [], pads: THREE.BufferGeometry[] = [], rims: THREE.BufferGeometry[] = [];
    const face = [steel, steel, steel, steel, new THREE.MeshStandardMaterial({ map: boardFace(), roughness: 0.32 }), steel];
    for (const h of HOOPS) {
      const s = h.s, back = s * (COURT.half - BOARD.off), mid = (BOARD.low + BOARD.high) / 2, post = s * (COURT.half + 0.55); frame.push(rod(v3(post, 0, 0), v3(post, 2.75, 0), 0.085, 14)); let p = v3(post, 2.75, 0); for (let k = 1; k <= 7; k++) { const a = (k / 7) * (Math.PI / 2), q = v3(post - s * 0.6 * (1 - Math.cos(a)), 2.75 + 0.6 * Math.sin(a), 0); frame.push(rod(p, q, 0.08, 12)); p = q; } frame.push(rod(p, v3(back + s * 0.06, 3.35, 0), 0.075, 12)); for (const z of [-0.5, 0.5]) for (const y of [3.0, 3.8]) frame.push(rod(v3(back + s * 0.6, 3.35, 0), v3(back + s * 0.06, y, z), 0.022, 6)); pads.push(new THREE.BoxGeometry(0.34, 1.7, 0.34).translate(post, 0.95, 0));
      const b = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w * 2, BOARD.high - BOARD.low, BOARD.t * 2), face); b.position.set(back + s * BOARD.t, mid, 0); b.rotation.y = -s * Math.PI / 2; b.castShadow = b.receiveShadow = true; G.add(b);
      rims.push(new THREE.TorusGeometry(RIM.r + RIM.tube * 0.2, RIM.tube, 10, 44).rotateX(Math.PI / 2).translate(h.x, RIM.h, 0), new THREE.BoxGeometry(0.16, 0.012, 0.2).translate(back - s * 0.08, RIM.h - 0.004, 0), new THREE.BoxGeometry(0.02, 0.18, 0.2).translate(back - s * 0.012, RIM.h - 0.07, 0)); const n = add(cordNet, cord); n.position.set(h.x, RIM.h - 0.008, 0); this.nets.push({ m: n, t: 9 });
    }
    const wires: THREE.BufferGeometry[] = [], H = FENCE.h; for (const f of courtFence()) { const a = v3(f.x1 - COURT.x, 0, f.z1 - COURT.z), b = v3(f.x2 - COURT.x, 0, f.z2 - COURT.z), l = a.distanceTo(b), n = Math.max(1, Math.round(l / 2.8)), up = (p: THREE.Vector3, y: number) => v3(p.x, y, p.z); for (let k = 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); frame.push(rod(up(p, -0.1), up(p, H + 0.05), 0.032, 8)); } for (const y of [0.09, H / 2, H]) frame.push(rod(up(a, y), up(b, y), 0.02, 6)); const g = new THREE.PlaneGeometry(l, H - 0.09), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l * 3.6, uv.getY(i) * H * 3.6); wires.push(g.rotateY(Math.atan2(-(b.z - a.z), b.x - a.x)).translate((a.x + b.x) / 2, H / 2 + 0.045, (a.z + b.z) / 2)); }
    add(mergeGeometries(frame), steel); add(mergeGeometries(pads), pad); add(mergeGeometries(rims), orange); const w = add(mergeGeometries(wires), new THREE.MeshStandardMaterial({ color: '#59605f', alphaMap: mesh(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }), false); w.receiveShadow = false; w.renderOrder = 2;
  }
  /** A ball drops through the net at one end. */
  swish(i: number) { this.nets[i].t = 0; }
  update(dt: number) { for (const n of this.nets) { if (n.t > 1.6) continue; n.t += dt; const e = Math.exp(-3.4 * n.t), w = Math.cos(n.t * 15) * e; n.m.scale.set(1 + 0.16 * w, n.t > 1.6 ? 1 : 1 - 0.24 * w, 1 + 0.16 * w); n.m.rotation.x = Math.sin(n.t * 11) * 0.12 * e; } }
}
export function ballMesh() { const m = new THREE.Mesh(new THREE.SphereGeometry(BALL, 36, 24), new THREE.MeshStandardMaterial({ map: leather(), roughness: 0.72 })); m.castShadow = m.receiveShadow = true; return m; }
