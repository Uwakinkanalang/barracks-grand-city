import * as THREE from 'three';
import type { SignDef } from './citymap';
import { U } from '../render/shared';
import { makeCanvas } from '../render/textures';

const FONTS = ['"Big Shoulders Stencil Display"', '"Barlow Condensed"', 'Georgia', '"Trebuchet MS"'];

/** Draws every sign into one atlas so the whole city's signage is a single draw call. */
export function buildSigns(defs: SignDef[]): THREE.Mesh {
  const W = 2048, H = 3072, [c, g] = makeCanvas(W, H), cells = new Map<string, [number, number, number, number]>();
  let x = 0, y = 0, row = 0;
  const pos: number[] = [], uv: number[] = [], glow: number[] = [], idx: number[] = [];
  for (const s of [...defs].sort((a, b) => a.style.localeCompare(b.style))) {
    const key = s.text + s.color + s.style, ph = s.style === 'ad' ? 220 : s.style === 'road' ? 110 : 76, pw = Math.min(512, Math.round((ph * s.w) / s.h));
    let cell = cells.get(key);
    if (!cell) {
      if (x + pw + 4 > W) { x = 0; y += row + 4; row = 0; }
      cell = [x, y, pw, ph]; cells.set(key, cell); row = Math.max(row, ph);
      const lines = s.text.split('|'), font = FONTS[s.text.length % FONTS.length];
      g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, pw, ph); g.clip(); g.textAlign = 'center'; g.textBaseline = 'middle';
      const fit = (t: string, size: number, f: string, w = 800) => { do g.font = `${w} ${size}px ${f}, sans-serif`; while (g.measureText(t).width > pw * 0.9 && --size > 8); };
      if (s.style === 'neon') {
        g.fillStyle = 'rgba(14,13,16,.86)'; g.beginPath(); g.roundRect(1, 1, pw - 2, ph - 2, 10); g.fill();
        g.strokeStyle = s.color; g.lineWidth = 2.5; g.globalAlpha = 0.65; g.stroke(); g.globalAlpha = 1;
        fit(s.text, 54, font); g.shadowColor = s.color; g.shadowBlur = 14; g.fillStyle = s.color; g.fillText(s.text, pw / 2, ph / 2 + 3); g.shadowBlur = 4; g.globalAlpha = 0.75; g.fillStyle = '#fff'; g.lineWidth = 1; g.fillText(s.text, pw / 2, ph / 2 + 3);
      } else if (s.style === 'road') {
        g.fillStyle = s.color; g.fillRect(0, 0, pw, ph); g.strokeStyle = '#f4f7f2'; g.lineWidth = 4; g.strokeRect(6, 6, pw - 12, ph - 12); g.fillStyle = '#f4f7f2';
        lines.forEach((t, i) => { fit(t, 40, '"Barlow Condensed"', 600); g.fillText(t, pw / 2, (ph * (i + 0.5)) / lines.length + 2); });
      } else {
        const gr = g.createLinearGradient(0, 0, pw, ph); gr.addColorStop(0, s.color); gr.addColorStop(1, '#17151c'); g.fillStyle = gr; g.fillRect(0, 0, pw, ph);
        g.globalAlpha = 0.22; g.fillStyle = '#fff'; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(pw * 0.1 + k * 62, ph); g.lineTo(pw * 0.1 + k * 62 + 90, 0); g.lineTo(pw * 0.1 + k * 62 + 108, 0); g.lineTo(pw * 0.1 + k * 62 + 18, ph); g.fill(); } g.globalAlpha = 1;
        g.fillStyle = '#fff'; fit(lines[0], 92, FONTS[0]); g.fillText(lines[0], pw / 2, ph * 0.42); fit(lines[1] || '', 34, '"Barlow Condensed"', 600); g.fillStyle = '#ffe9b0'; g.fillText(lines[1] || '', pw / 2, ph * 0.76);
      }
      g.restore(); x += pw + 4;
    }
    const [cx, cy, cw, ch] = cell, cos = Math.cos(s.rot), sin = Math.sin(s.rot), i = pos.length / 3, e = s.style === 'neon' ? 1 : s.style === 'ad' ? 0.55 : 0.18;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(s.x + (u * s.w * cos) / 2, s.y + (v * s.h) / 2, s.z - (u * s.w * sin) / 2);
      uv.push((cx + 1 + ((u + 1) / 2) * (cw - 2)) / W, 1 - (cy + 1 + ((1 - v) / 2) * (ch - 2)) / H); glow.push(e);
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1)); geo.setIndex(idx);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.night; s.uniforms.uDay = U.day;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow=aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight,uDay; varying float vGlow;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=.22+.62*uDay+vGlow*(.35+2.6*uNight);');
  };
  const m = new THREE.Mesh(geo, mat); m.name = 'signs';
  return m;
}
