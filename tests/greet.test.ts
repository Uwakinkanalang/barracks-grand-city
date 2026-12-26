import * as THREE from 'three';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProfile, profile, settings } from '../src/core/store';
import { Company, HANDS_APART } from '../src/game/company';
import { Fight } from '../src/game/fight';
import { Remote, STANCES } from '../src/net/net';
import { Rig, eyesOf, lookFrom, palmsOf, showsWeapon, type CharView, type Stance } from '../src/render/characters';
import { grasp, lay } from '../src/render/limbs';
import { drawn, setup } from './people';

beforeAll(setup); beforeEach(() => { profile.setState(newProfile(), true); settings.setState({ calm: false }); });
const V = () => new THREE.Vector3(), body = (gender: number) => lookFrom({ ...newProfile().look, outfit: 'street', gender: gender as 0 });
/** Two people face to face, `gap` apart, after holding a pose for a while. */
const pair = (stance: Stance, gap: number, a: number, b: number): [CharView, CharView] => [0, 1].map((i) => { const rig = new Rig(); rig.stance = stance; for (let k = 0; k < 150; k++) rig.update(1 / 60); return { x: 0, y: 0, z: i ? gap : 0, heading: i ? Math.PI : 0, rig, look: body(i ? b : a) }; }) as [CharView, CharView];
const palms = (c: CharView) => { const r = V(), l = V(); palmsOf(c, r, l, V(), V()); return [r, l]; };

describe('the poses', () => {
  it.each([[0, 0], [0, 1], [1, 1]])('a hug puts both hands on the other one\'s back, for builds %s and %s', (a, b) => { const [A, B] = pair('hug', 0.3, a, b); for (const [c, s, z0] of [[A, 1, 0.3], [B, -1, 0]] as const) for (const q of palms(c)) { const past = (q.z - z0) * s; expect(past).toBeGreaterThan(0.06); expect(past).toBeLessThan(0.24); expect(Math.abs(q.x)).toBeLessThan(0.24); expect(q.y).toBeGreaterThan(0.95); expect(q.y).toBeLessThan(1.5); } });
  it.each([[0, 1], [1, 1]])('faces come close for a kiss, but do not run into each other, for builds %s and %s', (a, b) => { const [A, B] = pair('kiss', 0.4, a, b); if (a !== b) { B.rig.tiptoe = 1; for (let k = 0; k < 90; k++) B.rig.update(1 / 60); } const e = eyesOf(A, V(), V()).clone(), f = eyesOf(B, V(), V()).clone(); expect(e.distanceTo(f)).toBeGreaterThan(0.04); expect(e.distanceTo(f)).toBeLessThan(0.27); const front = (c: CharView, s: number) => Math.max(...drawn(c, c.look.gender ? 'headf' : 'head').map((p) => p[2] * s)); expect(front(A, 1) + front(B, -1)).toBeLessThan(0.075); /* noses pass each other */ const mouth = (c: CharView) => { const p = drawn(c, c.look.gender ? 'headf' : 'head'), a = eyesOf(c, V(), V()), s = c.heading ? -1 : 1; return p.filter((q) => q[1] < a.y - 0.05 && q[1] > a.y - 0.09).reduce((m, q) => (q[2] * s > m[2] * s ? q : m)); }, l = mouth(A), n = mouth(B); expect(Math.hypot(l[0] - n[0], l[1] - n[1], l[2] - n[2])).toBeLessThan(0.05); });
  it('nobody holds up an arm for a rifle that is put away while walking hand in hand', () => { const arm = (w: 'fists' | 'rifle') => { const r = new Rig(); r.weapon = w; r.clasp = 1; for (let k = 0; k < 90; k++) r.update(1 / 60); return r.a[24]; }; expect(arm('rifle')).toBeCloseTo(arm('fists'), 1); });
  it('hands meet when two people walk side by side', () => {
    const [A, B] = [1, -1].map((clasp, i) => { const rig = new Rig(); rig.clasp = clasp as 1; rig.speed = 1.8; rig.phase = 1; return { x: i ? HANDS_APART : 0, y: 0, z: 0, heading: 0, rig, look: body(i) } as CharView; }); let worst = 0; for (let k = 0; k < 200; k++) { B.rig.phase = A.rig.phase; for (const c of [A, B]) c.rig.update(1 / 60); if (k > 60) worst = Math.max(worst, palms(A)[1].distanceTo(palms(B)[0])); } expect(worst).toBeLessThan(0.075);
  });
  it('are seen by everyone, without a weapon in the hand', () => { for (const s of ['hug', 'kiss'] as Stance[]) { expect(STANCES.has(s)).toBe(true); const r = new Rig(); r.weapon = 'bat'; r.stance = s; expect(showsWeapon(r)).toBe(false); } });
});

