import * as THREE from 'three';
import { U } from './shared';

export type Tint = readonly [number, number, number];
const tints = new Map<string, Tint>();
/** The light a colour from the hero library gives off. It is stronger than the colour itself, or everything bright would look white. */
export function tint(hex: string): Tint { let t = tints.get(hex); if (!t) { const c = new THREE.Color(hex), m = Math.max(c.r, c.g, c.b, 0.001), l = Math.min(c.r, c.g, c.b), f = (v: number) => Math.max(0.02, (v - l * 0.75) / (m - l * 0.75)); tints.set(hex, (t = [f(c.r), f(c.g), f(c.b)])); } return t; }
/** What a ball around something looks like: a shield, ice, a net, or the edge of a burst. */
export const SHIELD = 0, ICE = 1, NET = 2, WAVE = 3;
/** What is drawn through walls. */
export const PERSON = 0, CAR = 1;
const BEAM = 0, BALL = 1, DISC = 2, ROPE = 3, FLAME = 4;

const NOISE = 'float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y); }';
/** One kind of thing, all of them in a single draw. */
class Batch {
  readonly mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry(); private at: THREE.InstancedBufferAttribute[]; n = 0;
  constructor(shape: THREE.BufferGeometry, readonly max: number, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, through = false) {
    this.geo.index = shape.index; this.geo.setAttribute('position', shape.attributes.position); this.at = ['a0', 'a1', 'a2'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, a); return a; }); this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: !through, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false })); this.mesh.frustumCulled = false; this.mesh.renderOrder = through ? 11 : 8; this.mesh.visible = false;
  }
  add(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, t: Tint, power: number) { if (this.n >= this.max || power < 0.01) return; const i = this.n++, [p, q, r] = this.at; p.setXYZW(i, a, b, c, d); q.setXYZW(i, e, f, g, h); r.setXYZW(i, t[0], t[1], t[2], Math.min(1, power)); }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}
/**
 * Everything made of light that heroes throw, hold up or leave behind. It is set anew for every frame, between `begin` and `end`,
 * and takes three draws however much there is of it. It covers a little of what is behind it, so it also shows by day.
 */
