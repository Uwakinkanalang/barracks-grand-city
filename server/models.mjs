// 3D models that admins bring in for their own heroes. Each one is a GLB file of its own, named after what is in it. A file is only kept after everything in it was looked at.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { own, text } from './clean.mjs';

/** What a phone can still draw next to a whole city. */
export const LIMITS = { bytes: 8e6, tris: 60000, bones: 160, meshes: 12, pics: 8, side: 2048, all: 24 };
const NAME = /^[a-f0-9]{20}$/, HOW = 'Export it as one GLB file, for example in Blender with File, Export, glTF 2.0.';
/** Extras of the format that the game can draw, or that make no difference when they are left out. */
const KNOWN = /^(KHR_materials_\w+|KHR_texture_transform|KHR_mesh_quantization|EXT_texture_webp|KHR_lights_punctual|KHR_animation_pointer|KHR_node_visibility)$/, PACKED = { KHR_draco_mesh_compression: 'Draco compression', EXT_meshopt_compression: 'Meshopt compression', KHR_meshopt_compression: 'Meshopt compression', KHR_texture_basisu: 'KTX2 pictures' };
const WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }, BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

// ---------------------------------------------------------------- which bone is which
const WORDS = [['hips', /^(hips?|pelvis)$/], ['spine', /^(spine|waist|abdomen(lower|upper)?|chest(lower|upper)?|upperchest|torso)$/], ['neck', /^neck(lower|upper)?$/], ['head', /^head$/], ['clav', /^(shoulder|clavicle|collar(bone)?)$/], ['arm', /^(upperarm|uparm|arm|shldr(bend)?|armupper)$/], ['fore', /^(forearm(bend)?|lowerarm|lowarm|elbow|armlower)$/], ['hand', /^(hand|wrist)$/], ['thigh', /^(thigh(bend)?|upperleg|upleg|legupper)$/], ['shin', /^(shin|calf|lowerleg|lowleg|leg|knee|leglower)$/], ['foot', /^(foot|ankle)$/]];
/** Bones that only help others, and parts the game does not move. */
const HELPER = /twist|roll|pole|finger|thumb|index|middle|ring|pinky|toe|nub|^ik$|^end$|target|helper|eye|jaw|hair|skirt|tongue|teeth|breast/, FRONT = /^(mixamorig\d*|bip\d*|def|org|jnt|joint|cc|base|bone|valvebiped|armature|rig|j|b|c|sk)$/;
/** What a bone is called in the game, from what somebody else called it: `mixamorig:LeftForeArm`, `lowerarm_l` and `Bip001 L Forearm` are all the same one. */
export function partOf(name) {
  let side = ''; const l = String(name).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean); while (l.length > 1 && FRONT.test(l[0])) l.shift(); if (l.some((w) => HELPER.test(w))) return ''; const words = l.filter((w) => { const s = /^(left|l)$/.test(w) ? 'L' : /^(right|r)$/.test(w) ? 'R' : ''; if (s) side = s; return !s; }), w = words.join(''), k = WORDS.find(([, re]) => re.test(w))?.[0]; if (!k) return ''; const pair = !['hips', 'spine', 'neck', 'head'].includes(k); return pair ? (side ? k + side : '') : k;
}
const SAY = { hips: 'hips', spine: 'spine', head: 'head', arm: 'upper arm', fore: 'forearm', hand: 'hand', thigh: 'thigh', shin: 'lower leg', foot: 'foot' }, CHAIN = { arm: ['fore', 'hand'], thigh: ['shin', 'foot'] };
/** The bones of a person among these, by what the game calls them, or which ones are missing. `up` gives the bone above. */
export function human(joints, nameOf, up) {
  const found = {}, spine = [], deep = (i) => { let n = 0; for (let q = up(i); q !== undefined && n < 200; q = up(q)) n++; return n; }, under = (i, top) => { for (let q = up(i), n = 0; q !== undefined && n < 200; q = up(q), n++) if (q === top) return true; return false; };
  for (const i of [...joints].sort((a, b) => deep(a) - deep(b))) { const k = partOf(nameOf(i)); if (k === 'spine') spine.push(i); else if (k && found[k] === undefined) found[k] = i; }
  for (const s of ['L', 'R']) if (found['arm' + s] === undefined && found['clav' + s] !== undefined && found['fore' + s] !== undefined && under(found['fore' + s], found['clav' + s])) { found['arm' + s] = found['clav' + s]; delete found['clav' + s]; } // shoulder, elbow, wrist
  if (found.hips === undefined && found.thighL !== undefined && up(found.thighL) !== undefined && up(found.thighL) === up(found.thighR)) found.hips = up(found.thighL); const line = spine.filter((i) => i !== found.hips); if (line.length) { found.spine = line[0]; if (line.length > 1) found.chest = line.at(-1); }
  const lost = ['hips', 'spine', 'head'].filter((k) => found[k] === undefined).map((k) => SAY[k]); for (const [s, word] of [['L', 'left'], ['R', 'right']]) for (const [top, rest] of Object.entries(CHAIN)) { let last = found[top + s]; if (last === undefined) lost.push(`${word} ${SAY[top]}`); for (const k of rest) { const i = found[k + s]; if (i === undefined || (last !== undefined && !under(i, last))) lost.push(`${word} ${SAY[k]}`); else last = i; } }
  return { found, lost };
}

