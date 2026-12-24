import * as THREE from 'three';
import type { Move, V3 } from './moves';

interface S { x: number; y: number; z: number; h: number; from: number; to: number; tilt: number; r: number; c: V3; mode: number; age: number; life: number; seed: number; w: number }
/** The light a blow leaves in the air: a pale blade trail, a crackling edge around it, and shock rings on the ground. One draw call. */
export class Slashes {
  readonly group = new THREE.Group(); private list: S[] = []; private geo = new THREE.InstancedBufferGeometry(); private at: THREE.InstancedBufferAttribute[]; private static MAX = 48;
  constructor() {
    const N = 56, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= N; i++) { pos.push(i / N, -1, 0, i / N, 1, 0); if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); } } this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.geo.setIndex(idx); this.geo.instanceCount = 0;
    this.at = ['a0', 'a1', 'a2', 'a3'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(Slashes.MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, a); return a; });
    const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute vec4 a0,a1,a2,a3; varying float vis; varying float v; varying vec3 c; varying float md;
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); } float ns(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f)*2.-1.; }
void main(){ float u=position.x, age=a3.x, sd=a3.y; v=position.y; md=a2.w; float R=a1.w, y=0., W=a3.z, a=mix(a1.x,a1.y,u);
if(md>1.5){ float e=1.-pow(1.-age,3.); R*=.18+.82*e; W*=1.-age; vis=(1.-age)*(1.-age); R+=v*W; }
else { float head=clamp(age*3.4,0.,1.), tail=clamp((age-.3)/.7,0.,1.); vis=smoothstep(tail-.02,tail+.4,u)*(1.-smoothstep(head-.03,head+.001,u))*smoothstep(0.,.12,u); float k=pow(sin(clamp(u,0.,1.)*3.14159),.6);
if(md<.5) R+=v*W*k*(1.-.6*age); else { float q=u*15.+sd*50.; R=R*(1.12+age*.16)+ns(q)*.13+ns(q*3.1)*.06+v*W*(.4+.6*h1(floor(q)))*k; y=ns(q*1.3+7.)*.12*(1.+age); vis*=step(.24,h1(floor(q*1.7)+floor(age*9.))); } vis*=1.-age*age; }
vec3 p=vec3(sin(a)*R,y,cos(a)*R); p=vec3(p.x*cos(a1.z)-p.y*sin(a1.z),p.x*sin(a1.z)+p.y*cos(a1.z),p.z); float s=sin(a0.w),o=cos(a0.w); c=a2.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(a0.xyz+vec3(p.x*o+p.z*s,p.y,-p.x*s+p.z*o),1.); }`,
      fragmentShader: 'varying float vis; varying float v; varying vec3 c; varying float md; void main(){ float e=1.-v*v; vec3 k=md<.5?mix(c*.3,vec3(1.5),.5)*e*.62:c*(e*.9+pow(max(e,0.),6.)*1.2); gl_FragColor=vec4(k*vis,1.); }' })); m.frustumCulled = false; m.renderOrder = 9; this.group.add(m);
  }
  private add(s: Omit<S, 'age' | 'seed'>) { if (this.list.length >= Slashes.MAX) this.list.shift(); this.list.push({ ...s, age: 0, seed: Math.random() }); }
  /** Draw the arc of one blow of a move, around whoever is making it. */
  swing(x: number, y: number, z: number, h: number, m: Move, i: number) { const s = m.blows[i]?.slash; if (!s) return; const o = { x, y: y + (s.y ?? 1.1), z, h, from: s.from, to: s.to, tilt: s.tilt, r: s.r, c: m.glow }; this.add({ ...o, mode: 0, life: 0.3, w: s.r * 0.11 }); this.add({ ...o, mode: 1, life: 0.42, w: 0.055 }); if (m.blows[i].stop > 0.08) this.add({ ...o, r: s.r * 1.1, mode: 1, life: 0.5, w: 0.045 }); }
  ring(x: number, y: number, z: number, r: number, c: V3) { const o = { x, y, z, h: 0, from: 0, to: Math.PI * 2, tilt: 0, c, mode: 2 }; this.add({ ...o, r, life: 0.5, w: 0.3 }); this.add({ ...o, r: r * 0.62, life: 0.38, w: 0.18 }); }
  get count() { return this.list.length; }
  update(dt: number) { const [a, b, c, d] = this.at; let n = 0; this.list = this.list.filter((s) => (s.age += dt / s.life) < 1); for (const s of this.list) { a.setXYZW(n, s.x, s.y, s.z, s.h); b.setXYZW(n, s.from, s.to, s.tilt, s.r); c.setXYZW(n, s.c[0], s.c[1], s.c[2], s.mode); d.setXYZW(n++, s.age, s.seed, s.w, 0); } this.geo.instanceCount = n; if (n) for (const q of this.at) q.needsUpdate = true; }
}
