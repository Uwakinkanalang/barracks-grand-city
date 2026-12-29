import type { Action } from '../core/input';
import { clamp, money } from '../core/math';
import { profile, saveGame, settings, type PhonePrefs, type Plugin } from '../core/store';
import type { Text } from '../net/net';
import { PhoneUi, type AppId } from '../ui/phone';
import { poiMark, type Sign } from '../ui/marks';
import { districtAt, groundHeight, type Poi } from '../world/citymap';
import type { Nav } from '../world/nav';
import { WIRE_MAX, breathe, calm, homeOf, spend, wire, wired } from './economy';
import type { Game } from './game';
import { teller } from './teller';

export interface Place { id: string; name: string; what: string; x: number; z: number; /** Which way someone leaving by the door would face. */ rot?: number; /** Its symbol on the map. */ sign?: Sign }
export interface Buzz { app: AppId; arg?: string; title: string; text: string }
export interface Photo { src: string; where: string; day: number }

const SHARED: Action[] = ['fire', 'aim', 'reload', 'next', 'prev', 'chat', 'online', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'];
/** Buttons that wait until the phone is put away. A gamepad also steers the phone, so more of its buttons are spoken for. */
const GATE: ReadonlySet<Action> = new Set(SHARED), PAD_GATE: ReadonlySet<Action> = new Set([...SHARED, 'jump', 'crouch', 'interact', 'enter', 'job', 'lights', 'radio', 'camera'] as Action[]);
const ALBUM = 'barracks-grand-city/photos', ALBUM_MAX = 16, MEDIC = 250, VALET = 80;
/** The kinds of place the maps and ride apps list, in order. */
const KINDS: [Poi['type'], string][] = [['hq', 'Your base'], ['atm', 'Cash machine'], ['food', 'Food'], ['pets', 'Pet shop'], ['store', 'Convenience store'], ['hospital', 'Hospital'], ['hotel', 'Hotel'], ['station', 'Train station'], ['gym', 'Gym'], ['court', 'Basketball'], ['event', 'Event plaza'], ['gun', 'Weapons'], ['clothes', 'Clothing'], ['salon', 'Barber shop and salon'], ['garage', 'Workshop'], ['dealer', 'Vehicles'], ['work', 'Day work'], ['police', 'Police']];

export const rideFare = (metres: number) => Math.round(15 + metres * 0.07);
/** A parking spot at the side of the road nearest to someone, on their side of it and facing the way traffic goes. */
export function curb(nav: Nav, x: number, z: number): { x: number; z: number; h: number; far: number } {
  const e = nav.nearestEdge(x, z, (q) => q.traffic), r = e.edge, t = clamp(e.t, Math.min(9, r.len / 2), Math.max(r.len - 9, r.len / 2)); let h = Math.atan2(r.dx, r.dz); if ((x - e.x) * -Math.cos(h) + (z - e.z) * Math.sin(h) < 0) h += Math.PI;
  const off = Math.max(1.5, r.half - 1.4), at = (k: number) => ({ x: r.x1 + r.dx * k - Math.cos(h) * off, z: r.z1 + r.dz * k + Math.sin(h) * off }); let q = at(t); if (Math.hypot(q.x - x, q.z - z) < 4.5) q = at(t + 6.5 < r.len - 4 ? t + 6.5 : t - 6.5); return { ...q, h, far: e.dist };
}

/** The phone every player carries: friends and messages, rides and cars, money, health and the forecast. */
export class Phone {
  open = false; lens: 'back' | 'front' | null = null; zoom = 1; torch = false; photos: Photo[] = []; steps = 0; readonly ui: PhoneUi; private shot = false; private ringT = 0; private news: Buzz | null = null; private newsT = 0; private padT = 0; private drawT = 0;
  constructor(readonly g: Game) {
    try { const l = JSON.parse(localStorage.getItem(ALBUM) || '[]'); if (Array.isArray(l)) this.photos = l.filter((p) => typeof p?.src === 'string' && p.src.startsWith('data:image/')).slice(0, ALBUM_MAX); } catch { /* an empty album */ }
    this.ui = new PhoneUi(this); g.input.steal = (e) => this.key(e); g.canvas.addEventListener('mousedown', () => { if (this.open && !this.lens) { this.close(); g.input.forget('fire'); g.input.forget('aim'); } });
  }
  get prefs() { return settings.getState().phone; }
  set(k: Partial<PhonePrefs>) { settings.setState((s) => ({ phone: { ...s.phone, ...k } })); this.ui.draw(); }
  has(p: Plugin) { return this.prefs.plugins[p]; }
  plug(p: Plugin, on: boolean) { if (p === 'torch' && !on) this.torch = false; this.set({ plugins: { ...this.prefs.plugins, [p]: on } }); }
  /** How the player holds it: 1 to read it, 2 at arm's length for a photo of themselves. */
  get hold(): 0 | 1 | 2 { return !this.open || this.lens === 'back' ? 0 : this.lens ? 2 : 1; }

  // ------------------------------------------------------------ taking it out and putting it away
  toggle() { if (this.open) this.close(); else this.show(); }
  show(app?: AppId, arg?: string) { const g = this.g; if (g.mode !== 'play' || !g.player.alive || g.hud.social.typing) return; const n = this.newsT > 0 ? this.news : null; this.open = true; this.news = null; this.newsT = 0; g.input.gate = GATE; g.input.unlock(); g.audio.ui('ok'); this.ui.show(true); if (app) this.ui.go(app, arg); else if (n) this.ui.go(n.app, n.arg); }
  /** `quiet` when something else is taking over the screen and will look after the mouse itself. */
  close(quiet = false) { if (!this.open) return; const g = this.g; if (this.lens) { this.lens = null; g.cam.snap(); } this.open = false; this.shot = false; g.input.gate = null; this.ui.show(false); if (!quiet) { g.audio.ui('back'); if (g.mode === 'play' && !g.input.touch.on) g.input.lock(); } }
  private key(e: KeyboardEvent) {
    if (!this.open) return false; const k = e.code; if (k === 'KeyB') { if (!e.repeat) this.close(); return true; } if (this.lens) { if (k === 'Escape' || k === 'Backspace') { this.look(null); return true; } if (k === 'Enter') { this.snap(); return true; } return false; }
    if (k === 'Escape' || k === 'Backspace') { this.ui.back(); return true; } const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k]; if (d) { this.ui.move(d[0], d[1]); return true; } return false;
  }
  update(dt: number) {
    const g = this.g, i = g.input; if (this.open && (g.mode !== 'play' || !g.player.alive)) this.close(true); if (g.mode === 'play' && !this.open && (i.hit('phone') || (i.device === 'pad' && !g.player.vehicle && i.hit('radio')))) this.show();
    if (this.newsT > 0 && (this.newsT -= dt) <= 0) this.news = null; const call = g.net.asks[0]?.kind === 'meet'; if (call && (this.ringT -= dt) <= 0) { this.ringT = 2.4; if (!this.prefs.quiet) g.audio.ring(this.prefs.ring, true); } else if (!call) this.ringT = 0; this.ui.news(this.news);
    if (!this.open) return; i.gate = i.device === 'pad' ? PAD_GATE : GATE; if (this.lens) { if (i.raw('fire')) this.snap(); if (i.raw('aim')) this.look(this.lens === 'back' ? 'front' : 'back'); if (i.raw('next')) this.zoom = Math.max(1, this.zoom - 0.25); if (i.raw('prev')) this.zoom = Math.min(4, this.zoom + 0.25); if (g.player.vehicle) this.look(null); }
    this.pad(dt); if ((this.drawT -= dt) <= 0) { this.drawT = 1; this.ui.tick(); }
  }
  private pad(dt: number) { if ((this.padT -= dt) > 0) return; const p = [...(navigator.getGamepads?.() || [])].find((q) => q?.connected), on = (n: number) => !!p?.buttons[n]?.pressed; if (!p) return; const x = +on(15) - +on(14), y = +on(13) - +on(12); if (this.lens) { if (on(1)) { this.padT = 0.35; this.look(null); } else if (on(0)) { this.padT = 0.4; this.snap(); } } else if (x || y) { this.padT = 0.17; this.ui.move(x, y); } else if (on(0)) { this.padT = 0.3; this.ui.press(); } else if (on(1)) { this.padT = 0.3; this.ui.back(); } }
  /** A short notice at the edge of the screen. Taking the phone out while it shows opens the right app. */
  buzz(b: Buzz, sound = true) { const g = this.g; if (this.open && this.ui.at(b.app, b.arg)) return; this.news = b; this.newsT = 7; if (sound && !this.prefs.quiet && g.mode !== 'title') g.audio.ring(this.prefs.ring, false); }

  // ------------------------------------------------------------ people
  /** Where another player is, in words, with how far away. */
  whereabouts(id: string) { const g = this.g, r = g.net.remotes.get(id), p = g.player, me = p.interior ? g.returnTo : p; if (!r) return null; const d = Math.hypot(r.out.x - me.x, r.out.z - me.z); return { x: r.out.x, z: r.out.z, d, text: `${r.inst ? 'Indoors, ' : ''}${districtAt(r.out.x, r.out.z)}` }; }
  /** Something arrived for a thread: show it, or say who it is from. */
  texted(from: string, m: Text) { const N = this.g.net; if (m.from === N.me) { this.ui.draw(); return; } if (this.open && this.ui.at('messages', from)) { N.send({ t: 'seen', with: from }); this.g.audio.ui('move'); this.ui.draw(); return; } this.ui.draw(); this.buzz({ app: 'messages', arg: from, title: N.nameOf(from), text: m.text }); }
  /** Someone answered a call, so head over to them. */
  meet(id: string) { const g = this.g, w = this.whereabouts(id); if (!w) return; this.route(w.x, w.z, g.net.nameOf(id)); }

  // ------------------------------------------------------------ getting around
  route(x: number, z: number, name: string) { const g = this.g; g.waypoint = { x, z }; g.reroute(true); g.audio.ui('ok'); g.hud.toast(g.objective?.at ? `Marked ${name}. Your mission route comes first` : `Route set to ${name}`); this.ui.draw(); }
  /** The closest of each kind of place, then everything the player owns and any friends about. */
  places(): Place[] {
    const g = this.g, s = profile.getState(), p = g.player.interior ? g.returnTo : g.player, d = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z), out: Place[] = [], mine = (q: Poi) => (q.type === 'home' && !!s.homes[q.id]) || (q.type === 'property' && !!s.properties[q.id]), sign = (q: Poi) => poiMark(q, mine(q)) || undefined, add = (q: Poi, what: string) => out.push({ id: q.id, name: q.name || what, what, x: q.x, z: q.z, rot: q.rot, sign: sign(q) });
    for (const q of g.city.pois) { if (q.type === 'home' && s.homes[q.id]) out.push({ id: q.id, name: homeOf(q.id)!.name, what: 'Your home', x: q.x, z: q.z, rot: q.rot, sign: sign(q) }); if (q.type === 'property' && s.properties[q.id]) add(q, 'Your business'); }
    for (const [t, what] of KINDS) { const q = g.city.pois.filter((k) => k.type === t).sort((a, b) => d(a) - d(b))[0]; if (q) add(q, what); }
    for (const id of g.net.book.friends) { const w = this.whereabouts(id); if (w) out.push({ id, name: g.net.nameOf(id), what: 'Friend', x: w.x, z: w.z, sign: { mark: 'smile', color: '#5dff9a' } }); } return out;
  }
  nearest(t: Poi['type']) { const p = this.g.player.interior ? this.g.returnTo : this.g.player; return this.g.city.pois.filter((q) => q.type === t).map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d)[0]; }
  /** Why a car or a cab cannot come right now, or nothing if it can. */
  busy(): string { const g = this.g, p = g.player; return p.cheat?.held ? 'You cannot move right now' : g.wanted.stars ? 'Not while the police are after you' : g.missions.active ? 'Finish your mission first' : g.jobs.now ? 'Finish your shift first' : p.interior ? 'Step outside first' : p.guest ? 'Get out of the vehicle first' : g.tasks.now || p.busy || (!p.vehicle && p.stance !== 'ground') ? 'Not right now' : ''; }
  fare(q: { x: number; z: number }) { return rideFare(Math.hypot(q.x - this.g.player.x, q.z - this.g.player.z)); }
  /** A cab across town. The trip itself is skipped. */
  ride(q: Place): string {
    const g = this.g, p = g.player, no = this.busy(); if (no) return this.no(no); if (!spend(this.fare(q), 'Biyahe Cabs')) return this.no('Not enough money'); g.audio.ui('buy'); this.close(true); g.fade(0, 1); g.after(0.7, () => {
      g.fade(1, 0); if (!p.alive || g.mode === 'title') return; if (p.ride) p.exit(true); const s = { x: q.x + Math.sin(q.rot || 0) * (q.rot === undefined ? 0 : 1.6), z: q.z + Math.cos(q.rot || 0) * (q.rot === undefined ? 2 : 1.6) }, h = q.rot ?? g.cam.yaw; if (groundHeight(s.x, s.z) < -0.3) Object.assign(s, curb(g.nav, s.x, s.z)); g.nav.pushOut(s, 0.5); p.place(s.x, s.z, h); g.cam.yaw = h; g.cam.pitch = -0.12; g.cam.snap(); if (g.waypoint && Math.hypot(g.waypoint.x - q.x, g.waypoint.z - q.z) < 20) g.waypoint = null; g.reroute(true); g.hud.toast(`Dropped off at ${q.name}`, 'good'); if (g.mode === 'play' && !g.input.touch.on) g.input.lock(); }); return '';
  }
  /** Have one of your own vehicles driven to where you are. */
  valet(i: number): string { const g = this.g, p = g.player, c = profile.getState().garage[i], no = this.busy(); if (!c) return ''; if (no) return this.no(no); if (p.vehicle && p.vehicle === g.lastOwned && g.ownedSlot === i) return this.no('You are sitting in it'); const s = curb(g.nav, p.x, p.z); if (s.far > 70) return this.no('No road close enough'); if (!spend(VALET, 'Valet')) return this.no('Not enough money'); g.deliver(i, s.x, s.z, s.h); g.audio.ui('buy'); g.waypoint = null; saveGame(); return `Parked at the curb, ${Math.max(5, Math.round(Math.hypot(s.x - p.x, s.z - p.z) / 5) * 5)} m away`; }
  repairCost() { const v = this.g.player.wheel; return v ? Math.round(90 + (1 - v.health) * 700) : 0; }
  repair(): string { const g = this.g, v = g.player.wheel; if (!v || v.dead) return this.no('Get in the vehicle first'); if (g.wanted.stars) return this.no('Not while the police are after you'); if (Math.abs(v.speed) > 2) return this.no('Stop the vehicle first'); if (v.health > 0.99) return this.no('Nothing to repair'); if (!spend(this.repairCost(), 'Roadside help')) return this.no('Not enough money'); v.hp = v.maxHp; v.damage = 0; v.fire = 0; g.audio.ui('buy'); return 'Good as new'; }
  medic(): string { const g = this.g, p = g.player; if (g.wanted.stars) return this.no('Not while the police are after you'); if (p.hp >= 99) return this.no('You are in good health'); if (p.sore) return this.no('Get somewhere safe first'); if (!spend(MEDIC, 'San Brano')) return this.no('Not enough money'); p.heal(100); g.audio.ui('buy'); return `Patched up for ${money(MEDIC)}`; }
  readonly prices = { medic: MEDIC, valet: VALET };
  no(m: string) { this.g.audio.ui('bad'); return m; }

  // ------------------------------------------------------------ Bcash
  send(to: string, amount: number): string { const N = this.g.net, s = profile.getState(); if (!N.on) return this.no('No signal. Try again in a moment'); if (!Number.isInteger(amount) || amount < 1) return this.no('Enter a whole amount'); if (amount > WIRE_MAX) return this.no(`${money(WIRE_MAX)} is the most you can send at once`); if (teller.away) return this.no('Bcash is not answering right now. Try again in a moment'); if (amount > s.cash) return this.no('You do not carry that much'); const w = wire(to, N.nameOf(to), amount, N.city); if (!w) return this.no('That did not go through'); saveGame(); if (!teller.live) N.send({ t: 'wire', id: w.id, to, amount }); return ''; }
  /** The city has answered a transfer. */
  settled(m: { id: string; ok: boolean; why: string }) { const w = profile.getState().wires.find((q) => q.id === m.id); if (!w || !wired(m.id, m.ok)) return; saveGame(); this.g.audio.ui(m.ok ? 'buy' : 'bad'); this.buzz({ app: 'bcash', title: m.ok ? `Sent ${money(w.amount)}` : 'Not sent', text: m.ok ? `${w.name} has it now.` : `${m.why} You have your ${money(w.amount)} back.` }, false); this.ui.draw(); }
  received(title: string, text: string) { if (this.has('alerts')) this.buzz({ app: 'bcash', title, text }); this.ui.draw(); }

  // ------------------------------------------------------------ focus
  /** A guided breathing exercise on the spot. */
  breathe(): string {
    const g = this.g, p = g.player; if (!calm()) return this.no('That is enough for today'); if (g.wanted.stars || g.missions.active || g.jobs.now || p.vehicle || p.busy || g.tasks.now || p.stance !== 'ground' || p.sore) return this.no('Find a quiet moment on foot first'); this.close(true); if (!g.input.touch.on) g.input.lock();
    g.tasks.start({ label: 'Breathe with the band', taps: 5, pace: 0.24, view: 2.7, pin: { x: p.x, z: p.z, h: p.heading, y: 0, stance: 'move' }, done: (form) => { const n = breathe(form), left = calm(); g.audio.ui(form > 0.6 ? 'pass' : 'ok'); g.hud.toast(`Focus +${n.toFixed(1)}, now ${Math.round(profile.getState().fit.focus)}`, 'good'); if (left) g.hud.toast(`${left} more ${left === 1 ? 'session' : 'sessions'} count today`); saveGame(); } }); return '';
  }

  // ------------------------------------------------------------ camera
  look(l: 'back' | 'front' | null) { const g = this.g, p = g.player; if (l && p.vehicle) { this.ui.say(this.no('Get out of the vehicle first')); return; } const was = this.lens; this.lens = l; if (l && !was) { this.zoom = 1; g.cam.yaw = p.heading; g.cam.pitch = 0; if (!g.input.touch.on) g.input.lock(); } else if (!l) { g.cam.snap(); g.input.unlock(); } g.audio.ui('move'); this.ui.lens(l); this.ui.draw(); }
  /** The picture is copied right after the next frame is drawn, while it is still there to copy. */
  snap() { if (this.lens && !this.shot) { this.shot = true; this.g.audio.shutter(); this.ui.flash(); } }
  afterRender() {
    if (!this.shot) return; this.shot = false; const g = this.g, v = g.canvas, W = 640, H = 360, k = Math.min(v.width / W, v.height / H), w = W * k, h = H * k, c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d')!.drawImage(v, (v.width - w) / 2, (v.height - h) / 2, w, h, 0, 0, W, H);
    const at = g.player.interior ? g.returnTo : g.player; this.photos = [{ src: c.toDataURL('image/jpeg', 0.82), where: districtAt(at.x, at.z), day: profile.getState().day }, ...this.photos].slice(0, ALBUM_MAX); this.keep(); this.ui.draw();
  }
  toss(i: number) { this.photos.splice(i, 1); this.keep(); }
  /** Browsers only give a page so much room. When it runs out, the oldest photo goes. */
  private keep() { for (;;) { try { localStorage.setItem(ALBUM, JSON.stringify(this.photos)); return; } catch { if (this.photos.length < 2) return; this.photos.pop(); } } }
}
