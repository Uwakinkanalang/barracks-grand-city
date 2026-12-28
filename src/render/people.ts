import { unsqueeze } from './squeeze';
import * as THREE from 'three';
import { FaceLayers } from './faces';
import { AXIS, FINE, H, W, Y0, Y1 } from './facemap';
import { patch } from './shared';

/** Everything a person can be made of. Order matters: it is how looks refer to pieces. */
export const PARTS = ['head', 'eyes', 'hands', 'grip', 'arms', 'forearms', 'yoke', 'torso', 'chest', 'legs', 'tee', 'longtop', 'tank', 'bib', 'jacket', 'pants', 'shorts', 'sneakers', 'boots', 'hair1', 'hair2', 'hair3', 'hair4', 'hair5', 'hair6', 'cap', 'officer', 'shades', 'bandana', 'vest', 'pack', 'headf', 'brows', 'browsf', 'thighs', 'ziptop', 'cargo', 'minis', 'specs', 'watch', 'helmet', 'plates', 'pads', 'blazer', 'pleats', 'tights', 'loafers', 'sandals', 'hakama', 'haori', 'coat', 'cloak', 'sash', 'swords', 'katana', 'hair7', 'hair8', 'hair9', 'hair10', 'hair11'] as const;
/** Long garments. They are a single sheet of cloth, seen from both sides. */
const ROBES = new Set(['pleats', 'haori', 'coat', 'cloak', 'sash']);
export type PartName = (typeof PARTS)[number];
/** Sculpts that only a costume or a later haircut needs. They come in a file of their own, so that nobody waits for them before playing. */
export const COSTUME_PARTS: ReadonlySet<PartName> = new Set<PartName>(['blazer', 'pleats', 'tights', 'loafers', 'sandals', 'hakama', 'haori', 'coat', 'cloak', 'sash', 'swords', 'katana', 'hair7', 'hair8', 'hair9', 'hair10', 'hair11']);
interface Lod { n: number; i: number; w: number; idx: number; p: number; q: number; m: number; s: number; /** Hair only: which way it runs, and how far across the lock. */ t?: number; /** Heads only: where a point lies on the baked skin. */ c?: number }
/** Levels of detail: faces up close, people nearby, people down the street, and a crowd. */
export const LEVELS = 4;
/** People drawn with either of the two finest levels cast the shadow of this one. */
const SHADE = 2;
/**
 * Far away, shapes get so rough that a shirt and the body under it would cut through each other. So what is under other clothes is
 * drawn thinner there: how far it moves towards the middle of the body at the two rough levels (as a part of the way), fully from one height on and not at all from another.
 */
const THINNER: Partial<Record<PartName, { by: [number, number]; none: number; full: number; mid?: number }>> = { head: { by: [0.14, 0.4], none: 1.54, full: 1.5 }, headf: { by: [0.14, 0.4], none: 1.54, full: 1.5 }, chest: { by: [0.12, 0.42], none: 1.52, full: 1.46, mid: 1.33 }, torso: { by: [0, 0.3], none: 1.52, full: 1.46 }, ...Object.fromEntries((['pants', 'cargo', 'shorts', 'minis', 'hakama', 'pleats'] as const).map((n) => [n, { by: [0.12, 0.3], none: 0.84, full: 0.91 }])) };
export function thinned(name: PartName, lod: number, pos: Int16Array): Int16Array {
  const t = lod >= SHADE ? THINNER[name] : undefined, by = t?.by[lod - SHADE]; if (!t || !by) return pos; const out = pos.slice(), mid = t.mid && t.mid * 16000; for (let i = 0; i < pos.length; i += 4) { const k = Math.min(1, Math.max(0, (pos[i + 1] / 16000 - t.none) / (t.full - t.none))) * by; out[i] = Math.round(pos[i] * (1 - k)); out[i + 2] = Math.round(pos[i + 2] * (1 - k)); if (mid) out[i + 1] = Math.round(pos[i + 1] + (mid - pos[i + 1]) * k * 0.6); } return out;
}
interface Head { arm: number; leg: number; eye: number[]; items: Record<string, Lod[]> }
type Sculpts = { head: Head; body: ArrayBuffer };
let file: Sculpts | null = null, wardrobe: Sculpts | null = null;
/** Fetch the sculpted meshes. Must finish before a renderer is made. */
export async function loadPeople(url: string) {
  file = await unsqueeze<Head>(await (await fetch(url)).arrayBuffer());
}
/** Fetch the costumes, at any time. Until then nobody is drawn in one. */
export async function loadWardrobe(url: string) { if (wardrobe) return; const r = await fetch(url); if (!r.ok) throw new Error('The costumes did not arrive: ' + r.status); wardrobe = await unsqueeze<Head>(await r.arrayBuffer()); }
/** What is baked for the skin of every face, see tools/skin.py: how high it stands with how much light reaches its folds, and where it is lip, ruddy or dark. Plain until the pictures arrive. */
const dot = (px: number[], w: number, h: number, format: THREE.PixelFormat) => { const t = new THREE.DataTexture(new Uint8Array(px), w, h, format); t.unpackAlignment = 1; t.needsUpdate = true; return t; };
const baked = { uPores: { value: dot([255, 128], 1, 2, THREE.RedFormat) as THREE.Texture }, uTone: { value: dot([0, 128, 128, 255], 1, 1, THREE.RGBAFormat) as THREE.Texture } };
/** Fetch the skin. Without it faces are smooth, and nothing else is missing. */
export async function loadSkin(relief: string, tone: string) { const L = new THREE.TextureLoader(); await Promise.all(([['uPores', relief, THREE.RedFormat], ['uTone', tone, THREE.RGBAFormat]] as const).map(async ([k, url, format]) => { try { const t = await L.loadAsync(url); t.format = format; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; baked[k].value = t; } catch { console.warn('The skin of faces stays smooth: ' + k); } })); }
/** Raw arrays for a single-level sculpt such as a weapon. */
export function sculpt(name: string) { if (!file) throw new Error('People meshes are not loaded'); const l = file.head.items[name][0], b = file.body; return { p: new Float32Array(b, l.p, l.n * 4), q: new Int8Array(b, l.q, l.n * 4), idx: l.w === 2 ? new Uint16Array(b, l.idx, l.i) : new Uint32Array(b, l.idx, l.i) }; }
export const bindPose = () => file ? { arm: file.head.arm, leg: file.head.leg } : { arm: 0, leg: 0 };

/** The few points a shoe can touch the ground with, left foot, found by tipping both shoes from heel to toe. */
export function treads(): number[][] {
  if (!file) return [[0.1, 0, -0.07], [0.1, 0, 0.1], [0.1, 0.02, 0.19]]; const { head, body } = file, out = new Map<string, number[]>();
  for (const name of ['sneakers', 'boots']) { const l = head.items[name][0], P = new Int16Array(body, l.p, l.n * 4), M = new Int8Array(body, l.m, l.n * 4), S = new Uint8Array(body, l.s, l.n * 4);
    for (const g of [0, 1]) for (let k = -7; k <= 7; k++) for (const side of [-0.12, 0.12]) { const a = k * 0.18, c = Math.cos(a), s = Math.sin(a); let low = 9, at: number[] | null = null; for (let v = 0; v < l.n; v++) { const i = v * 4; if (P[i] < 0 || S[i] !== 12 || S[i + 2] < 250) continue; const x = P[i] / 16000 + M[i] * 0.001 * g, y = P[i + 1] / 16000 + M[i + 1] * 0.001 * g, z = P[i + 2] / 16000 + M[i + 2] * 0.001 * g, h = y * c - z * s + (x - 0.1) * side; if (h < low) { low = h; at = [x, y, z]; } } if (at) out.set(at.map((q) => q.toFixed(3)).join(), at); } }
  return [...out.values()];
}

