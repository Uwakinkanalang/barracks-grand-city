import * as THREE from 'three';
import { BRIDGE, CITY_X, CITY_Z, F, ISLAND, bridgeY, groundHeight, type Building, type CityData } from './citymap';
import { LM, MeshBuilder, U, patch } from '../render/shared';
import { bounceTexture } from './bounce';
import { bakedWalls } from '../render/walls';
import { facadeArray, glowArray, groundTextures, makeCanvas, noiseTexture, type GroundTex } from '../render/textures';
import { buildSigns } from './signs';
import { LAND, coastShift } from './land';
import { drawLand, landTriangles, paintLand } from './landMesh';
import { Rng } from '../core/math';
import { dress } from './dress';
import { Tiled } from '../render/tiled';
import { Mould } from './mould';

export interface TriMesh { pos: Float32Array; idx: Uint32Array }
export interface CityMeshes { /** What is solid of the buildings besides their walls. */ mould: Mould; group: THREE.Group; trimeshes: TriMesh[]; noise: THREE.Texture; /** What covers the whole map, drawn only where the camera looks. */ tiles: Tiled[] }

const FLOOR = 3.4;

export function buildingChunks(city: CityData, mat: THREE.Material, mould?: Mould): THREE.Mesh[] {
  const chunks = new Map<number, MeshBuilder>(), parts = new Map<number, Building[]>(), rng = new Rng(99);
  for (const b of city.buildings) {
    const key = b.block < 0 ? 2000 : b.block; let m = chunks.get(key); if (!m) { chunks.set(key, (m = new MeshBuilder(true))); m.mould = mould; parts.set(key, []); } parts.get(key)!.push(b);
    const bays = (w: number) => Math.max(1, Math.round(w / FLOOR)), split = b.ground !== b.layer && b.h > 5.4 && b.y < 2;
    const gh = split ? 4.2 : 0, flat = b.roof !== 'gable', shopOnly = !split && (b.ground === F.shop || b.ground === F.garage) && b.ground !== b.layer;
    if (split) {
      m.box(b.x, b.y, b.z, b.w, gh, b.d, b.tint, { layer: b.ground, seed: b.seed, noTop: true, tex: (w) => [bays(w), 1] });
      m.box(b.x, b.y + gh - 0.12, b.z, b.w + 0.5, 0.3, b.d + 0.5, b.tint, { layer: F.plain, bottom: true, hold: 'ledge' });
    }
    const up = b.h - gh, floors = Math.max(1, Math.round(up / FLOOR));
    m.box(b.x, b.y + gh, b.z, b.w, up, b.d, b.tint, { layer: shopOnly ? b.ground : b.layer, seed: b.seed, noTop: true, tex: (w) => [bays(w), shopOnly ? 1 : floors] });
    const top = b.y + b.h;
    if (flat) {
      m.quad([b.x - b.w / 2, top, b.z + b.d / 2], [b.x + b.w / 2, top, b.z + b.d / 2], [b.x + b.w / 2, top, b.z - b.d / 2], [b.x - b.w / 2, top, b.z - b.d / 2], [0, 1, 0], [0, 0, b.w / 5, 0, b.w / 5, b.d / 5, 0, b.d / 5], '#a9a7a2', F.roof);
      if (!b.solid) m.quad([b.x - b.w / 2, b.y, b.z - b.d / 2], [b.x + b.w / 2, b.y, b.z - b.d / 2], [b.x + b.w / 2, b.y, b.z + b.d / 2], [b.x - b.w / 2, b.y, b.z + b.d / 2], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], '#fff', F.plain);
      if (b.roof === 'parapet') for (const [ox, oz, w, d] of [[0, b.d / 2 - 0.1, b.w + 0.4, 0.4], [0, -b.d / 2 + 0.1, b.w + 0.4, 0.4], [b.w / 2 - 0.1, 0, 0.4, b.d], [-b.w / 2 + 0.1, 0, 0.4, b.d]]) m.box(b.x + ox, top - 0.25, b.z + oz, w, 1.05, d, b.tint, { layer: F.plain, hold: 'firm' });
      if (b.ac && b.w > 12) for (let k = 0; k < Math.min(5, b.w / 7); k++) { const s = rng.range(1.4, 3.4); m.box(b.x + rng.range(-0.36, 0.36) * b.w, top, b.z + rng.range(-0.36, 0.36) * b.d, s, rng.range(1, 2.3), s * rng.range(0.7, 1.4), '#b9bdbf', { layer: F.metal, hold: 'firm', tex: (w, h) => [w / 6, h / 6 + 0.01] }); }
    } else {
      const rh = Math.min(b.w, b.d) * 0.27, ov = 0.5, alongX = b.w >= b.d, L = (alongX ? b.w : b.d) / 2 + ov, H = (alongX ? b.d : b.w) / 2 + ov, col = b.layer === F.metal ? '#a3aaad' : ['#b0402f', '#3f7a56', '#3d6f9c', '#b98a5a', '#a8adaf'][Math.floor(b.seed * 5)];
      const P = (u: number, y: number, v: number) => (alongX ? [b.x + u, y, b.z + v] : [b.x + v, y, b.z - u]), nl = Math.hypot(H, rh), dir = (s: number) => (alongX ? [0, H / nl, (s * rh) / nl] : [(s * rh) / nl, H / nl, 0]);
      const yb = top - 0.15;
      m.quad(P(-L, yb, H), P(L, yb, H), P(L, top + rh, 0), P(-L, top + rh, 0), dir(1), [0, 0, L / 2, 0, L / 2, H / 3, 0, H / 3], col, F.yero);
      m.quad(P(L, yb, -H), P(-L, yb, -H), P(-L, top + rh, 0), P(L, top + rh, 0), dir(-1), [0, 0, L / 2, 0, L / 2, H / 3, 0, H / 3], col, F.yero);
      for (const s of [-1, 1]) { /* out to the edge of the board along the eaves */ const e = 0.13, y = yb - (e * (rh + 0.15)) / H; mould?.skin(P(-L * s, y, (H + e) * s), P(L * s, y, (H + e) * s), P(L * s, top + rh, 0), P(-L * s, top + rh, 0)); }
      for (const s of [-1, 1]) { const l = s * (L - ov + 0.015); mould?.skin(P(l, top - 0.1, H * 0.94), P(l, top - 0.1, -H * 0.94), P(l, top + rh * 0.95, 0), P(l, top + rh * 0.95, 0)); m.quad(P(l, top - 0.1, s * H * 0.94), P(l, top - 0.1, -s * H * 0.94), P(l, top + rh * 0.95, 0), P(l, top + rh * 0.95, 0), alongX ? [s, 0, 0] : [0, 0, -s], [0, 0, 1, 0, 1, 1, 0, 1], b.tint, F.plain); }
    }
    dress(m, b, rng, gh, floors);
    // Shallow geometry that catches light: awnings over shops, slabs and rails on balconies.
    if (b.ground === F.shop && b.y < 2 && b.h < 40) {
      const cols = ['#b23a34', '#2e6d64', '#c78f2e', '#31507d', '#7b3a63'], n = Math.max(1, Math.floor(b.w / 6.5));
      for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
        if (rng.chance(0.4)) continue;
        const w = b.w / n - 1, x = b.x - b.w / 2 + (b.w / n) * (k + 0.5), z = b.z + (s * b.d) / 2, y = b.y + 3.35, c = rng.pick(cols), D = s * 1.7;
        const a = [x - (s * w) / 2, y - 0.75, z + D], e = [x + (s * w) / 2, y - 0.75, z + D], f = [x + (s * w) / 2, y, z + s * 0.05], g = [x - (s * w) / 2, y, z + s * 0.05];
        mould?.skin(a, e, f, g, 'ledge'); m.quad(a, e, f, g, [0, 0.9, s * 0.42], [0, 0, 1, 0, 1, 1, 0, 1], c, F.plain); m.quad(g, f, e, a, [0, -0.9, -s * 0.42], [0, 0, 1, 0, 1, 1, 0, 1], c, F.plain);
        m.quad([a[0], y - 1, a[2]], [e[0], y - 1, e[2]], e, a, [0, 0, s], [0, 0, 1, 0, 1, 1, 0, 1], '#f1ead9', F.plain);
      }
    }
    if (b.layer === F.balcony) for (const s of [-1, 1]) for (let f = split ? 1 : 0; f < floors; f++) {
      const y = b.y + gh + f * (up / floors) + 0.02, z = b.z + s * (b.d / 2 + 0.6); if (y < 3) continue;
      const n = Math.floor(b.w / 7); for (let k = 0; k < n; k++) { const x = b.x - b.w / 2 + (b.w / n) * (k + 0.5), w = b.w / n - 1.6; m.box(x, y, z, w, 0.14, 1.2, '#f3efe6', { layer: F.plain, bottom: true, hold: 'ledge' }); m.box(x, y + 0.14, z + s * 0.56, w, 0.95, 0.06, '#cfd8da', { layer: F.plain, hold: 'ledge' }); }
    }
  }
  // The dark case behind a shop's name, from the wall out to just behind the letters.
  for (const s of city.signs) if (s.style === 'neon') { if (s.blade) { const o = city.buildings.reduce((p, q) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(p.x - s.x, p.z - s.z) ? q : p)); chunks.get(o.block < 0 ? 2000 : o.block)!.box(s.x, s.y - s.h / 2 - 0.03, s.z, 0.07, s.h + 0.06, s.w + 0.06, '#1a1b1e', { layer: F.plain, bottom: true, hold: 'ledge' }); continue; } const b = city.buildings.find((q) => { const gap = Math.abs(s.z - q.z) - q.d / 2; return Math.abs(s.x - q.x) < q.w / 2 && gap > 0.05 && gap < 0.7 && s.y > q.y && s.y < q.y + q.h; }); if (!b) continue; const e = Math.sign(s.z - b.z), wall = b.z + (e * b.d) / 2, deep = Math.abs(s.z - wall) - 0.02; chunks.get(b.block < 0 ? 2000 : b.block)!.box(s.x, s.y - s.h / 2 - 0.05, wall + (e * deep) / 2, s.w + 0.1, s.h + 0.1, deep, '#1a1b1e', { layer: F.plain, bottom: true, hold: 'ledge' }); }
  return [...chunks].map(([k, m]) => { const g = new THREE.Mesh(m.geometry(), mat); g.userData.parts = parts.get(k); g.castShadow = g.receiveShadow = true; g.name = 'buildings'; return g; });
}

