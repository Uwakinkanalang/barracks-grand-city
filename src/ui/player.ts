import { frameOf, type Show } from '../../server/tv.mjs';

/** The size the picture is laid out at before it is fitted onto the television. Video sites choose their quality and the size of their buttons by it. */
export const WIDE = typeof innerWidth === 'number' && innerWidth < 1000 ? 720 : 1280, HIGH = (WIDE * 9) / 16;
const nameOf = (v: string) => { const s = v.split(/[?#]/)[0].split('/').pop() || ''; try { return decodeURIComponent(s).slice(0, 60); } catch { return s.slice(0, 60); } };
/** What a player last said about itself. */
export interface Heard { time: number; paused: boolean; /** Loading, or showing something that is not the video. */ busy: boolean; ended: boolean; live: boolean; title: string; /** The YouTube video that is on, which changes by itself in a playlist. */ video: string }
const TROUBLE: Record<number, string> = { 2: 'That link does not lead to a video.', 5: 'This video cannot play in your browser.', 100: 'That video is private or no longer there.', 101: 'This video may not play on other sites, or it is gone. Try another one.', 150: 'This video may not play on other sites, or it is gone. Try another one.', 153: 'YouTube does not allow this video here. Try another one.' };
const now = () => performance.now() / 1000;

/** One video in the page: the site's own player in a frame, or a plain video element for a file. */
export class Player {
  readonly el = document.createElement('div'); /** Why it does not play. */ error = ''; /** It answered, or it is a kind that never does. */ ready = false; private frame: HTMLIFrameElement | null = null; private film: HTMLVideoElement | null = null; private h: Heard = { time: 0, paused: false, busy: true, ended: false, live: false, title: '', video: '' }; private stamp = now(); private born = now(); private calls = 0; private loud = -1; private hush = false; private knows = false; private loaded = false;
  constructor(readonly show: Show, at: number, paused: boolean, volume: number) {
    this.el.className = 'picture'; this.el.style.width = WIDE + 'px'; this.el.style.height = HIGH + 'px'; this.hush = paused; this.loud = volume; if (show.k === 'file') {
      const v = (this.film = document.createElement('video')); v.playsInline = true; v.controls = true; v.src = show.v; v.volume = volume; v.addEventListener('loadedmetadata', () => { this.ready = this.knows = true; if (Number.isFinite(v.duration)) { if (at < v.duration) v.currentTime = at; } else this.h.live = true; if (!paused) v.play().catch(() => {}); }); v.addEventListener('error', () => { this.error = 'That video could not be loaded. The link may be wrong, or the site may not allow it.'; }); this.h.title = nameOf(show.v); this.el.append(v); return;
    }
    const f = (this.frame = document.createElement('iframe')); f.src = frameOf(show, { at, host: location.hostname, origin: location.origin }); f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Television'; f.addEventListener('load', () => { this.loaded = true; if (show.k === 'twitch') { this.ready = true; this.h.title = 'Twitch: ' + show.v.replace(/^(videos|clip)\//, ''); } this.call(); }); this.el.append(f); addEventListener('message', this.hear);
  }
  private get from() { return this.show.k === 'vimeo' ? 'https://player.vimeo.com' : 'https://www.youtube-nocookie.com'; }
  private post(m: object) { if (this.show.k !== 'twitch') this.frame?.contentWindow?.postMessage(JSON.stringify(m), this.from); }
  private tell(func: string, ...args: unknown[]) { this.post({ event: 'command', func, args, id: 'tv', channel: 'widget' }); }
  /** Say hello until the player answers. */
  private call() { if (this.show.k !== 'youtube' || this.ready || !this.frame || this.calls++ > 60) return; this.post({ event: 'listening', id: 'tv', channel: 'widget' }); setTimeout(() => this.call(), 250); }
  private begin() { this.ready = true; const v = this.loud; this.loud = -1; this.volume(v); if (this.hush) this.pause(true); }
  private hear = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== this.from) return; let m: any; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; } if (!m || typeof m !== 'object') return; const h = this.h, str = (v: unknown) => (typeof v === 'string' ? v : '');
    if (this.show.k === 'vimeo') {
      if (m.event === 'ready' && !this.ready) { for (const value of ['play', 'pause', 'timeupdate', 'ended', 'error']) this.post({ method: 'addEventListener', value }); this.post({ method: 'getVideoTitle' }); this.begin(); } else if (m.method === 'getVideoTitle') h.title = str(m.value).slice(0, 80); else if (m.event === 'error' && /Password|Privacy|NotFound/.test(str(m.data?.name))) this.error = 'That video is private or no longer there.';
      const t = m.data?.seconds; if (typeof t === 'number') { h.time = t; this.stamp = now(); this.knows = true; } if (m.event === 'play' || m.event === 'timeupdate') { h.busy = h.ended = false; if (m.event === 'play') h.paused = false; } else if (m.event === 'pause') h.paused = true; else if (m.event === 'ended') h.ended = true; return;
    }
    if (m.event === 'onError') { this.error = TROUBLE[+m.info] || 'This video cannot play here. Try another one.'; return; } if (!this.ready) { for (const n of ['onStateChange', 'onError']) this.tell('addEventListener', n); this.begin(); }
    const i = m.event === 'onStateChange' ? { playerState: m.info } : m.info; if (!i || typeof i !== 'object') return; if (typeof i.playerState === 'number') { const s = i.playerState; if (s === 1 || s === 2) this.knows = true; h.ended = s === 0; h.busy = s === 3 || s === -1 || s === 5; if (s === 1) h.paused = false; else if (s === 2) h.paused = true; } if (typeof i.currentTime === 'number') { h.time = i.currentTime; this.stamp = now(); } if (i.videoData) { h.title = str(i.videoData.title).slice(0, 80) || h.title; h.video = str(i.videoData.video_id) || h.video; h.live = i.videoData.isLive === true; }
  };
  /** Where it is right now, or null while nobody can know. */
  get at(): Heard | null { const v = this.film; if (v) return this.knows ? { ...this.h, time: v.currentTime, paused: v.paused && !v.ended, busy: v.seeking || (v.readyState < 3 && !v.paused), ended: v.ended } : null; if (!this.knows) return null; const h = this.h; return { ...h, time: h.time + (h.paused || h.busy || h.ended ? 0 : Math.min(1.5, now() - this.stamp)) }; }
  get title() { return this.h.title; }
  /** Worth looking at. A page that loaded but says nothing may be asking the viewer something. */
  get seen() { return !this.error && (this.ready || (this.loaded && this.waiting > 6)); }
  /** How long it has been trying without a sign of life. */
  get waiting() { return this.ready || this.error ? 0 : now() - this.born; }
  pause(on: boolean) { this.hush = on; if (this.film) { if (on) this.film.pause(); else this.film.play().catch(() => {}); } else if (this.show.k === 'vimeo') this.post({ method: on ? 'pause' : 'play' }); else this.tell(on ? 'pauseVideo' : 'playVideo'); }
  seek(t: number) { if (this.film) this.film.currentTime = t; else if (this.show.k === 'vimeo') this.post({ method: 'setCurrentTime', value: t }); else this.tell('seekTo', t, true); }
  volume(v: number) { if (Math.abs(v - this.loud) < 0.015) return; this.loud = v; if (this.film) this.film.volume = v; else if (this.show.k === 'vimeo') this.post({ method: 'setVolume', value: v }); else if (this.ready) { this.tell('setVolume', Math.round(v * 100)); if (v > 0) this.tell('unMute'); } }
  /** Twitch keeps its volume to itself. */
  get loudness() { return this.show.k !== 'twitch'; }
  close() { removeEventListener('message', this.hear); if (this.film) { this.film.pause(); this.film.removeAttribute('src'); this.film.load(); } this.el.remove(); this.frame = this.film = null; }
}
