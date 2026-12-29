import * as THREE from 'three';
import FILE from '../assets/feathers.json';
import { rand, wrapAngle } from '../core/math';
import { patch } from './shared';
import { FEATHERS, FEATHERS_EACH, KINDS, SHOWN, WingRig, type Flight } from './wingRig';

/** The colour of somebody's feathers, and the colour they shine in. */
export interface Plumage { feather: readonly number[]; sheen: readonly number[] }
interface Bird { rig: WingRig; seen: number; born: number; beats: number; x: number; y: number; z: number; h: number; climb: number; turn: number }
interface Loose { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; b: number; spin: number; sway: number; t: number; life: number; long: number; floor: number; c: Plumage }
/** How far away wings are drawn feather by feather, and how far with fewer and rougher ones. */
const NEAR = 9, MID = 30, LOOSE = 160, DARTS = 60, WEARERS = [4, 10, 40], ROOMS = [LOOSE + DARTS, 0, 0];
const FAIR = /* glsl */`
float fx=abs(vQ.x),fy=vQ.y,gd=length(vViewPosition),seen=smoothstep(9.,1.5,gd),bar=fy*95.-fx*15.,barb=mix(.5,sin(bar*6.2832)*.5+.5,1.-smoothstep(.12,.42,fwidth(bar))),torn=fract(sin(floor(bar)*78.233+vTone*91.7)*43758.5453);
if(vQ.y>.12&&seen>.05&&fx>1.-(.05+.17*smoothstep(.35,.95,fy))*torn*seen) discard; // the edge of a feather is never quite whole
float shaft=smoothstep(.085,.035,fx)*(1.-.75*fy); diffuseColor.rgb=vTint*(.62+.5*vTone)*mix(1.,.72+.5*barb,seen*.5)*mix(.55,1.,smoothstep(.0,.42,fy)); diffuseColor.rgb*=mix(1.,.45,smoothstep(.72,1.,fx))*mix(1.,1.7,smoothstep(.55,1.,fy)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*2.1+vec3(.012),shaft*seen);`;
/** The gloss of a crow: it is black, but where light glances off it shimmers from one colour to another. */
const GLOSS = /* glsl */`{ float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.); float turn=nv+.3*(vTone-.5); vec3 ir=mix(mix(vec3(vSheen.b*.62,vSheen.g*.45,vSheen.b),vSheen,smoothstep(.1,.5,turn)),vec3(vSheen.r*.35,vSheen.b*.5,vSheen.b*.78),smoothstep(.5,.95,turn))*(.55+.75*vTone); float sky=dot(reflectedLight.indirectDiffuse,vec3(.33))/max(dot(diffuseColor.rgb,vec3(.33)),.004); reflectedLight.indirectSpecular+=ir*sky*(.018+.16*pow(1.-nv,2.5))*(.6+.4*barb); reflectedLight.directSpecular*=vec3(.2,.205,.22)+ir*2.; }`;

/**
 * Draws wings and loose feathers. All feathers of one shape are one draw, however many people wear them: a pair of wings is about three hundred
 * feathers up close and a hundred far away. What moves them is in wingRig.ts.
 */
