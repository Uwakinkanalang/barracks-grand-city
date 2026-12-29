import * as THREE from 'three';
import { weatherNow, type Weather } from '../core/forecast';
import { clamp01, damp, lerp, smooth } from '../core/math';
import { U } from '../render/shared';
import { WATER_Y } from './citymap';
import { Relight } from './relight';

export type { Weather };
const LOOK: Record<Weather, { cloud: number; rain: number; fog: number; dim: number }> = {
  clear: { cloud: 0.28, rain: 0, fog: 0.0011, dim: 1 }, cloudy: { cloud: 0.72, rain: 0, fog: 0.0018, dim: 0.72 }, rain: { cloud: 0.92, rain: 0.65, fog: 0.0034, dim: 0.46 },
  storm: { cloud: 1, rain: 1, fog: 0.0046, dim: 0.32 }, fog: { cloud: 0.6, rain: 0, fog: 0.011, dim: 0.62 },
};
type Key = [number, string, string, string, number, number]; // hour, zenith, horizon, sun, sun power, ambient
const KEYS: Key[] = [
  [0, '#060a18', '#131a30', '#8fa8ff', 0.32, 0.26], [4.8, '#0a1024', '#1f2440', '#8fa8ff', 0.28, 0.26], [5.9, '#24355f', '#c9785a', '#ff9a5c', 0.5, 0.4], [7, '#3f6cad', '#f3bd8c', '#ffc48a', 2.2, 0.7],
  [9.5, '#2f73c4', '#b5d5ea', '#fff0d8', 3.6, 0.95], [13, '#256bc2', '#aed3ee', '#fff6e8', 4, 1], [16.5, '#2f6cb4', '#c9d6d6', '#ffe6bd', 3.5, 0.95], [18.4, '#31508f', '#ffa865', '#ff9f55', 2.4, 0.75], [19.5, '#262a5a', '#e0637a', '#ff7a5a', 0.7, 0.45], [20.6, '#0d1330', '#3a2f55', '#8fa8ff', 0.28, 0.28], [24, '#060a18', '#131a30', '#8fa8ff', 0.32, 0.26],
];