const NOISE = /* glsl */`
float ph(vec3 p){ p=fract(p*.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float pn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x),mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x),mix(ph(i+vec3(0,1,1)),ph(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 bumpBy(vec3 n,float h,float k){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec3 r1=cross(py,n),r2=cross(n,px); float d=dot(px,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-g*k); }`;
const MAP = { AXIS, W, H, Y0, Y1, FINE: 1 + FINE }, VPARS = /* glsl */`
attribute vec4 aP,aM,aS; attribute float aRow; uniform sampler2D uBones; uniform sampler2DArray uFaces; varying vec3 vPal,vRest; flat varying float vReg; varying float vAo,vHem; flat varying vec3 vGore; flat varying vec4 vInfo; mat4 pbM; float pbRow;
mat4 pbB(float b){ int c=int(b)*3,r=int(pbRow); return transpose(mat4(texelFetch(uBones,ivec2(c,r),0),texelFetch(uBones,ivec2(c+1,r),0),texelFetch(uBones,ivec2(c+2,r),0),vec4(0.,0.,0.,1.))); }
mat4 rbH,rbA,rbC,rbB,rbD;
/** Cloth around both legs: the front goes with whichever leg is further forward, the back with the other. */
mat4 rbAt(vec4 p,float w){ float k=smoothstep(.58,.42,p.y); mat4 A=rbA*(1.-k)+rbC*k,B=rbB*(1.-k)+rbD*k; float lead=dot((A*p).xyz-(B*p).xyz,normalize(rbH[2].xyz)),front=smoothstep(-.07,.07,p.z)*2.-1.,s=smoothstep(-.1,.1,p.x+clamp(lead*front*.45,-.16,.16)); return rbH*(1.-w)+(A*s+B*(1.-s))*w; }
/** The pleated skirt on someone who sits: no longer flared, it lies on the thighs and falls closed between them. The coat's toggles go beneath the folds. */
vec3 rbLay(vec3 p){ float pr=floor(texelFetch(uBones,ivec2(62,int(pbRow)),0).w/10.+.01); bool toggle=pr==9.&&aM.w>8.5&&aM.w<9.5; if(p.y>.96||(pr!=8.&&!toggle)) return p; vec3 up=normalize(rbH[1].xyz); float q=smoothstep(.78,.4,max(dot(normalize(rbA[1].xyz),up),dot(normalize(rbB[1].xyz),up))); if(toggle) return p-vec3(0.,0.,.07*q); q*=smoothstep(.96,.86,p.y); if(q<.001) return p;
  float d=max(0.,.912-p.y),x=p.x/(.1655+.31*d)*.2,flat_=pow(abs(p.z+.003)/(.1225+.25*d),.4),under=mix(.075,.105,smoothstep(.56,.9,p.y)),z=p.z>0.?flat_*mix(.092,.118,smoothstep(.56,.9,p.y)):-flat_*under;
  if(p.z>0.) z=mix(z,-under*.75,smoothstep(.075,.0,abs(x))*smoothstep(.88,.62,p.y)); return mix(p,vec3(x,p.y,z),q); }
void pbSkin(){ pbRow=aRow; float w=aS.z/255.;
  if(aS.x>31.){ rbH=pbB(0.); rbA=pbB(10.); rbC=pbB(11.); rbB=pbB(13.); rbD=pbB(14.); pbM=rbAt(vec4(rbLay(aP.xyz/16000.),1.),w); return; }
  pbM=pbB(aS.x)*w; if(w<.999) pbM+=pbB(aS.y)*(1.-w); }
/** How far a spot on the head moves for this person's own face, see faces.ts. Eyes move as a whole, so that they stay round. */
vec3 pbFeature(vec3 r,vec4 own){ if(aM.w>8.5&&aM.w<9.5&&length(vec3(abs(r.x)-.0315,r.y-1.681,r.z-.0735))<.0166) return vec3(r.x<0.?-own.y:own.y,own.zw);
  float a=atan(abs(r.x),r.z-(AXIS_))/PI; vec3 d=textureLod(uFaces,vec3((FINE_*a/(1.+(FINE_-1.)*a)*(W_-1.)+.5)/W_,((r.y-Y0_)/(Y1_-Y0_)*(H_-1.)+.5)/H_,own.x-1.),0.).xyz; if(r.x<0.) d.x=-d.x; return d; }
/** How far the upper lid turns down around the eyeball at a spot, for someone whose eyes are shut. The lashes go with it. The two curves are the edges of the lids on the sculpt. */
float pbLid(vec3 r,float shut){ if(shut<.01||r.z<.074) return 0.; vec3 e=vec3(abs(r.x)-.0315,r.y-1.681,r.z-.0735); float d=length(e),u=(e.x*1000.-1.)/12.,q=u*u,lash=step(1.5,aM.w)*step(aM.w,2.5); if(d>.029||q>1.) return 0.;
  float f=atan(e.y,e.z),hi=.22-.27*q-.35*q*q*q*q,lo=-.44-.09*u,g=max(hi-lo,0.); if(f<lo+g*.5) return 0.; return shut*g*mix((1.-smoothstep(hi+.1,hi+.62,f))*(1.-smoothstep(.0178,.0215,d)),step(f,hi+.4),lash); }
mat2 pbTurn(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
/** The build someone chose: muscle, shoulders, waist and hips. Skin and clothes move alike, and hands and feet stay as they are. */
vec3 pbBuild(vec3 r,vec3 n,vec4 b){ float a=abs(r.x),s=r.x<0.?-1.:1.,h=1.43-.6669*(a-.185)+.7452*(r.y-1.43),arm=max(smoothstep(.2,.23,a)*step(.98,r.y),step(.32,a)),low=1.-arm;
  float up=mix(smoothstep(.04,.16,a)*smoothstep(1.16,1.36,r.y)*smoothstep(1.52,1.46,r.y),smoothstep(.92,1.3,h),arm); vec3 d=vec3(s*mix(1.,.7452,arm),.6669*arm,0.)*up*b.y*.034;
  float w=exp(-pow((r.y-1.1)/.1,2.))*low,p=smoothstep(.6,.9,r.y)*smoothstep(1.08,.97,r.y)*low; d.xz+=r.xz*vec2(.25,.24)*(b.z*w)+r.xz*vec2(.17,.17)*(b.w*p);
  float m=mix(exp(-pow((r.y-1.36)/.09,2.))*.017+exp(-pow((r.y-.74)/.14,2.))*.012+exp(-pow((r.y-.36)/.09,2.))*.009,exp(-pow((h-1.33)/.09,2.))*.018+exp(-pow((h-1.07)/.07,2.))*.01,arm); return d+n*(m*b.x); }
/** Which way the surface faces. Between the legs cloth is stretched as well as turned, so there it is measured from two points close by. */
vec3 pbFace(vec3 n){ if(aS.x==3.){ vec4 own=texelFetch(uBones,ivec2(64,int(pbRow)),0); if(own.x>.5&&aM.w!=9.){ vec3 r=aP.xyz/16000.,t=normalize(abs(n.y)<.9?vec3(-n.z,0.,n.x):vec3(0.,n.z,-n.y)),u=cross(n,t),o=pbFeature(r,own); n=normalize(cross(t*.003+pbFeature(r+t*.003,own)-o,u*.003+pbFeature(r+u*.003,own)-o)); } float l=pbLid(aP.xyz/16000.,texelFetch(uBones,ivec2(61,int(pbRow)),0).w); if(l>0.) n.yz=pbTurn(l)*n.yz; } if(aS.x<31.) return normalize(mat3(pbM)*n); vec4 p=vec4(aP.xyz/16000.,1.); float w=aS.z/255.,w0=smoothstep(1.,.8,p.y); vec3 t=normalize(abs(n.y)<.9?vec3(-n.z,0.,n.x):vec3(0.,n.z,-n.y)); vec4 a=vec4(rbLay(p.xyz+t*.005),1.),b=vec4(rbLay(p.xyz+cross(n,t)*.005),1.); vec3 o=(pbM*vec4(rbLay(p.xyz),1.)).xyz; return normalize(cross((rbAt(a,clamp(w+smoothstep(1.,.8,a.y)-w0,0.,1.))*a).xyz-o,(rbAt(b,clamp(w+smoothstep(1.,.8,b.y)-w0,0.,1.))*b).xyz-o)); }
/** How far, in metres, a body part draws back beneath the long garment of a costume, so that it never shows through in motion. */
float pbUnder(vec3 r){ float pr=floor(texelFetch(uBones,ivec2(62,int(pbRow)),0).w/10.+.01),R=floor(aM.w+.5); if(pr<5.5||(R>5.5&&R<11.5&&R!=8.)||R==3.||R==1.||R==4.) return 0.;
  float a=abs(r.x),arm=max(smoothstep(.2,.23,a)*step(.98,r.y),step(.32,a)),b=1.43-.6669*(a-.185)+.7452*(r.y-1.43),back=step(r.z,.01);
  if(R==12.) return pr==8.?.007*smoothstep(.58,.62,r.y):0.;
  if(R==8.&&pr<8.) return .03*smoothstep(.88,.92,r.y);
  if(R==5.) return pr==9.?.03*smoothstep(.46,.56,r.y)*smoothstep(.05,.1,a):pr==7.?.026*smoothstep(.3,.38,r.y):pr==6.?.014*back*smoothstep(.64,.7,r.y):0.;
  if(pr==9.) return mix(.024,.042,smoothstep(.12,.16,a)*smoothstep(1.02,1.1,r.y)*smoothstep(1.42,1.36,r.y))*mix(smoothstep(1.45,1.41,r.y)*max(back,smoothstep(.012,.034,a-.006-.078*smoothstep(1.06,1.42,r.y))),smoothstep(1.11,1.15,b),arm);
  if(pr==7.) return .02*mix(smoothstep(1.43,1.4,r.y),smoothstep(.95,.99,b),arm);
  if(pr==6.&&R==0.) return .03*mix(smoothstep(1.43,1.4,r.y),smoothstep(.93,.97,b),arm);
  return pr==6.?.014*mix(smoothstep(1.44,1.41,r.y)*max(back,smoothstep(.08,.1,a)),smoothstep(1.03,1.07,b),arm):0.; }
vec3 pbPos(vec3 n){ vec4 k=texelFetch(uBones,ivec2(61,int(pbRow)),0); vec3 r=aP.xyz/16000.,p=(aS.x>31.?rbLay(r):r)+aM.xyz*.001*k.x; float f=aP.w/32000.;
  p+=n*(f*k.y*(k.y>0.?.034:.02)-pbUnder(r)); if(aM.w>4.5&&aM.w<5.5&&floor(texelFetch(uBones,ivec2(62,int(pbRow)),0).w/10.+.01)==7.) p.xz*=1.-.22*smoothstep(.84,.92,r.y); /* the waistband, whose rim faces up */ if(aS.x==3.){ float s=k.z,l=pbLid(r,k.w); if(l>0.){ vec2 c=vec2(1.681,.0735); p.yz=c+pbTurn(l)*(p.yz-c); } p.x*=1.+(s-.5)*.09+(fract(s*7.31)-.5)*.1*smoothstep(1.66,1.58,r.y); p.z+=(fract(s*13.7)-.5)*.007*smoothstep(.1,.112,r.z)*smoothstep(.02,.0,abs(r.x)); p.y+=(fract(s*3.9)-.5)*.007*smoothstep(1.62,1.57,r.y); vec4 own=texelFetch(uBones,ivec2(64,int(pbRow)),0); if(own.x>.5) p+=pbFeature(r,own); } else { vec4 b=texelFetch(uBones,ivec2(65,int(pbRow)),0); if(b!=vec4(0.)) p+=pbBuild(r,n,b); }
  return (pbM*vec4(p,1.)).xyz; }`.replace(/\b(AXIS|FINE|W|H|Y0|Y1)_/g, (_, k: keyof typeof MAP) => MAP[k].toFixed(4));
