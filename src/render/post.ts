import * as THREE from 'three';
import { settings } from '../core/store';

const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }';

/** HDR scene target, quarter-resolution bloom chain and a single grading pass. */
export class Post {
  private rt: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private sc = new THREE.Scene();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private out: THREE.ShaderMaterial;
  bloom = true; speed = 0; hurt = 0; fade = 0; sat = 1; /** 1 while a television shows the page behind the canvas: wherever the scene left alpha 0, the canvas is see-through. */ hole = 0;
  constructor(private r: THREE.WebGLRenderer, samples: number) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    for (let i = 0; i < 4; i++) this.mips.push(new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
    const mk = (fs: string, u: Record<string, THREE.IUniform>, o: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    this.down = mk('uniform sampler2D t; uniform vec2 p; uniform float first; varying vec2 v; void main(){ vec3 c=texture2D(t,v+p*vec2(-1,-1)).rgb+texture2D(t,v+p*vec2(1,-1)).rgb+texture2D(t,v+p*vec2(-1,1)).rgb+texture2D(t,v+p*vec2(1,1)).rgb; c*=.25; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c=min(c,vec3(14.0))*smoothstep(.95,2.1,l); } gl_FragColor=vec4(c,1.0); }', { t: { value: null }, p: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mk('uniform sampler2D t; uniform vec2 p; varying vec2 v; void main(){ vec3 c=texture2D(t,v).rgb*.25; c+=(texture2D(t,v+p*vec2(1,0)).rgb+texture2D(t,v-p*vec2(1,0)).rgb+texture2D(t,v+p*vec2(0,1)).rgb+texture2D(t,v-p*vec2(0,1)).rgb)*.125; c+=(texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+p*vec2(1,-1)).rgb+texture2D(t,v+p*vec2(-1,1)).rgb)*.0625; gl_FragColor=vec4(c*.85,1.0); }', { t: { value: null }, p: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.out = mk(`uniform sampler2D t,b; uniform float bloom,speed,hurt,fade,sat,time,hole; varying vec2 v;
void main(){ vec2 d=v-.5; vec4 s=texture2D(t,v); float k=mix(1.0,clamp(s.a,0.0,1.0),hole); vec3 c=s.rgb/max(k,.05); if(speed>.02){ for(int i=1;i<5;i++) c+=texture2D(t,v-d*dot(d,d)*speed*.055*float(i)).rgb; c*=.2; }
c+=texture2D(b,v).rgb*bloom; float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.08*sat); c=mix(c,c*vec3(1.04,.99,.93)+vec3(.0,.002,.006),.7);
gl_FragColor=vec4(c,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
c=gl_FragColor.rgb; c=mix(c,c*c*(3.0-2.0*c),.22); c*=1.0-dot(d,d)*.55; c=mix(c,vec3(.55,.03,.02),hurt*smoothstep(.12,.55,dot(d,d))); c+=(fract(sin(dot(v+fract(time),vec2(12.9,78.2)))*43758.5)-.5)*.018; k=max(k,fade); gl_FragColor=vec4(c*(1.0-fade)*k,k); }`, { t: { value: null }, b: { value: null }, bloom: { value: 0.5 }, speed: { value: 0 }, hurt: { value: 0 }, fade: { value: 0 }, sat: { value: 1 }, time: { value: 0 }, hole: { value: 0 } }, { toneMapped: true });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.out); this.quad.frustumCulled = false; this.sc.add(this.quad);
  }
  setSamples(n: number) { if (this.rt.samples !== n) { this.rt.dispose(); this.rt.samples = n; } }
  setSize(w: number, h: number) { this.rt.setSize(w, h); let q = 4; for (const m of this.mips) { m.setSize(Math.max(2, Math.ceil(w / q)), Math.max(2, Math.ceil(h / q))); q *= 2; } }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  render(scene: THREE.Scene, cam: THREE.Camera, time: number) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); const auto = r.autoClear, sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (this.bloom) {
      let src = this.rt; r.autoClear = false;
      this.mips.forEach((m, i) => { this.down.uniforms.t.value = src.texture; this.down.uniforms.p.value.set(0.9 / src.width, 0.9 / src.height); this.down.uniforms.first.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
      for (let i = this.mips.length - 1; i > 0; i--) { this.up.uniforms.t.value = this.mips[i].texture; this.up.uniforms.p.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.pass(this.up, this.mips[i - 1]); }
    }
    const u = this.out.uniforms; u.t.value = this.rt.texture; u.b.value = this.mips[0].texture; u.bloom.value = this.bloom ? 0.42 : 0; u.speed.value = settings.getState().blur ? this.speed : 0; u.hurt.value = this.hurt; u.fade.value = this.fade; u.sat.value = this.sat; u.time.value = time; u.hole.value = this.hole;
    this.pass(this.out, null); r.autoClear = auto; r.shadowMap.autoUpdate = sh;
  }
}
