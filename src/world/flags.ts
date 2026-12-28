import * as THREE from 'three';
import { U, patch } from '../render/shared';

const HUES = ['#e8362b', '#f7c52c', '#2f7fd0', '#36a852', '#f07ab0', '#f4f4ee', '#f08a28'];
/** Strings of little fiesta flags that move in the wind, all drawn in one go. */
export class Flags {
  private pos: number[] = []; private col: number[] = []; private tip: number[] = []; private n = 0; private C = new THREE.Color();
  /** Hang one between two points, `sag` metres lower in the middle. */
  string(a: readonly number[], b: readonly number[], sag = 0.75) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), m = Math.floor(L / 0.52), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, k = this.n++;
    for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t; this.C.set(HUES[(i + k * 3) % HUES.length]); for (const [u, v] of [[-0.17, 0], [0.17, 0], [0, -0.42]]) { this.pos.push(x + dx * u, y + v, z + dz * u); this.col.push(this.C.r, this.C.g, this.C.b); this.tip.push(v ? 1 : 0); } }
  }
  mesh() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aTip', new THREE.Float32BufferAttribute(this.tip, 1)); g.computeVertexNormals();
    const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), { key: 'bunting', vertexPars: 'attribute float aTip; uniform float uTimeV;', uniforms: { uTimeV: U.time }, vertexMain: 'float bw=sin(uTimeV*3.1+position.x*1.7+position.z*2.3); transformed+=vec3(.6,.25,.8)*bw*(.05+.13*aTip); transformed.y+=sin(uTimeV*1.1+position.x*.3)*.05;', fragEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.16*uDay;' }); const mesh = new THREE.Mesh(g, mat); mesh.name = 'bunting'; return mesh;
  }
}
