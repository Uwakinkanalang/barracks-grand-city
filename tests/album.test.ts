import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crop, Post, PART } from '../src/game/photos';
import { Arranger } from '../src/game/decor';
import type { Room, RoomKind } from '../src/world/interiors';
import { album } from '../src/world/pieces';
import { HOMES, furnish } from './rooms';

describe('fitting a photo in a frame', () => {
  it('cuts off what does not fit, a little less at the top where faces are', () => { const c = crop(1000, 3000, 1); expect(c).toMatchObject({ x: 0, w: 1000, h: 1000 }); expect(c.y).toBeGreaterThan(400); expect(c.y).toBeLessThan(1000); expect(crop(3000, 1000, 1)).toMatchObject({ x: 1000, y: 0, w: 1000, h: 1000 }); });
  it.each([[4000, 3000, 1.38], [3000, 4000, 1.38], [100, 100, 0.7], [640, 16, 1.4]])('makes %i by %i the shape %f, never larger than it was', (w, h, a) => { const c = crop(w, h, a); expect(c.w / c.h).toBeCloseTo(a, 1); expect(c.x + c.w).toBeLessThanOrEqual(w + 1e-6); expect(c.y + c.h).toBeLessThanOrEqual(h + 1e-6); expect(Math.max(c.W, c.H)).toBeLessThanOrEqual(640); expect(c.W / c.H).toBeCloseTo(a, 1); });
});

describe('sending a photo to the city', () => {
  const start = (n: number) => { const said: any[] = [], P = new Post((m) => said.push(m)); return { said, P, done: P.send(new Uint8Array(n).map((_, i) => i % 251)) }; };
  it('goes in pieces, the next one only after an answer', async () => { vi.useFakeTimers(); const { said, P, done } = start(PART * 2 + 10); expect(said).toHaveLength(1); expect(said[0]).toMatchObject({ t: 'photo', i: 0, of: 3 }); P.heard({ i: 0 }); await vi.advanceTimersByTimeAsync(300); expect(said).toHaveLength(2); P.heard({ i: 1 }); await vi.advanceTimersByTimeAsync(300); expect(said[2]).toMatchObject({ i: 2, of: 3 }); P.heard({ id: 'abc' }); expect(await done).toEqual({ id: 'abc' }); expect(atob(said.map((m) => m.d).join('')).length).toBe(PART * 2 + 10); for (const m of said) expect(JSON.stringify(m).length).toBeLessThan(8192); vi.useRealTimers(); });
  it('passes on why the city will not have it', async () => { const { P, done } = start(10); P.heard({ why: 'You have 24 photos up.' }); expect(await done).toEqual({ why: 'You have 24 photos up.' }); });
  it('gives up when nobody answers', async () => { vi.useFakeTimers(); const { done } = start(10); await vi.advanceTimersByTimeAsync(20000); expect((await done).why).toMatch(/try again/i); vi.useRealTimers(); });
});

describe('where photos come from', () => {
  const id = '0123456789abcdef0123'; afterEach(() => album.from('')); it.each([['wss://city.example/play', 'https://city.example/photo/'], ['ws://192.168.1.20:5179/play', 'http://192.168.1.20:5179/photo/'], ['', '/photo/']])('is the city that is joined: %s', (u, at) => { album.from(u); expect(album.url(id)).toBe(`${at}${id}.jpg`); });
});

describe('a photo on the wall', () => {
  let rooms: Record<RoomKind, Room>; const pics: any[] = []; beforeAll(async () => { ({ rooms } = await furnish(HOMES)); const d = (globalThis as any).document; vi.stubGlobal('document', { ...d, createElementNS: () => { const img: any = { on: {}, addEventListener: (k: string, f: () => void) => { img.on[k] = f; }, removeEventListener() {} }; pics.push(img); return img; } }); }, 60000);
  it('stays in its frame when that moves, and can be taken out', () => { const P = rooms.house.pieces!, saved: string[] = [], A = new Arranger(P, undefined, (p) => saved.push(p)), id = '0123456789abcdef0123'; P.arrange(''); A.pick('picture1'); A.photo(id); expect(saved.at(-1)).toBe(`picture1,-625,220,6,${id}`); A.move(-6, 3.1); A.drop(); expect(A.at!.photo).toBe(id); expect(saved.at(-1)).toMatch(new RegExp(`,${id}$`)); A.photo(); expect(saved.at(-1)).not.toContain(id); A.undo(); expect(saved.at(-1)).toContain(id); });
  it('is asked for again when it did not arrive', () => { const P = rooms.house.pieces!, plan = 'picture1,-625,220,6,abcdef0123abcdef0123'; pics.length = 0; P.arrange(plan); expect(pics).toHaveLength(1); P.refresh(); expect(pics).toHaveLength(1); pics[0].on.error(new Error('gone')); P.refresh(); expect(pics).toHaveLength(2); });
  it('is not for sofas', () => { const P = rooms.house.pieces!, A = new Arranger(P); P.arrange(''); A.pick('sofa1'); A.photo('0123456789abcdef0123'); expect(P.plan).toBe(''); });
});
