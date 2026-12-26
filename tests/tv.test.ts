import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cleanShow, frameOf, moment, siteOf, tune } from '../server/tv.mjs';
import { onto, page, type Spot } from '../src/render/onto';

const ID = 'aqz-KE-bpKQ', yt = (o = {}) => ({ show: { k: 'youtube', v: ID, ...o }, at: 0 });
describe('reading a pasted link', () => {
  it.each([`https://www.youtube.com/watch?v=${ID}`, `http://youtube.com/watch?v=${ID}&feature=share`, `youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=abc`, `https://m.youtube.com/watch?app=desktop&v=${ID}`, `https://music.youtube.com/watch?v=${ID}`, `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}?feature=shared`, `https://www.youtube.com/embed/${ID}`, `  https://youtu.be/${ID}  `])('finds the video in %s', (l) => { expect(tune(l)).toEqual(yt()); });
  it('starts where the link says', () => { expect(tune(`https://youtu.be/${ID}?t=95`).at).toBe(95); expect(tune(`https://www.youtube.com/watch?v=${ID}&t=1h2m3s`).at).toBe(3723); expect(tune(`https://www.youtube.com/watch?v=${ID}&start=12`).at).toBe(12); expect(tune(`https://youtu.be/${ID}?t=-5`).at).toBe(0); });
  it('keeps a playlist, but not a private or made-up one', () => { const PL = 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'; expect(tune(`https://www.youtube.com/watch?v=${ID}&list=${PL}&index=2`)).toEqual(yt({ list: PL })); expect(tune(`https://www.youtube.com/playlist?list=${PL}`)).toEqual({ show: { k: 'youtube', v: '', list: PL }, at: 0 }); expect(tune(`https://www.youtube.com/watch?v=${ID}&list=WL`)).toEqual(yt()); });
  it('knows Vimeo, Twitch and plain video files', () => {
    expect(tune('https://vimeo.com/76979871').show).toEqual({ k: 'vimeo', v: '76979871' }); expect(tune('https://vimeo.com/76979871/8272103f6e').show).toEqual({ k: 'vimeo', v: '76979871', h: '8272103f6e' }); expect(tune('https://player.vimeo.com/video/76979871?h=8272103f6e').show).toEqual({ k: 'vimeo', v: '76979871', h: '8272103f6e' });
    expect(tune('https://www.twitch.tv/Barracks_Live').show).toEqual({ k: 'twitch', v: 'barracks_live' }); expect(tune('twitch.tv/videos/123456789').show).toEqual({ k: 'twitch', v: 'videos/123456789' }); expect(tune('https://clips.twitch.tv/FunnyClipName-abc_1').show).toEqual({ k: 'twitch', v: 'clip/FunnyClipName-abc_1' });
    expect(tune('https://example.com/films/my%20film.mp4?x=1').show).toEqual({ k: 'file', v: 'https://example.com/films/my%20film.mp4?x=1' }); expect(tune('example.com/a.webm').show).toEqual({ k: 'file', v: 'https://example.com/a.webm' });
  });
  it.each([['', /paste/i], ['cat videos', /link/i], ['https://www.youtube.com/@someone', /open the video/i], ['https://www.youtube.com/results?search_query=cats', /open the video/i], ['https://www.netflix.com/watch/1', /YouTube, Vimeo/], ['http://example.com/a.mp4', /https/], ['javascript:alert(1)', /link/i], ['https://user:pass@example.com/a.mp4', /password/], ['https://192.168.1.1/a.mp4', /address/], ['https://localhost/a.mp4', /address/], ['https://[::1]/a.mp4', /address/], ['https://nas.local/a.mp4', /address/], ['https://example.com/' + 'a'.repeat(600) + '.mp4', /long/]])('says what is wrong with "%s"', (l, why) => { const r = tune(l); expect(r.show).toBeUndefined(); expect(r.why).toMatch(why); });
});
describe('what one player may send to another', () => {
  it('rebuilds every kind field by field', () => { for (const l of [`https://youtu.be/${ID}`, 'https://vimeo.com/76979871/8272103f6e', 'twitch.tv/barracks_live', 'https://example.com/a.mp4']) { const s = tune(l).show!; expect(cleanShow({ ...s, evil: '<b>' })).toEqual(s); } });
  it.each([null, 5, {}, { k: 'youtube', v: '"><script>' }, { k: 'youtube', v: '' }, { k: 'youtube', v: ID, list: '../x' }, { k: 'vimeo', v: '1/../2' }, { k: 'twitch', v: 'a?b=c' }, { k: 'file', v: 'https://10.0.0.1/a.mp4' }, { k: 'file', v: 'javascript:1//.mp4' }, { k: 'iframe', v: 'https://example.com' }, { k: 'constructor', v: 'x' }])('refuses %j', (o) => { expect(cleanShow(o)).toBeNull(); });
});
describe('the address of the player', () => {
  const src = (l: string, at = 0) => new URL(frameOf(tune(l).show!, { at, host: 'game.example', origin: 'https://game.example' }));
  it('plays YouTube without its cookies, at the right moment', () => { const u = src(`https://youtu.be/${ID}`, 61.7); expect(u.origin + u.pathname).toBe('https://www.youtube-nocookie.com/embed/' + ID); expect(Object.fromEntries(u.searchParams)).toMatchObject({ autoplay: '1', enablejsapi: '1', start: '61', origin: 'https://game.example', playsinline: '1' }); });
  it('plays a whole playlist', () => { const u = src('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'); expect(u.pathname).toBe('/embed/videoseries'); expect(u.searchParams.get('list')).toBe('PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'); });
  it('tells Twitch where it is shown', () => { expect(src('twitch.tv/barracks_live').searchParams.get('parent')).toBe('game.example'); expect(src('twitch.tv/barracks_live').searchParams.get('channel')).toBe('barracks_live'); expect(src('twitch.tv/videos/12', 3723).searchParams.get('time')).toBe('1h2m3s'); expect(src('https://clips.twitch.tv/Abc').hostname).toBe('clips.twitch.tv'); });
  it('names the site a video comes from', () => { expect(siteOf(tune('https://cdn.example.com/a.mp4').show!)).toBe('cdn.example.com'); expect(siteOf(tune(`https://youtu.be/${ID}`).show!)).toBe('YouTube'); });
});
describe('keeping everyone at the same moment', () => {
  it('moves on while it plays and stands still while paused', () => { expect(moment({ pos: 10, paused: false, since: 1000 }, 6000)).toBe(15); expect(moment({ pos: 10, paused: true, since: 1000 }, 6000)).toBe(10); expect(moment({ pos: 10, paused: false, since: 9000 }, 6000)).toBe(10); });
});
describe('laying a flat picture over the screen', () => {
  const at = (m: number[], x: number, y: number) => { const w = m[3] * x + m[7] * y + m[15]; return { x: (m[0] * x + m[4] * y + m[12]) / w, y: (m[1] * x + m[5] * y + m[13]) / w, w }; };
  /** A 1.6 by 0.9 m screen at the origin facing +z, seen by a camera at `eye` that is turned by `yaw`. */
  const see = (eye: number[], yaw: number) => { const c = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 50); c.position.set(eye[0], eye[1], eye[2]); c.rotation.y = yaw; c.updateMatrixWorld(); return { c, m: onto(1280, 720, ...([[-0.8, 0.45], [0.8, 0.45], [-0.8, -0.45]].map(([x, y]) => page(c, x, y, 0, 1600, 900)) as [Spot, Spot, Spot])) }; };
  it.each([[[0, 0, 3], 0], [[1.5, 0.4, 2], 0.6], [[-2, -0.2, 1.2], -1], [[0.5, 0.1, 0.4], 0]] as [number[], number][])('puts every corner where the camera sees it, from %j', (eye, yaw) => { const { c, m } = see(eye, yaw); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1], [0.3, 0.7]]) { const p = new THREE.Vector3(-0.8 + u * 1.6, 0.45 - v * 0.9, 0).project(c), q = at(m!, u * 1280, v * 720); expect(q.x).toBeCloseTo(((p.x + 1) / 2) * 1600, 2); expect(q.y).toBeCloseTo(((1 - p.y) / 2) * 900, 2); } });
  it('still shows the rest when one side of the screen is behind the camera', () => { const { m } = see([-0.7, 0, 0.25], -1.35); expect(at(m!, 1280, 360).w).toBeGreaterThan(0); expect(at(m!, 0, 360).w).toBeLessThan(0); });
  it('gives up when all of it is behind the camera, or it faces away', () => { expect(see([0, 0, 3], Math.PI).m).toBeNull(); expect(see([0, 0, -3], Math.PI).m).toBeNull(); });
});
