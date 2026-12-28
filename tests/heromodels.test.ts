// @ts-nocheck: the project has no Node type definitions, and only these tests need them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, Models, inspect } from '../server/models.mjs';
import { KEYS, NAMES, pack, person } from './glb.mjs';

const why = (b) => inspect(b).why || '';
describe('a 3D model that somebody sends', () => {
  it.each(Object.keys(NAMES))('is taken when it is a person with a skeleton, named the %s way', (k) => {
    const r = inspect(person({ names: NAMES[k] })); expect(r.why).toBeUndefined(); expect(r.info.tris).toBe(KEYS.length * 12); expect(r.info.bones.hips).toBe(KEYS.indexOf('hips'));
    for (const b of ['spine', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'neck', 'clavL', 'clavR']) expect(r.info.bones[b], b).toBe(KEYS.indexOf(b));
  });
  it('finds the hips by the legs when nothing is called that', () => { const r = inspect(person({ tweak: (j) => { j.nodes[0].name = 'Bone_7'; } })); expect(r.info.bones.hips).toBe(0); });
  it('is not confused by fingers, twist bones and helpers', () => { const r = inspect(person({ tweak: (j) => { const add = (n, p) => { j.nodes.push({ name: n }); const i = j.nodes.length - 1; (j.nodes[p].children ||= []).push(i); j.skins[0].joints.unshift(i); j.accessors[4].count++; j.bufferViews[4] = { ...j.bufferViews[3], byteLength: j.accessors[4].count * 64 }; }; add('mixamorig:LeftHandIndex1', KEYS.indexOf('handL')); add('upperarm_twist_01_l', KEYS.indexOf('armL')); add('mixamorig:HeadTop_End', KEYS.indexOf('head')); add('mixamorig:LeftToeBase', KEYS.indexOf('footL')); } })); expect(r.why).toBeUndefined(); expect(r.info.bones.handL).toBe(KEYS.indexOf('handL')); expect(r.info.bones.armL).toBe(KEYS.indexOf('armL')); expect(r.info.bones.head).toBe(KEYS.indexOf('head')); expect(r.info.bones.footL).toBe(KEYS.indexOf('footL')); });
  it('says what is wrong with other kinds of files, and what to do instead', () => {
    expect(why(Buffer.from('Kaydara FBX Binary  \0 and so on and so on'))).toMatch(/FBX.*GLB/); expect(why(Buffer.from('{"asset":{"version":"2.0"},"scene":0}'))).toMatch(/one GLB file/); expect(why(Buffer.from('# Blender OBJ\nv 0 0 0 and more text'))).toMatch(/GLB/); expect(why(Buffer.alloc(0))).toMatch(/GLB/); expect(why(Buffer.from('PK\x03\x04 something in a zip file here'))).toMatch(/GLB/); expect(why(null)).toMatch(/GLB/);
  });
  it('is refused when it is cut off, or points outside itself', () => {
    const b = person(); expect(why(b.subarray(0, b.length - 400))).toMatch(/damaged/); expect(why(b.subarray(0, 30))).toMatch(/damaged/); const bad = (f) => why(person({ tweak: f }));
    expect(bad((j) => { j.accessors[0].count = 1e6; })).toMatch(/damaged/); expect(bad((j) => { j.accessors[0].byteOffset = -4; })).toMatch(/damaged/); expect(bad((j) => { j.bufferViews[0].byteLength = 1e9; })).toMatch(/damaged/); expect(bad((j) => { j.nodes[3].children = [0]; })).toMatch(/damaged/); expect(bad((j) => { j.nodes[0].children = [99]; })).toMatch(/damaged/); expect(bad((j) => { j.skins[0].joints = [77]; })).toMatch(/damaged/); expect(bad((j) => { j.meshes = 'x'; })).toMatch(/damaged/); expect(bad((j) => { j.accessors[3].bufferView = 2; })).toMatch(/damaged/);
  });
  it('never reaches out to other files or addresses', () => { const bad = (f) => why(person({ tweak: f })); expect(bad((j) => { j.images = [{ uri: 'https://example.test/x.png' }]; })).toMatch(/inside the file/); expect(bad((j) => { j.images = [{ uri: 'data:image/png;base64,AAAA' }]; })).toMatch(/inside the file/); expect(bad((j) => { j.buffers = [{ uri: 'model.bin', byteLength: 10 }]; })).toMatch(/one GLB file/); });
  it('says when it is packed in a way the game cannot open', () => { for (const [e, n] of [['KHR_draco_mesh_compression', 'Draco'], ['EXT_meshopt_compression', 'Meshopt'], ['KHR_texture_basisu', 'KTX2'], ['VENDOR_odd', 'VENDOR_odd']]) expect(why(person({ tweak: (j) => { j.extensionsRequired = j.extensionsUsed = [e]; } }))).toMatch(new RegExp(n)); expect(why(person({ tweak: (j) => { j.extensionsRequired = ['KHR_materials_unlit', 'KHR_texture_transform']; } }))).toBe(''); });
  it('needs a skeleton of a person, and names the bones that are missing', () => {
    expect(why(person({ tweak: (j) => { delete j.skins; delete j.nodes.at(-1).skin; } }))).toMatch(/no skeleton/); expect(why(person({ tweak: (j) => { for (const n of j.nodes) if (/Hand$/.test(n.name)) n.name = 'thing'; } }))).toMatch(/left hand.*right hand/); expect(why(person({ tweak: (j) => { for (const [i, n] of j.nodes.entries()) n.name = 'Bone' + i; } }))).toMatch(/skeleton of a person/);
    expect(why(person({ tweak: (j) => { const h = KEYS.indexOf('foreL'), a = j.nodes[KEYS.indexOf('armL')]; a.children = []; j.nodes[0].children.push(h); } })), 'an arm that is not one').toMatch(/left forearm/);
  });
  it('may not be heavier than a weak phone can take', () => {
    expect(why(person({ times: Math.ceil(LIMITS.tris / (KEYS.length * 12)) + 1 }))).toMatch(/triangles/); expect(why(Buffer.concat([person(), Buffer.alloc(LIMITS.bytes)]))).toMatch(/MB/); const png = (w, h) => (j) => { j.images = [{ mimeType: 'image/png', bufferView: j.bufferViews.length }]; j.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: 33 }); return j; };
    const withPic = (w, h) => { const b = person({ tweak: png(w, h) }), at = 20 + b.readUInt32LE(12) + 8; Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b, at); b.writeUInt32BE(w, at + 16); b.writeUInt32BE(h, at + 20); return b; }; expect(why(withPic(1024, 1024))).toBe(''); expect(why(withPic(4096, 4096))).toMatch(/4096.*2048/); expect(why(person({ tweak: png(8, 8) })), 'not a picture at all').toMatch(/picture/);
    expect(why(person({ tweak: (j) => { j.meshes[0].primitives = Array.from({ length: LIMITS.meshes + 1 }, () => ({ ...j.meshes[0].primitives[0] })); } }))).toMatch(/separate parts/);
  });
});
describe('where the city keeps them', () => {
  let dir; beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-models-')); }); afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const mine = { by: 'p1', name: 'Bob', right: true, from: 'I made it' };
  it('keeps a model with who sent it and where it is from, also after a restart', () => { const m = new Models(dir), r = m.keep(person(), mine); expect(r.id).toMatch(/^[a-f0-9]{20}$/); expect(m.list[r.id]).toMatchObject({ by: 'p1', name: 'Bob', from: 'I made it' }); const n = new Models(dir); expect(n.has(r.id)).toBe(true); expect(n.list[r.id]).toMatchObject({ name: 'Bob', tris: KEYS.length * 12 }); expect(n.list[r.id].bones.hips).toBe(0); expect(fs.readFileSync(n.path(r.id)).equals(person())).toBe(true); });
  it('takes nothing without the word that they have the right to use it', () => { const m = new Models(dir); expect(m.keep(person(), { ...mine, right: undefined }).why).toMatch(/right to use/); expect(m.keep(person(), { ...mine, from: ' ' }).why).toMatch(/where it is from/i); expect(Object.keys(m.list)).toEqual([]); });
  it('keeps the same model once, and only so many', () => { const m = new Models(dir), a = m.keep(person(), mine); expect(m.keep(person(), { ...mine, name: 'Again' }).id).toBe(a.id); expect(Object.keys(m.list).length).toBe(1); for (let i = 1; i < LIMITS.all; i++) expect(m.keep(person({ size: 1 + i / 100 }), mine).id).toBeTruthy(); expect(m.keep(person({ size: 9 }), mine).why).toMatch(/Delete one/); });
  it('deletes one, and is not led astray by a made-up name', () => { const m = new Models(dir), { id } = m.keep(person(), mine); for (const s of ['../list', '', null, 'toString', id + '/..']) { expect(m.has(s)).toBe(false); expect(m.drop(s)).toBe(false); } expect(m.drop(id)).toBe(true); expect(m.has(id)).toBe(false); expect(fs.existsSync(m.path(id))).toBe(false); expect(new Models(dir).has(id)).toBe(false); });
});
