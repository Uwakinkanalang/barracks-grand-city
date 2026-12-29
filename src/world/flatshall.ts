import type { Physics } from '../game/physics';
import { Place } from './places';

const H = Math.PI / 2, STEEL = '#c3c8cc', DARK = '#33261f', WOOD = '#7a5636';
/** Ten doors, ten colours. */
const DOORS = ['#b8453a', '#2f7f86', '#d8a43a', '#4d7a4a', '#7a4a78', '#c9713a', '#3a5f94', '#a8486a', '#5f8a3f', '#4a4f8a'], MATS = ['#6b4a3a', '#3f5a52', '#7a6a4a', '#5a3f4a', '#4a5568'], STEP = 2.3;
/** The hall of the apartment building: five doors on each side, each with its number, a name plate, a mat and the neighbour's things. */
export function flatshall(ph: Physics, X: number) {
  const p = new Place(ph, 'flats', X, { w: 4.6, d: 13.4, h: 2.9, floor: 'tile', tone: '#c9b79a', wall: '#e9dcc0', trim: '#6b4a33', fabric: '#8a5a3a', light: '#ffe2b4', power: 32, ceiling: '#f4eedf' }), K = p.k, G = p.glow; p.shell();
  for (const s of [-1, 1]) K.box(X + s * 2.285, 0.13, 0, 0.02, 0.86, 13.36, '#7fa39a', { bottom: true }); for (const s of [-1, 1]) K.box(X + s * 2.275, 0.99, 0, 0.035, 0.05, 13.36, WOOD, { bottom: true });
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1, z = 3.9 - Math.floor(i / 2) * STEP, n = i + 1, x = X + s * 2.27, c = DOORS[i];
    K.soft(x, 0, z, 0.1, 2.2, 1.1, '#efe6d2', 0.012); K.soft(x - s * 0.035, 0.02, z, 0.06, 2.1, 0.92, c, 0.012); for (const y of [0.2, 1.16]) for (const u of [-0.2, 0.2]) K.soft(x - s * 0.066, y, z + u, 0.014, 0.78, 0.3, c, 0.006); K.ball(x - s * 0.12, 1.02, z + s * 0.37, 0.032, '#d8b45a'); K.cyl(x - s * 0.085, 1.02, z + s * 0.37, 0.034, 0.012, '#b8954a', { ax: 'x', seg: 12 });
    K.soft(x - s * 0.03, 2.27, z, 0.05, 0.26, 0.36, DARK, 0.01); p.board('n' + n, s * 2.21, 2.4, z, -s * H, 0.32, 0.22, { fg: '#ffd890', size: 0.95 }); K.soft(X + s * 2.265, 1.42, z - s * 0.86, 0.03, 0.2, 0.62, '#f6f0df', 0.008); p.board('w' + n, s * 2.245, 1.52, z - s * 0.86, -s * H, 0.58, 0.16, { fg: '#3a2c22', size: 0.8 }); K.soft(X + s * 2.268, 1.2, z - s * 0.66, 0.03, 0.1, 0.07, '#e9e4d6', 0.008); G.box(X + s * 2.25, 1.235, z - s * 0.66, 0.008, 0.03, 0.03, '#ffb25a');
    p.fabric.soft(X + s * 1.86, 0, z, 0.52, 0.018, 0.86, MATS[i % 5], 0.006); if (i % 3 !== 2) for (const u of [0, 0.13]) { const zz = z + s * (0.56 + u); K.soft(X + s * 2.1, 0, zz, 0.25, 0.025, 0.095, ['#d0553a', '#3f6f98', '#e0b84a', '#6a8f5a'][i % 4], 0.01); K.soft(X + s * 2.15, 0.025, zz, 0.05, 0.03, 0.1, '#23252a', 0.008); }
    p.spot('d' + n, s * 1.62, z, s * H);
  }
  // what stands and hangs between the doors
  for (const [x, z] of [[-2.05, 2.75], [2.05, 0.45], [-2.05, -4.15]]) p.plant(x, z, 0.62); p.window(0, -6.7, 1.7, 0.95, 1.35); p.curtain(-1.05, -6.58, 2.45); p.curtain(1.05, -6.58, 2.45); p.table(0, -6.38, 1.0, 0.36, 0.74, WOOD); K.cyl(X, 0.74, -6.38, 0.06, 0.16, '#d9e4e2', { r1: 0.045, seg: 14 }); for (let i = 0; i < 6; i++) { const a = i * 1.05; K.cyl(X + Math.cos(a) * 0.05, 0.88, -6.38 + Math.sin(a) * 0.05, 0.006, 0.22 + (i % 3) * 0.05, '#4f7a44', { seg: 5 }); K.ball(X + Math.cos(a) * 0.07, 1.12 + (i % 3) * 0.05, -6.38 + Math.sin(a) * 0.07, 0.035, i % 2 ? '#fff7ec' : '#ffd1dc'); }
  // the board by the street door, and the electricity meters across from it
  K.soft(X - 2.25, 1.05, 5.45, 0.05, 1.3, 0.96, DARK, 0.014); K.soft(X - 2.235, 1.09, 5.45, 0.05, 1.22, 0.88, '#f3ead4', 0.01); p.board('title', -2.2, 2.2, 5.45, H, 0.84, 0.16, { fg: '#8a3a2a', size: 0.74 }); p.board('list', -2.2, 1.6, 5.45, H, 0.84, 0.98, { fg: '#33261f', size: 0.8, left: true });
  for (let i = 0; i < 10; i++) { const z = 5.05 + (i % 5) * 0.2, y = 1.35 + Math.floor(i / 5) * 0.34; K.soft(X + 2.23, y, z, 0.1, 0.26, 0.16, '#b9bfc0', 0.01); K.cyl(X + 2.17, y + 0.15, z, 0.055, 0.03, '#e8eef0', { ax: 'x', seg: 14 }); K.box(X + 2.165, y + 0.15, z, 0.012, 0.012, 0.06, '#c0392b'); } K.cyl(X + 2.24, 1.98, 5.45, 0.018, 0.9, STEEL, { seg: 7 });
  for (const z of [4.6, 1.4, -1.8, -5]) p.strip(0, z, 0.42, 1.2); return p;
}
