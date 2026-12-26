import * as THREE from 'three';
import { money } from '../core/math';
import { profile, saveGame, type HomeState, type Open } from '../core/store';
import { groundHeight, type Poi } from '../world/citymap';
import type { Room, RoomKind } from '../world/interiors';
import { FABRICS, WALLS } from '../world/places';
import { DAY_PASS, HOMES, MEMBERSHIP, PROPERTIES, SHARES, STAFF_PER_LEVEL, WORK, buyHome, freshLegs, hiringOf, homeLock, homeOf, jobValue, resale, sellHome, setHiring, setHome, spend, train, wageAt, type FitKey, type WorkId } from './economy';
import type { Game } from './game';
import type { Panel, Row } from './interact';
import { ROOM_OF } from './jobs';
import { MACHINES, gameAt } from './machines';
import { GAMES } from '../../server/wagers.mjs';
import { ASLEEP, abed, beside, crossed } from './bed';
import { CUSHION, type Seat } from './seats';

type Add = (k: 'interact' | 'enter' | 'job', t: string, a: () => void) => void;
const DOOR: Record<Open, string> = { all: 'Anyone can walk in', ask: 'Visitors ring the bell', none: 'No visitors' }, STATIONS: Record<string, { key: FitKey; name: string; does: string }> = { bench: { key: 'power', name: 'Bench press', does: 'Push at the top of the lift' }, rack: { key: 'power', name: 'Squats', does: 'Drive up from the bottom' }, run: { key: 'stamina', name: 'Treadmill', does: 'Keep your stride' }, bag: { key: 'grit', name: 'Heavy bag', does: 'Hit on the beat' } }, LABEL: Record<FitKey, string> = { power: 'Power', stamina: 'Stamina', grit: 'Toughness' };
const pct = (n: number) => Math.round(n * 100) + '%';

/** Homes, the gym, staff and other players: everything about living in the city rather than fighting it. */
export class Life {
  private bars = new Map<string, THREE.Group>();
  constructor(private g: Game) {}
  /** True while the player is inside someone else's home. */
  get guest() { const i = this.g.player.inst; return i.startsWith('home:') && !i.endsWith(':me'); }
  /** Step outside if the connection to whoever's home this is has gone. */
  private no(m: string) { this.g.audio.ui('bad'); return m; }
  private route(x: number, z: number) { const g = this.g; g.waypoint = { x, z }; g.audio.ui('ok'); return 'Route set'; }