export class Sky {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  /** Soft moonlight so unlit yards and alleys stay readable at night. */
  readonly moon = new THREE.HemisphereLight('#8ea6dc', '#4a4238', 0);
  /** Light bounced off pavement and walls by day, so shade stays readable instead of turning navy. */
  readonly bounce = new THREE.HemisphereLight('#e4e9ee', '#b3a48f', 0);
  readonly fog = new THREE.FogExp2('#aed3ee', 0.0012);
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  weather: Weather = 'clear';
  cloud = 0.3; rain = 0; dim = 1; flash = 0; private nextFlash = 5; private nextWeather = 0;
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private rainMesh: THREE.LineSegments<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private water: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private pmrem: THREE.PMREMGenerator; private envScene = new THREE.Scene(); private envRT: THREE.WebGLRenderTarget | null = null; private relight = new Relight();
  private z = new THREE.Color(); private h = new THREE.Color(); private s = new THREE.Color();
  onThunder: () => void = () => {};
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, noise: THREE.Texture) {
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { zen: { value: this.z }, hor: { value: this.h }, sunC: { value: this.s }, sunD: { value: this.sunDir }, cloud: { value: 0.3 }, t: U.time, night: U.night, noise: { value: noise }, dim: { value: 1 }, flash: { value: 0 }, disc: { value: 1 } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position=p.xyww; }',
      fragmentShader: `uniform vec3 zen,hor,sunC,sunD; uniform float cloud,t,night,dim,flash,disc; uniform sampler2D noise; varying vec3 d;
void main(){ vec3 v=normalize(d); float y=max(v.y,0.0); vec3 c=mix(hor,zen,pow(y,.48)); float sd=max(dot(v,sunD),0.0);
c+=sunC*(pow(sd,7.0)*.22+pow(sd,60.0)*.32)*(1.0-night*.8)*(1.0-cloud*.6);
c+=sunC*smoothstep(.99955,.9998,sd)*mix(14.0,3.0,night)*disc*(1.0-smoothstep(.6,.95,cloud));
if(night>.3&&v.y>.02){ vec2 g=v.xz/(v.y+.35)*90.0; vec2 i=floor(g); float r=fract(sin(dot(i,vec2(12.98,78.23)))*43758.5); vec2 o=fract(g)-.5; c+=vec3(.9,.95,1.0)*step(.985,r)*smoothstep(.22,.0,length(o))*(night-.3)*1.2*(1.0-cloud); }
if(v.y>.015){ vec2 u=v.xz/(v.y+.09); float n=texture2D(noise,u*.045+t*.0009).r*.62+texture2D(noise,u*.16+t*.0021).r*.38; float th=mix(.72,.22,cloud); float a=smoothstep(th,th+.2,n)*smoothstep(.015,.2,v.y); float l=texture2D(noise,u*.045+t*.0009+sunD.xz*.03).r; vec3 lit=mix(hor*.95+sunC*.28*(1.0-night),zen*.55+hor*.25,clamp((l-th)*1.9+cloud*.45,0.0,1.0)); c=mix(c,lit*mix(1.0,.72,cloud),a*.92); }
c*=mix(.35,1.0,dim); c+=vec3(.6,.7,1.0)*flash; gl_FragColor=vec4(c,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), mat); this.dome.frustumCulled = false; this.dome.renderOrder = 3; // last of the solid things, so only the sky that shows is worked out
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06; this.setShadow(2048, 85);
    scene.fog = this.fog;
    // Reflections: a tiny copy of the sky with a ring of dark blocks standing in for the skyline.
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envScene.add(new THREE.Mesh(this.dome.geometry, mat));
    const ring = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#59616b' }), 28), M = new THREE.Matrix4(); this.envRing = ring.material as THREE.MeshBasicMaterial;
    for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283, hh = 6 + ((i * 7) % 11) * 1.6; ring.setMatrixAt(i, M.makeRotationY(-a).setPosition(Math.cos(a) * 34, hh / 2 - 4, Math.sin(a) * 34).scale(new THREE.Vector3(4, hh, 6))); } this.envScene.add(ring);
    this.envFloor = new THREE.Mesh(new THREE.CircleGeometry(70, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#555' })); this.envFloor.position.y = -4; this.envScene.add(this.envFloor);
    // Rain: instanced streaks wrapped around the camera entirely on the GPU.
    const rg = new THREE.InstancedBufferGeometry(), N = 2600, seeds = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) seeds[i] = Math.random();
    rg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3)); rg.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3)); rg.instanceCount = 0;
    this.rainMesh = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: U.time, c: { value: new THREE.Vector3() }, col: { value: new THREE.Color('#b9cbe0') }, a: { value: 0 } },
      vertexShader: 'attribute vec3 seed; uniform float t; uniform vec3 c; varying float f; void main(){ vec3 b=vec3(44.0,24.0,44.0); vec3 p=seed*b; p.y-=t*(20.0+seed.x*8.0); p.x+=t*2.2; p=mod(p-c,b)-b*.5; f=position.y; p+=c+vec3(-.06,.62,0.0)*position.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform vec3 col; uniform float a; varying float f; void main(){ gl_FragColor=vec4(col,a*(1.0-f)); }' })); this.rainMesh.frustumCulled = false;
    const wm = new THREE.MeshStandardMaterial({ color: '#0d4a5c', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.9 });
    wm.onBeforeCompile = (s) => { s.uniforms.uT = U.time; s.uniforms.uN = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT; uniform sampler2D uN; float wh(vec2 p){ return texture2D(uN,p*.021+uT*vec2(.004,.007)).r*1.5+texture2D(uN,p*.071-uT*vec2(.011,.006)).r*.5; }')
        .replace('#include <normal_fragment_maps>', 'float e=.35; float k=1.35/(1.0+length(vViewPosition)*.012); vec3 wn=normalize(vec3((wh(vW.xz-vec2(e,0.))-wh(vW.xz+vec2(e,0.)))*k*2.2,1.0,(wh(vW.xz-vec2(0.,e))-wh(vW.xz+vec2(0.,e)))*k*2.2)); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);')
        .replace('#include <color_fragment>', `#include <color_fragment>
float inland=1.-smoothstep(330.,350.,vW.z); float shore=(1.-inland)*smoothstep(393.0,372.0,vW.z+sin(vW.x*.09+uT*.5)*2.2+sin(uT*.8)*2.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.13,.085),inland); float foam=smoothstep(.52,.72,texture2D(uN,vW.xz*.09+uT*.012).r+shore*.42)*smoothstep(400.0,380.0,vW.z)*(1.-inland); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.5,.5),shore*.75); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.97,.97),foam*.8); diffuseColor.a=mix(.93,.62,shore);`); };
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(2900, 3900).rotateX(-Math.PI / 2), wm); this.water.position.set(0, WATER_Y, 2566 - 1950); this.water.receiveShadow = false;
    this.group.add(this.moon, this.bounce); this.group.add(this.dome, this.sun, this.sun.target, this.rainMesh, this.water);
  }
  private envRing: THREE.MeshBasicMaterial; private envFloor: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>; private shadowR = 85;
  setShadow(size: number, radius: number) {
    const s = this.sun.shadow, c = s.camera; this.sun.castShadow = size > 0; if (size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; }
    c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 10; c.far = 520; c.updateProjectionMatrix(); this.shadowR = radius;
  }
  /** Hold a kind of weather for a while. After that the sky goes back to the city's timetable. */
  setWeather(w: Weather, hold = 150) { this.weather = w; this.nextWeather = hold; }
  update(dt: number, hour: number, focus: THREE.Vector3, cam: THREE.Vector3) {
    if ((this.nextWeather -= dt) < 0) this.setWeather(weatherNow(), 1);
    const L = LOOK[this.weather]; this.cloud = damp(this.cloud, L.cloud, 0.22, dt); this.rain = damp(this.rain, L.rain, 0.3, dt); this.dim = damp(this.dim, L.dim, 0.25, dt); this.fog.density = damp(this.fog.density, L.fog, 0.25, dt);
    U.wet.value = damp(U.wet.value, this.rain > 0.08 ? Math.min(1, this.rain * 1.6) : 0, this.rain > 0.08 ? 0.25 : 0.035, dt); U.time.value += dt;
    let i = 0; while (KEYS[i + 1][0] <= hour && i < KEYS.length - 2) i++; const a = KEYS[i], b = KEYS[i + 1], t = clamp01((hour - a[0]) / (b[0] - a[0])), T = new THREE.Color();
    this.z.set(a[1]).lerp(T.set(b[1]), t); this.h.set(a[2]).lerp(T.set(b[2]), t); this.s.set(a[3]).lerp(T.set(b[3]), t);
    const grey = clamp01((this.cloud - 0.5) * 1.7), lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.5 + c.b * 0.2; for (const c of [this.z, this.h]) { const l = lum(c) * 0.86; c.lerp(T.setRGB(l * 0.95, l, l * 1.06), grey * 0.85); }
    const night = 1 - smooth(5.4, 6.9, hour) + smooth(18.3, 20, hour); U.night.value = Math.max(night, (1 - this.dim) * 0.45); U.day.value = 1 - night;
    const day = hour > 5.75 && hour < 20, p = day ? (hour - 5.75) / 14.25 : ((hour + 24 - 20) % 24) / 9.75, el = Math.sin(p * Math.PI) * (day ? 1.02 : 0.85) + 0.09, az = lerp(-1.35, 1.35, p);
    this.sunDir.set(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el) * 0.9).normalize();
    const edge = Math.min(smooth(5.75, 6.3, hour) + (hour < 5.75 ? 1 - smooth(5.4, 5.75, hour) : 0), hour < 20 ? 1 - smooth(19.6, 20, hour) : smooth(20, 20.5, hour));
    this.flash = Math.max(0, this.flash - dt * 4); if (this.weather === 'storm' && (this.nextFlash -= dt) < 0) { this.nextFlash = 4 + Math.random() * 12; this.flash = 1; this.onThunder(); }
    this.sun.color.copy(this.s); this.sun.intensity = lerp(a[4], b[4], t) * edge * lerp(0.1, 1, this.dim) + this.flash * 3;
    // Snap the shadow frustum to texels so edges do not crawl as the camera moves.
    const cx = this.sun.shadow.camera, texel = (this.shadowR * 2) / this.sun.shadow.mapSize.x, tgt = this.sun.target.position; tgt.copy(focus); cx.matrixWorldInverse; const m = new THREE.Matrix4().lookAt(this.sunDir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = m.clone().invert(); tgt.applyMatrix4(inv); tgt.x = Math.round(tgt.x / texel) * texel; tgt.y = Math.round(tgt.y / texel) * texel; tgt.applyMatrix4(m);
    this.sun.position.copy(tgt).addScaledVector(this.sunDir, 260); this.sun.target.updateMatrixWorld();
    this.fog.color.copy(this.h).multiplyScalar(lerp(0.35, 1, this.dim) * 0.95); const u = this.dome.material.uniforms; u.cloud.value = this.cloud; u.dim.value = this.dim; u.flash.value = this.flash * 0.35;
    const n = Math.floor(this.rain * 2600); this.rainMesh.geometry.instanceCount = n; this.rainMesh.visible = n > 20 && cam.x < 1500; this.rainMesh.material.uniforms.c.value.copy(cam); this.rainMesh.material.uniforms.a.value = 0.34 * this.rain;
    this.scene.environmentIntensity = lerp(a[5], b[5], t) * lerp(0.62, 1, this.dim); this.moon.intensity = U.night.value * 0.62; this.bounce.intensity = U.day.value * lerp(0.75, 0.95, this.dim) * (U.gi.value ? 0.4 : 1); U.sunDir.value.copy(this.sunDir); U.sunC.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    const { z, h: low, s, sunDir: d } = this; if (this.relight.due(dt, hour, [z.r, z.g, z.b, low.r, low.g, low.b, s.r, s.g, s.b, d.x * 0.16, d.y * 0.16, d.z * 0.16, U.night.value, this.dim * 0.65, this.cloud * 0.6])) this.bakeEnv(); // sleeping or waking up elsewhere must not keep the old light
  }
  bakeEnv() {
    this.envRing.color.copy(this.h).multiplyScalar(0.36).lerp(new THREE.Color('#8a6a3c'), U.night.value * 0.22); this.envFloor.material.color.copy(this.h).multiplyScalar(0.3); const u = this.dome.material.uniforms, flash = u.flash.value; u.disc.value = 0; u.flash.value = 0; /* lightning must not stay in it */
    const tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; const rt = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100, { size: 64 }); this.renderer.toneMapping = tm;
    u.disc.value = 1; u.flash.value = flash; this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt;
  }
}
