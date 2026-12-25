import * as THREE from 'three';
import { patch } from '../render/shared';
import type { CityData } from './citymap';
import { MODULES, assemble, type Placed } from './modules';

/** `n` are drawn, and the first `close` of them cast shadows. */
interface Kind { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; n: number; close: number }
const CELL = 24, key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
/** Draws the parts of the buildings around the camera. Each kind of part is one draw call, however many buildings use it. */
export class Modules {
  readonly group = new THREE.Group(); readonly list: Placed[]; private kinds = new Map<string, Kind>(); private cells = new Map<number, Placed[]>(); private at = new THREE.Vector3(1e9, 0, 0); private range = 120;
  constructor(city: CityData) {
    this.list = assemble(city); const most = new Map<string, number>(); for (const p of this.list) { most.set(p.kind, (most.get(p.kind) || 0) + 1); const k = key(p.x, p.z), a = this.cells.get(k); if (a) a.push(p); else this.cells.set(k, [p]); }
    const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), {
      key: 'module', vertexPars: 'attribute vec4 aFin,iTint; varying vec4 vFin; flat varying vec4 vTint;', vertexMain: 'vFin=aFin; vTint=iTint;', fragPars: 'varying vec4 vFin; flat varying vec4 vTint; float mh(float n){ return fract(sin(n*91.3458)*47453.5453); }',
      fragColor: 'diffuseColor.rgb*=mix(vec3(1.),vTint.rgb,vFin.x); if(vFin.w<.5) diffuseColor.rgb*=.86+.14*smoothstep(0.,2.5,vWPos.y);', fragRough: 'roughnessFactor=mix(vFin.y,min(vFin.y,.45),uWet);', fragMetal: 'metalnessFactor=vFin.z;',
      // Lamps come on at dusk, windows are lit in some homes and not in others, and coloured tubes glow all night with the odd flicker.
      fragEmissive: `if(vFin.w>.5){ if(vFin.w<1.5) totalEmissiveRadiance+=diffuseColor.rgb*(.05+3.2*uNight); else if(vFin.w<2.5){ float on=step(mh(vTint.a),.5)*smoothstep(.15+mh(vTint.a+3.)*.4,.3+mh(vTint.a+3.)*.4,uNight); vec3 warm=mix(vec3(1.,.68,.36),vec3(.7,.84,1.),step(.75,mh(vTint.a+7.))); totalEmissiveRadiance+=warm*on*.75*(.75+.25*sin(vWPos.y*2.6)); } else { float bad=step(.94,mh(vTint.a)); float f=1.-bad*step(.6,fract(sin(floor(uTime*11.)*12.9898+vTint.a*40.)*43758.5)); totalEmissiveRadiance+=vTint.rgb*vTint.rgb*(.12+3.*uNight)*f; } }`,
    });
    for (const [kind, n] of most) {
      const m = MODULES[kind], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3)); g.setAttribute('aFin', new THREE.Float32BufferAttribute(m.fin, 4)); g.setIndex(m.idx);
      const cap = Math.min(n, 1600), tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('iTint', tint); const mesh = new THREE.InstancedMesh(g, mat, cap); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = kind !== 'pipe' && kind !== 'tube' && kind !== 'crown' && kind !== 'sconce'; mesh.receiveShadow = true; mesh.name = 'part-' + kind; const k: Kind = { mesh, tint, n: 0, close: 0 }; mesh.onBeforeShadow = () => { mesh.count = k.close; }; mesh.onAfterShadow = () => { mesh.count = k.n; }; this.kinds.set(kind, k); this.group.add(mesh);
    }
  }
  /** `s` is the detail setting for street furniture, which these follow. */
  setRange(s: number) { this.range = 45 + 65 * s; this.at.set(1e9, 0, 0); }
  /** Choose what to draw: parts within range, on walls that face the camera, and roughly in view. Redone only after a few steps or a turn. */
  update(cam: THREE.Vector3, view: THREE.Vector3) {
    const h = Math.hypot(view.x, view.z) || 1, vx = view.x / h, vz = view.z / h, up = Math.abs(view.y) > 0.75; if (Math.hypot(cam.x - this.at.x, cam.z - this.at.z) < 6 && vx * this.look.x + vz * this.look.z > 0.94 && up === this.steep) return; this.at.copy(cam); this.look.set(vx, 0, vz); this.steep = up; const R = this.range, far = R * 2.2, N = Math.ceil(far / CELL), cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL); for (const k of this.kinds.values()) k.n = k.close = 0; this.rest.length = 0;
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (const p of this.cells.get((cx + i) * 4096 + cz + j) || []) {
      const dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz), lit = p.kind === 'tube' || p.kind === 'crown'; if (d > (lit ? far : R)) continue; if (d > 14 && !up && dx * vx + dz * vz < d * 0.28) continue; if (!p.roof && d > 9 && dx * Math.sin(p.rot) + dz * Math.cos(p.rot) > 7) continue; if (d < 34) { const k = this.put(p); if (k) k.close = k.n; } else this.rest.push(p); // near ones first: only those cast shadows
    }
    for (const p of this.rest) this.put(p); for (const { mesh, tint, n } of this.kinds.values()) { mesh.count = n; mesh.visible = n > 0; if (!n) continue; mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true; tint.clearUpdateRanges(); tint.addUpdateRange(0, n * 4); tint.needsUpdate = true; }
  }
  private put(p: Placed) { const k = this.kinds.get(p.kind)!, i = k.n; if (i >= k.tint.count) return null; k.n++; const c = Math.cos(p.rot), s = Math.sin(p.rot), m = k.mesh.instanceMatrix.array as Float32Array, o = i * 16, C = this.colour(p.tint), t = k.tint.array as Float32Array, q = i * 4; m[o] = c * p.sx; m[o + 1] = 0; m[o + 2] = -s * p.sx; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = p.sy; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = p.x; m[o + 13] = p.y; m[o + 14] = p.z; m[o + 15] = 1; t[q] = C.r; t[q + 1] = C.g; t[q + 2] = C.b; t[q + 3] = p.seed; return k; }
  private colours = new Map<string, THREE.Color>(); private colour(c: string) { let q = this.colours.get(c); if (!q) this.colours.set(c, (q = new THREE.Color(c))); return q; }
  private look = new THREE.Vector3(); private steep = false; private rest: Placed[] = [];
}
