import * as THREE from 'three';
import { clamp01 } from '../core/math';
import type { VehicleSpec } from './vehicleSpecs';

/** The soft dark patch where a vehicle keeps the sky off the road: how wide and long, how far to the side, and how dark. Nothing once it has left the ground. */
export function shadeUnder(s: VehicleSpec, wheels: number, up: number): { w: number; l: number; x: number; a: number } | null {
  const a = (s.kind === 'moto' ? 0.62 : 0.78) * clamp01(wheels / 4) * clamp01((up - 0.4) / 0.4); if (a < 0.02) return null; return { w: (s.kind === 'moto' ? 0.3 : s.wid) + 0.55, l: s.len + 0.6, x: 0, a };
}

/** Draws the patches under all vehicles and animals in one go. */
export class Shade {
  readonly mesh: THREE.InstancedMesh; private a: THREE.InstancedBufferAttribute; private n = 0; private M = new THREE.Matrix4(); private L = new THREE.Matrix4(); private one = new THREE.Vector3(1, 1, 1);
  constructor(private max: number) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute('iA', this.a);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: 'attribute float iA; varying vec2 q; varying float a; void main(){ q=uv*2.-1.; vec4 p=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); a=iA*smoothstep(110.,60.,-p.z); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec2 q; varying float a; void main(){ vec2 e=smoothstep(vec2(1.),vec2(.5,.72),abs(q)); gl_FragColor=vec4(0.,0.,0.,a*e.x*e.y); }' });
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1.5; this.mesh.count = 0; this.mesh.name = 'shade';
  }
  begin() { this.n = 0; }
  /** Where the wheels stand, without the sway of the body on its springs. */
  add(s: VehicleSpec, pos: THREE.Vector3, quat: THREE.Quaternion, wheels: number) {
    if (this.n >= this.max) return; const at = this.M.compose(pos, quat, this.one), q = shadeUnder(s, wheels, at.elements[5]); if (!q) return; const e = this.L.elements; e[0] = q.w; e[10] = q.l; e[12] = q.x; e[13] = 0.035; this.mesh.setMatrixAt(this.n, at.multiply(this.L)); this.a.setX(this.n++, q.a);
  }
  /** The same under anything else that stands on the ground: `w` wide, `l` long, turned by `h`. */
  under(x: number, y: number, z: number, h: number, w: number, l: number, a: number) { if (this.n >= this.max) return; const c = Math.cos(h), s = Math.sin(h), e = this.M.identity().elements; e[0] = c * w; e[2] = -s * w; e[8] = s * l; e[10] = c * l; e[12] = x; e[13] = y + 0.03; e[14] = z; this.mesh.setMatrixAt(this.n, this.M); this.a.setX(this.n++, a); }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) this.mesh.instanceMatrix.needsUpdate = this.a.needsUpdate = true; }
}