function markings(city: CityData): MeshBuilder {
  const m = new MeshBuilder(), Y = 0.02, white = '#d9d9d2', yellow = '#d6a52c';
  paintLand(m);
  for (const e of city.edges) {
    if (e.kind === 'bridge' || e.kind === 'lane' || e.s !== undefined) continue;
    const rot = Math.atan2(e.dx, e.dz), free = e.kind === 'freeway', ra = city.nodes[e.a].r + (free ? 0 : 5), rb = city.nodes[e.b].r + (free ? 0 : 5);
    const strip = (off: number, w: number, a: number, b: number, c: string) => { if (b > a) { const t = (a + b) / 2; m.flat(e.x1 + e.dx * t - e.dz * off, e.z1 + e.dz * t + e.dx * off, w, b - a, Y, c, rot); } };
    const a = Math.min(ra, e.len / 2), b = e.len - Math.min(rb, e.len / 2);
    if (free) { for (const s of [-1, 1]) { strip(s * 1.1, 0.16, a, b, yellow); strip(s * 9.6, 0.16, a, b, white); for (let t = a; t < b; t += 9) strip(s * 5.4, 0.15, t, Math.min(t + 3.4, b), white); } continue; }
    strip(-0.17, 0.12, a, b, yellow); strip(0.17, 0.12, a, b, yellow);
    if (e.kind === 'avenue') for (let t = a + 2; t < b - 3; t += 7.5) for (const s of [-1, 1]) strip(s * 3.85, 0.13, t, t + 3, white);
    else if (Math.abs(e.z1) <= CITY_Z && Math.abs(e.x1) <= CITY_X && Math.abs(e.x2) <= CITY_X) for (const s of [-1, 1]) { strip(s * 5.0, 0.1, a, b, white); for (let t = e.len / 2 - 30.5; t <= e.len / 2 + 31; t += 6.5) if (t > a && t < b) m.flat(e.x1 + e.dx * t - e.dz * s * 6.3, e.z1 + e.dz * t + e.dx * s * 6.3, 2.5, 0.1, Y, white, rot); }
    for (const [node, t0, dir] of [[city.nodes[e.a], 0, 1], [city.nodes[e.b], e.len, -1]] as const) {
      if (!node.light || node.r !== 8) continue;
      const at = t0 + dir * (node.r + 3); // crosswalk bars, then the stop line on the approach side
      for (let o = -7; o <= 7; o += 1.27) m.flat(e.x1 + e.dx * at - e.dz * o, e.z1 + e.dz * at + e.dx * o, 0.62, 2.7, Y, white, rot);
      const st = t0 + dir * (node.r + 5.3), so = dir > 0 ? -4 : 4;
      m.flat(e.x1 + e.dx * st - e.dz * so, e.z1 + e.dz * st + e.dx * so, 7.4, 0.42, Y, white, rot);
    }
  }
  return m;
}