const VMAIN = 'transformed=pbPos(rawN); vHem=aS.w*.0002; vRest=aP.xyz/16000.; vReg=aM.w; vAo=normalAo; vPal=texelFetch(uBones,ivec2(48+int(aM.w),int(pbRow)),0).rgb; vInfo=texelFetch(uBones,ivec2(62,int(pbRow)),0); { float gw=texelFetch(uBones,ivec2(48,int(pbRow)),0).a; vGore=vec3(mod(floor(gw),100.)/99.,floor(gw/100.)/9.,fract(gw)); }', withPal = (r: number) => `${VMAIN} vInfo.yzw=texelFetch(uBones,ivec2(${48 + r},int(pbRow)),0).rgb;`;
const FPARS = 'varying vec3 vPal,vRest; flat varying float vReg; varying float vAo,vHem; flat varying vec4 vInfo; flat varying vec3 vGore; float gcDist,gcH,gcMat,gcWet;\n' + NOISE;
/** What fighting leaves on someone, and what is left of someone who died and got up again. The numbers are how bloody, how dead, and a different pattern for everyone. */
const DEAD_SKIN = /* glsl */`
if(vGore.y>0.){ float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)),m=pn(vRest*vec3(17.,13.,17.)+vGore.z*50.),k=pn(vRest*61.+vGore.z*9.); vec3 c=mix(vec3(.50,.57,.42),vec3(.36,.40,.36),smoothstep(.35,.7,m))*(.16+l*1.05); c=mix(c,vec3(.13,.09,.11),smoothstep(.66,.8,m*.6+k*.45)*.75); diffuseColor.rgb=mix(diffuseColor.rgb,c,vGore.y*.92*(1.-gcMat)); }`, DEAD_FACE = /* glsl */`
if(vGore.y>0.){ vec2 e=vec2(abs(vRest.x)-.0335,vRest.y-1.678)/vec2(.026,.022); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.05,.055),vGore.y*front*.85*smoothstep(1.25,.35,length(e))); float mo=length(vec2(vRest.x*.8,(vRest.y-1.60)*1.1)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.008,.007),vGore.y*front*smoothstep(.062,.03,mo+.03*(pn(vRest*95.+vGore.z*20.)-.5))*step(vRest.y,1.64)*.9); }`, DIRT = /* glsl */`
if(vGore.y>0.){ float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)),m=pn(vRest*vec3(7.,6.,7.)+vGore.z*30.)*.6+pn(vRest*vec3(26.,19.,26.)+vGore.z*11.)*.4; vec3 c=mix(diffuseColor.rgb,vec3(l),.45)*.72; c=mix(c,vec3(.10,.08,.055),smoothstep(.42,.72,m)*.75); diffuseColor.rgb=mix(diffuseColor.rgb,c,vGore.y); }`, BLOOD = /* glsl */`
gcWet=0.; if(vGore.x>.02){ vec3 b=vRest+vec3(vGore.z*3.,0.,vGore.z*7.); float n=pn(b*vec3(10.,8.,10.))*.6+pn(b*vec3(27.,21.,27.))*.28+pn(b*vec3(90.,60.,90.))*.12,c=mix(.80,.50,vGore.x),run=pn(vec3(b.x*70.,b.y*4.,b.z*70.)); n+=.07*smoothstep(.55,.9,run); gcWet=smoothstep(c,c+.035,n); vec3 r=mix(vec3(.17,.006,.006),vec3(.055,.003,.003),smoothstep(c+.05,c+.2,n)); r=mix(r,r*vec3(.55,1.1,.9),vGore.y*.7); diffuseColor.rgb=mix(diffuseColor.rgb,r,gcWet*.93); }`;
const LIGHT = 'reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo*vAo; reflectedLight.directDiffuse*=mix(1.,vAo,.45); reflectedLight.directSpecular*=vAo;';
/** The skin of arms, legs, hands and body. */
const SKIN = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); gcH=0.; gcMat=0.;
gcH=(pn(vRest*1100.)-.5)*.10*smoothstep(1.6,.5,gcDist)+(pn(vRest*430.)-.5)*.07; diffuseColor.rgb*=.965+.07*pn(vRest*46.); diffuseColor.rgb*=mix(vec3(1.),vec3(1.03,.96,.94),pn(vRest*120.)*.6);
if(vWrap!=0.&&abs(vRest.x)>.125&&abs(vRest.x)<.2&&vRest.y>.98&&vRest.y<1.36) discard; /* always beneath the coat */
if(vWrap>.5&&vRest.y<1.402&&vRest.y>.9&&abs(vRest.x)<.21){ // the swordsman's coat stands open: on a feminine body there is a chest wrap beneath it
  float w=(vRest.y+(vRest.x*.22+.01*sin(vRest.x*14.))*sign(vRest.z+.001))/.034,f=fract(w); diffuseColor.rgb=vec3(.80,.78,.73)*(.93+.07*pn(vec3(vRest.x*90.,vRest.y*500.,vRest.z*90.)))*(1.-.42*smoothstep(.10,.0,f))*(1.-.12*smoothstep(.75,1.,f)); gcH=f*.8; }`;
/** The skin of a face, mostly read from what was baked for it. Colours are the wearer's own: blood shows through, less so in dark skin, and hair, stubble and scalp follow the hairline. */
const FACE = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); gcMat=0.; float lum=dot(vPal,vec3(.3,.6,.1)); vec3 hairC=vInfo.yzw; vec2 fu=clamp(vFuv,.015,.985); vec3 tone=texture2D(uTone,fu).rgb; float folds=texture2D(uPores,vec2(fu.x,fu.y*.5)).r,a=abs(vRest.x),y=vRest.y,z=vRest.z,front=smoothstep(.035,.06,z),fem=step(100.,vInfo.x),blood=tone.g*2.-1.,dark=tone.b*2.-1.,lp=tone.r;
diffuseColor.rgb*=exp(-blood*vec3(-.08,.72,.78)*mix(.4,1.,smoothstep(.03,.35,lum))-dark*vec3(.85,1.1,1.2));
diffuseColor.rgb=mix(diffuseColor.rgb,vPal*mix(vec3(.84,.55,.52),vec3(.88,.45,.46),fem),lp*mix(.62,.85,fem));
float ey=y-1.681,edge=(1.-smoothstep(.004,.036,vHem))*step(1.66,y)*front,upl=smoothstep(-.0032,-.0008,ey); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vPal*vec3(1.04,.66,.6),vec3(.03,.02,.016),upl),edge*mix(.6,mix(.55,.85,fem),upl));
diffuseColor.rgb*=pow(vec3(folds),vec3(.55,.9,1.));
{ float t=clamp((a-.0125)/.0405,0.,1.),by=1.6962+.0068*sin(min(1.,t*1.15)*2.25)-.0035*smoothstep(.72,1.,t)+.0022*fem,bw=mix(mix(.006,.0038,fem),.0014,smoothstep(.35,1.,t)); diffuseColor.rgb=mix(diffuseColor.rgb,hairC*.6,(vFar>1.5?.85:.42)*smoothstep(bw*1.3,bw*.2,abs(y-by))*smoothstep(.0105,.016,a)*smoothstep(.0545,.049,a)*front); }
float style=mod(vInfo.x,100.),ln=1.752,an=atan(z+.01,a),grit=gcDist<9.?pn(vRest*620.):.5; ln=an>.35?mix(1.72,1.752,smoothstep(.35,.8,an)):an>-.12?mix(1.655,1.72,smoothstep(.12,.35,an)):an>-.5?mix(1.632,1.655,smoothstep(-.5,-.12,an)):mix(1.592,1.632,smoothstep(-1.2,-.5,an));
float ear=smoothstep(1.06,.96,length((vec2(min(fu.x,1.-fu.x),fu.y)-vec2(.104,.546))/vec2(.078,.212))),scalp=smoothstep(-.004,.012,y-ln+(grit-.5)*.007)*(1.-ear); diffuseColor.rgb=mix(diffuseColor.rgb,hairC*(style<.5?.7:.5),scalp*(style<.5?.38*(.7+.3*grit):.97)); gcMat=style<.5?0.:scalp;
if(fem<.5){ float beard=smoothstep(1.628,1.604,y-a*.25)*smoothstep(1.55,1.575,y)*smoothstep(-.02,.03,z)*(1.-lp); diffuseColor.rgb=mix(diffuseColor.rgb,hairC*.6,beard*.13*(.5+grit)); }
gcH=(texture2D(uPores,vec2(fu.x,.5+fu.y*.5)).r-.5)*1.5; diffuseColor.rgb*=(gcDist<12.?.965+.07*pn(vRest*46.):1.)*vec3(1.009,.988,.982);
if(y<1.475) discard; /* a clean edge: from here down it is the body's own skin, and just above it the head looks exactly like that */
if(y<1.535){ float join=smoothstep(1.535,1.5,y); vec3 body=vPal*(.965+.07*pn(vRest*46.))*mix(vec3(1.),vec3(1.03,.96,.94),pn(vRest*120.)*.6); diffuseColor.rgb=mix(diffuseColor.rgb,body,join); gcH=mix(gcH,((pn(vRest*1100.)-.5)*.10*smoothstep(1.6,.5,gcDist)+(pn(vRest*430.)-.5)*.07)*1.36,join); }`;
const CLOTH = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); float R=floor(vReg+.5),wv=mod(vInfo.w,10.),cg=step(3.5,wv),pr=floor(vInfo.w/10.+.01); vec3 q=vRest; float a=abs(q.x); gcH=(pn(q*vec3(46.,30.,46.))-.5)*.55;
if(pr==8.&&R==2.){ // school blazer: shirt, crossed ribbon, lapels, cuffs and pockets, by the numbers it was cut with in tools/people.mjs
  float y=q.y,v=.058*clamp((y-1.215)/.225,0.,1.),lw=.047*smoothstep(1.2,1.345,y)*(1.-.72*smoothstep(1.382,1.386,y)*(1.-smoothstep(1.4,1.43,y))),fw=fwidth(a)+.0004,f0=step(0.,q.z); vec3 red=vPal,blk=vInfo.w>0.?vTrim:vPal; float b=a>.185?1.43-.6669*(a-.185)+.7452*(q.y-1.43):9.;
  float shirt=f0*step(1.2,y)*smoothstep(fw,-fw,a-v+.001); float lap=f0*step(1.2,y)*(1.-shirt)*smoothstep(fw,-fw,a-v-lw); lap=max(lap,step(1.452,y)*(1.-shirt)*step(a,.13)); lap=max(lap,step(.2,a)*smoothstep(.0012,-.0012,b-.957)); if(q.z>.0&&a<.16) lap=max(lap,smoothstep(.0012,-.0012,abs(y-1.0-(a-.09)*.12)-.0085)*smoothstep(.0012,-.0012,abs(a-.098)-.034)); if(q.z>.0) lap=max(lap,smoothstep(.0012,-.0012,abs(y-1.315-(q.x-.09)*.1)-.0065)*smoothstep(.0012,-.0012,abs(q.x-.1)-.024));
  float tie=min(length(vec2(q.x,y)-vec2(.03,1.458)-vec2(-.046,-.083)*clamp(dot(vec2(q.x-.03,y-1.458),vec2(-.046,-.083))/.009005,0.,1.)),length(vec2(q.x,y)-vec2(-.03,1.458)-vec2(.046,-.083)*clamp(dot(vec2(q.x+.03,y-1.458),vec2(.046,-.083))/.009005,0.,1.))); 
  float cord=length(vec2(q.x,y)-vec2(.056,1.215)-vec2(-.006,.205)*clamp(dot(vec2(q.x-.056,y-1.215),vec2(-.006,.205))/.042061,0.,1.)); lap=max(lap,f0*(1.-shirt)*smoothstep(.0024,.0016,cord));
  diffuseColor.rgb=mix(red,blk,lap); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.84,.86),shirt); diffuseColor.rgb=mix(diffuseColor.rgb,blk*.8,shirt*smoothstep(.0062,.005,tie)); diffuseColor.rgb*=1.-.45*lap*smoothstep(.0022,.0006,abs(a-v-lw+.0035))*step(1.2,y)*step(a,.13); if(q.z>0.&&y<1.2) { diffuseColor.rgb*=1.-.5*smoothstep(.002,.0006,abs(q.x-.004)); float bt=min(min(length(vec2(q.x-.004,y-1.17)),length(vec2(q.x-.004,y-1.085))),length(vec2(q.x-.004,y-1.0))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.08,.08),smoothstep(.0098,.0088,bt)); diffuseColor.rgb+=vec3(.16,.14,.1)*smoothstep(.0014,.0005,abs(bt-.0072)); }
} else if(pr==6.&&R==2.){ // the plain uniform beneath the checkered robe: buttons, a collar line and a white belt
  float f0=step(0.,q.z),belt=smoothstep(.0015,-.0015,abs(q.y-1.02)-.0185)*step(a,.24),bk=max(abs(q.x)-.021,abs(q.y-1.02)-.0165); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.79,.76),belt); diffuseColor.rgb*=1.-.45*belt*smoothstep(.0016,.0005,abs(abs(q.y-1.02)-.0145)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.6,.56),f0*step(bk,0.)); diffuseColor.rgb*=1.-.6*f0*smoothstep(.0014,.0004,abs(bk+.004));
  float by=min(min(abs(q.y-1.13),abs(q.y-1.21)),min(abs(q.y-1.29),abs(q.y-1.37))),bd=length(vec2(q.x-.006,by)); diffuseColor.rgb*=1.-.4*f0*step(1.04,q.y)*smoothstep(.0016,.0004,abs(q.x-.014)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.44,.2),f0*smoothstep(.0072,.0064,bd));
} else if(R==2.||R==3.){ // tops
  float arm=smoothstep(.2,.24,a); vec2 d=a-.185>0.?vec2(.7452*(a-.185)+.6669*(q.y-1.43),-.6669*(a-.185)+.7452*(q.y-1.43)):vec2(0.); float ay=mix(q.y,1.43+d.y,arm);
  if(pr==1.) diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.86,.84,.79),vec3(.05,.05,.07),step(.35,dot(vPal,vec3(.33)))),smoothstep(.46,.5,abs(fract(ay*17.)-.5)*1.+.13));
  else if(pr==2.){ float u=smoothstep(.3,.34,abs(fract(q.x*11.)-.5)),v=smoothstep(.3,.34,abs(fract(ay*11.)-.5)); diffuseColor.rgb*=1.-.34*u-.34*v; diffuseColor.rgb+=vec3(.16)*smoothstep(.47,.49,abs(fract(q.x*11.+.5)-.5))+vec3(.16)*smoothstep(.47,.49,abs(fract(ay*11.+.5)-.5)); }
  else if(pr==3.&&q.z>.03&&a<.085&&q.y>1.2&&q.y<1.37){ vec2 u=vec2(q.x/.075,(q.y-1.285)/.075); float r=length(u),m=smoothstep(.03,0.,abs(r-.86)-.07)+smoothstep(.03,0.,abs(abs(u.x)-(.52-abs(u.y)*.7))-.07)*step(r,.74); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.88,.86,.8),vec3(.07,.09,.13),step(.35,dot(vPal,vec3(.33)))),clamp(m,0.,1.)*(.82+.18*pn(q*300.))); }
  else if(pr==5.){ vec3 c=q*26.; float f=smoothstep(.62,.68,pn(c+7.))+smoothstep(.66,.7,pn(c*1.4+31.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.86,.72),clamp(f,0.,1.)*.8); }
  if(vInfo.y>.5&&vInfo.y<1.5&&R==2.&&q.z>.02){ float e=a-(.011+.05*smoothstep(1.,1.42,q.y)+.018*smoothstep(1.,.9,q.y)); float zip=smoothstep(.011,.0095,e)*step(q.y,1.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03),zip); diffuseColor.rgb+=vec3(.3,.29,.27)*zip*smoothstep(.0045,.003,abs(e-.0045))*step(.45,fract(q.y*190.))*smoothstep(3.,1.2,gcDist); diffuseColor.rgb*=1.-.35*smoothstep(.0022,.0006,abs(e-.017)); }
  float neck=step(1.4,q.y)*step(a,.15); if(vInfo.y<.5&&vHem<.045){ float e=vHem-.0165,line=smoothstep(.0011,.0003,abs(e))*.4+smoothstep(.0007,.0002,abs(e+.0022))*step(.4,fract((q.x+q.z)*260.))*.22; diffuseColor.rgb*=1.-line; gcH-=smoothstep(.0014,.0002,abs(e))*.5; if(neck>.5&&e<0.){ float rib=sin(atan(q.x,q.z)*260.); diffuseColor.rgb*=.94+.05*rib; gcH+=rib*.12*smoothstep(3.,1.,gcDist); } }
  if(vInfo.y>1.5){ float e=vHem-.033; if(e<0.&&neck<.5){ float rib=sin((arm>.5?atan(q.z,d.x)*150.:atan(q.x,q.z)*190.)); diffuseColor.rgb*=.9+.1*rib; gcH+=rib*.2*smoothstep(4.,1.,gcDist); } diffuseColor.rgb*=1.-.35*smoothstep(.0016,.0004,abs(e))*(1.-neck);
    if(q.z>0.&&R==2.){ float z0=smoothstep(.0052,.0046,a),tooth=step(.42,fract(q.y*230.)); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.1),vec3(.62,.64,.68),tooth),smoothstep(.0031,.0026,a)); diffuseColor.rgb*=1.-.45*z0*(1.-smoothstep(.0031,.0026,a)); float pull=smoothstep(.0009,0.,max(abs(q.x)-.0036,abs(q.y-1.452)-.011)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.72,.76),pull); } }
}
if(R==5.){ // trousers: pockets, fly, side seams, wear
  float s=0.; if(q.z>0.){ float py=.982-pow(max(a-.062,0.)/.075,2.)*.075; s+=smoothstep(.0028,.0008,abs(q.y-py))*step(.062,a)*step(a,.138)*step(.9,q.y); s+=smoothstep(.0022,.0006,abs(q.x-.022*smoothstep(.865,.89,q.y)))*step(.865,q.y); s+=smoothstep(.002,.0005,a)*step(.86,q.y); }
  else { vec2 b=abs(vec2(a-.074,q.y-.896))-vec2(.036,.04+.008*(1.-abs(a-.074)/.036)*step(q.y,.896)); s+=smoothstep(.0026,.0008,abs(max(b.x,b.y))); s+=smoothstep(.0025,.0006,abs(q.y-.965+a*.08)); }
  if(wv==3.) s=0.; s+=smoothstep(.0032,.0008,abs(q.z+.004))*step(.03,abs(a-.12))*(cg>.5?step(q.y,.52)+step(.72,q.y):1.); if(q.y<.6||wv==3.) s+=smoothstep(.0013,.0004,abs(vHem-.02))*.7;
  if(cg>.5){ vec2 o=vec2(a-.0953,q.y-.9253); float lb=.93+(q.y-.93)*.995+(a-.095)*-.0998; vec2 b=abs(vec2(q.z+.004,lb-.615))-vec2(.071,.088); float e=max(b.x,b.y); vec2 fl=abs(vec2(q.z+.004,lb-.683))-vec2(.075,.027); float ef=max(fl.x,fl.y),side=step(.13,a); s+=side*(smoothstep(.0032,.0006,abs(e))*step(0.,ef)+smoothstep(.0034,.0006,abs(ef))*1.3+smoothstep(.0009,.0003,abs(ef+.006))*.45+smoothstep(.0009,.0003,abs(e+.006))*.4*step(0.,ef)+smoothstep(.0015,.0005,abs(q.z+.004))*.35*step(e,0.)*step(0.,ef)); diffuseColor.rgb=mix(diffuseColor.rgb,vPal*.45,side*smoothstep(.0052,.0044,length(vec2(abs(q.z+.004)-.055,lb-.667)))); diffuseColor.rgb*=1.+.10*(pn(q*vec3(20.,9.,20.))-.5)-.08*smoothstep(.55,.95,fract((q.x+q.y*.7+q.z)*420.))*smoothstep(2.6,1.,gcDist); }
  diffuseColor.rgb*=1.-.42*clamp(s,0.,1.);
  if(wv==1.){ float w=pn(q*vec3(16.,7.,16.))*.6+.4; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.75+.02,w*smoothstep(-.01,.06,q.z)*(exp(-pow((q.y-.7)/.13,2.))*.55+exp(-pow((q.y-.47)/.07,2.))*.4)); diffuseColor.rgb*=mix(1.,.86+.28*pn(vec3(q.x*760.,q.y*90.,q.z*760.)),smoothstep(4.,1.4,gcDist)); }
}
if(wv==5.&&(R==2.||R==5.||(R==12.&&q.y>1.6))){ // pixel camouflage in four colours, which runs together further away
  vec3 c=mix((floor(q*118.)+.5)/118.,q,smoothstep(4.,9.,gcDist))*vec3(19.,14.,19.); float n1=pn(c)+.5*pn(c*2.3+3.),n2=pn(c+17.)+.5*pn(c*2.1+9.),n3=pn(c*1.15+41.)+.5*pn(c*2.7+5.); vec3 m=vec3(1.); if(n2>.86) m=vec3(1.02,.76,.58); if(n1>.88) m=vec3(.45,.52,.44); if(n3>1.02) m=vec3(1.62,1.46,1.24); diffuseColor.rgb*=m;
} else if((pr==4.&&R==2.)||(wv==2.&&R==5.)){ vec3 c=q*vec3(13.,10.,13.); float n1=pn(c)+.5*pn(c*2.3)-.25,n2=pn(c+17.)+.5*pn(c*2.1+9.)-.25; diffuseColor.rgb*=n1>.62?.58:1.; diffuseColor.rgb=n2>.66?diffuseColor.rgb*vec3(1.35,1.22,.98):diffuseColor.rgb; }
if(R==7.){ gcH*=.3; diffuseColor.rgb*=.94+.12*pn(q*70.); } if(R==6.){ gcH*=.2; diffuseColor.rgb*=1.-.3*smoothstep(.45,.5,abs(fract(q.y*240.)-.5))*step(q.y,.05); }
if(R==2.||R==3.||R==5.){ float knit=(sin(q.y*2600.)*sin((q.x+q.z)*2600.))*smoothstep(1.5,.6,gcDist); if(wv!=3.) diffuseColor.rgb*=1.+.05*knit; gcH+=(pn(q*vec3(95.,70.,95.))-.5)*.10; }
if(wv==3.&&(R==5.||R==2.)){ float nap=pn(q*vec3(24.,16.,24.))*.6+pn(q*vec3(70.,40.,70.))*.4; diffuseColor.rgb*=.62+.5*nap; gcH*=.5; }
diffuseColor.rgb*=.95+.1*pn(q*38.);`;
/** Long garments: woven checks, clouds, a houndstooth skirt, and a lining seen from inside. */
const ROBE = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); float R=floor(vReg+.5),pr=floor(vInfo.w/10.+.01); vec3 q=vRest; if(pr!=8.){ float o=.1*max(0.,.95-q.y)*smoothstep(1.,.8,q.y); q.x-=o*(2.*smoothstep(-.07-o,.07+o,q.x)-1.); } float a=abs(q.x); gcH=(pn(q*vec3(46.,30.,46.))-.5)*.55; // measured as the cloth hangs, not with the legs apart
if(R==11.){
  float arm=smoothstep(.2,.225,a)*step(1.,q.y),b=1.43-.6669*(a-.185)+.7452*(q.y-1.43),al=.185+.7452*(a-.185)+.6669*(q.y-1.43),th=atan(q.x,q.z); vec3 lining=pr==7.?vTrim*.75:vPal*.55;
  if(pr==6.){ vec2 c=arm>.5?vec2(atan(q.z,al-.2)*6./6.28318+.5,(b-1.43)/.088):vec2(th*12./6.28318+.5,(q.y-1.43)/.088); vec2 s=sin(c*3.14159); float w=max(gcDist*.032,.02); vec2 e=clamp(s/w*.7,-1.,1.); diffuseColor.rgb=mix(vPal,vTrim,.5+.5*e.x*e.y); }
  else if(pr==7.){ float rr=.17+max(0.,1.-q.y)*.115; vec2 p; if(arm>.5) p=vec2(atan(q.z,al-.2)*.1,b-1.13); else { float v=(q.y-.2)/.415,row=floor(v),u=th*3./6.28318+.5*mod(row,2.),n0=mod(row+mod(floor(u)+3.,3.),2.)*2.-1.; p=vec2((fract(u)-.5)*6.28318*rr/3.*n0,(fract(v)-.5)*.415+.02*n0); if(q.y>1.43) p=vec2(9.); }
    // My own cloud, in centimetres: puffs over a solid middle, a swept tail, and every other outline running on inwards into a hook.
    vec2 k=p*91.; if(abs(k.x)<13.&&abs(k.y)<9.){ float d=9.,s=9.,aa=clamp(gcDist*.05,.04,.5); const vec3 pf[9]=vec3[9](vec3(-3.4,1.9,2.9),vec3(.7,3.4,3.1),vec3(4.9,1.7,2.9),vec3(5.9,-2.,2.1),vec3(2.,-2.9,2.4),vec3(-2.,-2.6,2.2),vec3(.6,.3,3.9),vec3(3.4,-.4,3.2),vec3(-3.,-.6,2.6)),tl[3]=vec3[3](vec3(-4.6,-1.2,2.2),vec3(-7.6,-2.2,1.1),vec3(-11.3,-1.5,.05)),ar[8]=vec3[8](vec3(-3.4,1.9,3.32),vec3(-.88,1.938,.8),vec3(4.9,1.7,3.32),vec3(2.446,1.983,.85),vec3(2.,-2.9,2.82),vec3(3.874,-1.747,.62),vec3(-2.,-2.6,2.62),vec3(.01,-2.4,.6)); const vec4 an[8]=vec4[8](vec4(.802,.597,.811,.585),vec4(.234,-.972,.219,.976),vec4(-.771,.636,.839,.544),vec4(-.329,-.944,.219,.976),vec4(.999,.052,.878,.479),vec4(-.325,.946,.219,.976),vec4(.93,-.367,.889,.457),vec4(.121,.993,.219,.976));
      for(int i=0;i<9;i++) d=min(d,length(k-pf[i].xy)-pf[i].z); for(int i=0;i<2;i++){ vec2 e=tl[i+1].xy-tl[i].xy,o=k-tl[i].xy; float t=clamp(dot(o,e)/dot(e,e),0.,1.); d=min(d,length(o-e*t)-mix(tl[i].z,tl[i+1].z,t)); }
      for(int i=0;i<8;i++){ vec2 o=k-ar[i].xy,w=vec2(dot(o,an[i].xy),abs(dot(o,vec2(-an[i].y,an[i].x)))); s=min(s,an[i].z*w.y>an[i].w*w.x?length(w-an[i].zw*ar[i].z):abs(length(w)-ar[i].z)); }
      vec3 pale=vec3(.80,.78,.75); float body=smoothstep(aa,-aa,d-1.02),rim=smoothstep(aa,-aa,abs(d-.5)-.36),red=smoothstep(aa,-aa,d)*smoothstep(-aa,aa,s-.5),hook=smoothstep(aa,-aa,s-.34)*smoothstep(aa,-aa,d-.6); diffuseColor.rgb=mix(vPal,vPal*.4,body); diffuseColor.rgb=mix(diffuseColor.rgb,vTrim,red); diffuseColor.rgb=mix(diffuseColor.rgb,pale,max(rim,hook)); }
    if(q.z>0.&&q.y<1.44) diffuseColor.rgb=mix(diffuseColor.rgb,vTrim,smoothstep(.0052,.004,q.y>.74?a:9.)); if(vHem<.0065&&(q.y>1.4||a<.09)) diffuseColor.rgb=vTrim; }
  else if(pr==8.){ vec2 c=vec2(th*140./6.28318,q.y*132.),g=floor(c),f=fract(c); float w=mod(g.x,2.),h0=mod(g.y,2.),t=step(.5,fract((f.x+f.y)*1.)),hd=w*h0+(w*(1.-h0)+(1.-w)*h0)*t; hd=mix(hd,.5,smoothstep(1.6,5.,gcDist)); diffuseColor.rgb=mix(vPal,vTrim,hd); if(q.y>.972) diffuseColor.rgb=vTrim; diffuseColor.rgb*=1.-.4*smoothstep(.0018,.0005,abs(q.y-.972)); }
  else if(pr==9.){ float open=q.y>1.04?1.:step(a,.12)*step(q.y,.64); if(q.y>1.04&&a<.2&&vHem<.032) diffuseColor.rgb=mix(vPal,vTrim,.85); diffuseColor.rgb*=1.-.4*smoothstep(.0016,.0004,abs(vHem-.032))*step(1.04,q.y); if(q.y<1.04&&q.z>0.) diffuseColor.rgb*=1.-.5*smoothstep(.0025,.0006,a)*(1.-open); }
  if(pr!=8.) diffuseColor.rgb*=1.-.35*smoothstep(.0014,.0004,abs(vHem-.0155));
  if(!gl_FrontFacing) diffuseColor.rgb=lining*.8;
}
float knit=(sin(q.y*2600.)*sin((q.x+q.z)*2600.))*smoothstep(1.5,.6,gcDist); diffuseColor.rgb*=1.+.05*knit; gcH+=(pn(q*vec3(95.,70.,95.))-.5)*.10; diffuseColor.rgb*=.93+.14*pn(q*38.);`;
/** Fine strands run along every lock; between them, towards the tips, you can see through. */
const HAIR = /* glsl */`
gcDist=length(vViewPosition); vec3 q=vRest; if(vInfo.z>.5&&q.y>1.735+q.z*.1) discard; float lockId=ph(floor(vec3(vCurl.z*37.,1.,1.))),lane=vCurl.x*7.+vCurl.z*19.,run=vCurl.y,own=vCurl.z; if(vReg<1.5){ lane=atan(q.x,-q.z-.02)*(6.+22.*min(1.,length(vec2(q.x,q.z+.02))*9.)); run=q.y*4.+sin(lane*.35)*.3; own=0.; } float st=pn(vec3(lane*1.4,run*5.,own*7.)),fine=pn(vec3(lane*4.2,run*7.,3.)); if(vReg<1.5){ float seen=smoothstep(9.,3.,gcDist); st=mix(.5,st,seen); fine=mix(.5,fine,seen); }
if(vReg>1.5){ float edge=abs(vCurl.x),gap=smoothstep(.25,1.,vCurl.y)*.8+edge*edge*.38; if(fine*.55+st*.45<gap*.62-.05) discard; }
diffuseColor.rgb=vPal*(.5+.55*st+.35*(fine-.5))*mix(.62,1.12,vAo)*(.86+.28*vCurl.w); gcH=0.;`;
/** Light runs down hair in two bands: a clear one from the surface, and a wider one tinted by the hair itself. */
const SHEEN = /* glsl */`{ vec3 Tn=normalize(vTan),L=directionalLights[0].direction,V=normalize(vViewPosition),Hv=normalize(L+V); float jit=(vCurl.w-.5)*.22+(pn(vec3(vCurl.x*22.+vCurl.z*19.,vCurl.y*4.,1.))-.5)*.2; vec3 T1=normalize(Tn+normal*(jit-.06)),T2=normalize(Tn+normal*(jit+.14)); float a=dot(T1,Hv),b=dot(T2,Hv),lit=clamp(dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(diffuseColor.rgb*directionalLights[0].color,vec3(.33))*.32,1e-4),0.,1.); float s1=pow(max(1.-a*a,0.),70.),s2=pow(max(1.-b*b,0.),16.); vec3 C=directionalLights[0].color*lit*vAo; reflectedLight.directSpecular=C*(s1*.030*vec3(1.)+s2*(vPal*.30+.006)); reflectedLight.directDiffuse+=diffuseColor.rgb*C*.05*(1.-abs(dot(Tn,L))); }`;
/** In the shade, dark hair is lit by the sky it mirrors, strand by strand, and most where it bends away. Light that wanders between the strands keeps their own colour. */
const SKYSHEEN = /* glsl */`{ float strand=smoothstep(.12,.9,st*.6+fine*.55+(vCurl.w-.5)*.35),bend=1.-abs(dot(normal,normalize(vViewPosition))); reflectedLight.indirectSpecular*=(.35+1.9*strand*strand)*(.75+.9*bend*bend)*(.5+vPal*2.); reflectedLight.indirectDiffuse*=1.35+.9*strand; }`;
const EYES = /* glsl */`
diffuseColor.rgb=vec3(.60,.565,.53); { vec2 e=vec2(abs(vRest.x)-.0315,vRest.y-1.6798); float r=length(e),t=atan(e.y,e.x),near=step(length(vViewPosition),3.); vec3 ic=vInfo.yzw; // the white, ruddier towards the corners with a few fine veins; the iris with its dark edge, brighter ring and fibres; the pupil
  float vein=near>.5?smoothstep(.62,.72,pn(vec3(t*7.,r*420.,5.)))*smoothstep(.0075,.0125,r):0.; diffuseColor.rgb*=mix(vec3(1.),vec3(1.,.74,.68),smoothstep(.0072,.0135,abs(e.x))*.75+vein*.22);
  float fib=near>.5?.62+.55*pn(vec3(t*13.,r*160.,2.))+.3*pn(vec3(t*31.,r*90.,7.)):1.04; vec3 iris=ic*fib*mix(1.25,.95,smoothstep(.0024,.0043,r))*mix(1.,.28,smoothstep(.0045,.0057,r)); diffuseColor.rgb=mix(diffuseColor.rgb,iris,smoothstep(.0059,.0052,r)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.004),smoothstep(.0023,.0018,r));
  diffuseColor.rgb*=mix(.34,1.,smoothstep(.0052,.0006,e.y+e.x*e.x*22.))*mix(.7,1.,smoothstep(-.0068,-.0042,e.y-e.x*e.x*12.)); }
float lidAt=mix(.0148,-.0056,vShut), lid=smoothstep(lidAt-.0006,lidAt+.0006,vRest.y-1.681); diffuseColor.rgb=mix(diffuseColor.rgb,vLid*mix(.62,.9,smoothstep(0.,.012,vRest.y-1.681-lidAt)),lid); diffuseColor.rgb*=1.-.85*vShut*(1.-smoothstep(.0004,.0014,abs(vRest.y-1.681-lidAt)));
if(vGore.y>0.){ float r=length(vec2(abs(vRest.x)-.0315,vRest.y-1.6798)); vec3 c=mix(vec3(.66,.64,.46),vec3(.50,.52,.44),smoothstep(.0058,.0050,r)); c=mix(c,vec3(.03),smoothstep(.0014,.0009,r)); c*=mix(.5,1.,smoothstep(.010,.004,abs(vRest.y-1.6798))); c=mix(c,vec3(.16,.15,.12),lid); diffuseColor.rgb=mix(diffuseColor.rgb,c,vGore.y); }`;

