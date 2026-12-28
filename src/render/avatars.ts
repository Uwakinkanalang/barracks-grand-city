import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Shape } from '../game/hero';
import type { CharView, Rig, Stance } from './characters';
import { patch } from './shared';

/** The game's own bones, by number, and the way each limb hangs when nobody poses it. */
const BONE: Record<string, number> = { hips: 0, spine: 1, chest: 2, neck: 2, head: 3, clavL: 2, armL: 4, foreL: 5, handL: 6, clavR: 2, armR: 7, foreR: 8, handR: 9, thighL: 10, shinL: 11, footL: 12, thighR: 13, shinR: 14, footR: 15 };
const LIMB: Record<string, [string, number, number]> = { armL: ['foreL', 0.015, -0.28], foreL: ['handL', 0.005, -0.26], armR: ['foreR', -0.015, -0.28], foreR: ['handR', -0.005, -0.26], thighL: ['shinL', 0.005, -0.43], shinL: ['footL', 0, -0.41], thighR: ['shinR', -0.005, -0.43], shinR: ['footR', 0, -0.41] };
/** Every bone after the one it hangs on. */
const ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const ABOVE: Record<string, string[]> = { spine: ['hips'], chest: ['spine'], neck: ['chest', 'spine'], head: ['neck', 'chest', 'spine'], clavL: ['chest', 'spine'], armL: ['clavL', 'chest', 'spine'], foreL: ['armL'], handL: ['foreL'], clavR: ['chest', 'spine'], armR: ['clavR', 'chest', 'spine'], foreR: ['armR'], handR: ['foreR'], thighL: ['hips'], shinL: ['thighL'], footL: ['shinL'], thighR: ['hips'], shinR: ['thighR'], footR: ['shinR'] };
/** How far the ankle is above the ground in the game's own shoes. */
const SOLE = 0.09;
/** Poses in which nobody stands on anything, or the seat decides how high they are. */
const LOOSE = new Set<Stance>(['swim', 'sit', 'ride', 'dead', 'down', 'bench', 'board', 'haul', 'lounge', 'recline', 'abed', 'asleep', 'soar', 'swing', 'cling', 'squat']);

interface Joint { up: string; at: THREE.Vector3; /** Turns the limb of the model the way the game's hangs. */ lay: THREE.Quaternion; m: THREE.Matrix4; turn: THREE.Quaternion }
interface Cloth { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.Material; /** Which of the game's bones moves each bone of the skin. */ own: string[]; /** From this skin's space to that of the first. */ into: THREE.Matrix4 }
interface Prop { geometry: THREE.BufferGeometry; material: THREE.Material; own: string; at: THREE.Matrix4 }
const v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), M = new THREE.Matrix4(), ONE = new THREE.Matrix4();

/** The same thing in a material that takes the light of the city, without what only costs time. */
function plain(m: THREE.Material): THREE.Material {
  const a = m as THREE.MeshStandardMaterial, seen = m.transparent || m.alphaTest > 0, n = new THREE.MeshStandardMaterial({ color: a.color?.clone() ?? '#ffffff', map: a.map ?? null, normalMap: a.normalMap ?? null, roughness: a.roughness ?? 0.9, metalness: a.metalness ?? 0, roughnessMap: a.roughnessMap ?? null, metalnessMap: a.metalnessMap ?? null, emissive: a.emissive?.clone() ?? '#000000', emissiveMap: a.emissiveMap ?? null, vertexColors: m.vertexColors, side: m.side, alphaTest: seen ? Math.max(0.35, m.alphaTest) : 0 }); if (a.normalScale) n.normalScale.copy(a.normalScale); n.emissiveIntensity = Math.min(2, a.emissiveIntensity ?? 1); return patch(n, { key: 'avatar' });
}
/** The line this is closest to, if it is close to one. Models stand along the lines of their own space, even if the head is a little ahead of the hips. */
const straight = (d: THREE.Vector3) => { for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const k = d.x * x + d.y * y + d.z * z; if (Math.abs(k) > 0.9) return d.set(x, y, z).multiplyScalar(Math.sign(k)); } return d; };

/**
 * A person from a file, moved by the game's own skeleton. How the file calls its bones, how large it is, which way it looks and whether its arms are out or down makes no difference:
 * every bone is turned from the way it stands in the file to the way the game holds that part of the body.
 */
