import { unsqueeze } from './squeeze';
import * as THREE from 'three';
import { patch } from './shared';

/** Everything a person can be made of. Order matters: it is how looks refer to pieces. */
export const PARTS = ['head', 'eyes', 'hands', 'grip', 'arms', 'forearms', 'yoke', 'torso', 'chest', 'legs', 'tee', 'longtop', 'tank', 'bib', 'jacket', 'pants', 'shorts', 'sneakers', 'boots', 'hair1', 'hair2', 'hair3', 'hair4', 'hair5', 'hair6', 'cap', 'officer', 'shades', 'bandana', 'vest', 'pack', 'headf', 'brows', 'browsf', 'thighs', 'ziptop', 'cargo', 'minis', 'specs', 'watch', 'helmet', 'plates', 'pads'] as const;
export type PartName = (typeof PARTS)[number];
interface Lod { n: number; i: number; w: number; idx: number; p: number; q: number; m: number; s: number; /** Hair only: which way it runs, and how far across the lock. */ t?: number }
/** Levels of detail: faces up close, people nearby, people down the street, and a crowd. */
export const LEVELS = 4;
/** People drawn with either of the two finest levels cast the shadow of this one. */
const SHADE = 2;
interface Head { arm: number; leg: number; eye: number[]; items: Record<string, Lod[]> }
let file: { head: Head; body: ArrayBuffer } | null = null;
/** Fetch the sculpted meshes. Must finish before a renderer is made. */
export async function loadPeople(url: string) {
  file = await unsqueeze<Head>(await (await fetch(url)).arrayBuffer());
}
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
const VPARS = /* glsl */`
attribute vec4 aP,aM,aS; attribute float aRow; uniform sampler2D uBones; varying vec3 vPal,vRest; flat varying float vReg; varying float vAo,vHem; flat varying vec4 vInfo; mat4 pbM; float pbRow;
mat4 pbB(float b){ int c=int(b)*3,r=int(pbRow); return transpose(mat4(texelFetch(uBones,ivec2(c,r),0),texelFetch(uBones,ivec2(c+1,r),0),texelFetch(uBones,ivec2(c+2,r),0),vec4(0.,0.,0.,1.))); }
void pbSkin(){ pbRow=aRow; float w=aS.z/255.; pbM=pbB(aS.x)*w; if(w<.999) pbM+=pbB(aS.y)*(1.-w); }
vec3 pbPos(vec3 n){ vec4 k=texelFetch(uBones,ivec2(61,int(pbRow)),0); vec3 r=aP.xyz/16000.,p=r+aM.xyz*.001*k.x; float f=aP.w/32000.;
  p+=n*f*k.y*(k.y>0.?.034:.02); if(aS.x==3.){ float s=k.z; p.x*=1.+(s-.5)*.09+(fract(s*7.31)-.5)*.1*smoothstep(1.66,1.58,r.y); p.z+=(fract(s*13.7)-.5)*.007*smoothstep(.1,.112,r.z)*smoothstep(.02,.0,abs(r.x)); p.y+=(fract(s*3.9)-.5)*.007*smoothstep(1.62,1.57,r.y); }
  return (pbM*vec4(p,1.)).xyz; }`;
