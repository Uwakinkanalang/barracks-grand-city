import * as THREE from 'three';
import { GI } from '../world/bounce';
import { STAGE } from '../world/plaza';
import type { Hold, Mould } from '../world/mould';

/** Uniforms every world material reads, so time of day and rain touch the whole city at once. */
export const U = {
  night: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, day: { value: 1 },
  lightmap: { value: null as THREE.Texture | null },
  facade: { value: null as THREE.Texture | null }, relief: { value: null as THREE.Texture | null },
  /** Emissive maps: the lights in and on each kind of wall. */
  lights: { value: null as THREE.Texture | null },
  /** Bounced light: what can be seen from every spot in the city (world/bounce.ts), the light falling on it, and how strongly it counts. */
  bounce: { value: null as THREE.Texture | null }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color(0, 0, 0) }, gi: { value: 1 },
  /** The same indoors: light arriving from the ceiling and walls, and from the floor. */
  roomUp: { value: new THREE.Color(0, 0, 0) }, roomDown: { value: new THREE.Color(0, 0, 0) },
  /** Soft shade around the feet of buildings and trees, baked from above. */
  shade: { value: null as THREE.Texture | null },
};
/** The ground covered by the maps of street light and of shade: the whole land and the bay in front of it. */
export const LM = { x: 0, z: -230, w: 2400, h: 1860 };
/**
 * Global illumination. The city's walls and ground hand on the sunlight that falls on them: a sunlit brick wall warms the pavement in front of it,
 * grass tints the wall beside it, and a narrow street gets less sky than a square. What each spot can see is baked once; the sun moves freely.
 */
const BOUNCE = /* glsl */`
uniform sampler2DArray uBounce; uniform vec3 uSunDir,uSunC,uRoomUp,uRoomDown; uniform float uGi;
float facing(float n){ return clamp(.42+.58*n,0.,1.); }
vec3 bounced(vec3 p,vec3 N,out float open){
  open=1.; if(p.x>1500.) return mix(uRoomDown,uRoomUp,N.y*.5+.5);
  vec2 uv=(p.xz+N.xz*2.4)/${GI.size.toFixed(1)}+.5; if(uv.x<.004||uv.y<.004||uv.x>.996||uv.y>.996) return vec3(0.);
  vec4 g=texture(uBounce,vec3(uv,4.)),px=texture(uBounce,vec3(uv,0.)),nx=texture(uBounce,vec3(uv,1.)),pz=texture(uBounce,vec3(uv,2.)),nz=texture(uBounce,vec3(uv,3.));
  float tall=max(g.a*96.,4.),low=clamp(1.-p.y/tall,0.,1.); vec2 h=uSunDir.xz*uSunDir.xz; float wall=((uSunDir.x>0.?px.a:nx.a)*h.x+(uSunDir.z>0.?pz.a:nz.a)*h.y)/max(h.x+h.y,1e-4)*low;
  float street=smoothstep(wall-.16,wall+.16,uSunDir.y); vec4 w=vec4(facing(N.x),facing(-N.x),facing(N.z),facing(-N.z));
  vec3 E=px.rgb*px.rgb*max(-uSunDir.x,0.)*w.x+nx.rgb*nx.rgb*max(uSunDir.x,0.)*w.y+pz.rgb*pz.rgb*max(-uSunDir.z,0.)*w.z+nz.rgb*nz.rgb*max(uSunDir.z,0.)*w.w;
  E*=low*mix(.5,1.,street); E+=g.rgb*g.rgb*max(uSunDir.y,0.)*street*(.12+.88*clamp(.5-.5*N.y,0.,1.))/(1.+max(p.y,0.)*.035);
  open=1.-low*.8*dot(vec4(px.a,nx.a,pz.a,nz.a),w)/dot(w,vec4(1.)); return E*uSunC*1.9; /* light that bounces more than once is folded into the first */
}`;

interface PatchOpts { /** The compact geometry of render/tight.ts. */ tight?: boolean; /** For materials that take no light. */ unlit?: boolean; vertexNormal?: string; ground?: boolean; facade?: boolean; key: string; vertexPars?: string; vertexMain?: string; fragPars?: string; fragColor?: string; fragRough?: string; fragMetal?: string; fragEmissive?: string; fragLight?: string; fragNormal?: string; uniforms?: Record<string, THREE.IUniform> }

