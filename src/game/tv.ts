import * as THREE from 'three';
import { cleanShow, isPublic, moment, quiet, siteOf, tune, type Show } from '../../server/tv.mjs';
import { clamp, clamp01, damp } from '../core/math';
import { settings } from '../core/store';
import { onto, page } from '../render/onto';
import { drawMark } from '../ui/marks';
import { HIGH, Player, WIDE } from '../ui/player';
import type { RoomKind } from '../world/interiors';
import { advertAt, type Advert } from './adverts';
import { hotelOf } from './economy';
import type { Game } from './game';

/** The picture of a television: the middle of it on the floor plan, the way it faces, its size, and how high its lower edge is. */
export interface Screen { x: number; z: number; rot: number; w: number; h: number; y: number }
export const face = (t: Screen) => ({ x: Math.sin(t.rot), z: Math.cos(t.rot) });
/** Clockwise from the top left, as seen by someone watching. */
export const corners = (t: Screen): [number, number, number][] => [[-0.5, 1], [0.5, 1], [0.5, 0], [-0.5, 0]].map(([u, v]) => [t.x + u * t.w * Math.cos(t.rot), t.y + v * t.h, t.z - u * t.w * Math.sin(t.rot)]);
/** What is on in one home. `n` goes up with every new video, but not when it is only paused or wound. */
interface On { show: Show; pos: number; paused: boolean; since: number; n: number; /** Who touched the remote last. */ by: string; /** The player put it on. */ own: boolean }
/** The same thing to watch. A playlist stays the same one while it moves on to its next video. */
const same = (a: Show, b: Show) => a.k === b.k && (a.list || b.list ? a.list === b.list : a.v === b.v), FOV = 40;

/** Whose player everyone else follows, so a film stays together and a playlist moves on for all: whoever touched the remote last, else the owner, else the same guest for everybody. */
export const leader = (by: string, owner: string, here: string[]) => (here.includes(by) ? by : here.includes(owner) ? owner : [...here].sort()[0] || '');

/** The televisions at home. The picture is the video site's own player, laid behind the game exactly where the screen is, and the game leaves that screen see-through. So people and furniture pass in front of it as they should. */
export class Tv {
  private on = new Map<string, On>(); private count = 0; private layer = document.getElementById('tv')!; private player: Player | null = null; private playing = 0; private mesh: THREE.Mesh | null = null; private card = document.createElement('canvas'); private tex: THREE.CanvasTexture | null = null; private said = ''; private hole = new THREE.ShaderMaterial({ fragmentShader: 'void main(){ gl_FragColor=vec4(0.0); }', blending: THREE.NoBlending }); private board: THREE.MeshBasicMaterial | null = null; private glide = 0; private from = new THREE.Vector3(); private turn = new THREE.Quaternion(); private odd = 0; private checkT = 0; private woundT = 0; private sentT = 0; private allowed = new Set<string>(); /** Films picked from this device. They never leave it. */ private films = new Map<string, { url: string; name: string }>(); private flick = 0;
  /** A visitor who would rather not watch. */ hidden = false; /** Sitting back with nothing but the screen in view. */ watching = false; /** How bright the screen lights up the room. */ glow = 0; /** Brings the remote up to date. */ draw: (() => void) | null = null;
  constructor(private g: Game) { document.addEventListener('visibilitychange', () => { if (document.hidden && !this.watching) this.player?.volume(0); }); }