  // ------------------------------------------------------------ doors
  door(q: Poi, add: Add): boolean {
    const g = this.g; if (q.type === 'home') { const h = homeOf(q.id)!, mine = !!profile.getState().homes[q.id], n = this.residents(q.id).length; add('interact', mine ? `Go into your ${h.kind.toLowerCase()}` : n ? `Visit or buy ${h.name}` : `Buy ${h.name}, ${money(h.price)}`, () => (mine && !n ? this.enterHome(q.id, 'me', profile.getState().homes[q.id]) : g.menus.panel(this.home(q.id)))); return true; }
    if (q.type === 'gym') { add('interact', g.wanted.stars ? 'Closed while you are wanted' : `Enter ${q.name}`, () => (g.wanted.stars ? g.audio.ui('bad') : g.enterRoom('gym', q, 'gym'))); return true; }
    if (q.type === 'work') { if (!g.jobs.now) add('interact', `Load freight, ${money(WORK.freight.pay)} a crate`, () => g.jobs.start('freight', '')); return true; }
    if (q.type === 'property' && !g.jobs.now) { const own = !!profile.getState().properties[q.id], boss = g.net.bosses(q.id)[0]; add('job', own ? 'Work in your business' : boss ? `Work for ${boss.ownerName}` : `Work a shift, ${money(wageAt(q.id as WorkId, 1, false))} a job`, () => g.jobs.start(q.id as WorkId, own ? 'me' : boss?.owner || '')); }
    return false;
  }
  residents(id: string) { return this.g.net.on ? [...this.g.net.people.values()].filter((p) => p.id !== this.g.net.me && p.homes[id]) : []; }
  enterHome(id: string, owner: string, look: HomeState) { const g = this.g, q = g.city.pois.find((p) => p.id === id)!, h = homeOf(id)!; if (g.player.vehicle || g.player.interior || Math.hypot(g.player.x - q.x, g.player.z - q.z) > 14) { if (owner !== 'me') { g.net.send({ t: 'left' }); g.hud.toast('You walked away before the door opened', 'warn'); } return; } g.enterRoom(h.room, q, `home:${id}:${owner}`, () => g.hud.banner(owner === 'me' ? h.name : `${g.net.nameOf(owner)}'s ${h.kind.toLowerCase()}`, owner === 'me' ? 'Home' : h.name), look); }
  home(id: string): Panel {
    const g = this.g, h = homeOf(id)!, q = g.city.pois.find((p) => p.id === id)!; return { title: h.name, sub: `${h.kind}. ${h.blurb}`, rows: () => {
      const mine = profile.getState().homes[id], rows: Row[] = mine ? [{ label: 'Go inside', note: DOOR[mine.open], act: () => { g.menus.close(); this.enterHome(id, 'me', mine); } }] : [{ label: `Buy this ${h.kind.toLowerCase()}`, note: homeLock(id) || 'Sleep, save, redecorate and have people over', price: money(h.price), act: () => { if (!buyHome(id)) return this.no(homeLock(id) || 'Not enough money'); g.audio.ui('pass'); g.hud.banner(h.name, 'Welcome home'); saveGame(); return 'It is yours. Go inside and make it look like it.'; } }, { label: 'Look around first', note: 'A quick tour, no pressure', act: () => { g.menus.close(); g.enterRoom(h.room, q, `tour:${id}`, undefined, { wall: h.wall, accent: h.accent, open: 'none' }); } }];
      for (const p of this.residents(id)) { const o = p.homes[id].open; rows.push({ label: `Visit ${p.name}`, note: p.on ? (o === 'all' ? 'Door is open' : o === 'ask' ? 'Ring the bell' : 'Not taking visitors') : o === 'all' ? 'Away, but the door is open' : 'Away', off: o === 'none' || (!p.on && o !== 'all'), act: () => { g.menus.close(); g.net.send({ t: 'visit', owner: p.id, home: id }); } }); }
      return rows; } };
  }

  // ------------------------------------------------------------ sitting
  /** Offer the closest free seat, on E, or on T where E already does something else. */
  seatPrompt(add: Add, taken: (k: 'interact' | 'job') => boolean) {
    const g = this.g, p = g.player; if (p.vehicle || p.carry || p.crouch || g.jobs.now || p.stance !== 'ground' || p.speed > 5) return; const s = g.seats.near(p.x, p.z, p.y, p.interior ? g.rooms[p.interior as RoomKind] : undefined)?.seat; if (!s) return; const k = !taken('interact') ? 'interact' : !taken('job') ? 'job' : null; if (k) add(k, s.lie ? 'Lie down' : 'Sit down', () => this.sit(s));
  }
  /** Get into bed, sleep, and get up again. Pressing the button before falling asleep gets them up sooner. */
  sleep(R: Room) {
    this.g.kitchen.packUp(); const g = this.g, p = g.player, b = R.bed!, pin = abed(b, 0), out = beside(b), away = () => p.getUp(out.x, out.z); let t = 0, night = 0; const move = (to: number) => { if (crossed(t, to, 1.2) || crossed(t, to, 2.75)) g.audio.rustle(crossed(t, to, 2.75) ? 1 : 0.6); t = to; Object.assign(pin, abed(b, t)); };
    const rise = () => { if (t < 1.2) return away(); t = Math.min(t, ASLEEP); g.audio.rustle(1); g.tasks.start({ label: 'Getting up', pin, tick: (dt) => { move(t - dt); if (t <= 0.6) g.tasks.cancel(); }, done: away, quit: away }); };
    g.tasks.start({ label: 'Get up', pin, view: Math.atan2(-b.side * 0.62, -0.78) - pin.h, done: rise, quit: away, tick: (dt) => {
      move(t + dt); if (t < ASLEEP + 0.9) return; if (!night) { night = 1; g.fade(0, 1); g.after(0.8, () => { const from = g.hour; g.rest(); g.hud.night(from, g.hour); }); g.after(2.3, () => g.fade(1, 0)); } else if (t > ASLEEP + 4.2) g.tasks.tap();
    } }); g.cam.pitch = -0.34;
  }
  sit(s: Seat) {
    const g = this.g, p = g.player, up = () => { const q = g.seats.exit(s) || { x: s.x + Math.sin(s.h) * 0.75, z: s.z + Math.cos(s.h) * 0.75 }; p.getUp(q.x, q.z); };
    g.tasks.start({ label: 'Get up', view: g.tv.faces(s) ? 0.28 : 2.6, pin: { x: s.x, z: s.z, h: s.h, y: s.base + s.top + CUSHION - 0.02 - (s.x > 1500 ? 0 : groundHeight(s.x, s.z)), stance: s.lie ? 'recline' : 'lounge' }, done: up, quit: up, also: () => g.kitchen.bite() || (g.tv.offer ? { text: g.tv.offer, act: () => g.tv.watch() } : null) });
  }

