import * as THREE from 'three';
import type { SignDef } from './citymap';
import { U } from '../render/shared';
import { makeCanvas } from '../render/textures';

const FONTS = ['"Big Shoulders Stencil Display"', '"Barlow Condensed"', 'Georgia', '"Trebuchet MS"'];

/** The sheet all signs are drawn on. */
export const SHEET = { w: 2048, h: 4096 };
export const signKey = (s: SignDef) => s.text + s.color + s.style;
/** Give every different sign a place on the sheet: tall ones first, and each on the first shelf that has room. `k` is how large it is drawn. */
export function pack(defs: readonly SignDef[]) {
  const cells = new Map<string, { x: number; y: number; w: number; h: number; k: number }>(), shelves: { y: number; h: number; x: number }[] = [], own = new Map<string, { h: number; w: number; k: number }>(); let height = 0;
  for (const s of defs) { const key = signKey(s); if (own.has(key)) continue; const k = s.style === 'plate' ? 0.5 : s.small ? 0.79 : 1, ph = s.style === 'ad' ? 220 : s.style === 'road' ? 110 : 76; own.set(key, { h: Math.ceil(ph * k), w: Math.ceil(Math.min(512, (ph * s.w) / s.h) * k), k }); }
  for (const [key, o] of [...own].sort(([, a], [, b]) => b.h - a.h || b.w - a.w)) { let r = shelves.find((q) => q.h === o.h && q.x + o.w + 4 <= SHEET.w); if (!r) { r = { y: height, h: o.h, x: 0 }; shelves.push(r); height += o.h + 4; } cells.set(key, { x: r.x, y: r.y, ...o }); r.x += o.w + 4; }
  return { cells, height };
}

