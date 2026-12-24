import * as THREE from 'three';
import { U } from './shared';

/** Camera-facing light halos plus their stretched reflections on wet ground. */
export class Glow {
  readonly group = new THREE.Group();
  private sets: { geo: THREE.InstancedBufferGeometry; pos: THREE.InstancedBufferAttribute; col: THREE.InstancedBufferAttribute; n: number; max: number }[] = [];
  constructor(statics: { x: number; y: number; z: number; color: string; size: number }[], dynMax = 420) {
    const st = this.make(statics.length, true), c = new THREE.Color(); for (const s of statics) { c.set(s.color); this.push(st, s.x, s.y, s.z, s.size, c.r, c.g, c.b, 0); } this.flush(st); this.make(dynMax, false);
  }
  private make(max: number, stat: boolean) {
    const base = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.attributes.position);
    const pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); if (!stat) { pos.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); } geo.setAttribute('ip', pos); geo.setAttribute('ic', col); geo.instanceCount = 0;
    const fs = 'varying vec2 q; varying vec4 c; void main(){ float d=length(q); float a=pow(max(0.0,1.0-d),2.6)+.7*pow(max(0.0,1.0-d*3.2),2.0); gl_FragColor=vec4(c.rgb*a*c.a,1.0); }', blend = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const, u = { night: U.night, wet: U.wet };
    // ic.w = 1 marks lights that also show in daylight (sirens, brake lamps, muzzle flashes).
    const halo = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...blend, uniforms: u, fragmentShader: fs, vertexShader: 'attribute vec4 ip,ic; uniform float night; varying vec2 q; varying vec4 c; void main(){ q=position.xy; vec4 p=viewMatrix*vec4(ip.xyz,1.0); float d=-p.z; c=vec4(ic.rgb,mix(night,1.0,ic.w)*smoothstep(330.0,120.0,d)*.85); p.xy+=position.xy*ip.w*(1.0+d*.006); p.z+=.35; gl_Position=c.a<.01?vec4(2.0):projectionMatrix*p; }' }));
    const refl = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...blend, uniforms: u, fragmentShader: fs, vertexShader: 'attribute vec4 ip,ic; uniform float night,wet; varying vec2 q; varying vec4 c; void main(){ q=position.xy; float gy=.12; float h=ip.y-gy, ch=cameraPosition.y-gy; float k=ch/(ch+h); vec3 hit=mix(cameraPosition,vec3(ip.x,gy-h,ip.z),k); hit.y=gy; vec3 f=normalize(vec3(hit.x-cameraPosition.x,0.0,hit.z-cameraPosition.z)); vec3 r=vec3(-f.z,0.0,f.x); float d=distance(hit,cameraPosition); c=vec4(ic.rgb,wet*mix(night,1.0,ic.w)*.5*smoothstep(160.0,40.0,d)*step(ip.y,30.0)); vec3 p=hit+r*position.x*ip.w*.55+f*position.y*(ip.w*1.4+d*.13); gl_Position=c.a<.01?vec4(2.0):projectionMatrix*viewMatrix*vec4(p,1.0); }' }));
    halo.frustumCulled = refl.frustumCulled = false; halo.renderOrder = 6; refl.renderOrder = 5; this.group.add(halo, refl); const s = { geo, pos, col, n: 0, max }; this.sets.push(s); return s;
  }
  private push(s: Glow['sets'][0], x: number, y: number, z: number, size: number, r: number, g: number, b: number, day: number) { if (s.n >= s.max) return; const i = s.n++; s.pos.setXYZW(i, x, y, z, size); s.col.setXYZW(i, r, g, b, day); }
  private flush(s: Glow['sets'][0]) { s.geo.instanceCount = s.n; s.pos.needsUpdate = s.col.needsUpdate = true; }
  begin() { this.sets[1].n = 0; }
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number, day = 0) { this.push(this.sets[1], x, y, z, size, r, g, b, day); }
  end() { this.flush(this.sets[1]); }
}