const FACADE_PARS = /* glsl */`
uniform sampler2DArray uFacade,uRelief,uLights;
varying vec2 vFuv; flat varying float vLayer; flat varying float vSeed; varying vec3 vWN;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec4 facTex; float glassMask,facReveal; vec3 facT,facRel;
float vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); } vec2 facCell; float facHash;
vec3 roomColor(vec2 cell, vec2 f, vec3 d, float hsh){
  vec3 p=vec3(f,0.0); d.z=max(d.z,0.05); d.xy+=vec2(1e-4);
  vec3 inv=1.0/d; vec3 t=max(-p*inv,(vec3(1.0,1.0,1.25)-p)*inv); float tm=min(min(t.x,t.y),t.z);
  vec3 q=p+d*tm; vec3 wall=mix(vec3(.75,.62,.48),vec3(.5,.58,.66),step(.5,fract(hsh*7.3)));
  vec3 c=wall*(.55+.45*q.y);
  if(t.y<=t.x&&t.y<=t.z) c=d.y>0.0?vec3(.95,.9,.8):vec3(.26,.2,.16);
  else if(t.z<=t.x){ float fx=fract(hsh*13.7); c=mix(c,vec3(.2,.16,.14),step(abs(q.x-fx),.2)*step(q.y,.5)); c*=.85; }
  return c*(1.0-.35*q.z);
}`;

