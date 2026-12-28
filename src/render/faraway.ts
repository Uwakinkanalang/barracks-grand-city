import * as THREE from 'three';
import { patch } from './shared';

/** What one kind of tree is made of, and where the trees of that kind stand. */
export interface Tall { parts: { geometry: THREE.BufferGeometry; map: THREE.Texture | null }[]; /** How wide to each side, and how tall. */ r: number; h: number; items: readonly { x: number; y: number; z: number; rot: number; s: number }[] }
const VIEWS = 2;
/**
 * Trees far away, as flat pictures that turn to the camera (billboard impostors). The pictures are taken from the real models once, at the start.
 * All of them are one draw. The graphics card folds away the ones that are near enough to be drawn as a model.
 */
export class Faraway {
  readonly mesh: THREE.Mesh; /** Where the choice between model and picture was last made from. */ readonly eye = { value: new THREE.Vector3() }; readonly swap = { value: 110 }; readonly end = { value: 850 };
  private art = { value: null as THREE.Texture | null }; private shot = false;
  constructor(private kinds: Tall[]) {
    const n = kinds.reduce((s, k) => s + k.items.length, 0), at = new Float32Array(n * 4), box = new Float32Array(n * 3); let i = 0;
    kinds.forEach((k, q) => { for (const p of k.items) { at.set([p.x, p.y, p.z, p.s], i * 4); box.set([q * VIEWS + (Math.abs(Math.round(p.rot * 7)) % VIEWS), k.r * 2, k.h], i * 3); i++; } });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aBox', new THREE.InstancedBufferAttribute(box, 3)); g.instanceCount = n;
    const cells = (kinds.length * VIEWS).toFixed(1), mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.95, /* A flat picture casts no shade on itself. Measured against the models. */ color: new THREE.Color(0.53, 0.55, 0.42) }), {
      key: 'faraway', uniforms: { uEye: this.eye, uSwap: this.swap, uEnd: this.end, uArt: this.art }, vertexPars: 'attribute vec4 aAt; attribute vec3 aBox; uniform vec3 uEye; uniform float uSwap,uEnd; varying vec2 vPic;',
      vertexMain: `float fd=distance(aAt.xz,uEye.xz); vec2 to=normalize(cameraPosition.xz-aAt.xz+vec2(1e-4)); float on=step(uSwap,fd)*step(fd,uEnd);
transformed=aAt.xyz+(vec3(to.y,0.,-to.x)*position.x*aBox.y+vec3(0.,position.y*aBox.z,0.))*aAt.w*on; vPic=vec2((aBox.x+position.x+.5)/${cells},position.y);`,
      fragColor: 'vec4 pic=texture2D(uArt,vPic); if(pic.a<.35) discard; diffuseColor.rgb*=pic.rgb/pic.a*mix(.72,1.12,vPic.y);', fragPars: 'uniform sampler2D uArt; varying vec2 vPic;', fragEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.10*uDay;',
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.name = 'faraway'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.receiveShadow = false;
  }
  /** Whether a tree this far away is a picture. The same rule as on the graphics card. */
  flat(d: number) { return d >= this.swap.value && d < this.end.value; }
  /** Take the pictures: each kind from two sides, without light, so the game can light them later. */
  shoot(renderer: THREE.WebGLRenderer) {
    if (this.shot) return; this.shot = true; const C = 256, cells = this.kinds.length * VIEWS, target = new THREE.WebGLRenderTarget(C * cells, C, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 }), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -30, 30), old = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(), auto = renderer.autoClear, shadow = renderer.shadowMap.enabled;
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.autoClear = false; renderer.shadowMap.enabled = false; target.scissorTest = true;
    this.kinds.forEach((k, q) => { const scene = new THREE.Scene(), all = new THREE.Group(); for (const p of k.parts) all.add(new THREE.Mesh(p.geometry, new THREE.MeshBasicMaterial({ map: p.map, vertexColors: true, alphaTest: p.map ? 0.42 : 0, side: THREE.DoubleSide, fog: false, toneMapped: false }))); scene.add(all); cam.left = -k.r; cam.right = k.r; cam.top = k.h; cam.bottom = 0; cam.updateProjectionMatrix(); for (let v = 0; v < VIEWS; v++) { all.rotation.y = v * 1.9; target.viewport.set((q * VIEWS + v) * C, 0, C, C); target.scissor.copy(target.viewport); renderer.setRenderTarget(target); renderer.render(scene, cam); } for (const m of all.children) ((m as THREE.Mesh).material as THREE.Material).dispose(); });
    renderer.setRenderTarget(old); renderer.setClearColor(clear, a); renderer.autoClear = auto; renderer.shadowMap.enabled = shadow; this.art.value = target.texture; this.mesh.visible = true;
  }
}