export function buildCity(city: CityData, anisotropy: number): CityMeshes {
  const group = new THREE.Group(), trimeshes: TriMesh[] = [], noise = noiseTexture(), tiles: Tiled[] = [];
  const art = bakedWalls() || facadeArray(!matchMedia('(pointer: coarse)').matches); U.facade.value = art.color; U.relief.value = art.relief; U.lights.value = glowArray(); U.lightmap.value = lightmap(city); U.shade.value = shadeMap(city); U.bounce.value = bounceTexture(city);
  const facadeMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.FrontSide }), { key: 'facade', facade: true });
  const mould = new Mould(); group.add(...buildingChunks(city, facadeMat, mould));

  // Ground surfaces share one shader: large-scale tint variation plus rain puddles.
  const G: Record<GroundTex, MeshBuilder> = { asphalt: new MeshBuilder(), walk: new MeshBuilder(), grass: new MeshBuilder(), tile: new MeshBuilder(), yard: new MeshBuilder(), sand: new MeshBuilder(), wood: new MeshBuilder() };
  const scale: Record<GroundTex, number> = { asphalt: 7, walk: 6, grass: 4.2, tile: 8, yard: 9, sand: 7, wood: 1.5 };
  G.asphalt.flat(0, 0, CITY_X * 2 + 16, CITY_Z * 2 + 16, 0);
  for (const e of city.edges) if (e.s === undefined) if (Math.abs((e.x1 + e.x2) / 2) > CITY_X || (e.z1 + e.z2) / 2 < -CITY_Z || e.kind === 'lane') {
    const y = e.kind === 'lane' ? 0.13 : 0.004 + (e.id % 3) * 0.002, ext = e.kind === 'freeway' ? 5 : 0;
    G.asphalt.flat((e.x1 + e.x2) / 2, (e.z1 + e.z2) / 2, e.half * 2, e.len + ext, y, '#fff', Math.atan2(e.dx, e.dz));
  }
  G.asphalt.flat(ISLAND.x, 614, 26, 22, 0.125);
  for (const s of [-1, 1]) G.asphalt.flat(s * 425, CITY_Z, 24, 24, 0.003);
  G.grass.flat(ISLAND.x, ISLAND.z + 6, 124, 92, 0.112);
  const CURB_C = '#c9c5bb';
  for (const r of city.ground) {
    const key = (r.type === 'pool' ? 'tile' : r.type) as GroundTex;
    if (r.type === 'walk') {
      G.walk.flat(r.x, r.z, r.w, r.d, r.y);
      for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const tx = nz, tz = -nx, h = r.w / 2, q = (k: number, y: number) => [r.x + nx * h + tx * h * k, y, r.z + nz * h + tz * h * k]; G.walk.quad(q(-1, -0.05), q(1, -0.05), q(1, r.y), q(-1, r.y), [nx, 0, nz], [0, 0, r.w, 0, r.w, 0.3, 0, 0.3], CURB_C); }
    } else if (r.type !== 'pool') G[key].flat(r.x, r.z, r.w, r.d, r.y);
  }
  // Sand strip, sea bed and island are sampled from the same height function physics uses.
  const strip = (b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, step: number, color = '#fff') => {
    const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step), base = b.pos.length / 3, h = (x: number, z: number) => groundHeight(x, z, -50);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz + coastShift(x), y = h(x, z), n = new THREE.Vector3(h(x - 1, z) - h(x + 1, z), 2, h(x, z - 1) - h(x, z + 1)).normalize(), c = new THREE.Color(color); const w = Math.min(1, Math.max(0, (y + 1.3) * 2.2)); c.multiplyScalar(0.62 + 0.38 * w); b.pos.push(x, y, z); b.nor.push(n.x, n.y, n.z); b.uv.push(x, z); b.col.push(c.r, c.g, c.b); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; b.idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  };
  const sandStart = G.sand.idx.length;
  strip(G.sand, -LAND.x - 14, LAND.x + 14, 345, 465, 6); strip(G.sand, ISLAND.x - 140, ISLAND.x + 140, 510, 740, 5);
  trimeshes.push({ pos: new Float32Array(G.sand.pos), idx: new Uint32Array(G.sand.idx.slice(sandStart)) });
  const solid = new MeshBuilder(); drawLand(G, solid); trimeshes.push(...landTriangles());
  for (const k of Object.keys(G) as GroundTex[]) {
    if (G[k].empty) continue;
    const { map, normalMap } = groundTextures(k); map.repeat.set(1 / scale[k], 1 / scale[k]); normalMap.repeat.copy(map.repeat); map.anisotropy = anisotropy;
    const lum: Record<GroundTex, string> = { asphalt: '.095', walk: '.37', grass: '.12', tile: '.42', yard: '.27', sand: '.55', wood: '.25' }, hard = k === 'asphalt' || k === 'walk' || k === 'tile' || k === 'yard';
    const mat = patch(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.94, normalScale: new THREE.Vector2(0.7, 0.7) }), {
      key: 'ground' + (hard ? 'h' : 's'), uniforms: { uNoise: { value: noise }, uShade: U.shade }, fragPars: 'uniform sampler2D uNoise,uShade; float puddle;',
      fragColor: `vec3 nz=vec3(texture2D(uNoise,vWPos.xz*.011).r,texture2D(uNoise,vWPos.xz*.047+.3).r,0.); diffuseColor.rgb*=.72+.36*nz.x+.2*nz.y; { float gd=length(vViewPosition),dk=smoothstep(26.,4.,gd); if(dk>0.){ float d1=dot(texture2D(map,vMapUv*${(scale[k] / 1.7).toFixed(2)}).rgb,vec3(.333)); diffuseColor.rgb*=mix(1.,clamp(d1/${lum[k]},.55,1.6),dk*${k === 'asphalt' ? '.4' : '.7'}); } } diffuseColor.rgb*=texture2D(uShade,(vWPos.xz-vec2(${LM.x}.,${LM.z}.))/vec2(${LM.w}.,${LM.h}.)+.5).r; puddle=${hard ? 'uWet*smoothstep(.5,.66,nz.y*.65+nz.x*.42)' : '0.0'}; diffuseColor.rgb*=1.0-${hard ? '.45' : '.25'}*uWet-.15*puddle;`,
      fragRough: hard ? 'roughnessFactor=mix(mix(roughnessFactor,.42,uWet),.04,puddle);' : '',
    });
    const mesh = new THREE.Mesh(G[k].geometry(), mat); mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.name = 'ground-' + k; group.add(mesh); tiles.push(new Tiled(mesh));
  }
  const mk = new THREE.Mesh(markings(city).geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { key: 'mark', fragColor: 'diffuseColor.rgb*=.8;', fragRough: 'roughnessFactor=mix(roughnessFactor,.3,uWet);' }));
  mk.receiveShadow = true; mk.renderOrder = 1; group.add(mk); mk.name = 'paint'; tiles.push(new Tiled(mk));
  const wm = new THREE.Mesh(wear(city).geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'wear', fragRough: 'roughnessFactor=mix(roughnessFactor,.35,uWet);' })); wm.receiveShadow = true; wm.renderOrder = -1; group.add(wm); wm.name = 'paint'; tiles.push(new Tiled(wm));

  bridge(solid, trimeshes);
  for (const r of city.ramps) ramp(solid, r, trimeshes);
  for (const e of city.edges) if (e.kind === 'freeway' && e.len > 40) solid.box((e.x1 + e.x2) / 2, 0, (e.z1 + e.z2) / 2, 0.55, 0.85, e.len - 34, '#b9b6ae', { rot: Math.atan2(e.dx, e.dz) });
  for (const s of city.signs) if (s.style === 'road' || (s.style === 'ad' && s.y < 20)) { const c = Math.cos(s.rot), n = Math.sin(s.rot), bw = s.w * 0.42; for (const k of s.style === 'ad' ? [-1, 1] : [-1]) solid.box(s.x + c * bw * k - n * 0.25, 0, s.z - n * bw * k - c * 0.25, 0.35, s.y + s.h / 2, 0.35, '#7b8084'); solid.box(s.x - n * 0.14, s.y - s.h / 2, s.z - c * 0.14, s.w, s.h, 0.16, '#5d6266', { rot: s.rot }); }
  const sm = new THREE.Mesh(solid.geometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 }), { key: 'solid' }));
  sm.castShadow = sm.receiveShadow = true; group.add(sm); tiles.push(new Tiled(sm));
  const far = hills(noise); tiles.push(new Tiled(far, 260)); group.add(far, buildSigns(city.signs));
  return { group, trimeshes, noise, tiles, mould };
}