export class Wings {
  readonly group = new THREE.Group(); /** A beat of somebody's wings, for the sound and the dust. */ onBeat: ((x: number, y: number, z: number, force: number, key: object) => void) | null = null;
  private meshes: THREE.InstancedMesh[][] = []; private rods: THREE.InstancedMesh; private paint: { tint: THREE.InstancedBufferAttribute; sheen: THREE.InstancedBufferAttribute; fold: THREE.InstancedBufferAttribute }[][] = []; private rodPaint; private birds = new Map<object, Bird>(); private loose: Loose[] = []; private frame = 0; private dt = 0; private eye = new THREE.Vector3(); private wearers = [0, 0, 0]; private tmp = new Float32Array(FEATHERS_EACH * 2 * 16); private darts = 0;
  constructor() {
    const mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.46, metalness: 0 }), { key: 'feather', vertexPars: 'attribute vec3 aTint,aSheen; attribute vec3 aFold; attribute vec2 aUv; varying vec3 vTint,vSheen; varying vec2 vQ; flat varying float vFlip,vTone;', vertexNormal: 'objectNormal=normalize(objectNormal+vec3(aUv.x*.5,-2.*aFold.x*position.y,0.)*objectNormal.z);', vertexMain: 'transformed.z+=aFold.x*position.y*position.y; vTint=aTint; vSheen=aSheen; vFlip=aFold.y; vTone=aFold.z; vQ=aUv;', fragPars: 'varying vec3 vTint,vSheen; varying vec2 vQ; flat varying float vFlip,vTone;', fragColor: FAIR, fragRough: 'roughnessFactor=mix(.52,.36,barb*seen);', fragNormal: 'normal*=vFlip;', fragLight: GLOSS });
    const pack = (g: THREE.BufferGeometry, n: number) => { const at = (k: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, paint = { tint: at('aTint'), sheen: at('aSheen'), fold: at('aFold') }, m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); return { m, paint }; };
    for (const [k, kind] of KINDS.entries()) { this.meshes.push([]); this.paint.push([]); for (const [l, f] of FILE[kind].entries()) { const g = new THREE.BufferGeometry(), each = SHOWN[l].filter((i) => FEATHERS[i].kind === k).length * 2, n = each * WEARERS[l] + (k < 2 && l === 0 ? ROOMS[0] : 0); g.setAttribute('position', new THREE.Float32BufferAttribute(f.pos.map((v) => v / 1000), 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(f.uv.map((v) => v / 1000), 2)); g.setIndex(f.idx); g.computeVertexNormals(); const { m, paint } = pack(g, n); m.castShadow = l === 1 || (l === 0 && k < 2); m.name = `${kind}-${l}`; this.meshes[k].push(m); this.paint[k].push(paint); } }
    const rod = new THREE.LatheGeometry([[0, -0.05], [0.7, -0.03], [1, 0.05], [0.8, 0.9], [0.62, 0.985], [0.3, 1.03], [0, 1.045]].map(([x, y]) => new THREE.Vector2(x, y)), 8); rod.setAttribute('aUv', new THREE.Float32BufferAttribute(new Float32Array(rod.getAttribute('position').count * 2).map((_, i) => (i % 2 ? 0.5 : 0.4)), 2)); const r = pack(rod, 6 * (WEARERS[0] + WEARERS[1])); this.rods = r.m; this.rodPaint = r.paint;
  }
  /** How many feathers are in this picture. */
  get count() { let n = 0; for (const k of this.meshes) for (const m of k) n += m.count; return n; }
  begin(dt: number, eye: THREE.Vector3) { this.frame++; this.dt = dt; this.eye.copy(eye); this.wearers.fill(0); this.darts = 0; for (const k of this.meshes) for (const m of k) m.count = 0; this.rods.count = 0; }
  /** The wings that belong to somebody, if they have been seen with any. */ of(key: object) { return this.birds.get(key)?.rig; }
  private bird(key: object) { let b = this.birds.get(key); if (!b) this.birds.set(key, (b = { rig: new WingRig(), seen: -1, born: this.frame, beats: 0, x: 0, y: 0, z: 0, h: 0, climb: 0, turn: 0 })); return b; }
  strike(key: object) { this.bird(key).rig.strike(); } unfold(key: object) { this.bird(key).rig.unfold(); }
  /** How fast somebody rises and turns, from where they were a moment ago. */
  private felt(b: Bird, x: number, y: number, z: number, h: number) { const dt = Math.max(1e-3, this.dt), on = b.seen === this.frame - 1 && Math.hypot(x - b.x, y - b.y, z - b.z) < 4, k = 1 - Math.exp(-9 * dt); b.climb += ((on ? (y - b.y) / dt : 0) - b.climb) * k; b.turn += ((on ? wrapAngle(h - b.h) / dt : 0) - b.turn) * k; b.x = x; b.y = y; b.z = z; b.h = h; }
  /** Somebody with wings, wherever their chest is: `W` holds the matrices of their bones. Call it for everybody who wears them, in every picture. */
  wear(key: object, W: Float64Array, who: { x: number; y: number; z: number; heading: number; rig: { stance: string; speed: number } }, size: number, c: Plumage, far: number) { const b = this.bird(key); if (b.seen !== this.frame) this.felt(b, who.x, who.y, who.z, who.heading); this.add(key, W, { stance: who.rig.stance, speed: who.rig.speed, climb: b.climb, lean: Math.atan2(W[25] * Math.sin(who.heading) + W[33] * Math.cos(who.heading), W[29]), turn: b.turn * 0.45 }, size, c, far); }
  add(key: object, W: Float64Array, f: Flight, size: number, c: Plumage, far: number) {
    const b = this.bird(key), o = 24; if (b.seen !== this.frame) { b.seen = this.frame; b.rig.update(this.dt, f); if (b.rig.beats !== b.beats) { b.beats = b.rig.beats; this.onBeat?.(W[o + 3], W[o + 7], W[o + 11], b.rig.force, key); } }
    let l = far < NEAR ? 0 : far < MID ? 1 : 2; while (l < 3 && this.wearers[l] >= WEARERS[l]) l++; if (l > 2) return; this.wearers[l]++;
    const list = SHOWN[l], T = this.tmp, n = b.rig.write(T, 0, size, list), side = list.length, fat = l === 2 ? 1.3 : 1; for (let i = 0; i < n; i++) { const id = list[i % side], F = FEATHERS[id], k = F.kind; this.put(this.meshes[k][l], this.paint[k][l], W, T, i * 16, c, b.rig.bend[id], i < side ? 1 : -1, F.tone, fat); }
    if (l < 2) { b.rig.arms(T, 0, size); for (let i = 0; i < 6; i++) this.put(this.rods, this.rodPaint, W, T, i * 16, c, 0, i < 3 ? 1 : -1, 0.7, 1); }
  }
  /** One feather: its place on the wing turned into a place in the city. */
  private put(m: THREE.InstancedMesh, p: Wings['paint'][0][0], W: Float64Array | null, T: ArrayLike<number>, t: number, c: Plumage, bend: number, flip: number, tone: number, fat: number) {
    const i = m.count, M = m.instanceMatrix.array as Float32Array; if ((i + 1) * 16 > M.length) return; m.count = i + 1; const o = i * 16; if (W) for (let k = 0; k < 4; k++) { const x = T[t + k * 4] * (k ? 1 : fat), y = T[t + k * 4 + 1] * (k ? 1 : fat), z = T[t + k * 4 + 2] * (k ? 1 : fat), w = k === 3 ? 1 : 0; M[o + k * 4] = W[24] * x + W[25] * y + W[26] * z + W[27] * w; M[o + k * 4 + 1] = W[28] * x + W[29] * y + W[30] * z + W[31] * w; M[o + k * 4 + 2] = W[32] * x + W[33] * y + W[34] * z + W[35] * w; M[o + k * 4 + 3] = w; } else for (let k = 0; k < 16; k++) M[o + k] = T[t + k];
    p.tint.setXYZ(i, c.feather[0], c.feather[1], c.feather[2]); p.sheen.setXYZ(i, c.sheen[0], c.sheen[1], c.sheen[2]); p.fold.setXYZ(i, bend, flip, tone);
  }
  /** Feathers that come loose and sway to the ground. `power` is how hard they are thrown, `floor` where they come to rest. */
  shed(x: number, y: number, z: number, n: number, power: number, c: Plumage, floor = -1e3, wide = 0.4) { for (let i = 0; i < n; i++) { if (this.loose.length >= LOOSE) this.loose.shift(); const t = rand(0, 6.283), p = power * rand(0.35, 1); this.loose.push({ x: x + rand(-wide, wide), y: y + rand(-wide, wide), z: z + rand(-wide, wide), vx: Math.cos(t) * p, vy: rand(0.1, 0.8) * p, vz: Math.sin(t) * p, a: rand(0, 6.283), b: rand(-1.2, 1.2), spin: rand(-1.6, 1.6), sway: rand(0, 6.283), t: 0, life: rand(3.5, 7), long: rand(0.2, 0.42), floor, c }); } }
  /** A feather that flies like an arrow, in this picture only. */
  dart(x: number, y: number, z: number, d: readonly number[], long: number, turn: number, c: Plumage) { if (this.darts >= DARTS) return; this.darts++; const flat = Math.hypot(d[0], d[2]) || 1e-3, rx = d[2] / flat, rz = -d[0] / flat, ux = d[1] * rz, uy = d[2] * rx - d[0] * rz, uz = -d[1] * rx, co = Math.cos(turn), si = Math.sin(turn), w = long * 0.26, X = [(rx * co + ux * si) * w, uy * si * w, (rz * co + uz * si) * w], Z = [(ux * co - rx * si) * long, uy * co * long, (uz * co - rz * si) * long]; this.put(this.meshes[0][0], this.paint[0][0], null, [...X, 0, d[0] * long, d[1] * long, d[2] * long, 0, ...Z, 0, x, y, z, 1], 0, c, 0, 1, 1, 1); }
  private drift() {
    const dt = Math.min(0.1, this.dt), T = this.tmp, keep = Math.exp(-2.6 * dt); this.loose = this.loose.filter((f) => f.t < f.life); for (const f of this.loose) {
      f.t += dt; const down = f.y <= f.floor + 0.02, s = f.t * 2.4 + f.sway; if (!down) { f.vx = f.vx * keep + Math.cos(s) * 1.1 * dt; f.vz = f.vz * keep + Math.sin(s * 0.83) * 1.1 * dt; f.vy = f.vy * keep - 1.7 * dt; f.x += f.vx * dt; f.y = Math.max(f.floor + 0.015, f.y + f.vy * dt); f.z += f.vz * dt; f.a += f.spin * dt; f.b += Math.cos(s) * 1.5 * dt; } else f.b *= Math.exp(-8 * dt);
      const k = Math.min(1, (f.life - f.t) * 1.6, f.t * 8 + 0.2), L = f.long * k, B = L * 0.24, ca = Math.cos(f.a), sa = Math.sin(f.a), cb = Math.cos(f.b), sb = Math.sin(f.b); T[0] = ca * B; T[1] = 0; T[2] = -sa * B; T[3] = 0; T[4] = sa * cb * L; T[5] = sb * L; T[6] = ca * cb * L; T[7] = 0; T[8] = sa * sb * L; T[9] = -cb * L; T[10] = ca * sb * L; T[11] = 0; T[12] = f.x; T[13] = f.y; T[14] = f.z; T[15] = 1; const kind = f.sway > 3 ? 1 : 0; this.put(this.meshes[kind][0], this.paint[kind][0], null, T, 0, f.c, -0.12, 1, 0.9, 1);
    }
  }
  end() { this.drift(); for (const [key, b] of this.birds) if (this.frame - Math.max(b.seen, b.born) > 600) this.birds.delete(key); const send = (m: THREE.InstancedMesh, p: Wings['paint'][0][0]) => { m.visible = m.count > 0; if (!m.count) return; for (const [a, n] of [[m.instanceMatrix, 16], [p.tint, 3], [p.sheen, 3], [p.fold, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * n); a.needsUpdate = true; } }; for (const [k, l] of this.meshes.entries()) for (const [i, m] of l.entries()) send(m, this.paint[k][i]); send(this.rods, this.rodPaint); }
  reset() { this.birds.clear(); this.loose = []; }
}