export class Energy {
  static readonly LINES = 160; static readonly SHELLS = 40; static readonly MARKS = 90; readonly group = new THREE.Group(); private now = { value: 0 }; private lines: Batch; private shells: Batch; private marks: Batch;
  constructor() {
    const u = { now: this.now, night: U.night };
    this.lines = new Batch(new THREE.PlaneGeometry(1, 1, 8), Energy.LINES, u, `attribute vec4 a0,a1,a2; varying vec2 q; varying vec3 tint; varying float power,kind,len,seed;
void main(){ kind=a1.w; tint=a2.rgb; power=a2.w; seed=float(gl_InstanceID)*1.37; vec4 A=viewMatrix*vec4(a0.xyz,1.);
if(kind>.5&&kind<2.5){ q=position.xy*2.; len=1.; vec4 p=A; p.xy+=q*a0.w; p.z+=min(a0.w*.5,max(0.,-A.z-.4)); power*=smoothstep(.7,1.9,length(A.xyz)/a0.w); gl_Position=p.z>-.12||power<.01?vec4(2.):projectionMatrix*p; return; }
if(kind>3.5){ q=vec2(position.x*2.,position.y+.5); len=1.; vec4 c=viewMatrix*vec4(a0.xyz+vec3(0.,a1.x*.4,0.),1.); vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; vec2 v=normalize(up.xy+vec2(0.,1e-4)); vec4 p=c; p.xy+=v*(q.y-.46)*a1.x+vec2(v.y,-v.x)*q.x*a0.w; p.xyz+=normalize(c.xyz)*.42; gl_Position=p.z>-.12?vec4(2.):projectionMatrix*p; return; }
vec4 B=viewMatrix*vec4(a1.xyz,1.); float z=-.25; if(A.z>z&&B.z>z){ gl_Position=vec4(2.); return; } float u0=0.,u1=1.; if(A.z>z) u0=(z-A.z)/(B.z-A.z); if(B.z>z) u1=(z-A.z)/(B.z-A.z);
vec4 P=mix(A,B,u0),Q=mix(A,B,u1); len=distance(A.xyz,B.xyz); vec2 d=Q.xy/-Q.z-P.xy/-P.z; d=length(d)>1e-5?normalize(d):vec2(1.,0.); float e=pow(position.x+.5,kind<.5?3.:1.); vec4 p=mix(P,Q,e); float grow=kind<.5?mix(.45,1.,smoothstep(0.,4.,mix(u0,u1,e)*len)):1.; p.xy+=vec2(-d.y,d.x)*position.y*2.*max(a0.w*grow,-p.z*.0016); q=vec2(mix(u0,u1,e)*len,position.y*2.); gl_Position=projectionMatrix*p; }`, `uniform float now,night; varying vec2 q; varying vec3 tint; varying float power,kind,len,seed; ${NOISE}
void main(){ vec3 c; float a;
if(kind<.5){ float d=abs(q.y),f=n(vec2(q.x*1.6-now*26.,q.y*2.+seed)),e=.74+.26*n(vec2(q.x*.6-now*15.,seed*3.)); float core=smoothstep(.44*e,.14,d),glow=pow(max(0.,1.-d/e),1.7)*(.6+.6*f),tip=smoothstep(0.,.3,q.x)*smoothstep(0.,.3,len-q.x); c=tint*glow*1.15+mix(tint,vec3(1.),.6)*core*1.7; a=min(1.,glow*.6+core); c*=mix(.35,1.,tip); a*=mix(.35,1.,tip); }
else if(kind<1.5){ float r=length(q); if(r>1.) discard; float s=n(q*4.2+vec2(now*2.6,-now*3.4)+seed),w=n(q*9.-vec2(now*5.,now*1.7)); float core=smoothstep(.52,.3,r),rim=smoothstep(.64,.52,r)-core,halo=pow(1.-r,2.6); vec3 hot=mix(tint*.75,mix(tint,vec3(1.),.75),smoothstep(.25,.8,s*.7+w*.5-r*.35)); c=tint*(halo*.7+rim*1.25*(.5+s))+hot*core*(.75+.75*s); a=min(1.,halo*.35+core+rim*.75); }
else if(kind<2.5){ float r=length(q); if(r>1.) discard; float t=atan(q.y,q.x)-now*24.,arm=pow(.5+.5*sin(3.*t+r*8.),2.5),core=smoothstep(.24,.12,r),ring=smoothstep(.1,.02,abs(r-.8)); c=tint*(arm*1.9*smoothstep(1.,.6,r)+ring*2.2)+mix(tint,vec3(1.),.7)*core*2.4; a=min(1.,arm*.75*smoothstep(1.,.7,r)+core+ring*.9); }
else if(kind>3.5){ float y=q.y,s=n(vec2(q.x*2.3+seed*3.,y*3.1-now*2.7)),f=n(vec2(q.x*5.7-seed,y*6.4-now*5.4)),l=s*.62+f*.38,w=mix(.56,.1,pow(y,1.15))*smoothstep(-.03,.36,y)*(.5+1.0*l),d=abs(q.x+(s-.5)*.3*y); float o=smoothstep(w,w*.25,d)*smoothstep(1.,.55,y+(l-.5)*.5)*smoothstep(.01,.26,y),i=smoothstep(w*.62,w*.1,d)*smoothstep(.72,.2,y+(l-.5)*.6)*smoothstep(.01,.26,y); a=min(1.,o*.5+i*.22); c=(tint*(o*.95+i*.5)+mix(tint,vec3(1.),.55)*smoothstep(.52,.8,l)*o*.5)*mix(1.,.55,night); a*=mix(1.,.7,night); }
else { float d=abs(q.y); c=tint*(.5+.5*sqrt(max(0.,1.-d*d)))*(.86+.14*sin(q.x*70.+q.y*3.))*mix(1.,.3,night); a=1.; }
gl_FragColor=vec4(c*power,a*power); }`);
    this.shells = new Batch(new THREE.IcosahedronGeometry(1, 5), Energy.SHELLS, u, `attribute vec4 a0,a1,a2; varying vec3 o,N,V,tint; varying float power,kind;
void main(){ kind=a1.w; tint=a2.rgb; power=a2.w; o=normalize(position); float s=sin(a0.w),c=cos(a0.w); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec4 p=viewMatrix*vec4(a0.xyz+R*(o*a1.xyz),1.); N=normalize((viewMatrix*vec4(R*(o/a1.xyz),0.)).xyz); V=normalize(-p.xyz); gl_Position=projectionMatrix*p; }`, `uniform float now,night; varying vec3 o,N,V,tint; varying float power,kind; ${NOISE}
float hex(vec2 p){ vec2 r=vec2(1.,1.7320508),a=mod(p,r)-r*.5,b=mod(p-r*.5,r)-r*.5,g=dot(a,a)<dot(b,b)?a:b; g=abs(g); return .5-max(dot(g,normalize(r)),g.x); }
void main(){ float f=1.-abs(dot(normalize(N),normalize(V))),t=atan(o.x,o.z)/3.14159265; vec3 c; float a;
if(kind<.5){ vec2 p=vec2(t*11.,asin(clamp(o.y,-1.,1.))*6.4); float e=smoothstep(.1,.02,hex(p)),w=.5+.5*sin(o.y*9.-now*5.),rim=pow(f,2.6); e*=smoothstep(.98,.8,abs(o.y)); a=min(.9,.05+rim*.8+e*(.12+.3*w)*(.35+f)); c=tint*(rim*1.8+e*(.4+1.1*w)*(.4+f))+tint*.06; }
else if(kind<1.5){ float s=n(o.xy*5.+o.z*3.),r=n(o.zy*11.+o.x*6.),k=smoothstep(.06,0.,abs(s-.5)),rim=pow(f,1.6); a=min(.92,.34+rim*.5+k*.3); c=(tint*.5+vec3(.4,.46,.5)*(.45+.8*r)+vec3(.8)*k*.5+vec3(.7,.85,1.)*rim*.7)*a*mix(1.,.45,night); }
else if(kind<2.5){ float u=t*7.,v=o.y*4.2,k=min(abs(fract(u+v)-.5),abs(fract(u-v)-.5)); if(k>.075) discard; a=1.; c=tint*(.55+.45*abs(N.z))*(1.-k*5.)*mix(1.,.35,night); }
else { float rim=pow(f,3.2); a=rim*.8; c=(tint*1.8+vec3(.5))*rim*1.3; }
gl_FragColor=vec4(c*power,a*power); }`);
    this.marks = new Batch(new THREE.PlaneGeometry(1, 1), Energy.MARKS, u, `attribute vec4 a0,a1,a2; varying vec2 q; varying vec3 tint; varying float power,kind;
void main(){ kind=a1.w; tint=a2.rgb; power=a2.w; q=position.xy*2.; vec4 p=viewMatrix*vec4(a0.xyz,1.); p.xy+=position.xy*1.15*max(a1.xy,vec2(-p.z*.011)); gl_Position=p.z>-.4?vec4(2.):projectionMatrix*p; }`, `uniform float now,night; varying vec2 q; varying vec3 tint; varying float power,kind;
float box(vec2 p,vec2 b,float r){ vec2 d=abs(p)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
void main(){ float d; if(kind<.5){ vec2 p=q*vec2(.5,1.); d=min(length(p-vec2(0.,.72))-.15,min(box(p-vec2(0.,.2),vec2(.24,.34),.12),box(p-vec2(0.,-.5),vec2(.17,.42),.1))); } else d=min(box(q-vec2(0.,-.25),vec2(.92,.42),.2),box(q-vec2(0.,.3),vec2(.58,.42),.25));
float e=smoothstep(.09,.0,abs(d)),i=smoothstep(.02,-.05,d); float a=min(1.,e*.85+i*.3*(.75+.25*sin(q.y*26.-now*7.))); if(a<.01) discard; gl_FragColor=vec4(tint*(e*1.5+i*.45)*power,a*power*.9); }`, true);
    this.group.add(this.lines.mesh, this.shells.mesh, this.marks.mesh);
  }
  begin() { this.lines.n = this.shells.n = this.marks.n = 0; }
  /** A beam from one point to another. `w` is half as wide as it looks. */
  beam(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c: Tint, power = 1) { this.lines.add(x0, y0, z0, w, x1, y1, z1, BEAM, c, power); }
  /** A ball of swirling light. The bright part is half as big as `r`. */
  ball(x: number, y: number, z: number, r: number, c: Tint, power = 1) { this.lines.add(x, y, z, r, 0, 0, 0, BALL, c, power); }
  /** Flames of light behind somebody who stands at this spot. They climb `high` and are `wide` to each side. */
  flame(x: number, y: number, z: number, wide: number, high: number, c: Tint, power = 1) { this.lines.add(x, y, z, wide, high, 0, 0, FLAME, c, power); }
  /** Something flat that whirls. */
  disc(x: number, y: number, z: number, r: number, c: Tint, power = 1) { this.lines.add(x, y, z, r, 0, 0, 0, DISC, c, power); }
  /** A line that holds somebody, not made of light at all. */
  rope(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c: Tint) { this.lines.add(x0, y0, z0, w, x1, y1, z1, ROPE, c, 1); }
  /** Something around something else, as wide, high and long as it is told. */
  shell(x: number, y: number, z: number, wide: number, high: number, long: number, heading: number, c: Tint, kind: number, power = 1) { this.shells.add(x, y, z, heading, wide, high, long, kind, c, power); }
  /** What far sight shows, whatever is in between. */
  mark(x: number, y: number, z: number, wide: number, high: number, c: Tint, kind: number, power = 1) { this.marks.add(x, y, z, 0, wide, high, 0, kind, c, power); }
  end(dt: number) { this.now.value = (this.now.value + dt) % 600; for (const b of [this.lines, this.shells, this.marks]) b.end(); }
  /** How many things there are to see right now. */
  get count() { return this.lines.n + this.shells.n + this.marks.n; }
}