  // ------------------------------------------------------------ indoors
  inside(R: Room, add: Add, near: (x: number, z: number, r: number) => boolean): boolean {
    const g = this.g, p = g.player, S = R.spots || {}, i = p.inst, seat = g.seats.near(p.x, p.z, 0, R), at = Object.entries(S).filter(([, s]) => near(s.x, s.z, Math.min(1.15, seat?.d ?? 9))).sort((a, b) => Math.hypot(a[1].x - p.x, a[1].z - p.z) - Math.hypot(b[1].x - p.x, b[1].z - p.z))[0]?.[0] || ''; if (R.kind === 'gym') { this.gymFloor(R, at, add, near); return true; }
    if (i.startsWith('biz:')) { if (!g.jobs.now && near(R.x, 1.5, 3)) { const biz = i.slice(4) as WorkId, own = !!profile.getState().properties[biz], boss = g.net.bosses(biz)[0]; add('job', own ? 'Start working' : boss ? `Work for ${boss.ownerName}` : 'Start a shift', () => g.jobs.start(biz, own ? 'me' : boss?.owner || '')); } const game = gameAt(at); if (!g.jobs.now && R.kind === 'arcade') { if (game) add('interact', `Play ${GAMES[game].name} and ${MACHINES.length - 1} more games`, () => g.menus.machine(game)); else if (at === 'atm') add('interact', 'Use cash machine', () => g.menus.panel(g.interact.atm())); } return true; }
    const tour = i.startsWith('tour:'), id = i.split(':')[1]; if (!tour && !i.startsWith('home:')) return false; const mine = i.endsWith(':me'), bite = g.kitchen.bite(); if (bite) add('job', bite.text, bite.act);
    if (!tour && at === 'tv') { if (g.tv.offer) add('interact', g.tv.offer, () => g.tv.watch()); } else if (tour && at) add('interact', `Buy it for ${money(homeOf(id)!.price)}`, () => { if (!buyHome(id)) { g.audio.ui('bad'); g.hud.toast(homeLock(id) || 'Not enough money', 'warn'); return; } p.inst = `home:${id}:me`; g.audio.ui('pass'); g.hud.banner(homeOf(id)!.name, 'Welcome home'); saveGame(); });
    else if (mine && at === 'bed') add('interact', 'Sleep and save', () => this.sleep(R)); else if (mine && at === 'closet') add('interact', 'Open wardrobe', () => g.menus.panel(g.interact.wardrobe())); else if (mine && at === 'desk') add('interact', 'Decorate and set visitors', () => g.menus.panel(this.decorate(id, R))); else if (mine && at === 'fridge') add('interact', 'Open the fridge', () => g.kitchen.look(id, S.fridge)); else if (mine && at === 'stove' && !p.rig.dish) add('interact', 'Cook', () => g.menus.panel(g.kitchen.recipes(id, S.stove))); return true;
  }
  decorate(id: string, R: Room): Panel {
    const g = this.g, h = homeOf(id)!, now = () => profile.getState().homes[id], set = (k: Partial<HomeState>) => { setHome(id, k); const n = now(); if (n) R.dress?.(WALLS[n.wall], FABRICS[n.accent]); g.audio.ui('move'); saveGame(); };
    return { title: 'Your place', sub: 'Everyone who visits sees it this way.', rows: () => { const n = now(); if (!n) return []; return [...(['all', 'ask', 'none'] as Open[]).map((o): Row => ({ label: DOOR[o], note: { all: 'Other players can visit even while you are away', ask: 'You decide each time someone comes to the door', none: 'Guests inside are sent out' }[o], on: n.open === o, act: () => set({ open: o }) })), ...WALLS.map((c, i): Row => ({ label: 'Wall paint', swatch: c, on: n.wall === i, act: () => set({ wall: i }) })), ...FABRICS.map((c, i): Row => ({ label: 'Sofas, bedding and rugs', swatch: c, on: n.accent === i, act: () => set({ accent: i }) })), { label: `Sell this ${h.kind.toLowerCase()}`, note: 'The agent takes 30 percent. You leave right away.', price: money(resale(h)), act: () => { g.menus.confirm(`Sell ${h.name}?`, `You get ${money(resale(h))} and lose the place.`, 'Sell it', () => { const v = sellHome(id); g.menus.close(); g.leaveRoom(); g.hud.toast(`Sold for ${money(v)}`, 'cash'); saveGame(); }, () => g.menus.panel(this.decorate(id, R))); } }]; } };
  }

