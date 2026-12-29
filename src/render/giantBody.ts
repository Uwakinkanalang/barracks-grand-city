import * as THREE from 'three';
import stone from '../assets/bulkan.bin?url';
import url from '../assets/giant.bin?url';
import { BONES, TALL, type GiantRig } from './giantRig';
import { patch } from './shared';
import { unsqueeze } from './squeeze';

interface Level { n: number; i: number; w: number; idx: number; p: number; q: number; c: number; b: number; h: number }
/** What a giant looks like: its sculpt, how it glows, its eyes and the rocks it throws. */
export interface Kind { name: 'kapre' | 'bulkan'; url: string; /** How strongly its glowing parts shine, by day and how much more at night. */ glow: [number, number]; rough: number; eyes: [number, number, number]; rock: { color: string; hot?: string; size: number }; shapes?: THREE.BufferGeometry[]; asked?: boolean }
export const KAPRE: Kind = { name: 'kapre', url, glow: [1.6, 2.2], rough: 0.92, eyes: [0.056, 1.6, 0.245], rock: { color: '#77706a', size: 1.05 } };
export const BULKAN: Kind = { name: 'bulkan', url: stone, glow: [1.5, 1.5], rough: 0.88, eyes: [0.048, 1.587, 0.235], rock: { color: '#2c2322', hot: '#ff4a12', size: 0.92 } };
/** Colours in the file are as the eye sees them; light is worked out in plain amounts. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** Its sculpt arrives the first time one is around, so that nobody waits for it before playing. */
export async function loadGiant(kind: Kind) {
  if (kind.shapes || kind.asked) return; kind.asked = true; try {
    const r = await fetch(kind.url); if (!r.ok) throw new Error('The giant did not arrive: ' + r.status); const { head, body } = await unsqueeze<{ items: Record<string, Level[]> }>(await r.arrayBuffer());
    kind.shapes = head.items[kind.name].map((l) => {
      const p = new Int16Array(body, l.p, l.n * 4), q = new Int8Array(body, l.q, l.n * 4), c = new Uint8Array(body, l.c, l.n * 4), pos = new Float32Array(l.n * 3), nor = new Float32Array(l.n * 3), col = new Float32Array(l.n * 3), glow = new Float32Array(l.n), g = new THREE.BufferGeometry();
      for (let v = 0; v < l.n; v++) { for (let k = 0; k < 3; k++) { pos[v * 3 + k] = p[v * 4 + k] / 15000; nor[v * 3 + k] = q[v * 4 + k] / 127; col[v * 3 + k] = LINEAR[c[v * 4 + k]]; } glow[v] = c[v * 4 + 3] / 255; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(body, l.b, l.n * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(body, l.h, l.n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(l.w === 2 ? new Uint16Array(body, l.idx, l.i) : new Uint32Array(body, l.idx, l.i), 1)); return g;
    });
  } catch (e) { console.warn(e); setTimeout(() => (kind.asked = false), 8000); }
}
/** Draws the giant, and the rocks it throws. */
export class GiantBody {
  readonly group = new THREE.Group(); private levels: THREE.SkinnedMesh[] = []; private rig: GiantRig | null = null; private rocks: THREE.InstancedMesh; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private S = new THREE.Vector3();
  /** How much its glowing parts burn right now. Cold ones turn dark. */ readonly heat = { value: 1 }; private readonly hide: THREE.Material; private readonly stone: THREE.MeshStandardMaterial;
  constructor(private kind: Kind = KAPRE) {
    const [day, night] = kind.glow; this.hide = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind.rough, metalness: 0 }), { key: 'giant ' + kind.name, uniforms: { uHeat: this.heat }, vertexPars: 'attribute float aGlow; varying float vGlow;', vertexMain: 'vGlow=aGlow;', fragPars: 'varying float vGlow; uniform float uHeat;', fragColor: 'diffuseColor.rgb*=mix(1.,.12+.88*min(uHeat,1.),vGlow);', fragEmissive: `totalEmissiveRadiance+=diffuseColor.rgb*vGlow*uHeat*(${day.toFixed(2)}+${night.toFixed(2)}*uNight);` });
    this.stone = patch(new THREE.MeshStandardMaterial({ color: kind.rock.color, roughness: 0.95, flatShading: true, ...(kind.rock.hot ? { emissive: kind.rock.hot, emissiveIntensity: 0.55 } : {}) }), { key: 'rock' });
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.86 + 0.16 * Math.sin(v.x * 5.1 + v.y * 2.3) + 0.12 * Math.sin(v.z * 6.7 - v.y * 4.1); p.setXYZ(i, v.x * k, v.y * k * 0.86, v.z * k); } g.computeVertexNormals();
    this.rocks = new THREE.InstancedMesh(g, this.stone, 6); this.rocks.count = 0; this.rocks.castShadow = true; this.rocks.frustumCulled = false; this.group.add(this.rocks);
  }
  private wear(rig: GiantRig) {
    if (this.rig) { this.group.remove(this.rig.root); for (const m of this.levels) m.skeleton.dispose(); } this.rig = rig; this.group.add(rig.root); const bones = new THREE.Skeleton(rig.bones, BONES.map(([, x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z)));
    this.levels = this.kind.shapes!.map((g, i) => { const m = new THREE.SkinnedMesh(g, this.hide); m.bind(bones, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = i > 0; m.receiveShadow = true; m.visible = false; rig.root.add(m); return m; });
  }
  /** Show it, if there is one in sight. \`far\` is how far away it is. */
  draw(rig: GiantRig | null, seen: boolean, far: number, fine: boolean, rocks: { at: THREE.Vector3; t: number }[], held = 0) {
    if (rig) void loadGiant(this.kind); if (rig && this.kind.shapes && this.rig !== rig) this.wear(rig); if (!rig && this.rig) { this.group.remove(this.rig.root); for (const m of this.levels) m.skeleton.dispose(); this.levels = []; this.rig = null; }
    const k = rig?.size || 1, big = this.kind.rock.size * k, at = !seen ? -1 : far < 34 * k && fine ? 0 : far < 95 * k ? 1 : 2; this.levels.forEach((m, i) => { m.visible = i === at; m.castShadow = i > 0 || fine; }); let n = 0; const put = (v: THREE.Vector3, spin: number, s: number) => this.rocks.setMatrixAt(n++, this.M.compose(v, this.Q.setFromEuler(this.E.set(spin * 3, spin * 2, spin)), this.S.setScalar(s)));
    for (const r of rocks) if (n < 5) put(r.at, r.t * 2.4, big); if (rig && held > 0) { rig.where(9, this.v); this.v.y -= 0.5 * k; put(this.v, 0.4, big * held); } this.rocks.count = n; this.rocks.instanceMatrix.needsUpdate = true;
  }
  private v = new THREE.Vector3();
  /** Where its two eyes are, for the light in them after dark. */
  eyes(): THREE.Vector3[] { const b = this.rig?.bones[3]; if (!b || !this.levels.length) return []; const o = BONES[3], [x, y, z] = this.kind.eyes; return [1, -1].map((s) => new THREE.Vector3(s * x - o[1], y - o[2], z - o[3]).applyMatrix4(b.matrixWorld)); }
}
export const GIANT_TALL = TALL * 1.95;