/** Adds baked street light, wetness and optional facade rendering to a standard material. */
export function patch<T extends THREE.Material>(mat: T, o: PatchOpts): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNight: U.night, uWet: U.wet, uTime: U.time, uDay: U.day, uLightmap: U.lightmap, uBounce: U.bounce, uSunDir: U.sunDir, uSunC: U.sunC, uGi: U.gi, uRoomUp: U.roomUp, uRoomDown: U.roomDown }, o.facade ? { uFacade: U.facade, uRelief: U.relief, uLights: U.lights } : {}, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
${o.facade ? (o.tight ? 'attribute vec2 aFuv; attribute vec4 aLs;' : 'attribute vec2 aFuv; attribute float aLayer; attribute float aSeed;') + ' varying vec2 vFuv; flat varying float vLayer; flat varying float vSeed; varying vec3 vWN;' : ''}
${o.vertexPars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vertexNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vertexMain || ''}\n${o.facade ? (o.tight ? 'vFuv=aFuv; vLayer=aLs.x; vSeed=aLs.y/255.; vWN=normalize(normal);' : 'vFuv=aFuv; vLayer=aLayer; vSeed=aSeed; vWN=normal;') : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 wpp=vec4(transformed,1.0);
#ifdef USE_INSTANCING
wpp=instanceMatrix*wpp;
#endif
vWPos=(modelMatrix*wpp).xyz;`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight,uWet,uTime,uDay; uniform sampler2D uLightmap; varying vec3 vWPos;
vec3 streetLight(vec3 p){ vec3 l=texture2D(uLightmap,(p.xz-vec2(${LM.x.toFixed(1)},${LM.z.toFixed(1)}))/vec2(${LM.w.toFixed(1)},${LM.h.toFixed(1)})+.5).rgb; return l*l*(.12+.88*smoothstep(15.0,2.0,p.y)); }
/* The lights over the stage of the event plaza: they hang at the front under its roof and shine on whatever is below, by day too. */
vec3 stageLight(vec3 p,vec3 n){ vec2 d=abs(p.xz-vec2(${STAGE.x.toFixed(1)},${STAGE.z.toFixed(1)}))-vec2(${(STAGE.w / 2).toFixed(1)},${(STAGE.d / 2).toFixed(1)}); return vec3(1.,.85,.66)*(smoothstep(.9,-.9,max(d.x,d.y))*step(p.y,${STAGE.roof.toFixed(1)})*step(${(STAGE.h - 0.05).toFixed(2)},p.y)*(.4+.6*max(dot(n,vec3(0.,.78,-.63)),0.))); }
${o.unlit ? '' : BOUNCE}
${o.facade ? FACADE_PARS : ''}
${o.fragPars || ''}`);
    if (o.facade) {
      f = f.replace('#include <map_fragment>', `
bool plain=abs(vLayer-10.)<.5; facT=abs(vWN.y)<.9?normalize(cross(vec3(0,1,0),vWN)):vec3(1,0,0); vec2 facUv=plain?(abs(vWN.y)<.9?vec2(dot(vWPos,facT),vWPos.y):vWPos.xz)*.147+vSeed:vFuv*.5; // trim has no windows to line up with, so its plaster runs on from piece to piece
vec2 fdx=dFdx(facUv),fdy=dFdy(facUv); facTex=textureGrad(uFacade,vec3(facUv,vLayer),fdx,fdy); glassMask=plain?0.:facTex.a; facReveal=1.; float facD=length(vWPos-cameraPosition);
if(glassMask>.5&&facD<40.&&abs(vWN.y)<.5){ // windows sit back in the wall; coarse texture levels keep the search cheap
 vec3 V=normalize(vWPos-cameraPosition); vec2 mv=vec2(dot(V,facT),V.y)/max(.18,-dot(V,vWN))*.062*smoothstep(40.,26.,facD); float lod=clamp(log2(facD*.3),0.,5.); bool hit=false; vec2 uvp=vFuv+mv;
 for(int i=1;i<=3;i++){ vec2 q=vFuv+mv*float(i)*.3333; if(textureLod(uFacade,vec3(q*.5,vLayer),lod).a<.5){ hit=true; uvp=q; facReveal=.4+.17*float(i); break; } }
 facTex=textureGrad(uFacade,vec3(uvp*.5,vLayer),fdx,fdy); glassMask=hit?0.:facTex.a; }
facCell=floor(vFuv); facHash=h21(facCell+vSeed*91.7);
float along=dot(vWPos,facT),grime=(.74+.26*smoothstep(0.,3.2,vWPos.y))*(.86+.2*vn2(vec2(along,vWPos.y)*.23)+.1*vn2(vec2(along*2.3,vWPos.y*.3)))*facReveal;
vec3 wallC=facTex.rgb*vColor.rgb*grime;
vec3 glassC=facTex.rgb*mix(vec3(1.0),vColor.rgb,.5);
diffuseColor.rgb=mix(wallC,glassC,glassMask);`)
        .replace('#include <color_fragment>', '')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
facRel=vec3(.5,.5,.9); if(facD<46.&&glassMask<.9&&facReveal>.99) facRel=mix(facRel,textureGrad(uRelief,vec3(facUv,vLayer),fdx,fdy).xyz,smoothstep(46.,24.,facD)); // slope of the wall, and how matt it is
roughnessFactor=mix(mix(facRel.z,facRel.z*.6,uWet),.07+.1*facHash,glassMask);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=glassMask*(vLayer<1.5?.82:.45);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(facD<46.&&glassMask<.9&&abs(vWN.y)<.9&&facReveal>.99){ vec2 rn=(facRel.xy*2.-1.)*(1.-glassMask)*.9; normal=normalize((viewMatrix*vec4(normalize(vWN*sqrt(max(1.-dot(rn,rn),.06))+facT*rn.x+vec3(0,1,0)*rn.y),0.)).xyz); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
vec4 lampMap=plain?vec4(0.):textureGrad(uLights,vec3(vFuv*.5,vLayer),fdx,fdy);
if(lampMap.a>.02) totalEmissiveRadiance+=lampMap.rgb*lampMap.a*uNight*1.5*step(.3,h21(vec2(vSeed*37.,3.7)))*(1.-glassMask*.6);
if(glassMask>.05){
  float shop=step(8.5,vLayer)*step(vLayer,9.5);
  float lit=max(step(facHash,.42*smoothstep(.05,.7,uNight+facHash*.4)),shop*step(.12,fract(facHash*5.1)));
  float dist=length(vWPos-cameraPosition); vec3 tint=mix(vec3(1.0,.72,.42),vec3(.72,.86,1.0),step(.72,fract(facHash*17.0)));
  vec3 room=vec3(.3);
  if(dist<80.0){ vec3 V=normalize(vWPos-cameraPosition); vec3 T=normalize(cross(vec3(0,1,0),vWN)); room=mix(roomColor(facCell,fract(vFuv),vec3(dot(V,T),V.y,-dot(V,vWN)),facHash),room,smoothstep(50.0,80.0,dist)); }
  float curtain=smoothstep(.5,.52,abs(fract(vFuv.x)-.5)+.5*fract(facHash*3.7));
  room=mix(room,tint*.5,curtain*.7*(1.0-shop));
  vec3 lamps=lampMap.rgb*(1.-lampMap.a)*(1.-curtain*.55*(1.-shop));
  totalEmissiveRadiance+=glassMask*(room*tint*(lit*mix(.1,.62,uNight)*(1.0-shop*.35)+.05*uDay)+lamps*lit*mix(.12,1.2,uNight)*(1.-shop*.42));
}`);
    }
    if (o.fragColor) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${o.fragColor}`);
    if (o.fragRough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.fragRough}`);
    if (o.fragMetal) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.fragMetal}`);
    if (o.fragLight) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${o.fragLight}`);
    if (o.fragNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fragNormal}`);
    if (o.fragEmissive) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.fragEmissive}`);
    s.fragmentShader = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${o.unlit ? '' : `vec3 giN=transformDirectionByInverseViewMatrix(normal,viewMatrix),lampL=streetLight(vWPos)*uNight*2.6+stageLight(vWPos,giN)*(1.5-.8*uNight); reflectedLight.indirectDiffuse+=material.diffuseContribution*lampL; { vec3 R=reflect(normalize(vWPos-cameraPosition),giN); reflectedLight.indirectSpecular+=material.specularColor*lampL*(.25+.75*smoothstep(-.1,.9,R.y))*(1.-material.roughness*.6); }