// ---------------------------------------------------------------- looking into a file
class Bad extends Error {}
const need = (ok, why = 'The file is damaged or not complete. ' + HOW) => { if (!ok) throw new Bad(why); }, int = (v, most) => Number.isInteger(v) && v >= 0 && v < most, list = (v) => { need(v === undefined || Array.isArray(v)); return v || []; };
/** How wide and high a PNG, JPEG or WebP is, from its first bytes. */
export function sizeOf(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') { const k = b.toString('latin1', 12, 16); if (k === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; if (k === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1]; } if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; }
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 9 < b.length; ) { if (b[i] !== 0xff) return null; const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; if (m === 0xd9 || m === 0xda) return null; i += 2 + b.readUInt16BE(i + 2); } return null;
}
function look(b) {
  const head = Buffer.isBuffer(b) ? b.toString('latin1', 0, 20) : ''; need(head.length >= 12 && head.startsWith('glTF'), /^Kaydara FBX|^; FBX/.test(head) ? 'That is an FBX file. Open it in Blender and export it as one GLB file.' : /^\s*\{/.test(head) ? 'That model is spread over several files. ' + HOW : 'That is not a GLB file. ' + HOW);
  need(b.length <= LIMITS.bytes, `That file has ${(b.length / 1e6).toFixed(1)} MB. The most is ${LIMITS.bytes / 1e6} MB. Smaller pictures help the most.`); need(b.readUInt32LE(4) === 2, 'That is an old kind of GLB file. ' + HOW); need(b.readUInt32LE(8) === b.length);
  let json = null, bin = Buffer.alloc(0); for (let i = 12, n = 0; i < b.length; n++) { need(i + 8 <= b.length); const l = b.readUInt32LE(i), k = b.readUInt32LE(i + 4), end = i + 8 + l; need(end <= b.length); if (n === 0) { need(k === 0x4e4f534a); json = JSON.parse(b.toString('utf8', i + 8, end)); } else if (k === 0x004e4942 && n === 1) bin = b.subarray(i + 8, end); i = end; }
  need(json && typeof json === 'object' && json.asset?.version === '2.0'); const J = json, forced = list(J.extensionsRequired), odd = forced.find((e) => !KNOWN.test(String(e))); need(odd === undefined, `That file is packed with ${own(PACKED, odd) || text(odd, 40)}, which the game cannot open. Export it again with that switched off.`);
  const nodes = list(J.nodes), meshes = list(J.meshes), skins = list(J.skins), views = list(J.bufferViews), acc = list(J.accessors), pics = list(J.images), buffers = list(J.buffers);
  need(buffers.length <= 1 && buffers.every((q) => q.uri === undefined), 'That model is spread over several files. ' + HOW); need(buffers.every((q) => Number.isInteger(q.byteLength) && q.byteLength <= bin.length)); for (const v of views) need(v.buffer === 0 && int(v.byteOffset ?? 0, 1e9) && int(v.byteLength, 1e9) && (v.byteOffset ?? 0) + v.byteLength <= bin.length && (v.byteStride === undefined || int(v.byteStride, 256)));
  for (const a of acc) { need(a.sparse === undefined, 'That file has sparse shapes, which the game cannot open. Export it again without shape keys.'); const each = own(WIDE, a.type) * BYTES[a.componentType], v = views[a.bufferView]; need(each > 0 && int(a.count, 4e6) && int(a.byteOffset ?? 0, 1e9)); if (a.bufferView === undefined) continue; need(v && (a.byteOffset ?? 0) + (a.count ? (a.count - 1) * (v.byteStride || each) + each : 0) <= v.byteLength); }
  // pictures
  need(pics.length <= LIMITS.pics, `That model has ${pics.length} pictures. The most is ${LIMITS.pics}.`); for (const p of pics) { need(p.uri === undefined && int(p.bufferView, views.length), 'The pictures have to be inside the file. ' + HOW); const v = views[p.bufferView], s = sizeOf(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)); need(s && s[0] > 0 && s[1] > 0, 'A picture in the file cannot be read. Use PNG, JPEG or WebP.'); need(Math.max(...s) <= LIMITS.side, `A picture in the file is ${s[0]} by ${s[1]}. The most is ${LIMITS.side} by ${LIMITS.side}.`); }
  // what hangs on what
  const up = new Map(); nodes.forEach((n, i) => { need(n && typeof n === 'object'); for (const k of list(n.children)) { need(int(k, nodes.length) && !up.has(k)); up.set(k, i); } }); for (let i = 0; i < nodes.length; i++) { let q = i, n = 0; while (up.has(q)) { q = up.get(q); need(++n < 200); } }
  // shapes, counted as often as they are shown
  const shape = meshes.map((m) => { const l = list(m?.primitives); need(l.length > 0); let tris = 0, held = true; for (const p of l) { need(p.mode === undefined || p.mode === 4, 'That model has lines or points in it. Only triangles can be drawn.'); const A = p.attributes || {}, pos = acc[A.POSITION]; need(pos && pos.type === 'VEC3'); for (const k of Object.values(A)) need(int(k, acc.length) && acc[k].count === pos.count); held &&= A.JOINTS_0 !== undefined && A.WEIGHTS_0 !== undefined; let n = pos.count; if (p.indices !== undefined) { const x = acc[p.indices], v = views[x?.bufferView]; need(x && v && x.type === 'SCALAR' && [5121, 5123, 5125].includes(x.componentType)); n = x.count; const w = BYTES[x.componentType], o = (v.byteOffset ?? 0) + (x.byteOffset ?? 0); need(o + n * w <= bin.length); for (let i = 0; i < n; i++) need(bin.readUIntLE(o + i * w, w) < pos.count); } tris += n / 3; } return { tris, parts: l.length, held }; });
  let tris = 0, parts = 0; const joints = new Set(); let dressed = false; for (const n of nodes) { if (n.mesh === undefined) continue; const m = shape[n.mesh]; need(m); tris += m.tris; parts += m.parts; if (n.skin !== undefined) { need(int(n.skin, skins.length)); need(m.held); dressed = true; } }
  need(tris >= 1, 'There is nothing to see in that file.'); need(tris <= LIMITS.tris, `That model has ${Math.round(tris).toLocaleString('en-US')} triangles. The most is ${LIMITS.tris.toLocaleString('en-US')}. In Blender, the Decimate modifier makes it lighter.`); need(parts <= LIMITS.meshes, `That model has ${parts} separate parts. The most is ${LIMITS.meshes}. Join them, or use fewer materials.`);
  need(skins.length && dressed, 'That model has no skeleton, so it could not walk or fight. Give it one first, for example with Mixamo or in Blender.'); for (const s of skins) { const l = list(s.joints); need(l.length > 0 && l.every((j) => int(j, nodes.length)) && new Set(l).size === l.length); if (s.inverseBindMatrices !== undefined) { const a = acc[s.inverseBindMatrices]; need(a && a.type === 'MAT4' && a.componentType === 5126 && a.count >= l.length); } for (const j of l) joints.add(j); } need(joints.size <= LIMITS.bones, `That skeleton has ${joints.size} bones. The most is ${LIMITS.bones}.`);
  const { found, lost } = human(joints, (i) => nodes[i].name ?? '', (i) => up.get(i)); need(lost.length < 8, 'That is not the skeleton of a person, or its bones have names the game does not know. Skeletons from Mixamo, Unreal and Blender work.'); need(!lost.length, `The skeleton is missing: ${lost.join(', ')}.`);
  return { info: { tris: Math.round(tris), bones: found, pics: pics.length } };
}
/** Looks at everything in a file before it is used. Gives back what is in it, or why it cannot be taken. */
export function inspect(b) { try { return look(b); } catch (e) { return { why: e instanceof Bad ? e.message : 'The file is damaged or not complete. ' + HOW }; } }