/** Contact shade: the ground darkens where walls and trees block the sky. */
function shadeMap(city: CityData): THREE.Texture {
  const W = matchMedia('(pointer: coarse)').matches ? 2048 : 4096, k = W / LM.w, H = Math.round(LM.h * k), [c, g] = makeCanvas(W, H), X = (x: number) => (x - LM.x) * k + W / 2, Z = (z: number) => (z - LM.z) * k + H / 2; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  // All walls go on one sheet first, and the sheet is blurred once: a blur works on the whole map, so one for each building took over a minute.
  const [sheet, q] = makeCanvas(W, H); for (const [blur, grow, a] of [[7, 1.4, 0.3], [2.5, 0.35, 0.42]]) {
    q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, W, H); q.fillStyle = '#000'; for (const b of city.buildings) if (b.solid && b.y < 2 && b.w > 3) q.fillRect(X(b.x - b.w / 2 - grow), Z(b.z - b.d / 2 - grow), (b.w + grow * 2) * k, (b.d + grow * 2) * k);
    for (const h of city.houses) if (h.y < 1 && h.kind !== 'court') { const c = Math.cos(h.rot) * k, s = Math.sin(h.rot) * k; q.setTransform(c, -s, s, c, X(h.x), Z(h.z)); q.fillRect(-h.w / 2 - grow, -h.d / 2 - grow, h.w + grow * 2, h.d + grow * 2); }
    g.filter = `blur(${blur}px)`; g.globalAlpha = a; g.drawImage(sheet, 0, 0); g.globalAlpha = 1; } sheet.width = sheet.height = 1;
  g.filter = 'none'; for (const p of city.props) { const r = (p.type === 'tree' ? 2.6 : p.type === 'bush' ? 1 : p.type === 'container' ? 3 : p.type === 'dumpster' ? 1.6 : 0) * k; if (!r) continue; const gr = g.createRadialGradient(X(p.x), Z(p.z), 0, X(p.x), Z(p.z), r); gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X(p.x) - r, Z(p.z) - r, r * 2, r * 2); }
  // One byte for each spot is enough: it only says how dark.
  const px = g.getImageData(0, 0, W, H).data, one = new Uint8Array(W * H); for (let i = 0; i < one.length; i++) one[i] = px[i * 4]; const t = new THREE.DataTexture(one, W, H, THREE.RedFormat); t.unpackAlignment = 1; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; c.width = c.height = 1; return t;
}
/** Manholes, drains, repairs and tyre-worn lanes. */
function wear(city: CityData): MeshBuilder {
  const m = new MeshBuilder(), rng = new Rng(41), Y = 0.016;
  const disc = (x: number, z: number, r: number, y: number, c: string) => { const uv = [0, 0, 1, 0, 1, 1, 0, 1]; for (let i = 0; i < 14; i += 2) { const p = (k: number) => [x + Math.cos((k / 14) * 6.2832) * r, y, z - Math.sin((k / 14) * 6.2832) * r]; m.quad([x, y, z], p(i), p(i + 1), p(i + 2), [0, 1, 0], uv, c); } };
  for (const e of city.edges) { if (e.kind === 'bridge' || e.kind === 'lane' || e.s !== undefined) continue; const rot = Math.atan2(e.dx, e.dz), at = (t: number, off: number): [number, number] => [e.x1 + e.dx * t - e.dz * off, e.z1 + e.dz * t + e.dx * off], ra = city.nodes[e.a].r + 1, L = e.len - ra - city.nodes[e.b].r - 1; if (L < 12) continue;
    const lanes = e.kind === 'freeway' ? [-7.6, -3.2, 3.2, 7.6] : e.kind === 'avenue' ? [-5.9, -2, 2, 5.9] : [-2.6, 2.6]; for (const l of lanes) for (const s of [-0.78, 0.78]) { const [x, z] = at(ra + L / 2, l + s); m.flat(x, z, 0.62, L, Y - 0.004, '#46474a', rot); }
    if (e.kind === 'freeway') continue; for (let k = 0; k < Math.floor(L / 26); k++) { const [x, z] = at(ra + rng.next() * L, rng.pick(lanes) + rng.range(-0.3, 0.3)); disc(x, z, 0.44, Y, '#2b2c2e'); disc(x, z, 0.37, Y + 0.002, '#56585a'); disc(x, z, 0.3, Y + 0.004, '#3a3b3d'); }
    for (let k = 0; k < Math.floor(L / 30); k++) { const [x, z] = at(ra + rng.next() * L, rng.range(-5.5, 5.5)); m.flat(x, z, rng.range(1.2, 2.8), rng.range(1.6, 5.5), Y - 0.002, rng.chance(0.6) ? '#37383b' : '#5d5e61', rot); }
    for (const s of [-1, 1]) for (let t = ra + 9; t < ra + L - 4; t += 34) { const [x, z] = at(t, s * 7.72); m.flat(x, z, 0.46, 0.95, Y, '#1d1e20', rot); for (let k = -2; k <= 2; k++) { const [bx, bz] = at(t + k * 0.17, s * 7.72); m.flat(bx, bz, 0.42, 0.06, Y + 0.003, '#6b6e70', rot); } } }
  return m;
}
const toTri = (m: MeshBuilder, from: number, vFrom: number): TriMesh => ({ pos: new Float32Array(m.pos.slice(vFrom * 3)), idx: new Uint32Array(m.idx.slice(from).map((i) => i - vFrom)) });