/** Draws every sign into one atlas so the whole city's signage is a single draw call. */
export function buildSigns(defs: SignDef[]): THREE.Mesh {
  const W = SHEET.w, H = SHEET.h, [c, g] = makeCanvas(W, H), [lc, L] = makeCanvas(W / 2, H / 2), { cells } = pack(defs), drawn = new Set<string>();
  L.fillStyle = '#000'; L.fillRect(0, 0, W / 2, H / 2); L.scale(0.5, 0.5); // the emissive map: only what gives light, at half the size
  const pos: number[] = [], uv: number[] = [], glow: number[] = [], idx: number[] = [];
  for (const s of defs.flatMap((d) => (d.blade ? [{ ...d, x: d.x + Math.sin(d.rot) * 0.05, z: d.z + Math.cos(d.rot) * 0.05 }, { ...d, x: d.x - Math.sin(d.rot) * 0.05, z: d.z - Math.cos(d.rot) * 0.05, rot: d.rot + Math.PI }] : [d])).sort((a, b) => a.style.localeCompare(b.style))) {
    const key = signKey(s), { x, y, w: cw, h: ch, k: big } = cells.get(key)!, pw = cw / big, ph = ch / big;
    if (!drawn.has(key)) { drawn.add(key);
      const lines = s.text.split('|'), font = FONTS[s.text.length % FONTS.length];
      for (const q of [g, L]) { q.save(); q.translate(x, y); q.scale(big, big); q.beginPath(); q.rect(0, 0, pw, ph); q.clip(); q.textAlign = 'center'; q.textBaseline = 'middle'; }
      const fit = (t: string, size: number, f: string, w = 800) => { do g.font = `${w} ${size}px ${f}, sans-serif`; while (g.measureText(t).width > pw * 0.9 && --size > 8); };
      if (s.style === 'neon') {
        g.fillStyle = 'rgba(14,13,16,.86)'; g.beginPath(); g.roundRect(1, 1, pw - 2, ph - 2, 10); g.fill();
        // Glass tubes on a dark board: pale by day, and by night a white-hot core in a coloured halo.
        fit(s.text, 54, font); g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 9; g.strokeText(s.text, pw / 2 + 2, ph / 2 + 6); g.fillStyle = s.color; g.globalAlpha = 0.8; g.fillText(s.text, pw / 2, ph / 2 + 3); g.globalAlpha = 1; g.strokeStyle = '#d9d6d0'; g.lineWidth = 2.2; g.strokeText(s.text, pw / 2, ph / 2 + 3); g.lineWidth = 2; g.strokeRect(5, 5, pw - 10, ph - 10);
        L.font = g.font; L.lineJoin = 'round'; L.shadowColor = s.color; L.strokeStyle = s.color; L.fillStyle = s.color; L.shadowBlur = 16; L.lineWidth = 6; L.strokeText(s.text, pw / 2, ph / 2 + 3); L.globalAlpha = 0.4; L.fillText(s.text, pw / 2, ph / 2 + 3); L.globalAlpha = 1; L.shadowBlur = 9; L.lineWidth = 3.5; L.beginPath(); L.roundRect(5, 5, pw - 10, ph - 10, 7); L.stroke(); L.shadowBlur = 0; L.strokeStyle = 'rgba(255,255,255,.75)'; L.lineWidth = 1.7; L.strokeText(s.text, pw / 2, ph / 2 + 3); L.lineWidth = 1.1; L.stroke();
      } else if (s.style === 'plate') { // painted wood beside a front door
        g.fillStyle = '#4a3322'; g.fillRect(0, 0, pw, ph); g.fillStyle = s.color; g.fillRect(5, 5, pw - 10, ph - 10); g.fillStyle = '#2c2018'; fit(s.text, 56, '"Barlow Condensed"', 700); g.fillText(s.text, pw / 2, ph / 2 + 4); L.globalAlpha = 0.4; L.drawImage(c, x, y, cw, ch, 0, 0, pw, ph);
      } else if (s.style === 'road') {
        g.fillStyle = s.color; g.fillRect(0, 0, pw, ph); g.strokeStyle = '#f4f7f2'; g.lineWidth = 4; g.strokeRect(6, 6, pw - 12, ph - 12); g.fillStyle = '#f4f7f2';
        lines.forEach((t, i) => { fit(t, 40, '"Barlow Condensed"', 600); g.fillText(t, pw / 2, (ph * (i + 0.5)) / lines.length + 2); });
        L.globalAlpha = 0.45; L.drawImage(c, x, y, pw, ph, 0, 0, pw, ph);
      } else {
        const gr = g.createLinearGradient(0, 0, pw, ph); gr.addColorStop(0, s.color); gr.addColorStop(1, '#17151c'); g.fillStyle = gr; g.fillRect(0, 0, pw, ph);
        g.globalAlpha = 0.22; g.fillStyle = '#fff'; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(pw * 0.1 + k * 62, ph); g.lineTo(pw * 0.1 + k * 62 + 90, 0); g.lineTo(pw * 0.1 + k * 62 + 108, 0); g.lineTo(pw * 0.1 + k * 62 + 18, ph); g.fill(); } g.globalAlpha = 1;
        const one = !lines[1] && s.style === 'board'; g.fillStyle = '#fff'; fit(lines[0], one ? ph * 0.8 : Math.min(92, ph * 0.62), FONTS[0]); g.fillText(lines[0], pw / 2, ph * (one ? 0.55 : 0.42)); fit(lines[1] || '', 34, '"Barlow Condensed"', 600); g.fillStyle = '#ffe9b0'; g.fillText(lines[1] || '', pw / 2, ph * 0.76); L.drawImage(c, x, y, pw, ph, 0, 0, pw, ph); L.fillStyle = 'rgba(0,0,0,.5)'; for (let k = 0; k < Math.max(pw, ph); k += 5) { L.fillRect(k, 0, 1.4, ph); L.fillRect(0, k, pw, 1.4); } // a screen made of small lamps
      }
      g.restore(); L.restore();
    }
    const cx = x, cy = y, cos = Math.cos(s.rot), sin = Math.sin(s.rot), i = pos.length / 3, e = s.style === 'neon' ? 1 : s.style === 'ad' ? 0.62 : 0.3, odd = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233 + s.y) * 43758.5) % 1;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(s.x + (u * s.w * cos) / 2, s.y + (v * s.h) / 2, s.z - (u * s.w * sin) / 2);
      uv.push((cx + 1 + ((u + 1) / 2) * (cw - 2)) / W, 1 - (cy + 1 + ((1 - v) / 2) * (ch - 2)) / H); glow.push(e, odd);
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 2)); geo.setIndex(idx);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const lights = new THREE.CanvasTexture(lc); lights.colorSpace = THREE.SRGBColorSpace; lights.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.night; s.uniforms.uDay = U.day; s.uniforms.uTime = U.time; s.uniforms.uLights = { value: lights };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlow; varying vec2 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow=aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight,uDay,uTime; uniform sampler2D uLights; varying vec2 vGlow;').replace('#include <map_fragment>', `#include <map_fragment>
{ float tired=step(.95,vGlow.y),hum=1.-tired*step(.7,fract(sin(floor(uTime*13.)*12.9898+vGlow.y*91.)*43758.5)); diffuseColor.rgb=diffuseColor.rgb*(.16+.68*uDay)+texture2D(uLights,vMapUv).rgb*vGlow.x*(.5+.75*uNight)*hum; }`);
  };
  const m = new THREE.Mesh(geo, mat); m.name = 'signs';
  return m;
}