/** `n` people are drawn; `shade` more only cast shadows, standing in for the full-detail sculpt. */
interface Batch { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; row: THREE.InstancedBufferAttribute; n: number; shade: number }
/** One draw per garment and level of detail, however many people wear it. */
export class PeopleMeshes {
  readonly group = new THREE.Group(); private batches: Batch[][] = []; /** The costumes have arrived. */ dressed = false; private build: (name: PartName, from: Sculpts) => Batch[];
  constructor(bones: THREE.DataTexture, max: number, faces: THREE.DataArrayTexture = new FaceLayers(1).tex) {
    if (!file) throw new Error('People meshes are not loaded'); const u = { uBones: { value: bones }, uFaces: { value: faces }, ...baked }, base = file;
    const common = { uniforms: u, vertexPars: VPARS, vertexNormal: 'vec3 rawN=normal.xyz; float normalAo=clamp(normalAoRaw,0.,1.); pbSkin(); objectNormal=pbFace(rawN);', vertexMain: VMAIN };
    const mk = (key: string, color: string, rough: string, light: string, bump: number, main = VMAIN, more = '', moreF = '') => patch(new THREE.MeshStandardMaterial(), { key: 'p-' + key, ...common, vertexMain: main, vertexPars: 'attribute float aAo;\n#define normalAoRaw aAo\n' + more + VPARS, fragPars: moreF + FPARS, fragColor: color, fragRough: rough + (color.includes('gcWet=') ? ' roughnessFactor=mix(roughnessFactor,.46,gcWet);' : ''), fragNormal: bump ? `if(gcDist<14.) normal=bumpBy(normal,gcH*${bump.toFixed(5)},smoothstep(14.,5.,gcDist));` : '', fragLight: light });
    const rim = 'float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);';
    const skin = mk('skin', SKIN + DEAD_SKIN + BLOOD, 'roughnessFactor=.6+gcH*.12; if(vWrap>.5&&vRest.y<1.402&&vRest.y>.9&&abs(vRest.x)<.21) roughnessFactor=.9;', `${LIGHT} { reflectedLight.directSpecular*=1.-.92*gcMat; reflectedLight.indirectSpecular*=1.-.92*gcMat; ${rim} vec3 L=directionalLights[0].direction; float w=dot(normal,L); reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*vec3(.14,.036,.016)*exp(-w*w*18.)*vAo*RECIPROCAL_PI; reflectedLight.indirectDiffuse+=diffuseColor.rgb*reflectedLight.indirectDiffuse*vec3(.22,.12,.09)*pow(1.-nv,3.); }`, 0.00045, withPal(1) + ' { float iw=texelFetch(uBones,ivec2(62,int(pbRow)),0).w; vWrap=floor(iw/10.+.01)==9.?(mod(iw,10.)>8.5?1.:-1.):0.; }', 'flat varying float vWrap;\n', 'flat varying float vWrap;\n');
    /** Heads, and heads far away, which paint the brows that are not sculpted there. */
    const FUV = 'varying vec2 vFuv; flat varying float vFar; uniform sampler2D uPores,uTone;\n', heads = [0, 1].map((far) => mk('face' + far, FACE + DEAD_SKIN + DEAD_FACE + BLOOD, 'roughnessFactor=mix(mix(.6,.46,front*smoothstep(1.56,1.6,y)),.34,lp)-gcH*.12;', `${LIGHT} { reflectedLight.directSpecular*=(1.-.92*gcMat)*.8; reflectedLight.indirectSpecular*=1.-.92*gcMat; ${rim} vec3 L=directionalLights[0].direction; float w=dot(normal,L); reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*vec3(.14,.036,.016)*exp(-w*w*18.)*vAo*RECIPROCAL_PI; reflectedLight.indirectDiffuse+=diffuseColor.rgb*reflectedLight.indirectDiffuse*vec3(.22,.12,.09)*pow(1.-nv,3.); }`, 0.00033, `${withPal(1)} vFuv=aFu/8192.; vFar=${far * 2}.; transformed+=normalize(cameraPosition-transformed)*.0018*smoothstep(1.535,1.51,vRest.y);`, 'attribute vec2 aFu; ' + FUV, FUV));
    const TRIM = ' vTrim=texelFetch(uBones,ivec2(63,int(pbRow)),0).rgb;', cloth = mk('cloth', CLOTH + DIRT + BLOOD, 'roughnessFactor=vReg>6.5&&vReg<7.5?.5:vReg>9.5&&vReg<10.5?(abs(vRest.x)>.4||(vRest.z>.055&&vRest.y>1.635&&vRest.y<1.71)?.22:.64):vReg>8.5&&vReg<9.5?.38:.88;', `${LIGHT} { ${rim} float nap=(vReg<2.5&&vReg>1.5||vReg>4.5&&vReg<5.5)&&mod(vInfo.w,10.)==3.?1.:0.; reflectedLight.indirectDiffuse+=reflectedLight.indirectDiffuse*pow(1.-nv,3.)*mix(.55,3.2,nap); reflectedLight.directDiffuse+=reflectedLight.directDiffuse*pow(1.-nv,2.5)*2.6*nap; }`, 0.0042, VMAIN + TRIM, 'flat varying vec3 vTrim;\n', 'flat varying vec3 vTrim;\n');
    const robe = mk('robe', ROBE + DIRT + BLOOD, 'roughnessFactor=.86;', `${LIGHT} { ${rim} reflectedLight.indirectDiffuse+=reflectedLight.indirectDiffuse*pow(1.-nv,3.)*.5; }`, 0.0042, VMAIN + TRIM, 'flat varying vec3 vTrim;\n', 'flat varying vec3 vTrim;\n'); robe.side = THREE.DoubleSide; robe.shadowSide = THREE.BackSide;
    const hair = mk('hair', HAIR, 'roughnessFactor=.62;', `reflectedLight.indirectDiffuse*=mix(.45,1.,vAo); reflectedLight.indirectSpecular*=mix(.4,1.,vAo); reflectedLight.directDiffuse*=mix(.55,1.,vAo); reflectedLight.directSpecular*=vAo; ${SHEEN} ${SKYSHEEN}`, 0, `${VMAIN} vPal=texelFetch(uBones,ivec2(49,int(pbRow)),0).rgb; vReg=aM.w; vTan=normalize(normalMatrix*(mat3(pbM)*(aT.xyz/127.))); float hs=dot(aP.xyz,vec3(.0137,.0071,.0191)); vCurl=vec4(aT.w/127.,aS.w/255.,aM.w>1.5?floor(float(gl_VertexID)/48.)*.37:hs*.02,fract(sin(floor(float(gl_VertexID)/48.)*12.9898)*43758.5)); if(aM.w<1.5) vCurl.w=.5;`, 'attribute vec4 aT; varying vec3 vTan; varying vec4 vCurl;\n', 'varying vec3 vTan; varying vec4 vCurl;\n'), eyes = mk('eyes', EYES, 'roughnessFactor=mix(.1,.6,lid);', `${LIGHT} reflectedLight.indirectSpecular*=.4; { vec3 R=reflect(-normalize(vViewPosition),normal); float sky=dot(reflectedLight.indirectDiffuse,vec3(.33))/max(dot(diffuseColor.rgb,vec3(.33)),.02); reflectedLight.indirectSpecular+=vec3(1.,.97,.93)*sky*(1.-lid)*(smoothstep(.972,.985,dot(R,vec3(-.38,.52,.765)))*1.1+smoothstep(.2,1.,R.y)*.06); } // whatever is bright above is mirrored in a wet eye`, 0, withPal(4) + ' vShut=texelFetch(uBones,ivec2(61,int(pbRow)),0).w; vLid=texelFetch(uBones,ivec2(48,int(pbRow)),0).rgb; vAo=mix(.5,1.,vAo);', 'varying float vShut; varying vec3 vLid;\n', 'varying float vShut; varying vec3 vLid;\n');
    hair.side = THREE.DoubleSide; const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', 'pbSkin(); vec3 transformed=pbPos(normal.xyz);'); };
    this.build = (name, { head, body }) => {
      const lods = head.items[name]; if (!lods) throw new Error('Missing sculpt ' + name);
      return lods.map((l, k) => {
        const g = new THREE.InstancedBufferGeometry(), Q = new Int8Array(body, l.q, l.n * 4), P = new THREE.BufferAttribute(thinned(name, k, new Int16Array(body, l.p, l.n * 4)), 4), nor = new THREE.BufferAttribute(Q, 4, true), ao = new Uint8Array(l.n); for (let v = 0; v < l.n; v++) ao[v] = Math.max(0, Q[v * 4 + 3]) * 2;
        g.setAttribute('position', P); g.setAttribute('aP', P); g.setAttribute('normal', nor); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true)); g.setAttribute('aM', new THREE.BufferAttribute(new Int8Array(body, l.m, l.n * 4), 4)); g.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(body, l.s, l.n * 4), 4)); if (l.t !== undefined) g.setAttribute('aT', new THREE.BufferAttribute(new Int8Array(body, l.t, l.n * 4), 4)); if (l.c !== undefined) g.setAttribute('aFu', new THREE.BufferAttribute(new Int16Array(body, l.c, l.n * 2), 2)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i), 1));
        const row = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); g.instanceCount = 0;
        const m = new THREE.Mesh(g, name === 'eyes' ? eyes : /^(hair|brows)/.test(name) ? hair : /^head/.test(name) ? heads[k >= SHADE ? 1 : 0] : ['hands', 'grip', 'arms', 'forearms', 'yoke', 'torso', 'chest', 'legs', 'thighs'].includes(name) ? skin : ROBES.has(name) ? robe : cloth); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = !/^(eyes|chest|brows)/.test(name) && k >= SHADE; m.receiveShadow = true; m.visible = false; m.name = `${name}-${k}`; this.group.add(m); const b: Batch = { mesh: m, row, n: 0, shade: 0 }; m.onBeforeShadow = () => { g.instanceCount = b.n + b.shade; }; m.onAfterShadow = () => { g.instanceCount = b.n; }; return b;
      });
    };
    for (const name of PARTS) this.batches.push(COSTUME_PARTS.has(name) ? [] : this.build(name, base));
  }
  private dark: [number, number][] = [];
  begin() { if (wardrobe && !this.dressed) { for (const n of COSTUME_PARTS) this.batches[PARTS.indexOf(n)] = this.build(n, wardrobe); this.dressed = true; } this.dark.length = 0; for (const b of this.batches) for (const l of b) l.n = l.shade = 0; }
  /** Cast a shadow without being drawn. */
  shadow(part: number, row: number) { this.dark.push([part, row]); }
  add(part: number, lod: number, row: number) { const b = this.batches[part][lod]; if (b) (b.row.array as Float32Array)[b.n++] = row; }
  end() { for (const [k, b] of this.batches.entries()) { if (!b.length) continue; const s = b[SHADE]; if (s.mesh.castShadow) { for (const near of b.slice(0, SHADE)) for (let i = 0; i < near.n; i++) (s.row.array as Float32Array)[s.n + s.shade++] = (near.row.array as Float32Array)[i]; for (const [p, r] of this.dark) if (p === k) (s.row.array as Float32Array)[s.n + s.shade++] = r; } for (const l of b) { const n = l.n + l.shade; l.mesh.visible = n > 0; l.mesh.geometry.instanceCount = l.n; if (n) { l.row.clearUpdateRanges(); l.row.addUpdateRange(0, n); l.row.needsUpdate = true; } } } }
}
