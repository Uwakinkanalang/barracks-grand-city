import * as THREE from 'three';
import { colorOf } from '../../server/wagers.mjs';
import { H, START, W } from '../arcade';
import { makeCanvas } from '../render/textures';
import { CABS, NEON, isFun, titleOf } from '../game/machines';
import { drawArt, drawWheel } from '../ui/art';

const SIZE = 1024, TALL = 2048, ROW = 170, SIGN = [512, 155] as const, SCREEN = [218, 170] as const, CASH = '#7fe0a0';
let sheet: THREE.CanvasTexture | null = null;
/** One picture with the name sign and the screen of every machine in the arcade, and of its cash machine in the last row. */
export function cabinetSheet() {
  if (sheet) return sheet; const [c, g] = makeCanvas(SIZE, TALL), rows = [...CABS.map((id) => [titleOf(id), NEON[id], id]), ['Cash machine', CASH, '']];
  rows.forEach(([name, color, id], i) => {
    const y = i * ROW, [w, h] = SIGN; g.save(); g.beginPath(); g.rect(0, y, w, h); g.clip(); g.fillStyle = '#15111d'; g.fillRect(0, y, w, h); g.strokeStyle = color; g.lineWidth = 9; g.strokeRect(9, y + 9, w - 18, h - 18); g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 20; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${name.length > 11 ? 70 : name.length > 9 ? 88 : 104}px "Big Shoulders Stencil Display","Arial Narrow",sans-serif`; g.fillText(name.toUpperCase(), w / 2, y + h / 2 + 5, w - 56); g.restore();
    const x = 530, [sw, sh] = SCREEN, m = x + sw / 2, n = y + sh / 2; g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip(); const back = g.createRadialGradient(m, n, 10, m, n, 130); back.addColorStop(0, '#3a3348'); back.addColorStop(1, '#0d0c13'); g.fillStyle = back; g.fillRect(x, y, sw, sh);
    const fun = CABS.find((q) => q === id && isFun(q)); if (fun && isFun(fun)) { /* a moment from the game itself */ const p = START[fun](7), z = sh / H; for (let n = 0; n < 9 * 30 && !p.hit; n++) { p.auto(); p.step(1 / 30); } g.translate(x - (fun === 'flyuwak' || fun === 'runsoldier' ? 8 : (W * z - sw) / 2), y); g.scale(z, z); p.draw(g, 1); }
    else if (id === 'bslot') for (let k = 0; k < 3; k++) { g.fillStyle = '#f4eddc'; g.fillRect(x + 14 + k * 65, y + 38, 59, 94); drawArt(g, 'helmet', x + 43 + k * 65, n, 52); } else if (id === 'broulette') drawWheel(g, m, n, 78, 0.3, colorOf, 1.2); else if (id === 'bmine') for (let k = 0; k < 9; k++) { const a = x + 40 + (k % 3) * 49, b = y + 16 + Math.floor(k / 3) * 48; g.fillStyle = '#5d5769'; g.fillRect(a, b, 43, 43); if (k === 1 || k === 5) drawArt(g, 'gem', a + 21, b + 21, 34); if (k === 6) drawArt(g, 'mine', a + 21, b + 21, 34); }
    else if (id === 'btalpak') { g.fillStyle = '#6a4c2c'; g.fillRect(x, y + 132, sw, 40); drawArt(g, 'Meron', m - 50, n + 6, 98); drawArt(g, 'Wala', m + 50, n + 6, 98, true); } else if (id === 'bcoinflip') { g.fillStyle = '#b87a1c'; g.beginPath(); g.arc(m, n, 66, 0, 7); g.fill(); g.fillStyle = '#f2c65a'; g.beginPath(); g.arc(m, n, 57, 0, 7); g.fill(); drawArt(g, 'soldier', m, n, 72); } else { drawArt(g, 'cash', m, n - 14, 96); g.fillStyle = CASH; g.font = '700 26px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillText('DEPOSIT AND WITHDRAW', m, y + 148, sw - 20); }
    g.restore();
  });
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 4; return sheet;
}
/** Where a sign or a screen lies on that picture. */
export function onSheet(row: number, what: 'sign' | 'screen') { const x = what === 'sign' ? 0 : 530, [w, h] = what === 'sign' ? SIGN : SCREEN, a = x / SIZE, b = (x + w) / SIZE, top = 1 - (row * ROW) / TALL, low = 1 - (row * ROW + h) / TALL; return [a, low, b, low, b, top, a, top]; }
