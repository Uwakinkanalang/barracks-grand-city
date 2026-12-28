import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile } from '../src/core/store';
import { Mirror, partAt } from '../src/game/mirror';
import fs from 'node:fs';
import { BODY, EYE_COLORS, FACES, SLIDERS, loadFaces, shift } from '../src/render/faces';
import { SKINS, lookFrom } from '../src/render/characters';
import { FIGURE, GROUPS, TONES, chance } from '../src/ui/parts';
// @ts-ignore: plain JavaScript, used by the server
import { cleanLook } from '../server/clean.mjs';

let panel: any = null, W = 1280, H = 720;
beforeEach(() => { profile.setState(newProfile(), true); panel = null; vi.stubGlobal('document', { querySelector: () => panel, createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }) }) }); size(1280, 720); });
const size = (w: number, h: number) => { W = w; H = h; vi.stubGlobal('innerWidth', w); vi.stubGlobal('innerHeight', h); };
function studio() {
  const cam = new THREE.PerspectiveCamera(60, W / H, 0.05, 500), g: any = { mode: 'creator', creatorYaw: 0, cam: { cam, pos: new THREE.Vector3(), yaw: 0 }, canvas: { width: W, height: H } }, pos = new THREE.Vector3(-160, 0.1, 338);
  g.player = { x: -160, y: 0.1, z: 338, pos, heading: 0, clothes: lookFrom(profile.getState().look), get look() { return this.clothes; }, refreshLook: vi.fn(() => { g.player.clothes = lookFrom({ ...profile.getState().look, ...g.mirror.bare }); }) }; g.mirror = new Mirror(g); return { g, cam, M: g.mirror as Mirror, run: (n = 90) => { for (let i = 0; i < n; i++) g.mirror.aim(1 / 60); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); } };
}
/** Where a height above the feet shows up on the screen, in pixels. */
const onScreen = (s: ReturnType<typeof studio>, y: number) => { const v = new THREE.Vector3(-160, 0.1 + y, 338).project(s.cam); return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }; };

