import * as THREE from 'three';
import { Rng } from '../core/math';
import { F } from '../world/citymap';
import { bakedGround, wallArray, type GroundTex } from './walls';

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
};
const speckle = (g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, rng: Rng, light = 255) => {
  for (let i = 0; i < n; i++) { const v = rng.chance(0.5) ? 0 : light, s = rng.range(0.6, 2.4); g.fillStyle = `rgba(${v},${v},${v},${rng.next() * a})`; g.fillRect(rng.next() * w, rng.next() * h, s, s); }
};

/** The walls painted by hand, for when the pictures of render/walls.ts did not arrive. One layer covers two window bays by two floors. Alpha marks glass, which the shader lights at night. */
export function facadeArray(sharp = true): { color: THREE.DataArrayTexture; relief: THREE.DataArrayTexture } {
  const S = 512, K = sharp ? 2 : 1, R = S * K, N = 15, data = new Uint8Array(R * R * 4 * N), bumps = new Uint8Array(S * S * 4 * N), rng = new Rng(11), [small, sg] = canvas(S, S); void small;
  for (let layer = 0; layer < N; layer++) {
    const [gc, g] = canvas(R, R), [mc, m] = canvas(R, R); g.scale(K, K); m.scale(K, K);
    const wall = (c: string, sp = 0.09) => { g.fillStyle = c; g.fillRect(0, 0, S, S); speckle(g, S, S, 9000, sp, rng); for (let k = 0; k < 40; k++) { const x = rng.next() * S, y = rng.next() * S, h = rng.range(40, 170), gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(60,50,40,.07)'); gr.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = gr; g.fillRect(x, y, rng.range(2, 12), h); } };
    const glass = (x: number, y: number, w: number, h: number, top = '#7e97a8', bottom = '#4c6373') => {
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, top); gr.addColorStop(1, bottom);
      g.fillStyle = gr; g.fillRect(x, y, w, h); m.fillStyle = '#fff'; m.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, 7); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y, 5, h);
    };
    const bar = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); m.fillStyle = '#000'; m.fillRect(x, y, w, h); };
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
    const cells = (fn: (x: number, y: number) => void) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) fn(i * 256, j * 256); };
    switch (layer) {
      case F.glass: wall('#8d99a3'); cells((x, y) => { glass(x + 5, y + 5, 246, 200, '#9db6c6', '#6c8698'); bar(x + 125, y, 6, 212, '#dfe5ea'); g.fillStyle = '#5d6972'; g.fillRect(x, y + 208, 256, 48); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y + 206, 256, 4); }); break;
      case F.darkGlass: wall('#4d545c'); cells((x, y) => { glass(x + 3, y + 26, 250, 226, '#5c7183', '#33424f'); bar(x + 62, y + 26, 3, 226, '#20262c'); bar(x + 190, y + 26, 3, 226, '#20262c'); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x, y, 256, 3); }); break;
      case F.ribbon: wall('#e4e2dc', 0.12); cells((x, y) => { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + 178, 256, 6); glass(x, y + 56, 256, 122); bar(x + 60, y + 56, 6, 122, '#8f979c'); bar(x + 188, y + 56, 6, 122, '#8f979c'); g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x, y, 2, 256); g.fillStyle = 'rgba(90,80,60,.10)'; g.fillRect(x + 70, y + 184, 60, 72); }); break;
      case F.brick: wall('#efebe0', 0.13); // painted hollow blocks: joints ghost through the paint, rain has run down below every sill
        for (let y = 0; y < S; y += 16) { g.fillStyle = 'rgba(70,60,45,.09)'; g.fillRect(0, y, S, 1.5); for (let x = (y / 16) % 2 ? 0 : 16; x < S; x += 32) g.fillRect(x, y, 1.5, 16); } for (let k = 0; k < 9; k++) { const x = rng.next() * S, y = rng.next() * S; g.fillStyle = `rgba(${rng.chance(0.5) ? '120,110,95' : '255,255,255'},${rng.range(0.06, 0.16)})`; g.beginPath(); for (let q = 0; q < 9; q++) g.lineTo(x + Math.cos(q * 0.7) * rng.range(14, 46), y + Math.sin(q * 0.7) * rng.range(10, 34)); g.fill(); }
        cells((x, y) => { g.fillStyle = '#f3efe4'; g.fillRect(x + 66, y + 46, 124, 13); g.fillRect(x + 60, y + 200, 136, 11); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 60, y + 211, 136, 6); for (let k = 0; k < 13; k++) { const q = x + 62 + k * 11, h = rng.range(12, 44), gr = g.createLinearGradient(0, y + 212, 0, y + 212 + h); gr.addColorStop(0, 'rgba(48,42,32,.30)'); gr.addColorStop(1, 'rgba(48,42,32,0)'); g.fillStyle = gr; g.fillRect(q, y + 212, rng.range(2, 7), h); } g.fillStyle = '#c9ccc9'; g.fillRect(x + 74, y + 62, 108, 138); glass(x + 80, y + 68, 96, 128); bar(x + 125, y + 68, 6, 128, '#d5d8d5'); bar(x + 80, y + 104, 96, 5, '#d5d8d5'); }); break;
      case F.stucco: wall('#f2efe8', 0.07); cells((x, y) => { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x + 48, y + 52, 160, 150); glass(x + 58, y + 62, 140, 130); bar(x + 125, y + 62, 6, 130, '#fbfaf6'); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + 48, y + 202, 160, 6); }); break;
      case F.deco: wall('#f7f4ec', 0.05); cells((x, y) => { glass(x + 54, y + 48, 148, 140, '#8fb0ba', '#557783'); for (let k = 0; k < 4; k++) bar(x + 54, y + 76 + k * 28, 148, 3, '#f0ece2'); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x, y + 30, 256, 10); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + 40, 256, 5); g.fillStyle = 'rgba(40,120,130,.35)'; g.fillRect(x, y + 206, 256, 9); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x + 14, y + 45, 10, 160); g.fillRect(x + 232, y + 45, 10, 160); }); break;
      case F.stone: wall('#e2dccd', 0.14); for (let y = 0; y < S; y += 42) for (let x = (y / 42) % 2 ? -40 : 0; x < S; x += 80) { g.strokeStyle = 'rgba(60,50,35,.28)'; g.lineWidth = 2; g.strokeRect(x, y, 80, 42); }
        cells((x, y) => { g.fillStyle = '#cfc7b4'; g.fillRect(x + 72, y + 30, 112, 188); g.fillStyle = '#efe9da'; g.fillRect(x + 66, y + 24, 124, 12); glass(x + 84, y + 42, 88, 164, '#7f95a2', '#435865'); bar(x + 125, y + 42, 5, 164, '#5a5347'); bar(x + 84, y + 100, 88, 5, '#5a5347'); }); break;
      case F.metal: wall('#dadfe1', 0.06); for (let x = 0; x < S; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(0.4, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = gr; g.fillRect(x, 0, 16, S); }
        for (let k = 0; k < 24; k++) { const x = rng.next() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(120,60,25,.35)'); gr.addColorStop(1, 'rgba(120,60,25,0)'); g.fillStyle = gr; g.fillRect(x, rng.next() * 200, rng.range(3, 14), 300); }
        glass(70, 40, 120, 66); bar(128, 40, 5, 66, '#6b7276'); break;
      case F.siding: wall('#f3f0e6', 0.09); // smooth painted concrete with jalousie windows
        cells((x, y) => { for (let k = 0; k < 9; k++) { const h = rng.range(10, 36), gr = g.createLinearGradient(0, y + 188, 0, y + 188 + h); gr.addColorStop(0, 'rgba(60,52,40,.22)'); gr.addColorStop(1, 'rgba(60,52,40,0)'); g.fillStyle = gr; g.fillRect(x + 64 + k * 14, y + 188, rng.range(2, 7), h); } g.fillStyle = '#e9e4d6'; g.fillRect(x + 62, y + 58, 132, 128); g.fillStyle = '#6b5a48'; g.fillRect(x + 70, y + 66, 116, 112); glass(x + 74, y + 70, 50, 104, '#a5bcc0', '#6d868c'); glass(x + 132, y + 70, 50, 104, '#a5bcc0', '#6d868c'); for (let k = 0; k < 9; k++) for (const q of [74, 132]) { bar(x + q, y + 70 + k * 11.6, 50, 3, '#4b5a5e'); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + q, y + 73 + k * 11.6, 50, 2.5); } }); break;
      case F.shop: wall('#8c8478', 0.1); cells((x, y) => { g.fillStyle = '#3a3733'; g.fillRect(x, y + 64, 256, 192); glass(x + 9, y + 74, 238, 152, '#6d8290', '#33434d'); bar(x + 125, y + 74, 6, 152, '#2a2826'); g.fillStyle = '#25231f'; g.fillRect(x, y, 256, 62); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y + 60, 256, 4); g.fillStyle = '#5b534a'; g.fillRect(x, y + 228, 256, 28); }); break;
      case F.plain: wall('#ecebe6', 0.1); break;
      case F.roof: wall('#8b8a86', 0.28); speckle(g, S, S, 14000, 0.3, rng); for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(30,30,30,${rng.range(0.04, 0.14)})`; g.fillRect(rng.next() * 400, rng.next() * 400, rng.range(40, 160), rng.range(40, 160)); } break;
      case F.garage: wall('#b9b4aa', 0.1); cells((x, y) => { g.fillStyle = '#6a6e70'; g.fillRect(x + 14, y + 44, 228, 212); for (let k = 0; k < 13; k++) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x + 14, y + 44 + k * 16, 228, 3); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + 14, y + 48 + k * 16, 228, 3); } }); break;
      case F.yero: wall('#f1efea', 0.05); for (let x = 0; x < S; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(0.45, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = gr; g.fillRect(x, 0, 16, S); } for (const y of [0, 256]) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, y, S, 3); } for (let k = 0; k < 34; k++) { const x = Math.floor(rng.next() * 32) * 16, y = rng.next() * S, h = rng.range(40, 190), gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(122,58,24,${rng.range(0.25, 0.6)})`); gr.addColorStop(1, 'rgba(122,58,24,0)'); g.fillStyle = gr; g.fillRect(x + rng.range(0, 6), y, rng.range(5, 22), h); } break;
      case F.balcony: wall('#ece4d6', 0.09); cells((x, y) => { glass(x + 40, y + 34, 176, 190, '#86a0ae', '#465b68'); bar(x + 125, y + 34, 7, 190, '#f1ede4'); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, y + 246, 256, 10); }); break;
    }
    const a = g.getImageData(0, 0, R, R).data, b = m.getImageData(0, 0, R, R).data, off = layer * R * R * 4;
    for (let y = 0; y < R; y++) { const s = (R - 1 - y) * R * 4, d = off + y * R * 4; data.set(a.subarray(s, s + R * 4), d); for (let x = 0; x < R; x++) data[d + x * 4 + 3] = b[s + x * 4]; }
    // Relief: pale trim stands proud, mortar and shadow lines sink, glass sits deepest.
    sg.drawImage(gc, 0, 0, S, S); const lo = sg.getImageData(0, 0, S, S).data; sg.drawImage(mc, 0, 0, S, S); const lm = sg.getImageData(0, 0, S, S).data, H = new Float32Array(S * S); for (let i = 0; i < S * S; i++) H[i] = lm[i * 4] > 128 ? 0.02 : 0.35 + (lo[i * 4] * 0.4 + lo[i * 4 + 1] * 0.4 + lo[i * 4 + 2] * 0.2) / 390;
    const at = (x: number, y: number) => H[((y + S) % S) * S + ((x + S) % S)], bo = layer * S * S * 4; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const yy = S - 1 - y, dx = (at(x - 1, yy) - at(x + 1, yy)) * 1.6, dy = (at(x, yy + 1) - at(x, yy - 1)) * 1.6, l = Math.hypot(dx, dy, 1), d = bo + (y * S + x) * 4; bumps[d] = (dx / l) * 127 + 128; bumps[d + 1] = (dy / l) * 127 + 128; bumps[d + 2] = 230; /* matt */ bumps[d + 3] = 255; }
  }
  const color = wallArray(data, R); color.colorSpace = THREE.SRGBColorSpace; return { color, relief: wallArray(bumps, S) };
}