// ---------------------------------------------------------------- keeping them
export class Models {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, 'list.json'); this.list = {}; fs.mkdirSync(dir, { recursive: true }); let known = {}; try { known = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* the first one is still to come */ } for (const [id, m] of Object.entries(known)) if (NAME.test(id) && m?.bones && fs.existsSync(this.path(id))) this.list[id] = m; }
  save() { fs.writeFileSync(this.file + '.new', JSON.stringify(this.list)); fs.renameSync(this.file + '.new', this.file); }
  has(id) { return typeof id === 'string' && NAME.test(id) && Object.hasOwn(this.list, id); }
  path(id) { return path.join(this.dir, id + '.glb'); }
  /** Take one in from an admin who says they have the right to use it, and where it is from. */
  keep(raw, { by, name, right, from }) {
    const src = text(from, 80); if (right !== true) return { why: 'Only send a model you have the right to use.' }; if (!src) return { why: 'Say where it is from, such as "I made it" or the name of the license.' }; const r = inspect(raw); if (r.why) return r; const id = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 20); if (this.has(id)) return { id }; if (Object.keys(this.list).length >= LIMITS.all) return { why: `The city keeps ${LIMITS.all} models at most. Delete one first.` };
    fs.writeFileSync(this.path(id) + '.new', raw); fs.renameSync(this.path(id) + '.new', this.path(id)); this.list[id] = { name: text(name, 30) || 'Model', by, from: src, at: Date.now(), size: raw.length, ...r.info }; this.save(); return { id };
  }
  drop(id) { if (!this.has(id)) return false; fs.rmSync(this.path(id), { force: true }); delete this.list[id]; this.save(); return true; }
}
