import * as THREE from 'three';

export interface Arc { /** How many pieces it is made of. */ parts?: number; /** How far it strays from a straight line, in metres. */ wild?: number; width?: number; life?: number; /** 0 is red, 1 yellow, 2 white. */ hue?: number; /** It moves along with someone. */ vx?: number; vy?: number; vz?: number }
/**
 * Lightning. Thin glowing pieces that appear, flicker and are gone, all in one draw. The graphics card works out
 * how each of them fades and moves, so nothing has to be sent to it for pieces that are already there.
 */
export class Bolts {
  static readonly MAX = 360; readonly group = new THREE.Group(); private geo = new THREE.InstancedBufferGeometry(); private mesh: THREE.Mesh; private at: THREE.InstancedBufferAttribute[]; private i = 0; private seen = 0; private time = 0; private ends = new Float32Array(Bolts.MAX);
  constructor() {
    const q = new THREE.PlaneGeometry(1, 1), N = Bolts.MAX; this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position); this.at = ['a0', 'a1', 'a2', 'a3'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, a); return a; }); this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ uniforms: { now: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false,
      vertexShader: `attribute vec4 a0,a1,a2,a3; uniform float now; varying float side,vis; varying vec3 tint; float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
void main(){ float age=now-a1.w,u=age/max(a2.x,.001); vis=(u<0.||u>1.)?0.:(1.-u)*(.7+.3*step(.3,h1(a2.z+floor(now*34.)))); vec3 m=a3.xyz*age; vec4 A=viewMatrix*vec4(a0.xyz+m,1.),B=viewMatrix*vec4(a1.xyz+m,1.); vec2 d=B.xy-A.xy; d=length(d)>1e-4?normalize(d):vec2(1.,0.); vec4 p=mix(A,B,position.x+.5); float w=clamp(a0.w,-p.z*.0011,-p.z*.0045)*3.4; vis*=smoothstep(.2,2.6,-p.z); p.xy+=(vec2(-d.y,d.x)*position.y*2.+d*position.x*.5)*w; side=position.y*2.; tint=a2.y<.5?vec3(1.,.05,.02):a2.y<1.5?vec3(1.,.56,.04):vec3(.55,.57,.65); gl_Position=vis<.01||p.z>-.15?vec4(2.):projectionMatrix*p; }`,
      fragmentShader: 'varying float side,vis; varying vec3 tint; void main(){ float d=abs(side),glow=pow(max(0.,1.-d),2.6),core=smoothstep(.34,.08,d); vec3 c=tint*glow*1.9+mix(tint,vec3(1.,.9,.7),.34)*core*2.9; float a=min(1.,glow*.62+core)*vis; gl_FragColor=vec4(c*vis,a*.8); } // covers what is behind it a little, so that red stays red by day' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false; this.group.add(this.mesh);
  }
  /** One straight piece, for a moment. */
  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, life: number, hue: number, vx = 0, vy = 0, vz = 0) {
    const i = this.i++ % Bolts.MAX, [a, b, c, d] = this.at; a.setXYZW(i, x0, y0, z0, w); b.setXYZW(i, x1, y1, z1, this.time); c.setXYZW(i, life, hue, Math.random() * 97, 0); d.setXYZW(i, vx, vy, vz, 0); this.ends[i] = this.time + life; for (const q of this.at) q.needsUpdate = true; this.seen = Math.min(Bolts.MAX, Math.max(this.seen, i + 1));
  }
  /** A jagged line from one point to another. */
  arc(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: Arc = {}) {
    const n = o.parts ?? 5, wild = o.wild ?? 0.15, r = () => (Math.random() - 0.5) * 2 * wild; let px = x0, py = y0, pz = z0; for (let k = 1; k <= n; k++) { const u = k / n, e = k === n ? 0 : 1, x = x0 + (x1 - x0) * u + r() * e, y = y0 + (y1 - y0) * u + r() * e, z = z0 + (z1 - z0) * u + r() * e; this.add(px, py, pz, x, y, z, o.width ?? 0.014, o.life ?? 0.1, o.hue ?? 0, o.vx, o.vy, o.vz); px = x; py = y; pz = z; }
  }
  /** How many pieces can be seen right now. */
  get count() { let n = 0; for (let i = 0; i < this.seen; i++) if (this.ends[i] > this.time) n++; return n; }
  update(dt: number) { this.time += dt; (this.mesh.material as THREE.ShaderMaterial).uniforms.now.value = this.time; while (this.seen && this.ends[this.seen - 1] <= this.time) this.seen--; if (!this.seen) this.i = 0; this.geo.instanceCount = this.seen; this.mesh.visible = this.seen > 0; }
}