  // ------------------------------------------------------------ whose television, and what is on
  private get key() { const i = this.g.player.inst; return this.g.player.interior && (i.startsWith('home:') || i.startsWith('stay:') || isPublic(i)) ? i : ''; }
  /** This one hangs in a shop or another place that is open to all, and everyone there may put something on. */
  get shared() { return isPublic(this.key); }
  get mine() { return this.key.endsWith(':me'); }
  /** The television in this room, when there is one that works. */
  get set(): Screen | null { return this.key ? this.g.rooms[this.g.player.interior as RoomKind].tv || null : null; }
  get now(): On | null { return this.on.get(this.key) || null; }
  get title() { return this.player?.title || ''; }
  /** Whether the player may use the remote: at home, in a shop, and as a guest unless the owner keeps it. */
  get can() { return !!this.key && (this.shared || this.key.startsWith('stay:') || this.g.hosts.welcome); }
  /** Everyone else follows this player's own picture. */
  private get leads() { const o = this.now, N = this.g.net; if (!o || !this.can) return false; if (!N.on) return true; const who = this.shared ? '' : this.key.split(':')[2]; return leader(o.by, who === 'me' ? N.me : who, [N.me, ...[...N.remotes.values()].filter((r) => r.inst === N.here).map((r) => r.id)]) === N.me; }
  /** Which video of a playlist is on, and how many there are. */
  get list() { const s = this.now?.show, h = s?.list ? this.player?.at : null; return !h || h.of < 2 ? null : s!.ids?.includes(h.video) ? { n: s!.ids.indexOf(h.video) + 1, of: s!.ids.length } : { n: h.n + 1, of: h.of }; }
  /** A mix comes out differently for every viewer, until whoever put it on has shared the order. */
  private get shuffled() { const s = this.now?.show; return !!s?.list?.startsWith('RD') && !s.ids; }
  get error() { return this.player?.error || ''; }
  /** The site answered but sends no picture. */
  get stuck() { return !!this.player?.dead; }
  /** Start the same video anew, where it stopped. */
  retry() { if (this.player) this.change({ pos: this.player.stood, paused: false }); this.shut(); }
  /** A file can come from anywhere, so whoever did not pick it says yes to that site first. */
  get asks() { const o = this.now; return o && o.show.k === 'file' && !this.allowed.has(siteOf(o.show)) ? siteOf(o.show) : ''; }
  allow() { this.allowed.add(this.asks); }
  /** Who watches a film from their own device, which nobody else can see. */
  get away() { const o = this.now; return o?.show.k === 'device' && !this.films.has(o.show.v) ? (o.by && this.g.net.nameOf(o.by)) || 'Someone' : ''; }
  /** The film on now comes from this device, so only this player sees it. */
  get alone() { const o = this.now; return o?.show.k === 'device' && !this.away; }
  /** The buttons for playing and winding work on what is on. */
  get steers() { const o = this.now; return !!o && this.can && !this.error && !this.away && !quiet(o.show); }
  /** Whether someone sitting there looks at it. */
  faces(s: { x: number; z: number; h: number }) { const t = this.set; if (!t) return false; const dx = t.x - s.x, dz = t.z - s.z, f = face(t); return dx * Math.sin(s.h) + dz * Math.cos(s.h) > 0.5 * Math.hypot(dx, dz) && -dx * f.x - dz * f.z > 0; }
  /** What the prompt beside it, or on the sofa, should offer. */
  get offer() { return !this.set || (!this.mine && !settings.getState().tv.guests) ? '' : this.now ? 'Watch TV' : this.can ? 'Turn on the TV' : ''; }

  /** What to offer to someone standing before a screen on the wall. */
  get near() { const p = this.g.player, s = this.shared && this.g.rooms[p.interior as RoomKind].spots?.tv; return s && Math.hypot(p.x - s.x, p.z - s.z) < 2.2 ? this.offer : ''; }