export type { GroundTex };
/** What the ground is made of: the baked pictures, or painted here if those did not arrive. Two textures of your own to set as you like. */
export function groundTextures(kind: GroundTex): { map: THREE.Texture; normalMap: THREE.Texture } {
  const baked = bakedGround(kind); if (baked) return { map: baked.map.clone(), normalMap: baked.normalMap.clone() };
  const S = 512, [c, g] = canvas(S, S), [, h] = canvas(S, S), rng = new Rng(kind.length * 97 + kind.charCodeAt(0));
  const base: Record<GroundTex, string> = { asphalt: '#55565a', walk: '#a9a59c', grass: '#5d7a3a', tile: '#b5ab9b', yard: '#8f8b83', sand: '#dcc79c', wood: '#a88a63' };
  g.fillStyle = base[kind]; g.fillRect(0, 0, S, S); h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  const wrapBlob = (x: number, y: number, r: number, col: string) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } };
  for (let i = 0; i < 26; i++) wrapBlob(rng.next() * S, rng.next() * S, rng.range(40, 130), rng.chance(0.5) ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.055)');
  const joints = (n: number, v: number) => { const s = S / n; for (let i = 0; i < n; i++) { g.fillStyle = `rgba(40,36,30,${v})`; g.fillRect(i * s, 0, 3, S); g.fillRect(0, i * s, S, 3); h.fillStyle = '#303030'; h.fillRect(i * s, 0, 4, S); h.fillRect(0, i * s, S, 4); } };
  if (kind === 'asphalt') { speckle(g, S, S, 60000, 0.2, rng, 215); speckle(h, S, S, 52000, 0.6, rng); for (let i = 0; i < 5; i++) { g.lineWidth = rng.range(0.5, 1.1); g.strokeStyle = `rgba(16,16,18,${rng.range(0.25, 0.5)})`; g.beginPath(); let x = rng.next() * S, y = rng.next() * S, a = rng.next() * 6.283; g.moveTo(x, y); for (let k = 0; k < 34; k++) { a += rng.range(-0.55, 0.55); g.lineTo((x += Math.cos(a) * 5), (y += Math.sin(a) * 5)); } g.stroke(); } for (let i = 0; i < 5; i++) wrapBlob(rng.next() * S, rng.next() * S, rng.range(8, 22), 'rgba(12,12,14,.3)'); }
  else if (kind === 'walk') { speckle(g, S, S, 9000, 0.12, rng); speckle(h, S, S, 6000, 0.2, rng); joints(4, 0.42); for (let i = 0; i < 24; i++) { g.fillStyle = 'rgba(35,32,30,.25)'; g.beginPath(); g.arc(rng.next() * S, rng.next() * S, rng.range(1.5, 4), 0, 7); g.fill(); } }
  else if (kind === 'grass') for (let i = 0; i < 30000; i++) { const x = rng.next() * S, y = rng.next() * S, l = rng.range(4, 11), v = rng.range(0.6, 1.35); g.strokeStyle = `rgba(${92 * v},${124 * v},${52 * v},.5)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng.range(-3, 3), y - l); g.stroke(); if (i % 3 === 0) { h.fillStyle = `rgba(${v * 170},${v * 170},${v * 170},.5)`; h.fillRect(x, y, 2, 5); } }
  else if (kind === 'tile') { const n = 8, s = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = rng.range(-0.07, 0.07); g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(40,20,0,${-v})`; g.fillRect(i * s, j * s, s, s); if ((i + j) % 4 === 0) { g.fillStyle = 'rgba(140,84,62,.16)'; g.fillRect(i * s, j * s, s, s); } } speckle(g, S, S, 6000, 0.1, rng); joints(n, 0.35); }
  else if (kind === 'yard') { speckle(g, S, S, 16000, 0.17, rng); speckle(h, S, S, 12000, 0.35, rng); joints(2, 0.3); for (let i = 0; i < 9; i++) wrapBlob(rng.next() * S, rng.next() * S, rng.range(12, 36), 'rgba(25,20,15,.32)'); }
  else if (kind === 'sand') { speckle(g, S, S, 26000, 0.12, rng); for (let y = 0; y < S; y += 16) { h.strokeStyle = 'rgba(210,210,210,.35)'; h.lineWidth = 5; h.beginPath(); for (let x = 0; x <= S; x += 16) h.lineTo(x, y + Math.sin((x / S) * 12.566) * 6); h.stroke(); } speckle(h, S, S, 14000, 0.3, rng); }
  else { const s = S / 8; for (let j = 0; j < 8; j++) { const v = rng.range(-0.13, 0.13); g.fillStyle = v > 0 ? `rgba(255,240,210,${v})` : `rgba(40,20,0,${-v})`; g.fillRect(0, j * s, S, s); for (let k = 0; k < 18; k++) { g.fillStyle = 'rgba(60,36,16,.13)'; g.fillRect(rng.next() * S, j * s + rng.next() * s, rng.range(40, 200), 1.4); } g.fillStyle = 'rgba(25,14,5,.6)'; g.fillRect(0, j * s, S, 3); h.fillStyle = '#222'; h.fillRect(0, j * s, S, 4); } }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const src = h.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4), H = (x: number, y: number) => src[(((y + S) % S) * S + ((x + S) % S)) * 4];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) / 255, dy = (H(x, y - 1) - H(x, y + 1)) / 255, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4; out[i] = (dx / l) * 127 + 128; out[i + 1] = (dy / l) * 127 + 128; out[i + 2] = 255 / l; out[i + 3] = 255; }
  const normalMap = new THREE.DataTexture(out, S, S); normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.minFilter = THREE.LinearMipmapLinearFilter; normalMap.magFilter = THREE.LinearFilter; normalMap.generateMipmaps = true; normalMap.anisotropy = 4; normalMap.needsUpdate = true;
  return { map, normalMap };
}