describe('the parts a character is made of', () => {
  it('every slider for the face is on the screen exactly once', () => { const all = GROUPS.flatMap((q) => q.dials.map((d) => d[0])); expect([...all].sort()).toEqual([...SLIDERS].sort()); });
  it('and so is every slider for the body', () => { expect(FIGURE.map((d) => d[0]).sort()).toEqual([...BODY].sort()); });
  it('within a part, every slider has a name of its own', () => { for (const q of GROUPS) expect(new Set(q.dials.map((d) => d[1])).size).toBe(q.dials.length); });
  it('there are more skin tones than before, with the old ones among them, and the server takes all', () => { expect(TONES.length).toBeGreaterThan(SKINS.length); for (const c of SKINS) expect(TONES).toContain(c); for (const skin of TONES) expect(cleanLook({ skin }).skin).toBe(skin); for (const eyes of EYE_COLORS) expect(cleanLook({ eyes }).eyes).toBe(eyes); });
  it('by chance only changes what the open tab is about', () => { const L = profile.getState().look; expect(Object.keys(chance('face', L, []))).toEqual(['face', 'eyes']); expect(Object.keys(chance('body', L, []))).toEqual(['skin', 'body']); expect(Object.keys(chance('hair', L, []))).toEqual(['hair', 'hairColor']); const c = chance('clothes', L, ['fatigue']); expect(c.outfit).toBe('fatigue'); });
  it('and always gives something the server keeps', () => { for (let i = 0; i < 80; i++) { const L = { ...profile.getState().look, ...chance('face', profile.getState().look, []), ...chance('body', profile.getState().look, []), ...chance('hair', profile.getState().look, []) }; expect(cleanLook(L)).toEqual(L); } });
});
describe('the camera while making someone', () => {
  it('shows the whole person first, in the part of the screen the list leaves free', () => { panel = { offsetLeft: 800, offsetTop: 0 }; const s = studio(); s.run(); const a = onScreen(s, 1.8), b = onScreen(s, 0); expect(a.y).toBeGreaterThan(5); expect(b.y).toBeLessThan(H - 5); expect(b.x).toBeGreaterThan(300); expect(b.x).toBeLessThan(500); });
  it('comes close for the face', () => { panel = { offsetLeft: 800, offsetTop: 0 }; const s = studio(); s.M.look('face'); s.run(); const chin = onScreen(s, 1.555), top = onScreen(s, 1.76); expect(chin.y - top.y).toBeGreaterThan(H * 0.4); expect(top.y).toBeGreaterThan(0); expect(chin.y).toBeLessThan(H); });
  it('on a phone held upright the face is above the list', () => { size(390, 844); panel = { offsetLeft: 10, offsetTop: 430 }; const s = studio(); s.M.look('face'); s.run(); const chin = onScreen(s, 1.555), top = onScreen(s, 1.76); expect(top.y).toBeGreaterThan(0); expect(chin.y).toBeLessThan(430); expect(Math.abs(chin.x - 195)).toBeLessThan(40); });
  it('follows someone tall or short', () => { panel = { offsetLeft: 800, offsetTop: 0 }; for (const h of [-100, 100]) { profile.setState((q) => ({ look: { ...q.look, body: [h, 0, 0, 0, 0, 0] } })); const s = studio(); s.M.look('face'); s.run(); const y = onScreen(s, 1.66 * s.g.player.look.scale).y; expect(Math.abs(y - H / 2)).toBeLessThan(H * 0.08); } });
  it('turns them back to the front for another part', () => { const s = studio(); s.g.creatorYaw = 3; s.M.look('face'); expect(s.g.creatorYaw).toBe(0); });
  it('takes hats and glasses off to see the face, and puts them back on', () => { profile.setState((q) => ({ look: { ...q.look, accessory: 1 | 2 | 4 | 32 } })); const s = studio(); s.M.look('face'); s.run(2); expect(s.M.bare).toEqual({ accessory: 4 }); s.M.look('whole'); s.run(2); expect(s.M.bare).toBeNull(); expect(profile.getState().look.accessory).toBe(1 | 2 | 4 | 32); });
  it('leaves the game camera as it was', () => { panel = { offsetLeft: 800, offsetTop: 0 }; const s = studio(); s.run(); expect(s.cam.view?.enabled).toBe(true); s.g.mode = 'play'; s.M.end(); expect(s.cam.view?.enabled).toBe(false); expect(s.M.on).toBe(false); });
  it('changes the person once a picture, however fast a slider moves', () => { const s = studio(); s.run(1); s.g.player.refreshLook.mockClear(); for (let i = 0; i < 20; i++) s.M.changed(); s.run(1); expect(s.g.player.refreshLook).toHaveBeenCalledTimes(1); s.run(1); expect(s.g.player.refreshLook).toHaveBeenCalledTimes(1); });
});
describe('small pictures of the faces', () => {
  const taken = (s: ReturnType<typeof studio>) => { const seen: any[] = [], draw = () => seen.push(s.g.player.look); let n = 0; while (s.M.picture(draw) && n++ < 99); return seen; };
  it('takes one a frame, each with its own face, and leaves the person as they were', () => { const s = studio(), got: number[] = [], own = s.g.player.look; s.run(2); s.M.portraits((i) => got.push(i)); const seen = taken(s); expect(got).toEqual(Array.from({ length: FACES + 1 }, (_, i) => i)); expect(seen[0].face).toBeUndefined(); expect(seen.slice(1).map((l) => l.face[0])).toEqual(got.slice(1)); expect(s.g.player.look.face).toEqual(own.face); });
  it('starts over when the skin changes, without finishing the old ones', () => { const s = studio(), a: number[] = [], b: number[] = []; s.run(2); s.M.portraits((i) => a.push(i)); s.M.picture(() => {}); s.M.portraits((i) => b.push(i)); taken(s); expect(a).toEqual([0]); expect(b.length).toBe(FACES + 1); });
});
describe('small pictures of heroes', () => {
  const setup = (state: Record<string, string>) => { const s = studio(); s.g.fitting = { guise: null, front: 0 }; s.g.chars = { avatars: { state: (m: any) => state[m.id] } }; s.run(2); return s; }, shape = (id: string): any => ({ hero: { id }, form: { id, model: { id, high: 1.8, bones: {} } } }), plain = (id: string): any => ({ hero: { id }, form: { id } });
  it('waits for a 3D model that is still on its way, and takes the others first', () => { const st: Record<string, string> = { a: 'soon', b: 'here' }, s = setup(st), got: string[] = []; for (const q of [shape('a'), plain('c'), shape('b')]) s.M.portrait(q, () => got.push(q.form.id)); for (let i = 0; i < 6; i++) s.M.picture(() => {}); expect(got).toEqual(['c', 'b']); expect(s.M.picture(() => {}), 'nothing to do for now').toBe(false); st.a = 'here'; s.M.picture(() => {}); expect(got).toEqual(['c', 'b', 'a']); expect(s.g.fitting.guise).toBeNull(); });
  it('does not wait for one that cannot be opened', () => { const s = setup({ a: 'bad' }), got: string[] = []; s.M.portrait(shape('a'), () => got.push('a')); s.M.picture(() => {}); expect(got).toEqual(['a']); });
});
describe('tapping the face', () => {
  it('finds the part that was meant', () => { panel = { offsetLeft: 800, offsetTop: 0 }; const s = studio(); s.M.look('face'); s.run(); const p = s.g.player, at = (x: number, y: number, z: number) => { const c = Math.cos(p.heading), q = Math.sin(p.heading), v = new THREE.Vector3(p.x + x * c + z * q, p.y + y, p.z - x * q + z * c).project(s.cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as const; };
    expect(partAt(s.g, ...at(0.0315, 1.68, 0.087))).toBe('eyes'); expect(partAt(s.g, ...at(0, 1.645, 0.115))).toBe('nose'); expect(partAt(s.g, ...at(0.01, 1.607, 0.1))).toBe('mouth'); expect(partAt(s.g, ...at(0, 1.57, 0.095))).toBe('jaw'); expect(partAt(s.g, 5, 5)).toBeNull(); });
  it('knows that the mouth of another face sits elsewhere', async () => {
    const b = fs.readFileSync(new URL('../src/assets/faces.bin', import.meta.url)), real = globalThis.fetch; globalThis.fetch = (async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })) as never; await loadFaces('faces'); globalThis.fetch = real;
    panel = { offsetLeft: 800, offsetTop: 0 }; for (let f = 1; f <= FACES; f++) for (const gender of [0, 1]) { profile.setState((o) => ({ look: { ...o.look, gender: gender as 0 | 1, face: [f, ...SLIDERS.map(() => 0)] } })); const s = studio(), p = s.g.player, face = p.look.face; s.M.look('face'); s.run();
      for (const [part, x, y, z] of [['mouth', 0, 1.607, 0.1], ['nose', 0, 1.644, 0.115], ['jaw', 0, 1.572, 0.092]] as const) { const m = shift(face, gender, x, y, z), k = p.look.scale, c = Math.cos(p.heading), q = Math.sin(p.heading), v = new THREE.Vector3(p.x + (m[0] * c + (z + m[2]) * q) * k, p.y + (y + m[1]) * k, p.z + ((z + m[2]) * c - m[0] * q) * k).project(s.cam); expect(partAt(s.g, ((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H), `${part} of face ${f}`).toBe(part); } } });
});