function bridge(m: MeshBuilder, tris: TriMesh[]) {
  const { x, z0, z1, half } = BRIDGE, n = 52, deck = '#5b5d61', side = '#d7dcd8', steel = '#2f8f8a', i0 = m.idx.length, v0 = m.pos.length / 3, W = half + 0.6;
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, ya = bridgeY(a), yb = bridgeY(b), nn = [0, 1, -(yb - ya) / (b - a)];
    m.quad([x - W, yb, b], [x + W, yb, b], [x + W, ya, a], [x - W, ya, a], nn, [0, 0, 1, 0, 1, 1, 0, 1], deck);
    m.quad([x - W, ya - 1.1, a], [x + W, ya - 1.1, a], [x + W, yb - 1.1, b], [x - W, yb - 1.1, b], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], '#8c8f8d');
    for (const s of [-1, 1]) {
      const X = x + s * W, Xi = x + s * (W - 0.35), f = (px: number, d: number, dir: number) => { const p1 = [px, ya + d, a], p2 = [px, yb + d, b], q2 = [px, yb + 0.95, b], q1 = [px, ya + 0.95, a]; dir * 1 > 0 ? m.quad(p2, p1, q1, q2, [1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], side) : m.quad(p1, p2, q2, q1, [-1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], side); };
      f(X, -1.1, s); f(Xi, 0, -s);
      const l = Math.min(X, Xi), r = Math.max(X, Xi); m.quad([l, yb + 0.95, b], [r, yb + 0.95, b], [r, ya + 0.95, a], [l, ya + 0.95, a], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], side);
    }
  }
  tris.push(toTri(m, i0, v0));
  const towers = [z0 + 66, z1 - 66], TH = 31;
  for (const tz of towers) { for (const s of [-1, 1]) m.box(x + s * (W + 0.9), -7, tz, 1.5, TH + 7, 2, steel); for (const y of [bridgeY(tz) - 2.4, 19, TH - 1.6]) m.box(x, y, tz, W * 2 + 2, 1.6, 1.3, steel); }
  const cable = (za: number, ya: number, zb: number, yb: number, sag: number) => { for (const s of [-1, 1]) { let pz = za, py = ya; for (let k = 1; k <= 14; k++) { const t = k / 14, cz = za + (zb - za) * t, cy = ya + (yb - ya) * t - sag * 4 * t * (1 - t), X = x + s * (W + 0.9), w = 0.16; m.quad([X - w, py, pz], [X - w, cy, cz], [X + w, cy, cz], [X + w, py, pz], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], steel); m.quad([X, py - w, pz], [X, cy - w, cz], [X, cy + w, cz], [X, py + w, pz], [1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], steel); m.quad([X, py + w, pz], [X, cy + w, cz], [X, cy - w, cz], [X, py - w, pz], [-1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], steel); const by = bridgeY(cz) + 0.9; if (cy > by + 0.4) m.box(X, by, cz, 0.09, cy - by, 0.09, steel, { noTop: true }); pz = cz; py = cy; } } };
  cable(z0 + 4, 1.6, towers[0], TH, 5); cable(towers[0], TH, towers[1], TH, 19); cable(towers[1], TH, z1 - 4, 1.6, 5);
}

