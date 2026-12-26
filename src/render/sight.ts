import * as THREE from 'three';

/** Something solid that hides what stands behind it: a box on the ground, `top` metres high. */
export interface Solid { x: number; z: number; w: number; d: number; top: number }
const N = 720, STEP = (Math.PI * 2) / N, K = 14, SIN = new Float64Array(N + 1), COS = new Float64Array(N + 1); for (let i = 0; i <= N; i++) { SIN[i] = Math.sin(i * STEP); COS[i] = Math.cos(i * STEP); }

/** Works out what the camera can see, so nothing else has to be drawn: what is inside the picture, and not behind a building.
 *  All around the camera it keeps a skyline: for every direction, how high the buildings reach up to every distance. Something is hidden only when it stays below that line over its whole width. */
export class Sight {
  private n = new Uint8Array(N); private dist = new Float32Array(N * K); private slope = new Float32Array(N * K); private ex = 0; private ey = 0; private ez = 0; private view = new THREE.Frustum(); private P = new THREE.Matrix4(); private ball = new THREE.Sphere(); private move = 0;
  constructor(private solids: Solid[]) {}
  /** Take in the view. The answers stay right until the camera has turned by `turn` radians or gone `move` metres. */
  look(cam: THREE.PerspectiveCamera, turn = 0, move = 0) {
    const e = cam.matrixWorld.elements, v = Math.atan(Math.tan((cam.fov * Math.PI) / 360) / cam.zoom), t = Math.tan(Math.min(1.45, v + turn)), h = Math.tan(Math.min(1.5, Math.atan(Math.tan(v) * cam.aspect) + turn)), near = 0.05; this.ex = e[12]; this.ey = e[13]; this.ez = e[14]; this.move = move;
    this.P.makePerspective(-h * near, h * near, t * near, -t * near, near, cam.far).multiply(cam.matrixWorldInverse); this.view.setFromProjectionMatrix(this.P); this.n.fill(0); for (const b of this.solids) this.rise(b.x - this.ex, b.z - this.ez, b.w / 2 - move, b.d / 2 - move, b.top - move - this.ey);
  }
  private fx = 0; private fy = 0; private fz = 0; private fov = 0; private aspect = 0; private far = 0;
  /** Look again, but only once the camera has moved or turned enough to matter. Says whether it did. */
  follow(cam: THREE.PerspectiveCamera, again = false) {
    cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, dot = -(e[8] * this.fx + e[9] * this.fy + e[10] * this.fz); if (!again && dot > 0.9951 && Math.hypot(e[12] - this.ex, e[13] - this.ey, e[14] - this.ez) < 1.2 && Math.abs(cam.fov - this.fov) < 1 && cam.aspect === this.aspect && cam.far === this.far) return false; // 0.099 radians
    this.fx = -e[8]; this.fy = -e[9]; this.fz = -e[10]; this.fov = cam.fov; this.aspect = cam.aspect; this.far = cam.far; this.look(cam, 0.12, 1.2); return true;
  }
  /** Add one building to the skyline. */
  private rise(x: number, z: number, hw: number, hd: number, up: number) {
    if (hw < 0.5 || hd < 0.5 || (Math.abs(x) < hw + 0.2 && Math.abs(z) < hd + 0.2)) return; const mid = Math.atan2(x, z); let lo = 0, hi = 0;
    for (const [cx, cz] of [[x - hw, z - hd], [x + hw, z - hd], [x - hw, z + hd], [x + hw, z + hd]]) { let a = Math.atan2(cx, cz) - mid; if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2; if (a < lo) lo = a; if (a > hi) hi = a; }
    const from = Math.ceil((mid + lo) / STEP + 1e-6), to = Math.floor((mid + hi) / STEP - 1e-6); let i0 = 0, o0 = 0;
    for (let q = from; q <= to; q++) { // where the ray at each bin's edge goes in and out of the box
      const b = ((q % N) + N) % N, s = SIN[b], c = COS[b], ax = Math.abs(s) < 1e-9 ? 1e-9 : s, az = Math.abs(c) < 1e-9 ? 1e-9 : c, x0 = (x - hw) / ax, x1 = (x + hw) / ax, z0 = (z - hd) / az, z1 = (z + hd) / az, i1 = Math.max(Math.min(x0, x1), Math.min(z0, z1)), o1 = Math.min(Math.max(x0, x1), Math.max(z0, z1));
      if (q > from) { const bin = (b + N - 1) % N; if (up > 0) { const d = Math.max(i0, i1); this.put(bin, d, up / d); } else this.put(bin, Math.max(o0, o1), up / (Math.min(o0, o1) * 0.98)); } i0 = i1; o0 = o1;
    }
  }
  /** Keep only steps that rise with distance. Leaving one out for lack of room is safe: it hides less. */
  private put(bin: number, d: number, s: number) {
    const o = bin * K, D = this.dist, S = this.slope; let n = this.n[bin], i = 0; while (i < n && D[o + i] <= d) i++; if (i && S[o + i - 1] >= s) return; let j = i; while (j < n && S[o + j] <= s) j++;
    if (j === i) { if (n >= K) return; for (let k = n; k > i; k--) { D[o + k] = D[o + k - 1]; S[o + k] = S[o + k - 1]; } n++; } else if (j > i + 1) { for (let k = j; k < n; k++) { D[o + i + 1 + k - j] = D[o + k]; S[o + i + 1 + k - j] = S[o + k]; } n -= j - i - 1; } D[o + i] = d; S[o + i] = s; this.n[bin] = n;
  }
  /** Can any of a post `r` metres thick and `h` metres tall, standing at (x, y, z), be seen? */
  sees(x: number, y: number, z: number, r: number, h: number) {
    this.ball.center.set(x, y + h / 2, z); this.ball.radius = Math.hypot(r, h / 2) + this.move; return this.view.intersectsSphere(this.ball) && !this.hidden(x, y, z, r, h);
  }
  /** Is all of it behind buildings? Asked about everything around the camera, in the picture or not. */
  hidden(x: number, y: number, z: number, r: number, h: number) {
    const dx = x - this.ex, dz = z - this.ez, D = Math.hypot(dx, dz), near = D - r; if (near < 1) return false; const up = y + h - this.ey, s = up > 0 ? up / near : up / (D + r), a = Math.atan2(dx, dz), w = Math.asin(Math.min(1, r / D)), from = Math.floor((a - w) / STEP), to = Math.floor((a + w) / STEP);
    for (let q = from; q <= to; q++) { const b = ((q % N) + N) % N, o = b * K; let i = this.n[b] - 1; while (i >= 0 && this.dist[o + i] > near) i--; if (i < 0 || this.slope[o + i] < s) return false; } return true;
  }
}
