import * as THREE from 'three';
import { patch } from './shared';

/** Helmets and masks made from models. Each sits on the head bone; the meshes are in public/accessories.json. */
export type Cover = 'full' | 'head' | 'face';
const G = (name: string, id: string, price: number, color: string, cover: Cover, motor = false) => ({ name, id, price, color, cover, motor });
export const GEAR = [
  G('Thug life glasses', 'gearthug', 150, '#141417', 'face'), G('Oni mask', 'gearoni', 600, '#8f1d16', 'face'), G('Racing helmet', 'gearracing', 1200, '#c0211c', 'full', true),
  G('Gas mask', 'geargas', 700, '#55584f', 'full'), G('Ghost mask', 'gearghost', 800, '#1c1c1f', 'full'), G('Headset', 'gearheadset', 250, '#2a2b2e', 'head'),
  G('Visor helmet', 'gearvisor', 1500, '#3a332b', 'full', true), G('Combat rail helmet', 'gearrail', 800, '#17181a', 'head', true), G('Steel helmet', 'gearsteel', 800, '#5d6045', 'head', true),
  G('Hockey mask', 'gearhockey', 450, '#d8cdb6', 'face'), G('Ballistic mask', 'gearballistic', 550, '#222326', 'face'), G('Monkey mask', 'gearmonkey', 500, '#6b4630', 'full'), G('Shemagh', 'gearshemagh', 200, '#3d1618', 'full'),
];
/** Where the first of these is in ACC_NAMES. */
export const FIRST_GEAR = 12;
const MOST = 24;
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export class HeadGear {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private asked = false;
  private M = new THREE.Matrix4();

  private async load() {
    this.asked = true;
    try {
      const res = await fetch('/accessories.json');
      if (!res.ok) throw new Error(String(res.status));
      const all: Record<string, { p: string; c: string; i: string }> = await res.json();
      const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }), { key: 'headgear' });
      GEAR.forEach((item, n) => {
        const d = all[item.name];
        if (!d) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(d.p)), (v) => v / 20000), 3));
        geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bytes(d.c)), (v) => (v / 255) ** 2.2), 3));
        geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.i)), 1));
        geo.computeVertexNormals();
        const im = new THREE.InstancedMesh(geo, mat, MOST);
        im.count = 0; im.frustumCulled = false; im.castShadow = true;
        this.meshes[n] = im; this.group.add(im);
      });
    } catch (e) {
      console.warn('Accessories did not load', e);
      this.asked = false;
    }
  }

  begin() { for (const m of this.meshes) if (m) m.count = 0; }
  /** `W` holds the bone matrices of one person; the head is bone 3. */
  add(wear: number[], W: Float64Array) {
    if (!this.asked) void this.load();
    const o = 36;
    this.M.set(W[o], W[o + 1], W[o + 2], W[o + 3], W[o + 4], W[o + 5], W[o + 6], W[o + 7], W[o + 8], W[o + 9], W[o + 10], W[o + 11], 0, 0, 0, 1);
    for (const n of wear) { const m = this.meshes[n]; if (m && m.count < MOST) m.setMatrixAt(m.count++, this.M); }
  }
  end() { for (const m of this.meshes) if (m) m.instanceMatrix.needsUpdate = true; }
}