function ramp(m: MeshBuilder, r: { x: number; z: number; rot: number; w: number; len: number; h: number }, tris: TriMesh[]) {
  const c = Math.cos(r.rot), s = Math.sin(r.rot), y0 = groundHeight(r.x, r.z), i0 = m.idx.length, v0 = m.pos.length / 3, w = r.w / 2, l = r.len / 2, P = (u: number, y: number, v: number) => [r.x + u * c + v * s, y0 + y, r.z - u * s + v * c], uv = [0, 0, 1, 0, 1, 1, 0, 1], N = (x: number, y: number, z: number) => [x * c + z * s, y, -x * s + z * c], k = Math.hypot(r.len, r.h);
  m.quad(P(w, 0.01, -l), P(-w, 0.01, -l), P(-w, r.h, l), P(w, r.h, l), N(0, r.len / k, -r.h / k), uv, '#b58a4c');
  m.quad(P(-w, 0, l), P(w, 0, l), P(w, r.h, l), P(-w, r.h, l), N(0, 0, 1), uv, '#7e6038');
  m.quad(P(w, 0, l), P(w, 0, -l), P(w, 0.01, -l), P(w, r.h, l), N(1, 0, 0), uv, '#8d6b3f'); m.quad(P(-w, 0, -l), P(-w, 0, l), P(-w, r.h, l), P(-w, 0.01, -l), N(-1, 0, 0), uv, '#8d6b3f');
  tris.push(toTri(m, i0, v0));
}

