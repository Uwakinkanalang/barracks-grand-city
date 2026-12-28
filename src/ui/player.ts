import { frameOf, quiet, siteOf, type Show } from '../../server/tv.mjs';

/** The size the picture is laid out at before it is fitted onto the television. Video sites choose their quality and the size of their buttons by it. */
export const WIDE = typeof innerWidth === 'number' && innerWidth < 1000 ? 720 : 1280, HIGH = (WIDE * 9) / 16;
const nameOf = (v: string) => { const s = v.split(/[?#]/)[0].split('/').pop() || ''; try { return decodeURIComponent(s).slice(0, 60); } catch { return s.slice(0, 60); } };
/** What a player last said about itself. */
export interface Heard { time: number; paused: boolean; /** Loading, or showing something that is not the video. */ busy: boolean; ended: boolean; live: boolean; title: string; /** The YouTube video that is on, which changes by itself in a playlist. */ video: string; /** Which one that is, counted from 0, and how many there are. */ n: number; of: number }
/** How many videos in a row may fail before a playlist gives up. */
const TRIES = 8;
const TROUBLE: Record<number, string> = { 2: 'That link does not lead to a video.', 5: 'This video cannot play in your browser.', 100: 'That video is private or no longer there.', 101: 'This video may not play on other sites, or it is gone. Try another one.', 150: 'This video may not play on other sites, or it is gone. Try another one.', 153: 'YouTube does not allow this video here. Try another one.' };
/** Where the players that answer live. Nobody else is believed. */
const HOME: Partial<Record<Show['k'], string>> = { youtube: 'https://www.youtube-nocookie.com', vimeo: 'https://player.vimeo.com', tiktok: 'https://www.tiktok.com', streamable: 'https://streamable.com' };
/** What each site calls the same order. */
const WORDS: Partial<Record<Show['k'], Record<'play' | 'pause' | 'seek' | 'volume', string>>> = { youtube: { play: 'playVideo', pause: 'pauseVideo', seek: 'seekTo', volume: 'setVolume' }, vimeo: { play: 'play', pause: 'pause', seek: 'setCurrentTime', volume: 'setVolume' }, streamable: { play: 'play', pause: 'pause', seek: 'setCurrentTime', volume: 'setVolume' }, tiktok: { play: 'play', pause: 'pause', seek: 'seekTo', volume: 'changeVolume' } };
const now = () => performance.now() / 1000;

/** What a video does right now: whether it answered, whether it should be playing, and whether it is. */
export interface Pulse { ready: boolean; want: boolean; going: boolean }
/** Helps a video that should be playing and stands still. Players sometimes get stuck while loading and never recover by themselves. */
export class Nudge {
  private t = 0; private told = false; private tries = 0; /** Nothing helped. */ stuck = false;
  /** 'play': ask it to play, 'again': load it again, 'stuck': give up. Every round waits longer, for slow connections. */
  tick(dt: number, s: Pulse): '' | 'play' | 'again' | 'stuck' {
    if (s.going) { this.t = this.tries = 0; this.told = this.stuck = false; return ''; } if (!s.want || !s.ready) { this.t = 0; this.told = false; return ''; } if (this.stuck) return ''; this.t += dt;
    if (!this.told && this.t > 4.5) { this.told = true; return 'play'; } if (this.t < 10 + this.tries * 9) return ''; this.t = 0; this.told = false; if (this.tries++ < 2) return 'again'; this.stuck = true; return 'stuck';
  }
}

/** One video in the page: the site's own player in a frame, or a plain video element for a file. */
export class Player {
  readonly el = document.createElement('div'); /** Why it does not play. */ error = ''; /** It answered, or it is a kind that never does. */ ready = false; private frame: HTMLIFrameElement | null = null; private film: HTMLVideoElement | null = null; private h: Heard = { time: 0, paused: false, busy: true, ended: false, live: false, title: '', video: '', n: 0, of: 0 }; private stamp = now(); private born = now(); private calls = 0; private loud = -1; private hush = false; private knows = false; private loaded = false; private skipped = 0; private stuck = 0; private nudge = new Nudge(); private seenAt = 0; private movedAt = -9; /** Every video of the playlist, in order. */ ids: string[] = [];
  constructor(readonly show: Show, private start: number, paused: boolean, volume: number, own?: { url: string; name: string }) {
    const at = start;
    this.el.className = 'picture'; this.el.style.width = WIDE + 'px'; this.el.style.height = HIGH + 'px'; this.hush = paused; this.loud = volume; if (show.k === 'file' || show.k === 'device') {
      const v = (this.film = document.createElement('video')); v.playsInline = true; v.controls = true; v.src = own?.url ?? show.v; v.volume = volume; v.addEventListener('loadedmetadata', () => { this.ready = this.knows = true; if (Number.isFinite(v.duration)) { if (at < v.duration) v.currentTime = at; } else this.h.live = true; if (!paused) v.play().catch(() => {}); }); v.addEventListener('error', () => { this.error = own ? 'Your browser cannot play this file. Try one that ends in .mp4.' : 'No video came from that link. The site may not let its videos play here, or the link is wrong.'; }); this.h.title = own?.name ?? nameOf(show.v); this.el.append(v); return;
    }
    const f = (this.frame = document.createElement('iframe')); f.src = frameOf(show, { at, host: location.hostname, origin: location.origin }); f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Television'; f.addEventListener('load', () => { this.loaded = true; if (quiet(show)) { this.ready = true; this.h.title = show.k === 'twitch' ? 'Twitch: ' + show.v.replace(/^(videos|clip)\//, '') : siteOf(show) + ' video'; } this.call(); }); this.el.append(f); addEventListener('message', this.hear);
  }
  private post(m: object) { const home = HOME[this.show.k]; if (home) this.frame?.contentWindow?.postMessage(this.show.k === 'tiktok' ? m : JSON.stringify(m), home); }
  private tell(func: string, ...args: unknown[]) { this.post({ event: 'command', func, args, id: 'tv', channel: 'widget' }); }
  /** The same few orders for every site, each in its own words. */
  private order(what: 'play' | 'pause' | 'seek' | 'volume', value?: number) {
    const k = this.show.k, word = WORDS[k]?.[what]; if (!word) return; if (k === 'youtube') this.tell(word, ...(value === undefined ? [] : what === 'seek' ? [value, true] : [Math.round(value * 100)])); else if (k === 'tiktok') this.post({ type: word, value: what === 'volume' ? Math.round(value! * 100) : value, 'x-tiktok-player': true }); else this.post({ ...(k === 'streamable' ? { context: 'player.js', version: '0.0.11' } : {}), method: word, value: what === 'volume' && k === 'streamable' ? Math.round(value! * 100) : value });
  }
  /** Say hello until the player answers. */
  private call() { if (this.show.k !== 'youtube' || this.ready || !this.frame || this.calls++ > 60) return; this.post({ event: 'listening', id: 'tv', channel: 'widget' }); setTimeout(() => this.call(), 250); }
  private begin() { this.ready = true; const v = this.loud; this.loud = -1; this.volume(v); if (this.hush) this.pause(true); }
  private hear = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== HOME[this.show.k]) return; let m: any; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; } if (!m || typeof m !== 'object') return; const h = this.h, str = (v: unknown) => (typeof v === 'string' ? v : '');
    if (this.show.k === 'vimeo') {
      if (m.event === 'ready' && !this.ready) { for (const value of ['play', 'pause', 'timeupdate', 'ended', 'error']) this.post({ method: 'addEventListener', value }); this.post({ method: 'getVideoTitle' }); this.begin(); } else if (m.method === 'getVideoTitle') h.title = str(m.value).slice(0, 80); else if (m.event === 'error' && /Password|Privacy|NotFound/.test(str(m.data?.name))) this.error = 'That video is private or no longer there.';
      const t = m.data?.seconds; if (typeof t === 'number') { h.time = t; this.stamp = now(); this.knows = true; } if (m.event === 'play' || m.event === 'timeupdate') { h.busy = h.ended = false; if (m.event === 'play') h.paused = false; } else if (m.event === 'pause') h.paused = true; else if (m.event === 'ended') h.ended = true; return;
    }
    if (this.show.k === 'streamable') {
      if (m.event === 'ready' && !this.ready) { for (const value of ['play', 'pause', 'timeupdate', 'ended', 'error']) this.post({ context: 'player.js', version: '0.0.11', method: 'addEventListener', value, listener: 'tv-' + value }); this.h.title = 'Streamable video'; this.begin(); if (this.start > 1) this.order('seek', this.start); }
      const t = m.value?.seconds; if (typeof t === 'number') { if (t !== h.time) h.busy = h.ended = h.paused = false; h.time = t; this.stamp = now(); this.knows = true; } if (m.event === 'play') h.paused = h.busy = h.ended = false; else if (m.event === 'pause') h.paused = true; else if (m.event === 'ended') h.ended = true; else if (m.event === 'error') this.error = 'That video is private or no longer there.'; return;
    }
    if (this.show.k === 'tiktok') {
      if (m['x-tiktok-player'] !== true) return; if (m.type === 'onPlayerReady' && !this.ready) { this.h.title = 'TikTok video'; this.begin(); this.post({ type: 'unMute', 'x-tiktok-player': true }); if (this.start > 1) this.order('seek', this.start); } else if (m.type === 'onStateChange') { const s = m.value; if (s === 1 || s === 2) this.knows = true; h.ended = s === 0; h.busy = s === 3 || s === -1; if (s === 1) h.paused = false; else if (s === 2) h.paused = true; } else if (m.type === 'onCurrentTime' && typeof m.value?.currentTime === 'number') { h.time = m.value.currentTime; this.stamp = now(); } else if (m.type === 'onError' || m.type === 'onPlayerError') this.error = 'That video is private or no longer there.'; return;
    }
    if (m.event === 'onError') { const why = TROUBLE[+m.info] || 'This video cannot play here. Try another one.'; if (!this.show.list || this.skipped++ >= TRIES) this.error = why; else { this.tell('nextVideo'); clearTimeout(this.stuck); this.stuck = window.setTimeout(() => { this.error = why; }, 6000); } return; } /* one bad video does not stop a playlist */ if (!this.ready) { for (const n of ['onStateChange', 'onError']) this.tell('addEventListener', n); this.begin(); }
    const i = m.event === 'onStateChange' ? { playerState: m.info } : m.info; if (!i || typeof i !== 'object') return; if (typeof i.playerState === 'number') { const s = i.playerState; if (s === 1 || s === 2) this.knows = true; if (s === 1) { this.skipped = 0; clearTimeout(this.stuck); } h.ended = s === 0; h.busy = s === 3 || s === -1 || s === 5; if (s === 1) h.paused = false; else if (s === 2) h.paused = true; } if (typeof i.currentTime === 'number') { h.time = i.currentTime; this.stamp = now(); } if (Array.isArray(i.playlist)) { this.ids = i.playlist; h.of = i.playlist.length; } if (typeof i.playlistIndex === 'number') h.n = Math.max(0, i.playlistIndex); if (i.videoData) { h.title = str(i.videoData.title).slice(0, 80) || h.title; h.video = str(i.videoData.video_id) || h.video; h.live = i.videoData.isLive === true; }
  };
  /** Where it is right now, or null while nobody can know. */
  get at(): Heard | null { const v = this.film; if (v) return this.knows ? { ...this.h, time: v.currentTime, paused: v.paused && !v.ended, busy: v.seeking || (v.readyState < 3 && !v.paused), ended: v.ended } : null; if (!this.knows) return null; const h = this.h; return { ...h, time: h.time + (h.paused || h.busy || h.ended ? 0 : Math.min(1.5, now() - this.stamp)) }; }
  get title() { return this.h.title; }
  /** Worth looking at. A page that loaded but says nothing may be asking the viewer something. */
  get seen() { return !this.error && (this.ready || (this.loaded && this.waiting > 6)); }
  /** How long it has been trying without a sign of life. */
  get waiting() { return this.ready || this.error ? 0 : now() - this.born; }
  /** Where it got to. */
  get stood() { return Math.max(this.start, this.h.time); }
  /** Nothing came, whatever was tried. */
  get dead() { return this.nudge.stuck; }
  /** Once a frame: help it along when it should be playing and is not. */
  tend(dt: number) {
    if (this.film || !WORDS[this.show.k]) return; const h = this.h, t = now(); if (Math.abs(h.time - this.seenAt) > 0.01) { this.seenAt = h.time; this.movedAt = t; }
    const act = this.nudge.tick(dt, { ready: this.ready, want: !this.hush && !this.error && !h.ended && !(h.paused && this.knows), going: t - this.movedAt < 3 }); if (act === 'play') this.order('play'); else if (act === 'again') this.reload();
  }
  /** Fetch the site's player again, at the moment and the video where it got stuck. */
  private reload() { if (!this.frame) return; const s = this.show, h = this.h, v = s.k === 'youtube' && s.list && h.video ? { ...s, v: h.video } : s; this.ready = this.loaded = this.knows = false; this.calls = 0; this.born = now(); h.busy = true; this.frame.src = frameOf(v, { at: this.stood, host: location.hostname, origin: location.origin }); }
  pause(on: boolean) { this.hush = on; if (this.film) { if (on) this.film.pause(); else this.film.play().catch(() => {}); } else this.order(on ? 'pause' : 'play'); }
  /** On to the next video of a playlist, or back to the one before. */
  skip(by: 1 | -1) { this.hush = false; this.tell(by > 0 ? 'nextVideo' : 'previousVideo'); }
  /** Go straight to one video of this same playlist, without loading everything again. */
  jump(v: string) { const i = this.ids.indexOf(v); if (i < 0) return false; this.tell('playVideoAt', i); return true; }
  seek(t: number) { if (this.film) this.film.currentTime = t; else this.order('seek', t); }
  volume(v: number) { if (Math.abs(v - this.loud) < 0.015) return; this.loud = v; if (this.film) this.film.volume = v; else if (this.ready) { this.order('volume', v); if (v > 0 && this.show.k === 'youtube') this.tell('unMute'); } }
  close() { clearTimeout(this.stuck); removeEventListener('message', this.hear); if (this.film) { this.film.pause(); this.film.removeAttribute('src'); this.film.load(); } this.el.remove(); this.frame = this.film = null; }
}
