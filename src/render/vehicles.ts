import * as THREE from 'three';
import { clamp01 } from '../core/math';
import { patch } from './shared';
import { VEHICLES, type VehicleSpec } from './vehicleSpecs';
export * from './vehicleSpecs';

interface Lod { n: number; i: number; w: number; idx: number; p: number; q: number }
let file: { head: { scale: number; seats: Record<string, number[]>; items: Record<string, Lod[]> }; body: ArrayBuffer } | null = null;
/** Fetch the sculpted vehicles. Must finish before a renderer is made. */
export async function loadCars(url: string) { const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(0, true); file = { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), body: b.slice(4 + n) }; }
/** Driver's hip point (left, up, forward) and the headroom line for a car. */
export const seatOf = (id: string): [number, number, number, number] | null => (file?.head.seats[id] as [number, number, number, number]) || null;

/** Finishes, in the order tools/cars.mjs numbers them: colour, takes paint, roughness, metalness, light id. */
const FINISH: [string, number, number, number, number][] = [
  ['#ffffff', 1, 0.24, 0.3, 0], ['#141517', 0, 0.78, 0.05, 0], ['#08090a', 0, 0.16, 0.2, 0], ['#c6cbcf', 0, 0.2, 1, 0], ['#1a1b1d', 0, 0.85, 0, 0], ['#3a332c', 0, 0.68, 0, 0], ['#f4f7ff', 0, 0.12, 0.1, 1], ['#a3110d', 0, 0.14, 0.1, 2], ['#d32020', 0, 0.14, 0.1, 3], ['#2048e0', 0, 0.14, 0.1, 4], ['#ffe9a8', 0, 0.4, 0, 5], ['#e0801a', 0, 0.2, 0, 0], ['#ece8da', 0, 0.5, 0, 0],
  ['#131415', 0, 0.92, 0, 0], ['#b4b9be', 0, 0.26, 0.9, 0], ['#34373b', 0, 0.3, 0.85, 0], ['#8b8f93', 0, 0.34, 0.95, 0], ['#c2281d', 0, 0.4, 0.2, 0], ['#eceae4', 0, 0.28, 0.1, 0], ['#1b2742', 0, 0.3, 0.2, 0], ['#c9972c', 0, 0.3, 0.5, 0], ['#d8622a', 0, 0.3, 0.1, 0], ['#9aa0a6', 0, 0.2, 0.9, 0], ['#030304', 0, 0.95, 0, 0], ['#0b1014', 0, 0.05, 0.6, 0], ['#c8372c', 0, 0.3, 0.1, 0], ['#10151f', 0, 0.22, 0.35, 0],
];
export const LIGHT = { head: 1, tail: 2, red: 3, blue: 4, sign: 5 };
const RIMS: Record<string, number> = { marlowe: 0, taxi: 0, cruiser: 5, pip: 4, vanta: 2, brawler: 3, ridgeback: 1, haulmark: 1, parcel: 5, medic: 5, bulwark: 1, wasp: 6 };
const VPARS = `attribute vec4 aP; attribute float aAo; attribute vec3 iPaint; attribute vec4 iState; uniform vec4 uFin[${FINISH.length}]; uniform vec3 uCol[${FINISH.length}]; flat varying vec4 vM; flat varying vec3 vCol; varying vec3 vPaint; varying vec4 vSt; varying float vAo; varying vec3 vRest;
vec3 dent(vec3 p){ float dm=max(0.0,iState.w-.12); if(dm<=0.) return p; vec3 h=fract(sin(vec3(dot(floor(p*3.1),vec3(12.9,78.2,37.7)),dot(floor(p*2.7+1.),vec3(39.3,11.1,83.1)),dot(floor(p*3.7),vec3(73.1,52.2,9.1))))*43758.5)-.5; return p+h*dm*.22*smoothstep(.35,.8,p.y+abs(p.z)*.12); }`;
const LIGHTS = `float lt=vM.w; if(lt>.5){ float bl=step(.5,fract(uTime*2.6)); float st=step(.45,fract(uTime*10.0)); if(lt<1.5) totalEmissiveRadiance+=vec3(1.0,.95,.82)*(vSt.x*3.4+.06); else if(lt<2.5) totalEmissiveRadiance+=vec3(1.0,.05,.02)*(vSt.x*.55+vSt.y*2.6); else if(lt<3.5) totalEmissiveRadiance+=vec3(1.0,.04,.03)*vSt.z*bl*st*5.0; else if(lt<4.5) totalEmissiveRadiance+=vec3(.06,.16,1.0)*vSt.z*(1.0-bl)*st*6.5; else totalEmissiveRadiance+=vec3(1.0,.72,.2)*(.2+vSt.x*1.5); }`;