/** Leaf cluster (left half) and palm frond (right half) with alpha. */
export function leafTexture(): THREE.Texture {
  const [c, g] = canvas(1024, 512), rng = new Rng(5); g.scale(2, 2);
  for (let i = 0; i < 330; i++) {
    const a = rng.next() * 6.283, r = Math.sqrt(rng.next()) * (74 + 34 * Math.abs(Math.sin(a * 2.5))), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, v = 0.5 + 0.75 * (i / 330) * rng.range(0.75, 1.15), L = rng.range(7, 13), W = L * rng.range(0.34, 0.46);
    g.save(); g.translate(x, y); g.rotate(a + rng.range(-1, 1)); const gr = g.createLinearGradient(-L, 0, L, 0); gr.addColorStop(0, `rgb(${62 * v},${92 * v},${34 * v})`); gr.addColorStop(1, `rgb(${112 * v},${142 * v},${56 * v})`); g.fillStyle = gr; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(-L * 0.1, -W * 1.5, L, 0); g.quadraticCurveTo(-L * 0.1, W * 1.5, -L, 0); g.fill(); g.strokeStyle = `rgba(190,205,120,${0.35 * v})`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L * 0.9, 0); g.stroke(); g.restore();
  }
  g.strokeStyle = '#8a7a42'; g.lineWidth = 5; g.beginPath(); g.moveTo(256, 128); g.lineTo(508, 128); g.stroke();
  for (let i = 0; i < 58; i++) for (const s of [-1, 1]) { const x = 262 + i * 4.2, t = i / 58, l = Math.sin(Math.min(t * 1.25 + 0.16, 1) * 2.9) * 112 + 8, v = rng.range(0.75, 1.2); g.strokeStyle = `rgb(${88 * v},${122 * v},${54 * v})`; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + l * 0.4, 128 + s * l * 0.5, x + l * 0.55, 128 + s * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function noiseTexture(S = 256): THREE.Texture {
  const d = new Uint8Array(S * S * 4), rng = new Rng(3), oct = [4, 8, 16, 32, 64].map((n) => ({ n, v: Array.from({ length: n * n }, () => rng.next()) }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let s = 0, a = 0.5;
    for (const { n, v } of oct) { const fx = (x / S) * n, fy = (y / S) * n, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, w = fy - iy, su = u * u * (3 - 2 * u), sw = w * w * (3 - 2 * w), at = (i: number, j: number) => v[(j % n) * n + (i % n)]; s += a * ((at(ix, iy) * (1 - su) + at(ix + 1, iy) * su) * (1 - sw) + (at(ix, iy + 1) * (1 - su) + at(ix + 1, iy + 1) * su) * sw); a *= 0.5; }
    const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = s * 262; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/**
 * Emissive maps for the walls: what gives light, and where, on each kind of facade. Colour is the light itself. Alpha says whose it is:
 * 0 for lamps, ceiling panels and televisions behind a window, which only burn when someone is in, and 1 for lights fixed to the building.
 */
export function glowArray(): THREE.DataArrayTexture {
  const S = 256, N = 15, data = new Uint8Array(S * S * 4 * N), rng = new Rng(29), WARM = ['255,190,110', '255,206,140', '255,170,90'];
  for (let layer = 0; layer < N; layer++) {
    const [, g] = canvas(S, S), [, f] = canvas(S, S); for (const q of [g, f]) { q.fillStyle = '#000'; q.fillRect(0, 0, S, S); q.scale(0.5, 0.5); q.globalCompositeOperation = 'lighter'; }
    const spot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a = 1, squash = 1) => { c.save(); c.translate(x, y); c.scale(1, squash); const gr = c.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.35, `rgba(${rgb},${a * 0.42})`); gr.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = gr; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); }, bar = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rgb: string, a = 1) => { c.fillStyle = `rgba(${rgb},${a})`; c.fillRect(x, y, w, h); };
    const cells = (fn: (x: number, y: number, k: number) => void) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) fn(i * 256, j * 256, i * 2 + j); };
    /** Inside a window: the glow of a lamp somewhere in the room, darker toward the edges, with a television on in one of the four. */
    const home = (x: number, y: number, w: number, h: number, k: number) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); bar(g, x, y, w, h, WARM[k % 3], 0.2); if (k === 2) { spot(g, x + w * 0.35, y + h * 0.72, w * 0.8, '90,150,255', 0.95); bar(g, x + w * 0.2, y + h * 0.6, w * 0.3, h * 0.17, '190,220,255', 0.9); } else { const lx = x + w * rng.range(0.2, 0.8); spot(g, lx, y + h * 0.35, w * 0.75, WARM[k % 3], 1); spot(g, lx, y + h * 0.35, w * 0.14, '255,240,215', 1); } g.restore(); };
    /** Rows of ceiling panels, as seen from the street through an office window. */
    const office = (x: number, y: number, w: number, h: number, k: number) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const c = k % 2 ? '225,238,255' : '255,240,214'; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(${c},.5)`); gr.addColorStop(1, `rgba(${c},.1)`); g.fillStyle = gr; g.fillRect(x, y, w, h); for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) bar(g, x + w * (0.08 + q * 0.32) + r * 6, y + 9 + r * 15, w * 0.2 - r * 5, 7 - r * 1.6, c, 1 - r * 0.22); if (k === 1) bar(g, x + w * 0.6, y + h * 0.66, w * 0.14, h * 0.12, '120,180,255', 0.9); g.restore(); };
    switch (layer) {
      case F.glass: cells((x, y, k) => { office(x + 5, y + 5, 246, 200, k); bar(f, x, y + 206, 256, 5, '205,228,255', 0.75); }); break;
      case F.darkGlass: cells((x, y, k) => office(x + 3, y + 26, 250, 226, k)); break;
      case F.ribbon: cells((x, y, k) => office(x, y + 56, 256, 122, k)); break;
      case F.brick: cells((x, y, k) => home(x + 82, y + 69, 92, 126, k)); break;
      case F.stucco: cells((x, y, k) => home(x + 58, y + 62, 140, 130, k)); break;
      case F.deco: cells((x, y, k) => { home(x + 54, y + 48, 148, 140, k); bar(f, x, y + 40, 256, 3, '255,214,170', 0.9); const gr = f.createLinearGradient(0, y + 42, 0, y + 80); gr.addColorStop(0, 'rgba(255,200,150,.42)'); gr.addColorStop(1, 'rgba(255,200,150,0)'); f.fillStyle = gr; f.fillRect(x, y + 42, 256, 38); }); break;
      case F.stone: cells((x, y, k) => { home(x + 84, y + 42, 88, 164, k); if (k === 0) spot(f, x + 28, y + 236, 62, '255,205,150', 0.55, 1.6); }); break;
      case F.metal: office(70, 40, 120, 66, 0); spot(f, 256, 70, 70, '255,190,110', 0.8, 1.5); break;
      case F.siding: cells((x, y, k) => home(x + 74, y + 70, 108, 104, k)); break;
      case F.shop: cells((x, y, k) => { g.save(); g.beginPath(); g.rect(x + 9, y + 74, 238, 152); g.clip(); const c = ['255,226,180', '235,242,255', '255,205,150', '255,236,205'][k]; bar(g, x + 9, y + 74, 238, 152, c, 0.26); for (let q = 0; q < 5; q++) { spot(g, x + 30 + q * 49, y + 84, 30, c, 1, 1.9); bar(g, x + 26 + q * 49, y + 76, 9, 4, '255,250,240', 1); } for (let r = 0; r < 2; r++) bar(g, x + 24, y + 150 + r * 34, 208, 3, c, 0.75); if (k === 1) { g.font = '800 34px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.strokeStyle = 'rgba(255,60,80,1)'; g.lineWidth = 5; g.shadowColor = 'rgb(255,60,80)'; g.shadowBlur = 16; g.strokeText('OPEN', x + 190, y + 134); g.shadowBlur = 0; g.strokeStyle = 'rgba(255,220,225,1)'; g.lineWidth = 1.6; g.strokeText('OPEN', x + 190, y + 134); } g.restore(); bar(f, x, y + 63, 256, 4, c, 0.8); }); break;
      case F.garage: cells((x, y) => { spot(f, x + 128, y + 44, 90, '255,205,140', 0.8, 1.7); bar(f, x + 116, y + 36, 24, 6, '255,240,215', 1); }); break;
      case F.balcony: cells((x, y, k) => { home(x + 40, y + 34, 176, 190, k); spot(f, x + 20, y + 96, 46, '255,200,130', 0.85, 1.5); }); break;
    }
    const a = g.getImageData(0, 0, S, S).data, b = f.getImageData(0, 0, S, S).data; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const s = ((S - 1 - y) * S + x) * 4, d = (layer * S * S + y * S + x) * 4, fixed = b[s] + b[s + 1] + b[s + 2] > a[s] + a[s + 1] + a[s + 2], q = fixed ? b : a; data[d] = q[s]; data[d + 1] = q[s + 1]; data[d + 2] = q[s + 2]; data[d + 3] = fixed ? 255 : 0; }
  }
  const t = new THREE.DataArrayTexture(data, S, S, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
export { canvas as makeCanvas };