/** The player and one other person, with everything else left out. */
function street() {
  const quiet = () => new Proxy({}, { get: () => () => {} }) as any, sent: any[] = [], toasts: string[] = [], p: any = { x: 0, y: 0, z: 200, pos: V().set(0, 0, 200), heading: 0, speed: 0, alive: true, stance: 'ground', vehicle: null, aboard: null, interior: null, busy: false, pin: null, carry: false, rig: new Rig(), stroll: null };
  const g: any = { player: p, npcs: [], mode: 'play', time: 0, fx: quiet(), audio: quiet(), hud: { toast: (t: string) => toasts.push(t), strikes: quiet() }, menus: { panel: vi.fn(), close: vi.fn(), open: '' }, tasks: { now: null, start: vi.fn(), cancel: vi.fn() }, phys: { cast: () => -1 }, surface: () => 0 };
  g.net = { on: true, me: 'me', here: '', people: new Map(), remotes: new Map(), send: (m: any) => sent.push(m), nameOf: (id: string) => id }; g.fight = new Fight(g); const C = (g.company = new Company(g)), r = new Remote(g, 'Bruno', 'Bruno', newProfile().look); r.z = 201.5; r.hp = 100; g.net.remotes.set('Bruno', r); g.net.people.set('Bruno', { id: 'Bruno', name: 'Bruno', on: true });
  const prompts = () => { const l: { key: string; text: string; act: () => void }[] = []; C.prompts((key, text, act) => l.push({ key, text, act }), () => false); return l; };
  return { g, p, C, r, sent, toasts, prompts, run: (s: number) => { for (let t = 0; t < s; t += 1 / 60) C.update(1 / 60); } };
}
describe('greeting someone', () => {
  it('is offered next to another player on foot, but not from afar, in a car or in the middle of a fight', () => { const s = street(); expect(s.prompts().map((q) => q.text)).toEqual(['Greet Bruno']); s.r.z = 204; expect(s.prompts()).toEqual([]); s.r.z = 201.5; s.r.car = {} as any; expect(s.prompts()).toEqual([]); s.r.car = null; s.C.hear({ from: 'Bruno', to: 'x', w: 'fists', d: 1, x: 0, z: 1, push: 0, lift: 0, stun: 0 }); expect(s.prompts()).toHaveLength(1); s.p.struck = () => {}; s.C.hear({ from: 'Bruno', to: 'me', w: 'fists', d: 1, x: 0, z: 1, push: 0, lift: 0, stun: 0 }); expect(s.prompts()).toEqual([]); });
  it('asks before anything happens', () => { const s = street(); s.prompts()[0].act(); const rows = s.g.menus.panel.mock.calls[0][0].rows(); expect(rows.map((r: any) => r.label)).toEqual(['Hug', 'Kiss', 'Hold hands']); rows[0].act(); expect(s.sent).toEqual([{ t: 'greet', to: 'Bruno', kind: 'hug' }]); expect(s.g.tasks.start).not.toHaveBeenCalled(); });
  it('walks to the spot first, then holds the pose for a moment', () => { const s = street(); s.C.greet({ kind: 'hug', with: 'Bruno', x: 0, z: 200.6, h: 0, wait: 0.8 }); expect(s.p.stroll).toMatchObject({ x: 0, z: 200.6, h: 0 }); s.p.z = 200.6; s.r.z = 200.96; s.run(0.7); expect(s.g.tasks.start).not.toHaveBeenCalled(); s.run(0.2); expect(s.p.stroll).toBeNull(); const d = s.g.tasks.start.mock.calls[0][0]; expect(d.pin).toMatchObject({ x: 0, z: 200.6, h: 0, stance: 'hug' }); expect(d.secs).toBeGreaterThan(1.5); expect(d.secs).toBeLessThan(5); d.done(1); /* and then a step back */ expect(s.p.stroll.z).toBeLessThan(200.35); expect(s.p.stroll.h).toBe(0); });
  it('nobody hugs the air when something kept the other one away', () => { const s = street(); s.C.greet({ kind: 'kiss', with: 'Bruno', x: 0, z: 200.6, h: 0, wait: 0.5 }); s.p.z = 200.6; s.r.z = 206; s.run(0.8); expect(s.g.tasks.start).not.toHaveBeenCalled(); expect(s.p.stroll).toBeNull(); expect(s.toasts).toHaveLength(1); });
});
describe('walking hand in hand', () => {
  it('puts the one who is led at the left side of the other, wherever they turn', () => { const s = street(); s.C.tied({ tie: 'hand:Bruno' }); expect(s.C.hand).toBe(true); s.r.heading = Math.PI / 2; for (let i = 0; i < 120; i++) s.C.lead(1 / 60); const q = s.C.lead(1 / 60)!; expect(q.x).toBeCloseTo(0, 1); expect(q.z).toBeCloseTo(201.5 - HANDS_APART, 1); expect(q.h).toBeCloseTo(Math.PI / 2, 1); });
  it('goes behind them where it is too narrow', () => { const s = street(); s.C.tied({ tie: 'hand:Bruno' }); s.r.heading = 0; s.g.phys.cast = () => 0.3; for (let i = 0; i < 200; i++) s.C.lead(1 / 60); const q = s.C.lead(1 / 60)!; expect(q.z).toBeLessThan(201.5 - HANDS_APART * 0.8); expect(Math.abs(q.x)).toBeLessThan(0.35); });
  it('nobody is too short for a kiss: they stand on their toes', () => { const s = street(); s.p.look = { scale: 1 }; s.r.look.scale = 0.955; for (const r of [s.p.rig, s.r.rig]) r.stance = 'kiss'; s.r.x = 0; s.r.z = 200.4; s.C.arrange(1 / 60); expect(s.r.rig.tiptoe).toBeGreaterThan(0.8); expect(s.p.rig.tiptoe).toBe(0); });
  it('can be ended by either side', () => { const s = street(); s.C.tied({ tie: 'hand:Bruno' }); expect(s.prompts().map((q) => q.text)).toEqual(['Let go of Bruno']); s.prompts()[0].act(); expect(s.sent).toEqual([{ t: 'loose' }]); expect(s.C.hand).toBe(false); const t = street(); t.C.tied({ led: 'Bruno' }); expect(t.C.hand).toBe(false); expect(t.C.led).toBe('Bruno'); expect(t.prompts().map((q) => q.text)).toEqual(['Let go of Bruno']); t.C.tied({ led: '' }); expect(t.prompts().map((q) => q.text)).toEqual(['Greet Bruno']); });
  it('draws the one the player leads right beside them', () => { const s = street(); s.C.tied({ led: 'Bruno' }); s.r.tie = 'hand:me'; s.p.heading = 0; for (let i = 0; i < 240; i++) { s.r.x = 5; s.r.z = 190; s.C.place(s.r, 1 / 60); } expect(s.r.x).toBeCloseTo(HANDS_APART, 1); expect(s.r.z).toBeCloseTo(200, 1); expect(s.r.rig.clasp).toBe(-1); });
});
describe('a hand', () => {
  it('can be laid flat with the fingers pointing one way and the palm facing another', () => { for (const i of [0, 1] as const) { const rig = new Rig(); rig.a.fill(0); rig.a[6] = 0.2; grasp(rig.a, i, [i ? -0.1 : 0.1, 0.3, 0.4], [i ? -1 : 1, 0, 0]); lay(rig.a, i, [i ? 1 : -1, -0.2, 0], [0, 0, -1]); const c: CharView = { x: 0, y: 0, z: 0, heading: 0, rig, look: body(0) }, r = V(), l = V(), fr = V(), fl = V(); palmsOf(c, r, l, fr, fl); expect((i ? fr : fl).z).toBeLessThan(-0.97); } });
});