export interface VehicleView { spec: VehicleSpec; matrix: THREE.Matrix4; wheels: THREE.Matrix4[]; paint: THREE.Color; head: number; brake: number; siren: number; damage: number; burnt: number }
/** `n` vehicles are drawn; `shade` more only cast shadows, standing in for the close-up sculpt. */
interface Pool { mesh: THREE.InstancedMesh; paint: THREE.InstancedBufferAttribute; state: THREE.InstancedBufferAttribute; glass?: THREE.InstancedMesh; n: number; shade: number }
const tmp = new THREE.Vector3();
export class VehicleRenderer {
  readonly group = new THREE.Group(); private pools = new Map<string, Pool[]>(); private wheels: Pool[][] = []; private eye = new THREE.Vector3(); private zoom = 1;
  constructor(private max = 40) {
    if (!file) throw new Error('Vehicle meshes are not loaded'); const u = { uFin: { value: FINISH.map((f) => new THREE.Vector4(f[1], f[2], f[3], f[4])) }, uCol: { value: FINISH.map((f) => new THREE.Color(f[0])) } }, unit = (1 / file.head.scale).toFixed(8);
    const base = (key: string, m: THREE.MeshStandardMaterial, coat: boolean, flakes = false) => { const mat = patch(m, { key, uniforms: u, vertexPars: VPARS, vertexMain: `vec3 rp=aP.xyz*${unit}; transformed=dent(rp); vRest=rp; vAo=aAo; int fi=int(aP.w); vM=uFin[fi]; vCol=uCol[fi]; vPaint=iPaint; vSt=iState;`, fragPars: 'flat varying vec4 vM; flat varying vec3 vCol; varying vec3 vPaint; varying vec4 vSt; varying float vAo; varying vec3 vRest;', fragColor: 'diffuseColor.rgb=vCol*mix(vec3(1.0),vPaint,vM.x); float dirt=max(0.0,vSt.w-.1); diffuseColor.rgb*=1.0-dirt*.55; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.08,.07),vM.x*.35*smoothstep(.42,.16,vRest.y)); if(vM.y>.915&&vM.y<.925){ float tr=length(vRest.yz),ta=atan(vRest.z,vRest.y); diffuseColor.rgb*=1.-.65*step(.95,tr)*smoothstep(.28,.36,abs(fract(ta*7.+abs(vRest.x)*1.6)-.5)); diffuseColor.rgb+=.05*smoothstep(.012,.004,abs(tr-.8)); }', fragRough: `roughnessFactor=min(1.0,vM.y${coat ? '+vM.x*.12' : ''}+dirt*.6);${flakes ? ' vec3 fq=vRest*520.; float fw=max(length(dFdx(fq)),length(dFdy(fq))), fn=fract(sin(dot(floor(fq),vec3(12.9898,78.233,37.719)))*43758.5453); float flake=vM.x*(1.-dirt)*smoothstep(.9,.25,fw)*step(.9,fn);' : ''}`, fragEmissive: LIGHTS, fragLight: `reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo; reflectedLight.directDiffuse*=mix(1.,vAo,.4);${coat ? ' clearcoatSpecularIndirect*=vAo; clearcoatSpecularDirect*=mix(1.,vAo,.5);' : ''}` }); const mf = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { mf.call(mat, s, r); s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=vM.z*(1.0-dirt*.7);' + (flakes ? ' diffuseColor.rgb*=1.+flake*.45;' : '') + (coat ? ' { float face=clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.); diffuseColor.rgb*=mix(1.,mix(.58,1.08,face),vM.x); }' : '')).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${coat ? '\nmaterial.clearcoat*=vM.x*(1.0-clamp(dirt*1.4,0.,1.));' : ''}`); }; return mat; };
    const lacquer = () => new THREE.MeshPhysicalMaterial({ envMapIntensity: 1.15, clearcoat: 1, clearcoatRoughness: 0.04 }), near = base('car-near', lacquer(), true, true), mid = base('car-mid', lacquer(), true), far = base('car', new THREE.MeshStandardMaterial({ envMapIntensity: 1.15 }), false);
    const glass = patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.04, metalness: 0, envMapIntensity: 1.7 }), { key: 'car-glass', vertexPars: 'attribute vec4 aP; flat varying float vLens; varying vec3 vRest;', vertexMain: `transformed=aP.xyz*${unit}; vRest=transformed; vLens=aP.w;`, fragPars: 'flat varying float vLens; varying vec3 vRest;', fragColor: 'diffuseColor.rgb=vLens>.5?vec3(.75,.8,.84):vec3(.012,.018,.022); diffuseColor.a=vLens>.5?.14:.5;', fragLight: '{ float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.); diffuseColor.a=mix(diffuseColor.a,1.,.9*pow(1.-nv,3.)+.1); }' });
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position*${unit};`); };
    const geo = (l: Lod) => { const b = file!.body, g = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(new Int16Array(b, l.p, l.n * 4), 4), Q = new Int8Array(b, l.q, l.n * 4), ao = new Uint8Array(l.n); for (let v = 0; v < l.n; v++) ao[v] = Math.max(0, Q[v * 4 + 3]) * 2; g.setAttribute('position', P); g.setAttribute('aP', P); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(b, l.idx, l.i) : new Uint32Array(b, l.idx, l.i), 1)); return g; };
    const pool = (name: string, cap: number): Pool[] => file!.head.items[name].map((l, k) => { const g = geo(l), paint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3), state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('iPaint', paint); g.setAttribute('iState', state); const mesh = new THREE.InstancedMesh(g, [near, mid, far][k] ?? far, cap); mesh.customDepthMaterial = depth; mesh.frustumCulled = false; mesh.castShadow = k > 0; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false; mesh.name = `${name}-${k}`; this.group.add(mesh); const p: Pool = { mesh, paint, state, n: 0, shade: 0 }; mesh.onBeforeShadow = () => { mesh.count = p.n + p.shade; }; mesh.onAfterShadow = () => { mesh.count = p.n; }; const gl = file!.head.items[name + '-glass']; if (!k && gl) { p.glass = new THREE.InstancedMesh(geo(gl[0]), glass, cap); p.glass.instanceMatrix = mesh.instanceMatrix; p.glass.frustumCulled = false; p.glass.renderOrder = 2; p.glass.visible = false; this.group.add(p.glass); } return p; });
    for (const s of VEHICLES) this.pools.set(s.id, pool(s.id, max)); for (let i = 0; i < 7; i++) this.wheels.push(pool('wheel' + i, max * 4));
  }
  private each(f: (p: Pool[]) => void) { for (const p of this.pools.values()) f(p); for (const w of this.wheels) f(w); }
  /** Detail follows size on screen, so zooming in sharpens a car too. */
  begin(cam?: THREE.PerspectiveCamera) { this.each((p) => { for (const l of p) l.n = l.shade = 0; }); if (cam) { this.eye.copy(cam.position); this.zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.55; } }
  /** True when a car is drawn with see-through glass, so whoever is inside should be drawn too. */
  close(v: VehicleView) { return tmp.setFromMatrixPosition(v.matrix).distanceTo(this.eye) * this.zoom < 14; }
  add(v: VehicleView) {
    const far = tmp.setFromMatrixPosition(v.matrix).distanceTo(this.eye) * this.zoom, lod = far < 14 ? 0 : far < 46 ? 1 : 2, P = this.pools.get(v.spec.id)!, b = 1 - clamp01(v.burnt) * 0.92, R = this.wheels[RIMS[v.spec.id] ?? 0];
    for (const l of lod ? [lod] : [0, 1]) { const p = P[l], i = p.n + p.shade; if (i >= this.max) return; }
    const put = (p: Pool, i: number, m: THREE.Matrix4) => { p.mesh.setMatrixAt(i, m); p.paint.setXYZ(i, v.paint.r * b, v.paint.g * b, v.paint.b * b); p.state.setXYZW(i, v.head, v.brake, v.siren, Math.max(v.damage, v.burnt)); };
    put(P[lod], P[lod].n++, v.matrix); if (!lod) this.late.push([P[1], v.matrix]); for (const m of v.wheels) { const p = R[lod]; if (p.n < this.max * 4) p.mesh.setMatrixAt(p.n++, m); if (!lod) this.late.push([R[1], m]); }
  }
  private late: [Pool, THREE.Matrix4][] = [];
  end() {
    for (const [p, m] of this.late) { const i = p.n + p.shade; if (i < p.mesh.instanceMatrix.count) { p.mesh.setMatrixAt(i, m); p.shade++; } } this.late.length = 0;
    this.each((P) => { for (const p of P) { const n = p.n + p.shade; p.mesh.count = p.n; p.mesh.visible = n > 0; if (p.glass) { p.glass.count = p.n; p.glass.visible = p.n > 0; } if (n) p.mesh.instanceMatrix.needsUpdate = p.paint.needsUpdate = p.state.needsUpdate = true; } });
  }
}