  // ------------------------------------------------------------ the remote
  /** Put a pasted link on. Says what is wrong with it, or nothing when it plays. */
  put(text: string) { const r = tune(text); if (!r.show) return r.why; this.play(r.show, r.at); return ''; }
  /** Put on a film from this device. It plays straight from there and is not sent anywhere. */
  open(file: File) { if (!this.can) return ''; if (this.shared) return 'Everyone here watches this one, so only links work.'; if (/^(image|text|application\/(pdf|zip))/.test(file.type)) return 'That is not a film. Pick a video file.'; const v = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16).padStart(2, '0')).join(''); this.films.set(v, { url: URL.createObjectURL(file), name: file.name.slice(0, 80) }); this.play({ k: 'device', v }); this.tidy(); return ''; }
  /** Let go of films that are no longer on anywhere. */
  private tidy() { const on = new Set([...this.on.values()].map((o) => o.show.v)); for (const [v, f] of this.films) if (!on.has(v)) { URL.revokeObjectURL(f.url); this.films.delete(v); } }
  play(show: Show, at = 0) { if (!this.can) return; if (show.k === 'file') this.allowed.add(siteOf(show)); this.on.set(this.key, { show, pos: at, paused: false, since: Date.now(), n: ++this.count, by: this.g.net.me, own: true }); this.odd = 0; this.send(); if (show.k !== 'device') this.tidy(); }
  private change(k: Partial<On>) { const o = this.now; if (!o || !this.can) return; Object.assign(o, { pos: moment(o, Date.now()), since: Date.now(), by: this.g.net.me }, k); this.send(); }
  pause(on: boolean) { this.change({ paused: on, pos: this.player?.at?.time ?? moment(this.now!, Date.now()) }); this.player?.pause(on); }
  /** The next video of a playlist, or the one before. The player's own picture moves on first, and everyone else follows it. */
  skip(by: 1 | -1) { const o = this.now; if (!o?.show.list || !this.can || !this.player) return; o.by = this.g.net.me; const { ids } = o.show, i = ids ? ids.indexOf(this.player.at?.video || o.show.v) : -1; if (i < 0) this.player.skip(by); else if (ids![i + by]) this.player.jump(ids![i + by]); }
  off() { if (!this.can) { this.hidden = true; return; } if (this.on.delete(this.key)) this.tell(this.key, null); this.tidy(); }
  private tell(key: string, o: On | null) { this.sentT = 0; const [, home, owner] = key.split(':'); this.g.net.send({ t: 'tv', ...(isPublic(key) ? { place: key } : { home, ...(owner === 'me' ? {} : { owner }) }), show: o?.show || null, pos: o ? moment(o, Date.now()) : 0, paused: !!o?.paused }); }
  private send() { const o = this.now; if (o) this.tell(this.key, o); }
  /** Keep the last few in the remote, by name. */
  private note(o: On) { const t = this.player?.title; if (!t || !o.own || o.show.k === 'device' || !this.player!.seen) return; const s = settings.getState().tv, was = s.recent.find((r) => same(r.show, o.show)); if (was?.title === t && s.recent[0] === was) return; settings.setState({ tv: { ...s, recent: [{ show: { ...o.show, ids: undefined }, title: t }, ...s.recent.filter((r) => !same(r.show, o.show))].slice(0, 6) } }); }
  get recent() { return settings.getState().tv.recent.filter((r) => cleanShow(r.show)); }

  // ------------------------------------------------------------ other people's televisions
  /** Just walked into a home or a shop. */
  entered() { this.hidden = false; if (this.shared) { this.g.net.send({ t: 'tvs', place: this.key }); return; } const [k, home, owner] = this.g.player.inst.split(':'); if ((k === 'home' || k === 'stay') && (owner !== 'me' || !this.now)) this.g.net.send({ t: 'tvs', home, owner: owner === 'me' ? this.g.net.me : owner }); }
  left() { for (const k of [...this.on.keys()]) if (!k.endsWith(':me')) this.on.delete(k); this.tidy(); }
  /** The city was gone for a moment and has forgotten what was on. */
  again() { for (const [k, o] of this.on) if (k.endsWith(':me')) this.tell(k, o); this.entered(); }
  heard(m: { place?: string; home: string; owner: string; show: Show | null; pos: number; paused: boolean; by?: string }) {
    const k = m.place || `${hotelOf(m.home) ? 'stay' : 'home'}:${m.home}:${m.owner === this.g.net.me ? 'me' : m.owner}`, show = m.show && cleanShow(m.show), was = this.on.get(k); if (!show) { this.on.delete(k); this.tidy(); return; } if (show.k === 'device' && m.by === this.g.net.me && !this.films.has(show.v)) { /* put on before the page was loaded again, so the film is gone */ this.on.delete(k); this.tell(k, null); return; } const o: On = { show, pos: +m.pos || 0, paused: !!m.paused, since: Date.now(), n: 0, by: m.by || '', own: !!was?.own && same(was.show, show) }, p = this.player, behind = k === this.key && show.k === 'youtube' && !!p?.at?.video && p.at.video !== show.v, jumped = behind && !!was && same(was.show, show) && this.playing === was.n && p!.jump(show.v); o.n = was && same(was.show, show) && (!behind || jumped) && (!show.ids || !!was.show.ids || !p) ? was.n : ++this.count; this.on.set(k, o);
    if (jumped) { this.woundT = 4; return; } if (k !== this.key || !p || this.playing !== o.n) return; const at = p.at; if (at && !at.live && Math.abs(at.time - o.pos) > 1.5) p.seek(o.pos); if (!at || at.paused !== o.paused) p.pause(o.paused); this.woundT = 6;
  }
  /** One player leads: winding or pausing it there does the same for everyone else. The others drift back if they fall far behind. */
  private follow(o: On, dt: number) {
    this.woundT -= dt; if ((this.checkT -= dt) > 0) return; this.checkT = 0.5; const p = this.player!, h = p.at; this.note(o); if (!h || h.busy) { this.odd = 0; return; } const want = moment(o, Date.now()), off = h.live || h.ended ? 0 : Math.abs(h.time - want), next = o.show.k === 'youtube' && !!h.video && h.video !== o.show.v;
    if (!this.leads) { /* the playlist moved on here: whoever leads says so in a moment, and if not, someone else has to */ if (next) { if (!this.can || ++this.odd < 14) return; } else { this.odd = 0; if (off > 4 && !h.paused && !o.paused && this.woundT < 0) { p.seek(want); this.woundT = 12; } return; } }
    if (this.shuffled && p.ids.length > 1) { const s = cleanShow({ ...o.show, v: h.video || o.show.v, ids: p.ids }); if (s?.ids) { o.show = s; this.change({ pos: h.time, paused: h.paused }); return; } }
    if (h.ended) { if (!o.paused && (!o.show.list || ++this.odd > 10)) this.change({ paused: true, pos: 0 }); return; }
    if (!next && h.paused === o.paused && off < 2) { this.odd = 0; return; } if (++this.odd < 2) return; this.odd = 0; if (next) { const s = cleanShow({ ...o.show, v: h.video }); if (s) o.show = s; } this.change({ pos: h.time, paused: h.paused });
  }

  // ------------------------------------------------------------ watching
  /** Look straight at the screen, with the remote in hand. */
  watch() { if (!this.set || this.watching) return; this.hidden = false; const c = this.g.cam.cam; this.from.copy(c.position); this.turn.copy(c.quaternion); this.glide = 0; this.watching = true; document.body.classList.add('watching'); this.g.menus.tv(); }
  /** Back into the room. */
  leave() { this.watching = false; this.draw = null; document.body.classList.remove('watching'); this.layer.classList.remove('up'); (document.activeElement as HTMLElement | null)?.blur?.(); window.focus(); this.g.cam.swap(); }
  /** Someone stands between the viewer and the picture. They are left out for as long as the player watches. */
  blocks(x: number, z: number) { const t = this.set; if (!this.watching || !t) return false; const f = face(t), c = this.g.cam.cam.position, dx = x - t.x, dz = z - t.z, far = (c.x - t.x) * f.x + (c.z - t.z) * f.z, d = dx * f.x + dz * f.z; return d > 0 && d < far + 0.4 && Math.abs(dx * f.z - dz * f.x) < (t.w / 2) * (1 - d / (far + 0.4)) + 0.45; }
  /** Move the camera in front of the picture, as large as fits above the remote. */
  aim(dt: number) {
    const t = this.set, g = this.g, c = g.cam.cam; if (!t) { g.menus.close(); return; } this.glide = Math.min(1, this.glide + dt * 2.2); const e = this.glide * this.glide * (3 - 2 * this.glide), H = innerHeight, bar = (document.querySelector('.remote') as HTMLElement | null)?.offsetHeight || 128, tan = Math.tan((FOV * Math.PI) / 360), d = Math.max(t.h / (2 * tan * clamp((H - bar - 34) / H, 0.3, 1)), t.w / (2 * tan * c.aspect * 0.96)), tall = 2 * tan * d, f = face(t);
    const x = t.x + f.x * d, z = t.z + f.z * d, y = t.y + t.h / 2 - (bar / 2 / H) * tall; c.position.set(x, y, z).lerp(this.from, 1 - e); const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot); c.quaternion.copy(this.turn).slerp(q, e); if (c.fov !== FOV) { c.fov = FOV; c.updateProjectionMatrix(); } g.cam.pos.copy(c.position);
  }

  // ------------------------------------------------------------ the picture
  private shut() { if (!this.player) return; this.player.close(); this.player = null; this.playing = 0; }
  /** How to lay the picture over the screen, or null if none of it is in view. */
  private place(t: Screen) { const c = this.g.cam.cam, [a, b, , d] = corners(t); c.updateMatrixWorld(); const at = (p: number[]) => page(c, p[0], p[1], p[2], innerWidth, innerHeight); return onto(WIDE, HIGH, at(a), at(b), at(d)); }
  private canvas() { if (!this.tex) { this.card.width = 960; this.card.height = 540; this.tex = new THREE.CanvasTexture(this.card); this.tex.colorSpace = THREE.SRGBColorSpace; this.board = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false, fog: false }); } }
  /** A shop's own advert, large enough to read from the door. */
  private poster(a: Advert) {
    this.canvas(); if (this.said === a.big + a.color) return; this.said = a.big + a.color; const x = this.card.getContext('2d')!, line = (s: string, y: number, step: number, wide: number) => { let w = ''; for (const q of s.split(' ')) { if (w && x.measureText(w + q).width > wide) { x.fillText(w.trim(), 56, y); w = ''; y += step; } w += q + ' '; } x.fillText(w.trim(), 56, y); return y; };
    x.fillStyle = a.color; x.fillRect(0, 0, 960, 540); x.fillStyle = '#14130f'; x.beginPath(); x.moveTo(690, 0); x.lineTo(960, 0); x.lineTo(960, 540); x.lineTo(590, 540); x.fill(); drawMark(x, 800, 270, { mark: a.mark, color: a.color }, 112); x.fillStyle = '#14130f'; x.textBaseline = 'alphabetic'; x.font = '800 96px "Big Shoulders Stencil Display"'; const y = line(a.big, a.big.length > 11 ? 170 : 220, 92, 520); x.font = '700 54px "Barlow Condensed"'; line(a.small, y + 82, 58, 510); this.tex!.needsUpdate = true;
  }
  /** Words on the screen while there is no picture. */
  private words(big: string, small: string) {
    this.canvas(); if (this.said === big + small) return; this.said = big + small; const x = this.card.getContext('2d')!, g = x.createLinearGradient(0, 0, 960, 540); g.addColorStop(0, '#1b2430'); g.addColorStop(1, '#0c0f14'); x.fillStyle = g; x.fillRect(0, 0, 960, 540); x.fillStyle = '#ffb020'; x.fillRect(64, 206, 72, 6); x.textBaseline = 'alphabetic'; const line = (s: string, y: number, font: string, c: string) => { x.font = font; x.fillStyle = c; let w = ''; for (const q of s.split(' ')) { if (x.measureText(w + q).width > 832 && w) { x.fillText(w, 64, y); w = ''; y += 40; } w += q + ' '; } x.fillText(w, 64, y); }; line(big, 276, '800 58px "Big Shoulders Stencil Display"', '#f1ead9'); line(small, 326, '600 30px "Barlow Condensed"', '#b9b09a'); this.tex!.needsUpdate = true;
  }
  /** Once a frame, after the camera has found its place and before anything is drawn. */
  update(dt: number) {
    const g = this.g, t = this.set, o = t && !this.hidden && (this.mine || settings.getState().tv.guests) ? this.now : null, ad = t && !o && !this.watching && this.shared ? advertAt(g.player.interior as RoomKind, Date.now()) : null, ok = !!o && !this.asks && !this.away; if (this.watching && (!t || g.menus.open !== 'tv')) this.leave(); if (!ok || (this.player && this.playing !== o!.n)) this.shut();
    if (ok && !this.player && !(this.shuffled && !this.leads && Date.now() - o!.since < 6000)) { const p = (this.player = new Player(o!.show, moment(o!, Date.now()), o!.paused, this.level(t!), this.films.get(o!.show.v))); this.playing = o!.n; this.checkT = 1; this.odd = 0; this.layer.append(p.el); }
    this.draw?.(); const p = this.player, m = t && p?.seen ? this.place(t) : null; if (p) { p.el.style.visibility = m ? '' : 'hidden'; if (m) p.el.style.transform = `matrix3d(${m.map((n) => +n.toPrecision(9)).join()})`; p.volume(this.level(t!)); p.tend(dt); this.follow(o!, dt); }
    this.layer.classList.toggle('up', this.watching && !!m && this.glide >= 1); g.post.hole = m ? 1 : 0; const lit = !!t && (!!o || !!ad || this.watching); if (lit) { if (!this.mesh) { this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.hole); this.mesh.frustumCulled = false; g.scene.add(this.mesh); } const f = face(t!); this.mesh.position.set(t!.x + f.x * 0.006, t!.y + t!.h / 2, t!.z + f.z * 0.006); this.mesh.rotation.y = t!.rot; this.mesh.scale.set(t!.w, t!.h, 1);
      if (p?.seen) this.mesh.material = this.hole; else { if (ad) this.poster(ad); else if (!o) this.words('Nothing on yet', this.can ? 'Paste a link below to watch something.' : 'The owner picks what is on.'); else if (this.away) this.words('A private showing', `${this.away} is watching a film from their own device. Only they can see it.`); else if (this.asks) this.words('Ready to play', `This video comes from ${this.asks}. Choose Watch TV to see it.`); else if (p?.error) this.words('No picture', p.error); else this.words('Loading', p && p.waiting > 12 ? `${siteOf(o.show)} is not answering. Check the connection, or try another link.` : siteOf(o.show)); this.mesh.material = this.board!; } } if (this.mesh) this.mesh.visible = lit;
    this.flick += dt; const w = p?.seen ? 0.72 + 0.16 * Math.sin(this.flick * 1.7) + 0.12 * Math.sin(this.flick * 5.3 + Math.sin(this.flick * 0.9) * 3) : 0.35; this.glow = damp(this.glow, lit && !ad ? (o?.paused ? 0.6 : w) : 0, 8, dt);
  }
  /** Louder up close, and as loud as chosen while watching. */
  private level(t: Screen) { const s = settings.getState(), p = this.g.player; return clamp01(s.tv.volume * Math.min(1, s.master * 1.25) * (this.watching ? 1 : clamp(1.25 - Math.hypot(p.x - t.x, p.z - t.z) / 9, 0.25, 0.9))); }
}