const VMAIN = 'transformed=pbPos(rawN); vHem=aS.w*.0002; vRest=aP.xyz/16000.; vReg=aM.w; vAo=normalAo; vPal=texelFetch(uBones,ivec2(48+int(aM.w),int(pbRow)),0).rgb; vInfo=texelFetch(uBones,ivec2(62,int(pbRow)),0);', withPal = (r: number) => `${VMAIN} vInfo.yzw=texelFetch(uBones,ivec2(${48 + r},int(pbRow)),0).rgb;`;
const FPARS = 'varying vec3 vPal,vRest; flat varying float vReg; varying float vAo,vHem; flat varying vec4 vInfo; float gcDist,gcH;\n' + NOISE;
const LIGHT = 'reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo*vAo; reflectedLight.directDiffuse*=mix(1.,vAo,.45); reflectedLight.directSpecular*=vAo;';
/** Face paint, brows, lashes, lips, stubble and scalp, all drawn from the sculpt's own coordinates. */
const SKIN = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); gcH=0.; float lum=dot(vPal,vec3(.3,.6,.1)); vec3 hairC=vInfo.yzw;
if(vRest.y>1.55){ float a=abs(vRest.x),y=vRest.y,z=vRest.z,front=smoothstep(.035,.06,z);
  float fem=step(100.,vInfo.x),ruddy=exp(-pow((a-.041)/.018,2.)-pow((y-1.645)/.015,2.))*mix(.22,.4,fem)+exp(-pow(a/.013,2.)-pow((y-1.6425)/.011,2.))*.3; diffuseColor.rgb=mix(diffuseColor.rgb,vPal*vec3(1.05,.74,.68),ruddy*front*.55+smoothstep(.072,.084,a)*.22);
  float ex=a-.0315,ey=y-1.681; diffuseColor.rgb*=1.-.22*front*exp(-pow(ex/.02,2.)-pow((ey+.004)/.012,2.));
  float t=clamp((a-.0125)/.0405,0.,1.),by=1.6985+.0068*sin(min(1.,t*1.15)*2.25)-.0035*smoothstep(.72,1.,t)+.0022*fem,bw=mix(mix(.0052,.0034,fem),.0012,smoothstep(.35,1.,t)),bk=smoothstep(bw*1.25,bw*.2,abs(y-by-(pn(vec3(a*700.,y*240.,1.))-.5)*.002))*smoothstep(.0105,.016,a)*smoothstep(.0545,.049,a)*front; diffuseColor.rgb=mix(diffuseColor.rgb,hairC*.6,bk*(gcDist<2.?.72:.85));
  float arcq=pow(max(1.-pow(ex/.0148,2.),0.),.62),lid=mix(.0036,.0043,fem)*arcq+.0003+ex*.06,lash=smoothstep(mix(.0010,.0016,fem),.0003,abs(ey-lid-.0002))*step(abs(ex),.0152)*front; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.02,.016),lash*.8); diffuseColor.rgb*=1.-.2*fem*front*exp(-pow((ey-lid-.003)/.003,2.))*step(abs(ex),.0155);
  float wet=smoothstep(.0012,.0003,abs(ey+mix(.0036,.004,fem)*arcq-ex*.06+.0004))*step(abs(ex),.0142)*front; diffuseColor.rgb=mix(diffuseColor.rgb,vPal*vec3(1.05,.68,.62),wet*.6);
  float up=mix(1.6172,1.6188,fem)-a*mix(.3,.38,fem)-.0014*exp(-pow(a/.0034,2.)),dn=mix(1.5975,1.5956,fem)+a*a*mix(16.,24.,fem),lp=smoothstep(-.0012,.0014,min(up-y,y-dn))*smoothstep(mix(.0252,.0236,fem),mix(.021,.0195,fem),a)*front; vec3 lipC=vPal*mix(vec3(.86,.56,.53),vec3(.9,.46,.47),fem); diffuseColor.rgb=mix(diffuseColor.rgb,lipC,lp*mix(.6,.85,fem)*(.85+.3*pn(vec3(a*900.,y*180.,2.)))); diffuseColor.rgb*=1.-.55*lp*smoothstep(.0011,.0001,abs(y-1.6085));
  float style=mod(vInfo.x,100.),ln=1.752,an=atan(z+.01,a); ln=an>.35?mix(1.72,1.752,smoothstep(.35,.8,an)):an>-.12?mix(1.655,1.72,smoothstep(.12,.35,an)):an>-.5?mix(1.632,1.655,smoothstep(-.5,-.12,an)):mix(1.592,1.632,smoothstep(-1.2,-.5,an));
  float grit=pn(vec3(vRest*620.)),scalp=smoothstep(-.004,.012,y-ln+(grit-.5)*.007); diffuseColor.rgb=mix(diffuseColor.rgb,hairC*(style<.5?.7:.5),scalp*(style<.5?.38*(.7+.3*grit):.97));
  if(fem<.5){ float beard=smoothstep(1.628,1.604,y-a*.25)*smoothstep(1.55,1.575,y)*smoothstep(-.02,.03,z)*(1.-lp); diffuseColor.rgb=mix(diffuseColor.rgb,hairC*.6,beard*.13*(.5+grit)); }
}
gcH=(pn(vRest*1100.)-.5)*.10*smoothstep(1.6,.5,gcDist)+(pn(vRest*430.)-.5)*.07; diffuseColor.rgb*=.965+.07*pn(vRest*46.); diffuseColor.rgb*=mix(vec3(1.),vec3(1.03,.96,.94),pn(vRest*120.)*.6);`;
const CLOTH = /* glsl */`
diffuseColor.rgb=vPal; gcDist=length(vViewPosition); float R=floor(vReg+.5),wv=mod(vInfo.w,10.),cg=step(3.5,wv),pr=floor(vInfo.w/10.+.01); vec3 q=vRest; float a=abs(q.x); gcH=(pn(q*vec3(46.,30.,46.))-.5)*.55;
if(R==2.||R==3.){ // tops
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
/** Fine strands run along every lock; between them, towards the tips, you can see through. */
const HAIR = /* glsl */`
gcDist=length(vViewPosition); vec3 q=vRest; if(vInfo.z>.5&&q.y>1.735+q.z*.1) discard; float lockId=ph(floor(vec3(vCurl.z*37.,1.,1.))),lane=vCurl.x*7.+vCurl.z*19.,st=pn(vec3(lane*1.4,vCurl.y*5.,vCurl.z*7.)),fine=pn(vec3(lane*4.2,vCurl.y*7.,3.));
if(vReg>1.5){ float edge=abs(vCurl.x),gap=smoothstep(.25,1.,vCurl.y)*.8+edge*edge*.38; if(fine*.55+st*.45<gap*.62-.05) discard; }
diffuseColor.rgb=vPal*(.5+.55*st+.35*(fine-.5))*mix(.4,1.12,vAo)*(.86+.28*vCurl.w); gcH=0.;`;
/** Light runs down hair in two bands: a clear one from the surface, and a wider one tinted by the hair itself. */
const SHEEN = /* glsl */`{ vec3 Tn=normalize(vTan),L=directionalLights[0].direction,V=normalize(vViewPosition),Hv=normalize(L+V); float jit=(vCurl.w-.5)*.22+(pn(vec3(vCurl.x*22.+vCurl.z*19.,vCurl.y*4.,1.))-.5)*.2; vec3 T1=normalize(Tn+normal*(jit-.06)),T2=normalize(Tn+normal*(jit+.14)); float a=dot(T1,Hv),b=dot(T2,Hv),lit=clamp(dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(diffuseColor.rgb*directionalLights[0].color,vec3(.33))*.32,1e-4),0.,1.); float s1=pow(max(1.-a*a,0.),70.),s2=pow(max(1.-b*b,0.),16.); vec3 C=directionalLights[0].color*lit*vAo; reflectedLight.directSpecular=C*(s1*.030*vec3(1.)+s2*(vPal*.30+.006)); reflectedLight.directDiffuse+=diffuseColor.rgb*C*.05*(1.-abs(dot(Tn,L))); }`;
const EYES = /* glsl */`
diffuseColor.rgb=vec3(.56,.53,.5); { vec2 e=vec2(abs(vRest.x)-.0315,vRest.y-1.681); float r=length(e); vec3 ic=vInfo.yzw; float fib=.7+.6*pn(vec3(atan(e.y,e.x)*9.,r*300.,2.)); diffuseColor.rgb=mix(diffuseColor.rgb,ic*fib,smoothstep(.0062,.0056,r)); diffuseColor.rgb*=1.-.7*smoothstep(.0052,.0061,r)*smoothstep(.0068,.0061,r); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006),smoothstep(.0029,.0024,r)); diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.,.78,.74),diffuseColor.rgb,smoothstep(.0135,.009,r)); diffuseColor.rgb*=mix(.3,1.,smoothstep(.0052,.0004,e.y)); }
float lidAt=mix(.0128,-.0052,vShut), lid=smoothstep(lidAt-.0006,lidAt+.0006,vRest.y-1.681); diffuseColor.rgb=mix(diffuseColor.rgb,vLid*mix(.62,.9,smoothstep(0.,.012,vRest.y-1.681-lidAt)),lid); diffuseColor.rgb*=1.-.85*vShut*(1.-smoothstep(.0004,.0014,abs(vRest.y-1.681-lidAt)));`;

/** `n` people are drawn; `shade` more only cast shadows, standing in for the full-detail sculpt. */
interface Batch { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; row: THREE.InstancedBufferAttribute; n: number; shade: number }
/** One draw per garment and level of detail, however many people wear it. */
export class PeopleMeshes {
  readonly group = new THREE.Group(); private batches: Batch[][] = [];
  constructor(bones: THREE.DataTexture, max: number) {
    if (!file) throw new Error('People meshes are not loaded'); const u = { uBones: { value: bones } }, { head, body } = file;
    const common = { uniforms: u, vertexPars: VPARS, vertexNormal: 'vec3 rawN=normal.xyz; float normalAo=clamp(normalAoRaw,0.,1.); pbSkin(); objectNormal=normalize(mat3(pbM)*rawN);', vertexMain: VMAIN };
    const mk = (key: string, color: string, rough: string, light: string, bump: number, main = VMAIN, more = '', moreF = '') => patch(new THREE.MeshStandardMaterial(), { key: 'p-' + key, ...common, vertexMain: main, vertexPars: 'attribute float aAo;\n#define normalAoRaw aAo\n' + more + VPARS, fragPars: moreF + FPARS, fragColor: color, fragRough: rough, fragNormal: bump ? `if(gcDist<14.) normal=bumpBy(normal,gcH*${bump.toFixed(5)},smoothstep(14.,5.,gcDist));` : '', fragLight: light });
    const rim = 'float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);';
    const skin = mk('skin', SKIN, 'roughnessFactor=mix(.56,.44,smoothstep(1.6,1.75,vRest.y)*smoothstep(.06,.1,vRest.z))+gcH*.12;', `${LIGHT} { ${rim} vec3 L=directionalLights[0].direction; float w=dot(normal,L); reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*vec3(.1,.03,.015)*exp(-w*w*22.)*vAo*RECIPROCAL_PI; reflectedLight.indirectDiffuse+=diffuseColor.rgb*reflectedLight.indirectDiffuse*vec3(.22,.12,.09)*pow(1.-nv,3.); }`, 0.00045, withPal(1));
    const cloth = mk('cloth', CLOTH, 'roughnessFactor=vReg>6.5&&vReg<7.5?.5:vReg>9.5&&vReg<10.5?(abs(vRest.x)>.4||(vRest.z>.055&&vRest.y>1.635&&vRest.y<1.71)?.22:.64):vReg>8.5&&vReg<9.5?.38:.88;', `${LIGHT} { ${rim} float nap=(vReg<2.5&&vReg>1.5||vReg>4.5&&vReg<5.5)&&mod(vInfo.w,10.)==3.?1.:0.; reflectedLight.indirectDiffuse+=reflectedLight.indirectDiffuse*pow(1.-nv,3.)*mix(.55,3.2,nap); reflectedLight.directDiffuse+=reflectedLight.directDiffuse*pow(1.-nv,2.5)*2.6*nap; }`, 0.0042);
    const hair = mk('hair', HAIR, 'roughnessFactor=.62;', `${LIGHT} ${SHEEN} reflectedLight.indirectSpecular*=vPal*1.6+.08;`, 0, `${VMAIN} vPal=texelFetch(uBones,ivec2(49,int(pbRow)),0).rgb; vReg=aM.w; vTan=normalize(normalMatrix*(mat3(pbM)*(aT.xyz/127.))); float hs=dot(aP.xyz,vec3(.0137,.0071,.0191)); vCurl=vec4(aT.w/127.,aS.w/255.,aM.w>1.5?floor(float(gl_VertexID)/48.)*.37:hs*.02,fract(sin(floor(float(gl_VertexID)/48.)*12.9898)*43758.5)); if(aM.w<1.5) vCurl.w=.5;`, 'attribute vec4 aT; varying vec3 vTan; varying vec4 vCurl;\n', 'varying vec3 vTan; varying vec4 vCurl;\n'), eyes = mk('eyes', EYES, 'roughnessFactor=mix(.1,.6,lid);', `${LIGHT} reflectedLight.indirectSpecular*=.4;`, 0, withPal(4) + ' vShut=texelFetch(uBones,ivec2(61,int(pbRow)),0).w; vLid=texelFetch(uBones,ivec2(48,int(pbRow)),0).rgb;', 'varying float vShut; varying vec3 vLid;\n', 'varying float vShut; varying vec3 vLid;\n');
    hair.side = THREE.DoubleSide; const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', 'pbSkin(); vec3 transformed=pbPos(normal.xyz);'); };
    PARTS.forEach((name) => {
      const lods = head.items[name]; if (!lods) throw new Error('Missing sculpt ' + name);
      this.batches.push(lods.map((l, k) => {
        const g = new THREE.InstancedBufferGeometry(), P = new THREE.BufferAttribute(new Int16Array(body, l.p, l.n * 4), 4), Q = new Int8Array(body, l.q, l.n * 4), nor = new THREE.BufferAttribute(Q, 4, true), ao = new Uint8Array(l.n); for (let v = 0; v < l.n; v++) ao[v] = Math.max(0, Q[v * 4 + 3]) * 2;
        g.setAttribute('position', P); g.setAttribute('aP', P); g.setAttribute('normal', nor); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true)); g.setAttribute('aM', new THREE.BufferAttribute(new Int8Array(body, l.m, l.n * 4), 4)); g.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(body, l.s, l.n * 4), 4)); if (l.t !== undefined) g.setAttribute('aT', new THREE.BufferAttribute(new Int8Array(body, l.t, l.n * 4), 4)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i), 1));
        const row = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); g.instanceCount = 0;
        const m = new THREE.Mesh(g, name === 'eyes' ? eyes : /^(hair|brows)/.test(name) ? hair : ['head', 'headf', 'hands', 'grip', 'arms', 'forearms', 'yoke', 'torso', 'chest', 'legs', 'thighs'].includes(name) ? skin : cloth); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = !/^(eyes|chest|brows)/.test(name) && k >= SHADE; m.receiveShadow = true; m.visible = false; m.name = `${name}-${k}`; this.group.add(m); const b: Batch = { mesh: m, row, n: 0, shade: 0 }; m.onBeforeShadow = () => { g.instanceCount = b.n + b.shade; }; m.onAfterShadow = () => { g.instanceCount = b.n; }; return b;
      }));
    });
  }
  private dark: [number, number][] = [];
  begin() { this.dark.length = 0; for (const b of this.batches) for (const l of b) l.n = l.shade = 0; }
  /** Cast a shadow without being drawn. */
  shadow(part: number, row: number) { this.dark.push([part, row]); }
  add(part: number, lod: number, row: number) { const b = this.batches[part][lod]; (b.row.array as Float32Array)[b.n++] = row; }
  end() { for (const [k, b] of this.batches.entries()) { const s = b[SHADE]; if (s.mesh.castShadow) { for (const near of b.slice(0, SHADE)) for (let i = 0; i < near.n; i++) (s.row.array as Float32Array)[s.n + s.shade++] = (near.row.array as Float32Array)[i]; for (const [p, r] of this.dark) if (p === k) (s.row.array as Float32Array)[s.n + s.shade++] = r; } for (const l of b) { const n = l.n + l.shade; l.mesh.visible = n > 0; l.mesh.geometry.instanceCount = l.n; if (n) { l.row.clearUpdateRanges(); l.row.addUpdateRange(0, n); l.row.needsUpdate = true; } } } }
}