const HILLS = { n: 340, rings: 20 };
/** The slope beyond EDSA: corner `i` of ring `j`, both of which may lie in between. */
export function hillside(noise: THREE.Texture) {
  const d = (noise as THREE.DataTexture).image.data as Uint8Array, nz = (x: number, z: number) => d[(((Math.floor(z) % 256) + 256) % 256) * 1024 + (((Math.floor(x) % 256) + 256) % 256) * 4] / 255, { n, rings } = HILLS;
  const corner = (i: number, j: number) => { const a = Math.PI * 0.94 + (i / n) * Math.PI * 1.12, dist = j * j * 1.78, dx = Math.cos(a), dz = Math.sin(a), k = Math.min((LAND.x - 4) / Math.abs(dx || 1e-6), (dz < 0 ? -LAND.north - 4 : 430) / Math.abs(dz || 1e-6)), x = dx * (k + dist), z = dz * (k + dist); return { x, z, dz, y: j === 0 ? -0.5 : Math.pow(j / rings, 1.1) * (45 + 130 * nz(x * 0.16 + 40, z * 0.16) + 52 * nz(x * 0.5, z * 0.5) + 24 * nz(x * 1.7, z * 1.7)) * (dz > 0.05 ? Math.max(0.06, 1 - dz * 5) : 1) }; };
  return { nz, corner, at: (i: number, j: number) => { const I = Math.floor(i), J = Math.floor(j), u = i - I, v = j - J, [a, b, c, e] = [corner(I, J), corner(I + 1, J), corner(I, J + 1), corner(I + 1, J + 1)], mix = (k: 'x' | 'y' | 'z') => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (c[k] * (1 - u) + e[k] * u) * v; return { x: mix('x'), y: mix('y'), z: mix('z'), dz: a.dz }; } };
}
function hills(noise: THREE.Texture): THREE.Mesh {
  const { nz, corner } = hillside(noise), { n, rings } = HILLS;
  const pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  for (let j = 0; j < rings; j++) for (let i = 0; i <= n; i++) {
    const { x, y: h, z } = corner(i, j);
    pos.push(x, h, z); c.set('#4c6236').lerp(new THREE.Color('#8f7c56'), Math.min(1, Math.max(0, h / 150 + nz(x * 0.9, z * 0.9) * 1.1 - 0.45))); c.multiplyScalar(0.62 + 0.55 * nz(x * 2.3 + 9, z * 2.3)); col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < rings - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', 'float hz=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth); gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*vec3(.8,.88,.98),clamp(hz*1.15+.16,0.,1.)*mix(.74,1.,smoothstep(.0022,.006,fogDensity)));'); }; return new THREE.Mesh(g, mat);
}

/** Top-down map of coloured street light, sampled by every material after dark. */
function lightmap(city: CityData): THREE.Texture {
  const W = 2048, k = W / LM.w, H = Math.round(LM.h * k), [c, g] = makeCanvas(W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  for (const l of city.lights) {
    if (!l.reach) continue; const x = (l.x - LM.x) * k + W / 2, y = (l.z - LM.z) * k + H / 2, r = l.reach * k * 1.25, col = new THREE.Color(l.color), rgb = `${Math.round(col.r ** (1 / 2.2) * 255)},${Math.round(col.g ** (1 / 2.2) * 255)},${Math.round(col.b ** (1 / 2.2) * 255)}`, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},.62)`); gr.addColorStop(0.3, `rgba(${rgb},.36)`); gr.addColorStop(0.65, `rgba(${rgb},.1)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