  // ------------------------------------------------------------ gym
  private pass() { const { fit, day } = profile.getState(); return fit.member || fit.pass === day; }
  private gymFloor(R: Room, at: string, add: Add, near: (x: number, z: number, r: number) => boolean) {
    const g = this.g; if (near(R.counter.x, R.counter.z, 1.5)) { add('interact', 'Front desk', () => g.menus.panel(this.desk())); return; } if (!at) return; const kind = at.replace(/\d/, ''), s = STATIONS[kind], w = R.spots![at]; if (!s) return; if (!this.pass()) { add('interact', `${s.name}: get a pass at the front desk`, () => g.menus.panel(this.desk())); return; } if (!freshLegs()) { add('interact', `${s.name}: you are worn out until tomorrow`, () => g.audio.ui('bad')); return; }
    add('interact', s.name, () => { const p = g.player, lift = kind === 'bench' || kind === 'rack', busy = [...g.net.remotes.values()].some((r) => r.inst === 'gym' && Math.hypot(r.x - w.x, r.z - w.z) < 0.6); if (busy) { g.hud.toast('Someone is using that'); return; } g.tasks.start({ label: s.does, taps: kind === 'run' ? 8 : kind === 'bag' ? 8 : 6, view: kind === 'bench' ? 2.2 : kind === 'rack' ? 2.5 : kind === 'run' ? 1.1 : -0.75, pace: kind === 'run' ? 0.7 : kind === 'bag' ? 0.75 : 0.42, lift, pin: { ...w, stance: kind === 'bench' ? 'bench' : kind === 'rack' ? 'squat' : 'move', speed: kind === 'run' ? 4.4 : 0, y: kind === 'run' ? 0.17 : 0 }, beat: (good) => { if (kind !== 'bag') return; p.rig.punch = 1; p.rig.punchSide = -p.rig.punchSide; p.acts++; if (good) { g.audio.punch(w.x, w.z); g.fx.dust(w.x, 1.4, w.z + 0.5, 3, [0.8, 0.78, 0.7], 1, 0.25); } },
      done: (form) => { const n = train(s.key, form), v = profile.getState().fit[s.key], left = freshLegs(); p.refreshLook(); p.stamina = Math.max(10, p.stamina - 25); g.audio.ui(form > 0.6 ? 'pass' : 'ok'); g.hud.toast(`${LABEL[s.key]} +${n.toFixed(1)}, now ${Math.round(v)}`, 'good'); g.hud.toast(left ? `${left} good set${left === 1 ? '' : 's'} left today` : 'That is enough for today. Sleep on it.'); saveGame(); } }); });
  }
  private desk(): Panel { const g = this.g; return { title: 'Bakal Gym', sub: 'Six good sets a day. After that you are only impressing the mirror.', rows: () => { const { fit, day } = profile.getState(), set = (k: object) => profile.setState((s) => ({ fit: { ...s.fit, ...k } })), pay = (n: number, f: () => void, m: string) => { if (!spend(n)) return this.no('Not enough money'); f(); g.audio.ui('buy'); saveGame(); return m; }; return [{ label: 'Day pass', note: 'Good until midnight', price: fit.member ? 'Member' : fit.pass === day ? 'Paid' : money(DAY_PASS), off: this.pass(), act: () => pay(DAY_PASS, () => set({ pass: day }), 'You are in. Warm up first.') }, { label: 'Membership', note: 'Come whenever you like, forever', price: fit.member ? 'Yours' : money(MEMBERSHIP), off: fit.member, act: () => pay(MEMBERSHIP, () => set({ member: true }), 'Welcome to the Tide') }, { label: 'Power', note: 'Bench and squats. Harder punches, and it shows.', price: `${Math.round(fit.power)} / 100`, off: true }, { label: 'Stamina', note: 'Treadmill. Sprint for longer.', price: `${Math.round(fit.stamina)} / 100`, off: true }, { label: 'Toughness', note: 'Heavy bag. Hits hurt less.', price: `${Math.round(fit.grit)} / 100`, off: true }, { label: 'Sets left today', price: String(freshLegs()), off: true }]; } }; }
  /** Barbells rest on their stands until someone lifts them. */
  draw() {
    const g = this.g, p = g.player, on = p.interior === 'gym'; if (!on && !this.bars.size) return; if (on && !this.bars.size) { const S = g.rooms.gym.spots!, steel = new THREE.MeshStandardMaterial({ color: '#c6cace', roughness: 0.3, metalness: 0.8 }), red = new THREE.MeshStandardMaterial({ color: '#a5322c', roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: '#1d1e20', roughness: 0.6 }); for (const id of ['bench1', 'bench2', 'rack1', 'rack2']) { const b = new THREE.Group(), add = (r: number, l: number, x: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 22), m); c.rotation.z = Math.PI / 2; c.position.x = x; c.castShadow = true; b.add(c); }; add(0.014, 2.1, 0, steel); for (const s of [-1, 1]) { add(0.225, 0.05, s * 0.78, red); add(0.19, 0.04, s * 0.835, dark); add(0.03, 0.05, s * 0.88, steel); } b.userData = S[id]; this.bars.set(id, b); g.scene.add(b); } }
    const held = (x: number, z: number) => { const near = (r: { x: number; z: number }) => Math.hypot(r.x - x, r.z - z) < 0.5; if (p.pin && near(p.pin)) return p.rig; for (const r of g.net.remotes.values()) if (r.inst === 'gym' && near(r) && (r.rig.stance === 'bench' || r.rig.stance === 'squat')) return r.rig; return null; };
    for (const [id, b] of this.bars) { b.visible = on; if (!on) continue; const s = b.userData as { x: number; z: number }, r = held(s.x, s.z), e = r?.effort || 0; if (id.startsWith('bench')) b.position.set(s.x, r ? 0.82 + e * 0.34 : 1.1, s.z - (r ? 1.36 : 1.34)); else b.position.set(s.x, r ? 1.5 + r.y - e * 0.04 : 1.42, s.z + (r ? -0.12 + e * 0.16 : -0.42)); }
  }

  // ------------------------------------------------------------ business and staff
  /** Walk into a business, just to look around or to play. */
  visit(id: string): Row[] { const g = this.g, q = g.city.pois.find((p) => p.id === id)!; return ROOM_OF[id] ? [{ label: 'Go inside', note: id === 'arcade' ? 'Play B-Slot, B-Roulette, B-Mine, B-Talpak and B-Coinflip' : 'Have a look at the place', act: () => { g.menus.close(); g.enterRoom(ROOM_OF[id]!, q, 'biz:' + id); } }] : []; }
  /** Extra rows for a business: working there, hiring there, or working for whoever owns one. */
  work(id: string): Row[] {
    const g = this.g, w = id as WorkId, N = g.net, own = profile.getState().properties[id], rows: Row[] = [], go = (owner: string) => () => { g.menus.close(); g.jobs.start(w, owner); }, q = g.city.pois.find((p) => p.id === id)!, busy = !!g.missions.active;
    if (own) rows.push({ label: 'Work here yourself', note: `${WORK[w].title}. You keep everything.`, price: `${money(jobValue(w, own.level))} a job`, off: busy, act: go('me') });
    for (const c of N.bosses(id)) rows.push({ label: `Work for ${c.ownerName}`, note: `Your cut is ${pct(c.share)}. Earned so far: ${money(c.earned)}`, price: `${money(jobValue(w, N.people.get(c.owner)?.biz[id]?.level || 1) * c.share)} a job`, off: busy, act: go(c.owner) }); if (!own) rows.push({ label: 'Work a shift for the house', note: WORK[w].title, price: `${money(wageAt(w, 1, false))} a job`, off: busy, act: go('') });
    if (own) {
      const h = hiringOf(id), team = N.team(id), seats = own.level * STAFF_PER_LEVEL; rows.push({ label: h.on ? 'Hiring: anyone can join' : 'Hiring: by invitation only', note: h.on ? 'Players can start working here without asking' : 'You choose who works here', price: h.on ? 'Open' : 'Closed', on: h.on, act: () => { setHiring(id, { on: !h.on }); g.audio.ui('move'); saveGame(); } }, { label: 'Staff cut', note: `They earn ${money(jobValue(w, own.level) * h.share)} a job, you earn ${money(jobValue(w, own.level) * (1 - h.share))}`, price: pct(h.share), act: () => { setHiring(id, { share: SHARES[(SHARES.indexOf(h.share) + 1) % SHARES.length] }); g.audio.ui('move'); saveGame(); } });
      if (N.on) { rows.push({ label: 'Hire a player', note: `${team.length} of ${seats} places filled${own.level < 3 ? '. Expand for more.' : ''}`, off: team.length >= seats, act: () => g.menus.panel(this.recruit(id)) }); for (const c of team) rows.push({ label: c.workerName, note: `${c.jobs} jobs. Made you ${money(c.made)}`, price: 'Let go', act: () => { N.send({ t: 'fire', biz: id, worker: c.worker }); return `${c.workerName} no longer works for you`; } }); }
    }
    if (N.on) for (const p of N.people.values()) { const b = p.biz[id]; if (!b || p.id === N.me || N.bosses(id).some((c) => c.owner === p.id)) continue; const full = b.staff >= b.level * STAFF_PER_LEVEL; rows.push({ label: `Ask ${p.name} for a job`, note: full ? 'No room right now' : `${pct(b.share)} cut. ${b.hiring ? 'Hiring now' : p.on ? 'Will be asked' : 'Away'}`, off: full || (!b.hiring && !p.on), act: () => { N.send({ t: 'apply', owner: p.id, biz: id }); return 'Asked'; } }); } return rows;
  }
  private recruit(id: string): Panel { const g = this.g, N = g.net, def = PROPERTIES.find((p) => p.id === id)!; return { title: 'Hire a player', sub: `${def.name}. They get an offer with a ${pct(hiringOf(id).share)} cut.`, rows: () => { const team = new Set(N.team(id).map((c) => c.worker)), list = N.others.filter((p) => !team.has(p.id)); return list.length ? list.map((p): Row => ({ label: p.name, note: 'Send a job offer', act: () => { N.send({ t: 'offer', to: p.id, biz: id }); return `Offer sent to ${p.name}`; } })) : [{ label: 'Nobody to hire right now', note: 'Players show up here when they join your city', off: true }]; } }; }

  // ------------------------------------------------------------ other players
  online(): Panel {
    const g = this.g, N = g.net; return { title: 'Players', sub: N.on ? `You are online as ${N.people.get(N.me)?.name || 'yourself'}.` : 'Reconnecting to the city.', rows: () => {
      if (!N.on) return [{ label: 'Looking for the city', note: 'You can keep playing while the game reconnects', off: true }]; const rows: Row[] = N.asks.map((a) => ({ label: this.asking(a), note: 'Choose to accept. Use the X key to refuse.', price: 'Accept', on: true, act: () => N.answer(a, true) }));
      for (const p of N.others) rows.push({ label: p.name, note: [Object.keys(p.homes).length ? `${Object.keys(p.homes).length} home${Object.keys(p.homes).length > 1 ? 's' : ''}` : '', Object.keys(p.biz).length ? `${Object.keys(p.biz).length} business${Object.keys(p.biz).length > 1 ? 'es' : ''}` : ''].filter(Boolean).join(', ') || 'New in town', act: () => g.menus.panel(this.person(p.id)) }); if (!N.others.length) rows.push({ label: 'Nobody else is here yet', note: 'Friends can join at the same address', off: true });
      for (const c of N.staff.filter((q) => q.worker === N.me)) { const q = g.city.pois.find((k) => k.id === c.biz)!; rows.push({ label: `Your job: ${q.name}`, note: `For ${c.ownerName}, ${pct(c.share)} cut. Set a route`, price: money(c.earned), act: () => this.route(q.x, q.z) }, { label: `Quit ${q.name}`, act: () => { N.send({ t: 'quit', owner: c.owner, biz: c.biz }); return 'You quit'; } }); } rows.push({ label: 'Say something to everyone', note: 'Or press Enter while playing', act: () => { g.menus.close(); g.hud.social.open(); } }); return rows; } };
  }
  person(id: string): Panel {
    const g = this.g, N = g.net, p = () => N.people.get(id); return { title: p()?.name || 'Player', sub: p()?.on ? 'In the city now' : 'Away', rows: () => { const q = p(); if (!q) return []; const r = N.remotes.get(id), rows: Row[] = []; if (g.lifts.with(N.me).some((k) => k.id === id)) rows.push({ label: `Ask ${q.name} to get out`, note: 'They are riding with you', act: () => { N.send({ t: 'eject', who: id }); g.menus.close(); } }); if (r) rows.push({ label: `Set a route to ${q.name}`, act: () => this.route(r.out.x, r.out.z) }); for (const h of HOMES) if (q.homes[h.id]) { const d = g.city.pois.find((k) => k.id === h.id)!; rows.push({ label: `Home: ${h.name}`, note: `${DOOR[q.homes[h.id].open]}. Set a route to the door`, act: () => this.route(d.x, d.z) }); }
      for (const b of PROPERTIES) { if (q.biz[b.id]) { const d = g.city.pois.find((k) => k.id === b.id)!; rows.push({ label: `Owns ${b.name}`, note: q.biz[b.id].hiring ? 'Hiring now. Set a route' : 'Set a route', act: () => this.route(d.x, d.z) }); } if (profile.getState().properties[b.id] && !N.team(b.id).some((c) => c.worker === id)) rows.push({ label: `Offer a job at ${b.name}`, note: `${pct(hiringOf(b.id).share)} cut`, off: !q.on, act: () => { N.send({ t: 'offer', to: id, biz: b.id }); return 'Offer sent'; } }); } return rows; } };
  }
  /** One line describing what another player is asking for. */
  asking(a: { kind: string; name: string; home?: string; biz?: string; share?: number }) { if (a.kind === 'meet') return `${a.name} is calling. Head over to them?`; if (a.kind === 'hug') return `${a.name} wants to hug you`; if (a.kind === 'kiss') return `${a.name} wants to kiss you`; if (a.kind === 'hands') return `${a.name} wants to hold your hand`; const biz = PROPERTIES.find((p) => p.id === a.biz)?.name; return a.kind === 'visit' ? `${a.name} is at the door of ${homeOf(a.home!)?.name || 'your home'}` : a.kind === 'job' ? `${a.name} offers you a job at ${biz}, ${pct(a.share || 0)} cut` : `${a.name} wants to work at ${biz}`; }
}
