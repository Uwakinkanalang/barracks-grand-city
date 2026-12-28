import { describe, expect, it } from 'vitest';
import { PRESETS, sharpness } from '../src/game/presets';
import { Pace, guess, type Device } from '../src/core/power';
import { Detail, carLevel } from '../src/render/detail';
import { defaultSettings, mergeSettings } from '../src/core/store';

const pc: Device = { gpu: '', cores: 8, memory: 8, touch: false }, on = (gpu: string, o: Partial<Device> = {}) => guess({ ...pc, gpu, ...o });
describe('choosing the graphics for a device', () => {
  it('goes by the graphics card of a computer', () => {
    expect(on('ANGLE (NVIDIA, NVIDIA GeForce GT 1030 (0x00001D01) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(on('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('low'); expect(on('ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)')).toBe('low');
    expect(on('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe('high'); expect(on('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe('lite'); expect(on('')).toBe('medium');
  });
  it('is careful with phones and old computers', () => {
    const phone = { touch: true, cores: 8, memory: 4 }; expect(on('Mali-G52 MC2', phone)).toBe('low'); expect(on('Adreno (TM) 610', phone)).toBe('low'); expect(on('PowerVR Rogue GE8320', phone)).toBe('lite'); expect(on('Mali-T830', phone)).toBe('lite');
    expect(on('Adreno (TM) 740', phone)).toBe('medium'); expect(on('Apple GPU', phone)).toBe('medium'); expect(on('Mali-G715', phone)).toBe('medium'); expect(on('Mali-G52', { ...phone, memory: 2 })).toBe('lite');
    expect(on('NVIDIA GeForce GT 1030', { cores: 2 })).toBe('low');
  });
  it('goes a step lower when the game keeps running slowly, and stays there if that helped', () => {
    const p = new Pace(); let q = 0; for (let t = 0; t < 30; t += 0.04) if (p.tick(40, 0.04)) { q++; break; } expect(q).toBe(1); p.moved();
    for (let t = 0; t < 60; t += 0.02) expect(p.tick(20, 0.02)).toBe(0);
  });
  it('takes the step back when it did not help, as on a screen that shows 30 pictures a second, and leaves it at that', () => {
    const p = new Pace(); let t = 0; while (!p.tick(33.3, 0.033)) if ((t += 0.033) > 60) throw new Error('never stepped'); p.moved(); let back = 0; for (t = 0; t < 40; t += 0.033) { const s = p.tick(33.3, 0.033); if (s > 0) { back++; p.moved(); } else expect(s).toBe(0); } expect(back).toBe(1);
  });
  it('only calls a step a success once the game really runs better', () => {
    const run = (after: number) => { const p = new Pace(), said: number[] = []; let ms = 45; for (let t = 0; t < 60; t += ms / 1000) { const w = p.tick(ms, ms / 1000); if (w < 0) { p.moved(); ms = after; } if (p.helped()) said.push(t); } return said; };
    const good = run(20); expect(good.length).toBe(1); expect(good[0]).toBeGreaterThan(19); expect(run(45)).toEqual([]);
  });
  it('does not mind a short stutter or a game that runs well', () => { const p = new Pace(); for (let t = 0; t < 60; t += 0.02) expect(p.tick(t % 10 < 2 ? 60 : 17, 0.02)).toBe(0); });
  it('leaves alone what a player chose', () => {
    expect(defaultSettings().auto).toBe(true); expect(mergeSettings({ quality: 'high' }).auto).toBe(false); expect(mergeSettings({ quality: 'medium' }).auto).toBe(true); expect(mergeSettings({ quality: 'low', auto: true }).auto).toBe(true); expect(mergeSettings({ quality: 'medium', auto: false }).auto).toBe(false);
  });
});
describe('a lighter picture', () => {
  it('gets lighter with every step', () => { const o = (['lite', 'low', 'medium', 'high', 'ultra'] as const).map((q) => PRESETS[q]); for (let i = 1; i < o.length; i++) for (const k of ['pr', 'min', 'cars', 'peds', 'props', 'far', 'paint', 'fine'] as const) expect(o[i][k], `${k} ${i}`).toBeGreaterThanOrEqual(o[i - 1][k]); });
  it('is sharper on the small screen of a phone, and as before on a monitor', () => {
    const P = PRESETS; expect(sharpness(P.low, 1, 1920, 1080)).toBeCloseTo(0.7); expect(sharpness(P.medium, 1, 1920, 1080)).toBe(1); expect(sharpness(P.high, 2, 1440, 900)).toBeCloseTo(1.25); expect(sharpness(P.high, 1, 1440, 900)).toBe(1);
    expect(sharpness(P.low, 3, 760, 350)).toBeGreaterThan(0.95); expect(sharpness(P.low, 3, 390, 780)).toBeGreaterThan(0.95); expect(sharpness(P.lite, 2, 640, 340)).toBeGreaterThan(0.8); expect(sharpness(P.ultra, 2, 760, 350)).toBe(2);
    for (const p of Object.values(P)) for (const d of [1, 2, 3]) expect(sharpness(p, d, 760, 350)).toBeGreaterThanOrEqual(p.min);
    const dots = (p: typeof P.low, w: number, h: number) => w * h * sharpness(p, 3, w, h) ** 2; expect(dots(P.low, 850, 390)).toBeLessThan(dots(P.low, 1384, 658));
  });
  it('draws people more simply', () => { const levels = (fine: number) => { const d = new Detail(); d.fine = fine; const near = [2, 2.5, 3, 5, 6, 12, 20]; d.begin(); near.forEach((f) => d.of(f)); d.begin(); return near.map((f) => d.of(f)); }; const full = levels(1), light = levels(0.5); expect(full[0]).toBe(0); expect(light[0]).toBe(1); light.forEach((l, i) => expect(l).toBeGreaterThanOrEqual(full[i])); expect(light.filter((l) => l < 2).length).toBeLessThan(full.filter((l) => l < 2).length); const close = new Detail(); close.fine = 0.5; close.begin(); expect(close.of(1)).toBe(0); });
  it('never needs the finest people on the lowest setting, however close the camera gets', () => { const d = new Detail(); d.fine = PRESETS.lite.fine; d.begin(); expect(d.of(0.3)).toBe(1); d.fine = PRESETS.low.fine; d.begin(); expect(d.of(0.3)).toBe(0); });
  it('draws cars more simply too', () => {
    for (const [far, level] of [[8, 0], [13, 0], [20, 1], [45, 1], [47, 2]]) expect(carLevel(far, false, 1), `${far} m`).toBe(level); expect(carLevel(40, true, 1)).toBe(0); // as it was
    for (const far of [3, 8, 13, 20, 45, 60]) expect(carLevel(far, false, 0.5)).toBeGreaterThanOrEqual(carLevel(far, false, 1)); expect(carLevel(10, false, 0.5)).toBe(1); expect(carLevel(30, false, 0.5)).toBe(2);
    expect(carLevel(7, false, PRESETS.lite.fine), 'the car you drive').toBe(1); expect(carLevel(8, true, PRESETS.lite.fine), 'a door that opens beside you').toBe(0); expect(carLevel(0.8, false, PRESETS.lite.fine), 'from the driver seat').toBe(0);
  });
});