export class Figure {
  readonly root = new THREE.Group(); private joints = new Map<string, Joint>(); private cloth: Cloth[] = []; private props: Prop[] = []; private skins: { mesh: THREE.SkinnedMesh; own: string[]; into: THREE.Matrix4 }[] = []; private hung: { mesh: THREE.Mesh; own: string; at: THREE.Matrix4 }[] = [];
  /** Metres for one unit of the file, and how far the lowest point is below each ankle. */ private size = 1; private ankle: Record<string, number> = {}; private face = new THREE.Quaternion(); /** How much the ground counts, from 0 to 1. */ private stood = 1;
  constructor(from: GLTF | Figure, bones: Record<string, number> = {}, high = 1.8) { if (from instanceof Figure) { Object.assign(this, { cloth: from.cloth, props: from.props, size: from.size, ankle: from.ankle, face: from.face }); for (const [k, j] of from.joints) this.joints.set(k, { ...j, m: new THREE.Matrix4(), turn: new THREE.Quaternion() }); } else this.read(from, bones, high); this.build(); }
  /** One more of the same, for somebody else. It shares everything heavy. */
  twin() { return new Figure(this); }

  private read(g: GLTF, bones: Record<string, number>, high: number) {
    g.scene.updateMatrixWorld(true); const number = new Map<THREE.Object3D, number>(); for (const [o, a] of g.parser.associations as Map<THREE.Object3D, { nodes?: number }>) if (a?.nodes !== undefined && (o as THREE.Object3D).isObject3D) number.set(o, a.nodes); const word = new Map(Object.entries(bones).map(([k, n]) => [n, k])), skinned: THREE.SkinnedMesh[] = [], loose: THREE.Mesh[] = []; g.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); else if ((o as THREE.Mesh).isMesh) loose.push(o as THREE.Mesh); });
    /** Which of the game's bones a part of the file follows: itself, or the next one above it. */
    const keyOf = (o: THREE.Object3D | null): string => { for (let p = o; p; p = p.parent) { const k = word.get(number.get(p) ?? -1); if (k && k in BONE) return k; } return 'hips'; };
    // every skin has a space of its own; all of them are brought into that of the first
    const bind = new Map<THREE.Object3D, THREE.Matrix4>(), list = [...skinned].sort((a, b) => b.skeleton.bones.length - a.skeleton.bones.length), into = new Map<THREE.SkinnedMesh, THREE.Matrix4>();
    for (const m of list) { const { bones: B, boneInverses: I } = m.skeleton, k = B.findIndex((b) => bind.has(b)), t = k < 0 ? new THREE.Matrix4() : bind.get(B[k])!.clone().multiply(I[k]); into.set(m, t); B.forEach((b, i) => { if (!bind.has(b)) bind.set(b, t.clone().multiply(M.copy(I[i]).invert())); }); }
    const place = (o: THREE.Object3D) => { const b = bind.get(o); return b ? new THREE.Vector3().setFromMatrixPosition(b) : null; }, at: Record<string, THREE.Vector3> = {}; for (const o of number.keys()) { const k = word.get(number.get(o)!); const p = k && place(o); if (p) at[k!] = p; } if (!at.hips && at.thighL && at.thighR) at.hips = at.thighL.clone().add(at.thighR).multiplyScalar(0.5);
    // which way is up, and which way they look
    const up = straight(at.head.clone().sub(at.hips).normalize()), left = at.armL.clone().sub(at.armR); left.addScaledVector(up, -left.dot(up)).normalize(); straight(left); const ahead = left.clone().cross(up).normalize(); this.face.setFromRotationMatrix(M.makeBasis(left, up, ahead)).invert();
    let low = Infinity, top = -Infinity; for (const m of skinned) { const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = v.fromBufferAttribute(p, i).applyMatrix4(into.get(m)!).dot(up); low = Math.min(low, y); top = Math.max(top, y); } } this.size = high / Math.max(1e-6, top - low);
    for (const k of ORDER) { if (!at[k]) continue; const l = LIMB[k], lay = new THREE.Quaternion(); if (l && at[l[0]]) lay.setFromUnitVectors(at[l[0]].clone().sub(at[k]).applyQuaternion(this.face).normalize(), v.set(l[1], l[2], 0).normalize().clone()); else if (k.startsWith('hand')) lay.copy(this.joints.get('fore' + k[4])!.lay); this.joints.set(k, { up: (ABOVE[k] || []).find((p) => at[p]) || '', at: at[k], lay, m: new THREE.Matrix4(), turn: new THREE.Quaternion() }); } for (const k of ['footL', 'footR']) this.ankle[k] = (at[k].dot(up) - low) * this.size;
    const done = new Map<THREE.Material, THREE.Material>(), paint = (m: THREE.Material | THREE.Material[]) => { const a = Array.isArray(m) ? m[0] : m; let n = done.get(a); if (!n) done.set(a, (n = plain(a))); return n; };
    for (const m of skinned) this.cloth.push({ mesh: m, geometry: m.geometry, material: paint(m.material), own: m.skeleton.bones.map((b) => { const k = keyOf(b); return this.joints.has(k) ? k : 'hips'; }), into: into.get(m)! });
    for (const m of loose) { let b: THREE.Object3D | null = m.parent; while (b && !bind.has(b)) b = b.parent; if (!b) continue; const k = keyOf(b); this.props.push({ geometry: m.geometry, material: paint(m.material), own: this.joints.has(k) ? k : 'hips', at: bind.get(b)!.clone().multiply(b.matrixWorld.clone().invert()).multiply(m.matrixWorld) }); }
  }
  private build() {
    const ready = (m: THREE.Mesh) => { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; this.root.add(m); return m; }; this.root.matrixAutoUpdate = false;
    for (const c of this.cloth) { const m = ready(new THREE.SkinnedMesh(c.geometry, c.material)) as THREE.SkinnedMesh, k = new THREE.Skeleton(c.own.map(() => new THREE.Bone()), c.own.map(() => ONE)); k.update = () => {}; /* the matrices are written by pose */ m.bindMode = THREE.DetachedBindMode; m.bind(k, ONE); this.skins.push({ mesh: m, own: c.own, into: c.into }); } for (const p of this.props) this.hung.push({ mesh: ready(new THREE.Mesh(p.geometry, p.material)), own: p.own, at: p.at });
  }
  /** Take the pose of someone whose bones, as the game has them, are in `W`. */
  pose(W: Float64Array, c: Pick<CharView, 'rig' | 'look' | 'own' | 'fit'>, dt: number) {
    const J = this.joints, own = c.look.scale * (c.fit ?? 1), size = this.size * (c.fit ?? 1);
    for (const [k, j] of J) { const o = BONE[k] * 12; M.set(W[o] / own, W[o + 1] / own, W[o + 2] / own, 0, W[o + 4] / own, W[o + 5] / own, W[o + 6] / own, 0, W[o + 8] / own, W[o + 9] / own, W[o + 10] / own, 0, 0, 0, 0, 1); j.turn.setFromRotationMatrix(M); if (k === 'neck') { const h = 36; M.set(W[h] / own, W[h + 1] / own, W[h + 2] / own, 0, W[h + 4] / own, W[h + 5] / own, W[h + 6] / own, 0, W[h + 8] / own, W[h + 9] / own, W[h + 10] / own, 0, 0, 0, 0, 1); j.turn.slerp(q.setFromRotationMatrix(M), 0.5); } j.turn.multiply(j.lay).multiply(this.face); }
    const lay = (y: number) => { for (const [k, j] of J) { if (j.up) v.copy(j.at).applyMatrix4(J.get(j.up)!.m); else v.set(W[3], W[7] + y, W[11]); const n = c.own && (k === 'head' || k === 'neck') ? size * 1e-4 : size; j.m.compose(v, j.turn, s.set(n, n, n)); v.copy(j.at).applyMatrix4(M.copy(j.m).setPosition(0, 0, 0)); j.m.elements[12] -= v.x; j.m.elements[13] -= v.y; j.m.elements[14] -= v.z; } };
    lay(0); const want = LOOSE.has(c.rig.stance) ? 0 : 1; this.stood += (want - this.stood) * (1 - Math.exp(-9 * dt)); if (this.stood > 0.001) { const y = (k: string) => v.copy(J.get(k)!.at).applyMatrix4(J.get(k)!.m).y - this.ankle[k] * (c.fit ?? 1), low = Math.min(y('footL'), y('footR')), ground = Math.min(W[151], W[187]) - SOLE * own; lay((ground - low) * this.stood); }
    for (const { mesh, own: l, into } of this.skins) { const k = mesh.skeleton, B = k.boneMatrices!; l.forEach((w, i) => M.multiplyMatrices(J.get(w)!.m, into).toArray(B, i * 16)); if (k.boneTexture) k.boneTexture.needsUpdate = true; } for (const p of this.hung) { p.mesh.matrix.multiplyMatrices(J.get(p.own)!.m, p.at); p.mesh.matrixWorld.copy(p.mesh.matrix); }
  }
  /** Where the joint at the start of one of the game's bones is, in the city. */
  spot(k: string) { const j = this.joints.get(k); return j ? v.copy(j.at).applyMatrix4(j.m) : null; }
  /** The middle of everything one bone of the skin holds, in the city. For the tests. */
  points(bone: number) { const out = new THREE.Vector3(); let n = 0; this.held(bone, (p) => { out.add(p); n++; }); return out.divideScalar(n || 1); }
  /** And how far it reaches from there. */
  spread(bone: number) { const c = this.points(bone); let d = 0; this.held(bone, (p) => { d = Math.max(d, p.distanceTo(c)); }); return d; }
  private held(bone: number, f: (p: THREE.Vector3) => void) { for (const { mesh } of this.skins) { const g = mesh.geometry, P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), B = new THREE.Matrix4().fromArray(mesh.skeleton.boneMatrices!, bone * 16); for (let i = 0; i < P.count; i++) if (I.getX(i) === bone) f(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(B)); } }
  /** Give back what only this one had. */
  end() { for (const k of this.skins) k.mesh.skeleton.dispose(); this.root.removeFromParent(); }
  /** Give back what they all share. */
  gone() { this.end(); for (const c of [...this.cloth, ...this.props]) { c.geometry.dispose(); const m = c.material as THREE.MeshStandardMaterial; for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap]) t?.dispose(); m.dispose(); } }
}