if(uGi>0.){ float open; vec3 E=bounced(vWPos,giN,open); reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*mix(1.,open,uGi*uDay*.92)+material.diffuseContribution*E*uGi*RECIPROCAL_PI; reflectedLight.indirectSpecular*=mix(1.,open,uGi*uDay*.5); }`}`);
  };
  mat.customProgramCacheKey = () => 'gc-' + o.key;
  return mat;
}

/** Collects quads and triangles into one buffer geometry. */
export class MeshBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; fuv: number[] = []; layer: number[] = []; seed: number[] = []; idx: number[] = [];
  private c = new THREE.Color();
  /** Remembers what is solid of all that is drawn here. */ mould?: Mould;
  constructor(private facade = false) {}
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[], color: THREE.ColorRepresentation = '#fff', layer = 0, seed = 0) {
    const i = this.pos.length / 3, M = this.mould; this.c.set(color); if (M?.all && Math.max(a[1], b[1], c[1], d[1]) > M.over) M.skin(a, b, c, d, M.all);
    for (const p of [a, b, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(this.c.r, this.c.g, this.c.b); if (this.facade) { this.layer.push(layer); this.seed.push(seed); } }
    (this.facade ? this.fuv : this.uv).push(...uv);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Horizontal rectangle with world-space texture coordinates. */
  flat(x: number, z: number, w: number, d: number, y: number, color: THREE.ColorRepresentation = '#fff', rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot), P = (u: number, v: number) => [x + u * c + v * s, y, z - u * s + v * c];
    const q = [P(-w / 2, d / 2), P(w / 2, d / 2), P(w / 2, -d / 2), P(-w / 2, -d / 2)];
    this.quad(q[0], q[1], q[2], q[3], [0, 1, 0], q.flatMap((p) => [p[0], p[2]]), color);
  }
  /** Box standing on y. `tex(w, h)` returns the texture extent for each side. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: THREE.ColorRepresentation = '#fff', o: { rot?: number; layer?: number; top?: number; seed?: number; tex?: (w: number, h: number) => [number, number]; noTop?: boolean; bottom?: boolean; topColor?: THREE.ColorRepresentation; hold?: Hold } = {}) {
    const M = this.mould, all = M?.all, hold = o.hold ?? (all && y + h > M!.over ? all : undefined); if (M) { if (hold) M.block(x, y, z, w, h, d, hold, o.rot); M.all = undefined; }
    const rot = o.rot || 0, c = Math.cos(rot), s = Math.sin(rot), T = o.tex || ((a, b) => [a, b]);
    const P = (u: number, yy: number, v: number) => [x + u * c + v * s, yy, z - u * s + v * c];
    for (const [nx, nz, ww, dd] of [[0, 1, w, d], [0, -1, w, d], [1, 0, d, w], [-1, 0, d, w]]) {
      const tx = nz, tz = -nx, hw = ww / 2, hd = dd / 2, [tu, tv] = T(ww, h);
      const q = (k: number, yy: number) => P(nx * hd + tx * hw * k, yy, nz * hd + tz * hw * k);
      this.quad(q(-1, y), q(1, y), q(1, y + h), q(-1, y + h), [nx * c + nz * s, 0, -nx * s + nz * c], [0, 0, tu, 0, tu, tv, 0, tv], color, o.layer, o.seed);
    }
    const cap = (yy: number, n: number) => { const a = P(-w / 2, yy, n * d / 2), b = P(w / 2, yy, n * d / 2), e = P(w / 2, yy, -n * d / 2), f = P(-w / 2, yy, -n * d / 2); this.quad(a, b, e, f, [0, n, 0], [0, 0, w / 4, 0, w / 4, d / 4, 0, d / 4], o.topColor ?? color, o.top ?? o.layer, 0); };
    if (!o.noTop) cap(y + h, 1);
    if (o.bottom) cap(y, -1); if (M) M.all = all;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3));
    if (this.facade) { g.setAttribute('aFuv', f(this.fuv, 2)); g.setAttribute('aLayer', f(this.layer, 1)); g.setAttribute('aSeed', f(this.seed, 1)); } else g.setAttribute('uv', f(this.uv, 2));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
  get empty() { return !this.idx.length; }
}