/** Where the models of the city that is joined are kept. */
export const vault = { root: '', url: (id: string) => `${vault.root}/model/${id}.glb`, from(city: string) { vault.root = city.replace(/^ws/, 'http').replace(/\/play$/, ''); } };
/** Everyone who looks like a 3D model right now. Until a file is here, or when there is no room for one more, they are drawn in the suit of their hero. */
export class Avatars {
  readonly group = new THREE.Group(); /** How many can be drawn at once. */ most = 6; /** How far away they turn back into a suit, in metres. */ far = 90; private files = new Map<string, Figure | 'soon' | 'bad'>(); private worn = new Map<Rig, { key: string; f: Figure; last: number }>(); private time = 0; private dt = 0; private n = 0;
  constructor(private fetcher: (url: string) => Promise<GLTF> = async (url) => { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); return new GLTFLoader().loadAsync(url); }) {}
  begin(dt: number) { this.dt = dt; this.time += dt; this.n = 0; }
  /** The file for this shape, or nothing yet. */
  private file(m: Shape) { const key = m.id + m.high, f = this.files.get(key); if (f === undefined) { this.files.set(key, 'soon'); this.fetcher(vault.url(m.id)).then((g) => { this.files.set(key, new Figure(g, m.bones, m.high)); }, () => { this.files.set(key, 'bad'); }).catch(() => { this.files.set(key, 'bad'); }); } return f instanceof Figure ? f : null; }
  /** How a file is doing: on its way, here, or not to be used. */
  state(m: Shape) { this.file(m); const f = this.files.get(m.id + m.high); return f instanceof Figure ? 'here' : f; }
  /** Draw somebody as this model. Gives back their figure, or nothing if they have to wear the suit instead. */
  draw(m: Shape, c: CharView, W: Float64Array, away: number): Figure | null {
    if (away > this.far || this.n >= this.most) return null; const f = this.file(m); if (!f) return null; const key = m.id + m.high; let w = this.worn.get(c.rig); if (w?.key !== key) { w?.f.end(); w = { key, f: f.twin(), last: 0 }; this.worn.set(c.rig, w); this.group.add(w.f.root); } this.n++; w.last = this.time; w.f.root.visible = true; w.f.pose(W, c, this.dt); return w.f;
  }
  end() { for (const [r, w] of this.worn) if (w.last !== this.time) { w.f.root.visible = false; if (this.time - w.last > 6) { w.f.end(); this.worn.delete(r); } } }
  /** The player left the city these came from. */
  reset() { for (const w of this.worn.values()) w.f.end(); this.worn.clear(); for (const f of this.files.values()) if (f instanceof Figure) f.gone(); this.files.clear(); }
}
