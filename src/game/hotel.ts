import { DISHES } from '../../server/pantry.mjs';
import { clamp01, damp, dampAngle, money } from '../core/math';
import { profile, saveGame } from '../core/store';
import type { RoomKey } from '../net/net';
import { roleLook } from '../render/characters';
import { specOf } from '../render/vehicleSpecs';
import { BAYS, REDHOTEL, type Poi } from '../world/citymap';
import type { Room, RoomKind } from '../world/interiors';
import { settle } from '../world/places';
import { DOORS, ROOMMATES, STAYS, checkIn, checkOut, hotelOf, keyOf, rateOf, spend, stayLonger, staying, type HotelDef, type KeyCard } from './economy';
import { pack } from './food';
import type { Game } from './game';
import type { Panel, Prompt, Row } from './interact';
import { Npc } from './npc';
import { curb } from './phone';


type Add = (key: Prompt['key'], text: string, act: () => void) => void; type Near = (x: number, z: number, r: number) => boolean;
/** What a plate costs when it is brought to the room, and what a can from the machine costs. */
export const plateOf = (k: string) => Math.round((DISHES[k].hp * 0.6) / 5) * 5; export const CAN = 8;
/** Seconds the lift takes, the kitchen needs for a plate, and someone has to pay for more time or pack. */
const RIDE = 2.6, COOKS = 11, GRACE = 60, WALK = 1.7, two = (n: number) => String(Math.floor(n)).padStart(2, '0');
/** The time somewhere else, on a clock that only moves every five minutes. */
const clock = (hour: number, off: number) => { const m = (Math.floor(((hour + off + 48) % 24) * 12) % 288) * 5; return `${two(m / 60)}:${two(m % 60)}`; };
const hours = (n: number) => (n < 1 ? 'less than an hour' : n < 1.5 ? '1 hour' : `${Math.round(n)} hours`);

/** A room the player can go into: their own, or that of a friend who gave them a key card. */
type Card = Omit<KeyCard, 'left'> & { who: string };

/** Staying at a hotel: in at the front door, a key card from the reception, up in the lift, and a room of one's own until the time is up. */
export class Hotel {
  /** What is being brought to the room. */ private order: { dish: string; t: number } | null = null; private bell: Npc | null = null; private away = 0; private riding = false; private warned = 0; private late = 0; private told = ''; private slid = new Map<string, boolean>(); private known = '';
  constructor(private g: Game) {}
  private poi(id: string) { return this.g.city.pois.find((q) => q.id === id)!; }
  private no(why: string) { this.g.audio.ui('bad'); return why; }
  /** Which hotel the player is in, and in which part of it. */
  private get at() { const p = this.g.player, [part, id, more] = p.inst.split(':'); return p.interior && (part === 'lobby' || part === 'hall' || part === 'stay') && hotelOf(id) ? { part, id, floor: Number(more) || 0, h: hotelOf(id)!, /** Whose room it is, when it is not the player's own. */ host: part === 'stay' && more !== 'me' ? more : '' } : null; }

  // ------------------------------------------------------------ key cards, also for friends
  private get keys(): RoomKey[] { return this.g.net.keys || []; }
  /** The key cards the player has for this hotel, their own first. */
  private cards(id: string): Card[] { const own = keyOf(id, this.g.hour); return [...(own ? [{ no: own.no, floor: own.floor, plus: own.plus, who: 'me' }] : []), ...this.keys.filter((k) => k.id === id).map((k) => ({ no: k.no, floor: Math.floor(k.no / 100), plus: k.plus, who: k.owner }))]; }
  /** What the city should know about the player's own room: friends can come in for as long as they have it. */
  get card(): { id: string; no: number; plus: boolean } | null { const s = profile.getState().stay, a = this.at; if (!s || !(keyOf(s.id, this.g.hour) || (a?.part === 'stay' && !a.host && a.id === s.id))) return null; return { id: s.id, no: s.no || 201, plus: !!s.plus }; }
  /** The city says which rooms the player can go into, and who can come into theirs. */
  heard(m: { list: RoomKey[]; mates: string[]; why?: string }) {
    const g = this.g, N = g.net, had = N.keys || [], a = this.at; N.keys = m.list || []; N.mates = m.mates || []; const is = (l: RoomKey[], k: RoomKey) => l.some((q) => q.owner === k.owner && q.id === k.id && q.no === k.no);
    if (a?.host) { if (N.keys.some((k) => k.owner === a.host && k.id === a.id)) N.send({ t: 'room', k: 'in', owner: a.host }); else { g.tasks.cancel(); if (g.menus.open) g.menus.close(); this.go(a.id, 'lobby', 'lobby:' + a.id, 'lift', false, () => g.hud.say('Reception', m.why || 'That room is no longer open to you.')); } } else if (m.why) g.hud.toast(m.why, 'warn');
    for (const k of N.keys) if (!is(had, k)) { const q = this.poi(k.id); g.hud.toast(`You have a key card for ${N.nameOf(k.owner)}'s room: number ${k.no}, on floor ${Math.floor(k.no / 100)} of ${hotelOf(k.id)?.name}`, 'good'); g.audio.ui('check'); if (!a && !g.player.interior && !g.waypoint) g.waypoint = { x: q.x, z: q.z }; } g.menus.redraw?.();
  }
  /** Ask someone over, or take their key card back. */
  private invite(id: string): Row | null { const N = this.g.net, k = this.card; if (!k) return null; const n = N.nameOf(id), h = hotelOf(k.id)!.name; return N.mates.includes(id) ? { label: `Take back ${n}'s key card`, note: `They can come into room ${k.no} at ${h}`, on: true, act: () => { N.send({ t: 'room', k: 'drop', who: id }); return `${n} can no longer come in`; } } : { label: `Invite ${n} to room ${k.no}`, note: N.mates.length >= ROOMMATES ? 'The room is full' : `They get a key card for your room at ${h}`, off: N.mates.length >= ROOMMATES, act: () => { N.send({ t: 'room', k: 'invite', to: id }); return `${n} has been asked`; } }; }
  /** What the list of players offers for one of them. */
  friend(id: string): Row[] { const g = this.g, p = g.net.people.get(id), s = p?.stay, r = p?.on ? this.invite(id) : null, q = s && hotelOf(s.id) ? this.poi(s.id) : null; return [...(r ? [r] : []), ...(q ? [{ label: `Stays at ${hotelOf(s!.id)!.name}`, note: `Room ${s!.no}. Set a route`, act: () => { g.waypoint = { x: q.x, z: q.z }; g.audio.ui('ok'); return 'Route set'; } }] : [])]; }
  private guests(): Panel { const N = this.g.net; return { title: 'Who can come in', sub: `Up to ${ROOMMATES} others get a key card for your room. You can take it back at any time.`, rows: () => { const l = N.on ? N.others.map((p) => this.invite(p.id)).filter((r) => !!r) : []; return l.length ? l.sort((a, b) => Number(!!b.on) - Number(!!a.on)) : [{ label: 'Nobody else is here right now', note: 'Players show up here when they join your city', off: true }]; } }; }
  private share(): Row[] { const N = this.g.net, n = N.mates?.length || 0; return N.on && this.card ? [{ label: 'Who can come in', note: n ? `${n} ${n > 1 ? 'others have' : 'other has'} a key card for your room` : 'Invite others to your room', act: () => this.g.menus.panel(this.guests()) }] : []; }
  /** Ask at the desk for someone who stays here, or knock on their door. */
  private knock(id: string, no: number) { const g = this.g; g.net.send({ t: 'room', k: 'knock', hotel: id, no }); }
  private callers(id: string): Row[] { const g = this.g; return (g.net.on ? g.net.others : []).filter((p) => p.stay?.id === id && !this.keys.some((k) => k.owner === p.id && k.id === id)).map((p): Row => ({ label: `Visit ${p.name}`, note: `Room ${p.stay!.no}. The reception calls to ask if you can come up`, act: () => { this.knock(id, p.stay!.no); g.menus.close(); } })); }

  // ------------------------------------------------------------ from one part of the hotel to another
  /** What stands on the boards of the lobby and the hallways. */
  words(h: HotelDef, floor = 0): Record<string, string> {
    const t = this.g.hour, list = (plus: boolean) => STAYS.map((s) => (plus ? money(rateOf(h, s.hours, true)) : `${s.hours} hours|${money(rateOf(h, s.hours, false))}`)).join('\n'), w: Record<string, string> = { name: h.name.toUpperCase(), sign: 'RECEPTION', out: 'EXIT', lift: 'ELEVATOR', stairs: 'STAIRS', staff: 'STAFF ONLY', c1: `MANILA\n${clock(t, 0)}`, c2: `TOKYO\n${clock(t, 1)}`, c3: `LONDON\n${clock(t, -8)}`, rates: `STANDARD\n${list(false)}`, plus: `PREMIUM\n${list(true)}`, floor: `FLOOR ${floor}`, way: `ROOMS ${floor}01 TO ${floor}0${DOORS}` }; for (let i = 1; i <= DOORS; i++) w['n' + i] = String(floor * 100 + i); return w;
  }
  /** Go to another part, and turn up at `spot`, or at the way in. */
  private go(id: string, kind: RoomKind, inst: string, spot = '', away = false, then?: () => void) {
    const g = this.g, h = hotelOf(id)!, plain = kind === 'loft' || kind === 'pent', host = inst.startsWith('stay:') ? inst.split(':')[2] : ''; if (this.at?.host) g.net.send({ t: 'left' }); if (host && host !== 'me') g.net.send({ t: 'room', k: 'in', owner: host }); g.enterRoom(kind, this.poi(id), inst, () => {
      const R = g.rooms[kind], s = spot === 'cab' ? { x: R.door.x, z: R.door.z, h: Math.PI } : R.spots?.[spot]; if (s) { const to = s.h + (away ? Math.PI : 0); g.player.place(s.x, s.z, to, 0); g.cam.yaw = to; g.cam.snap(); } R.write?.(this.words(h, Number(inst.split(':')[2]) || 0)); this.told = inst; for (const q of R.slides || []) { q.open = 0; settle(q); } this.riding = false; then?.();
    }, plain ? undefined : { paint: h.paint, cloth: h.cloth });
  }
  /** Up or down: doors shut, a hum, and doors open again. */
  private ride(s: { x: number; z: number; h: number }, label: string, there: () => void) { const g = this.g; this.riding = true; g.audio.lift(RIDE); g.tasks.start({ label, secs: RIDE, pin: { x: s.x, z: s.z, h: s.h, stance: 'move' }, done: () => { g.audio.ding(); there(); }, quit: () => { this.riding = false; } }); if (!g.tasks.now) this.riding = false; }

  /** Up to one of the floors, by lift or on foot. */
  private up(id: string, floor: number, lift: { x: number; z: number; h: number } | null) { const go = () => this.go(id, 'hall', `hall:${id}:${floor}`, lift ? 'cab' : 'stairs', !lift); if (lift) this.ride(lift, `To floor ${floor}`, go); else go(); }
  private floors(id: string, lift: { x: number; z: number; h: number } | null): Panel { const g = this.g; return { title: 'Which floor?', sub: 'Your key cards open these floors.', rows: () => { const l = this.cards(id); return [...new Set(l.map((c) => c.floor))].map((f): Row => ({ label: `Floor ${f}`, note: l.filter((c) => c.floor === f).map((c) => `Room ${c.no}, ${c.who === 'me' ? 'yours' : `where ${g.net.nameOf(c.who)} stays`}`).join('. '), act: () => { g.menus.close(); this.up(id, f, lift); } })); } }; }

  // ------------------------------------------------------------ at the front door
  door(q: Poi, add: Add): boolean {
    const g = this.g, h = hotelOf(q.id); if (!h) return false; const hot = g.wanted.stars > 0; add('interact', hot ? `${h.name}: closed while you are wanted` : `Enter ${h.name}`, () => { if (hot) { g.audio.ui('bad'); return; } this.go(q.id, 'lobby', `lobby:${q.id}`, '', false, () => { g.hud.banner(h.name, h.blurb); const key = keyOf(q.id, g.hour); g.hud.say('Guard', key ? `Welcome back. Room ${key.no}, floor ${key.floor}.` : 'Welcome. The reception is straight ahead.'); }); }); return true;
  }
  /** Everything there is to do in a lobby, a hallway or a hotel room. False when it is up to the rules for any bedroom. */
  inside(R: Room, add: Add, near: Near): boolean {
    const a = this.at, g = this.g; if (!a) return false; const { h, id } = a, S = R.spots || {}, key = keyOf(id, g.hour), by = (k: string, r = 0.95) => !!S[k] && near(S[k].x, S[k].z, r), lobby = (spot: string) => this.go(id, 'lobby', 'lobby:' + id, spot, spot === 'stairs');
    if (a.part === 'lobby') {
      if (near(R.door.x, R.door.z, 1.3)) add('interact', 'Leave the hotel', () => g.leaveRoom());
      else if (near(R.counter.x, R.counter.z, 2)) add('interact', key ? `Reception: your room is ${key.no}` : `Check in at ${h.name}`, () => g.menus.panel(this.reception(id)));
      else if (by('lift', 0.9) || by('stairs')) { const lift = by('lift', 0.9), l = [...new Set(this.cards(id).map((c) => c.floor))], what = lift ? 'Take the lift' : 'Take the stairs'; if (!l.length) add('interact', lift ? 'The lift needs a key card' : 'The stairs are for guests', () => { g.audio.ui('bad'); g.hud.say('Reception', 'You can go up once you have checked in, right here at the desk, or when a guest has let you in.'); }); else add('interact', l.length > 1 ? what : `${what} to floor ${l[0]}`, () => (l.length > 1 ? g.menus.panel(this.floors(id, lift ? S.lift : null)) : this.up(id, l[0], lift ? S.lift : null))); }
      else if (by('staff')) add('interact', 'Staff only', () => { g.audio.knock(); g.hud.say('Reception', 'That door is for staff only, sorry.'); });
      else if (by('vend')) add('interact', `Buy a cold cola for ${money(CAN)}`, () => { if (!spend(CAN, h.name)) { g.hud.toast(this.no('Not enough money'), 'warn'); return; } g.audio.gulp(); g.player.heal(15); g.player.stamina = 100; g.hud.toast('Ice cold', 'good'); });
      else if (by('tv', 1.15) && g.tv.offer) add('interact', g.tv.offer, () => g.tv.watch()); return true;
    }
    if (a.part === 'hall') {
      if (near(R.door.x, R.door.z, 0.95)) add('interact', 'Take the lift to the lobby', () => this.ride({ ...R.door, h: Math.PI }, 'To the lobby', () => lobby('lift')));
      else if (by('stairs')) add('interact', 'Take the stairs to the lobby', () => lobby('stairs'));
      else for (let i = 1; i <= DOORS; i++) if (by('d' + i, 0.85)) { const no = a.floor * 100 + i, c = this.cards(id).find((q) => q.no === no), home = g.net.on && g.net.others.some((p) => p.stay?.id === id && p.stay.no === no); if (c) add('interact', `Open room ${no}`, () => { g.audio.ui('check'); this.go(id, c.plus ? h.plus : h.room, `stay:${id}:${c.who}`, '', false, () => g.hud.banner(`Room ${no}`, c.who === 'me' ? `Yours for ${hours(staying(id, g.hour))}` : `${g.net.nameOf(c.who)} stays here`)); }); else add('interact', `Knock on room ${no}`, () => { g.audio.knock(); if (home) this.knock(id, no); else g.hud.toast(key ? `Your key card is for room ${key.no}` : 'Nobody opens', 'warn'); }); break; } return true;
    }
    if (near(R.door.x, R.door.z, 1.3)) { const o = this.order; if (o && this.bell && !this.away) { add('interact', `Take the ${DISHES[o.dish].name.toLowerCase()}`, () => this.take()); return true; } const s = profile.getState().stay, no = (a.host ? this.keys.find((k) => k.owner === a.host && k.id === id)?.no : s?.id === id ? s.no : 0) || 201; add('interact', 'Go out to the hallway', () => this.go(id, 'hall', `hall:${id}:${Math.floor(no / 100)}`, 'd' + (no % 100), true)); return true; }
    if (by('basin')) { add('interact', 'Freshen up', () => { g.audio.water(3); g.tasks.start({ label: 'Freshening up', secs: 3.2, pin: { x: S.basin.x, z: S.basin.z + 0.14, h: S.basin.h, stance: 'work' }, view: 0.45, done: () => { g.player.stamina = 100; g.needs?.wash(); g.audio.ui('pass'); g.hud.toast('Fresh again', 'good'); } }); }); return true; }
    const call = () => g.menus.panel(this.phone(id)); if (by('phone')) { add('interact', 'Call the reception', call); return true; } if (!S.phone && by('bed', 1.15)) add('job', 'Call the reception', call); return false;
  }

  // ------------------------------------------------------------ the reception
  private more(id: string): Row[] { const g = this.g, h = hotelOf(id)!, plus = !!profile.getState().stay?.plus; return STAYS.map((s): Row => ({ label: `${s.hours} more hours`, price: money(rateOf(h, s.hours, plus)), act: () => { if (!stayLonger(id, g.hour, s.hours)) return this.no('Not enough money'); g.audio.ui('buy'); saveGame(); return `Yours for ${hours(staying(id, g.hour))}`; } })); }
  private bye(id: string) { const g = this.g; checkOut(); this.order = null; saveGame(); g.audio.ui('ok'); g.menus.close(); g.hud.say('Reception', 'Thank you for staying with us. Take care!'); if (this.at?.part === 'stay') this.go(id, 'lobby', 'lobby:' + id, 'lift'); }
  /** Where the hotel puts the car of a guest: under the rooms if it has places there, or else along the street outside. */
  private bay(id: string) { const g = this.g, q = this.poi(id), free = id === 'pahinga' ? BAYS.find((b) => !g.vehicles.some((v) => Math.hypot(v.x - b.x, v.z - b.z) < 3.4)) : undefined; return free || curb(g.nav, q.x, q.z); }
  private cars(id: string): Row[] { const g = this.g; return profile.getState().garage.map((c, i): Row => ({ label: `Park my ${specOf(c.model).name} here`, note: 'Free for guests', act: () => { const b = this.bay(id); g.deliver(i, b.x, b.z, b.h); g.audio.ui('ok'); saveGame(); return id === 'pahinga' ? 'Parked in the drive-in, next to the front door' : 'Parked outside, along the street'; } })); }
  reception(id: string): Panel {
    const g = this.g, h = hotelOf(id)!, sell = (plus: boolean): Row[] => STAYS.map((s): Row => ({ label: `${plus ? 'Premium' : 'Standard'} room, ${s.hours} hours`, note: plus ? (s === STAYS[0] ? 'A king-size bed and more space, on the top floor' : undefined) : s.hours === 12 ? 'A whole night' : s === STAYS[0] ? 'Double bed, TV and a bathroom' : undefined, price: money(rateOf(h, s.hours, plus)), act: () => { const no = checkIn(id, g.hour, s.hours, plus, new Set((g.net.others || []).filter((p) => p.stay?.id === id).map((p) => p.stay!.no))); if (!no) return this.no('Not enough money'); g.audio.ui('buy'); this.warned = this.late = 0; saveGame(); g.menus.close(); g.hud.say('Reception', `Room ${no}, on floor ${Math.floor(no / 100)}. Here is your key card. The elevator is on your right.`); } }));
    return { title: h.name, sub: () => { const k = keyOf(id, g.hour); return k ? `Your room is ${k.no}, on floor ${k.floor}. It is yours for ${hours(k.left)}.` : h.blurb; }, rows: () => (keyOf(id, g.hour) ? [...this.more(id), ...this.share(), ...this.callers(id), ...this.cars(id), { label: 'Check out', note: 'Hand in the key card. Time that is left is not paid back', act: () => this.bye(id) }] : [...this.callers(id), ...sell(false), ...sell(true)]) };
  }
  /** The telephone in the room. */
  phone(id: string): Panel {
    const g = this.g, h = hotelOf(id)!; return { title: 'Reception', sub: () => (this.order ? `Your ${DISHES[this.order.dish].name.toLowerCase()} is on its way.` : `${h.name}. Food is brought to your door.`), rows: () => [...Object.keys(DISHES).map((k): Row => ({ label: DISHES[k].name, note: `+${DISHES[k].hp} health`, price: money(plateOf(k)), off: !!this.order, act: () => { if (this.order) return; if (!spend(plateOf(k), h.name)) return this.no('Not enough money'); this.order = { dish: k, t: COOKS }; g.audio.ui('buy'); saveGame(); return `${DISHES[k].name} is on its way`; } })), ...(this.at?.host ? [] : [...this.share(), ...this.more(id), { label: 'Check out', note: 'Hand in the key card and go down to the lobby', act: () => this.bye(id) }])] };
  }
  private take() { const g = this.g, o = this.order, r = g.player.rig; if (!o || !this.bell) return; if (!r.dish) r.dish = o.dish; else if (!pack(o.dish, 1)) { g.hud.toast(this.no('Your hands and your bag are full'), 'warn'); return; } this.bell.rig.dish = ''; this.order = null; this.away = 0.01; g.audio.ui('ok'); g.hud.say('Room service', 'Enjoy your meal!'); saveGame(); }

  // ------------------------------------------------------------ as time goes by
  /** The guard outside the drive-in hotel, for as long as someone could see them. */
  private post: Npc | null = null;
  private outside() { const g = this.g, p = g.player, d = p.interior ? 1e9 : Math.hypot(p.x - REDHOTEL.door, p.z - REDHOTEL.z - REDHOTEL.d / 2); if (this.post && (this.post.gone || d > 110)) { this.post.gone = true; this.post = null; } if (this.post || d > 90) return; const n = (this.post = new Npc('actor', REDHOTEL.door + 2.75, REDHOTEL.z + REDHOTEL.d / 2 + 1.5, roleLook('guard'))); n.heading = 0; n.name = 'guard-pahinga'; n.persistent = true; g.npcs.push(n); }
  update(dt: number) {
    this.outside(); const g = this.g, p = g.player, a = this.at; if (!a) { this.riding = false; if (this.bell) this.dismiss(); if (this.order && !p.interior) this.order = null; return; } const R = g.rooms[p.interior as RoomKind], five = `${p.inst} ${clock(g.hour, 0)}`; this.doors(R, dt);
    if (a.part === 'lobby' && this.known !== five) { this.known = five; if (this.told === p.inst) R.write?.(this.words(a.h)); }
    if (a.part !== 'stay') { if (this.bell) this.dismiss(); return; } this.service(R, dt); if (a.host) return; /* only whoever pays has to watch the clock */ const left = staying(a.id, g.hour), s = profile.getState().stay, mine = s?.id === a.id; if (left > 0.75) { this.warned = this.late = 0; return; }
    if (!this.warned && left > 0) { this.warned = 1; g.hud.say('Reception', 'Your time is almost up. Call us if you want to stay longer.'); } if (left > 0 || g.tasks.now || p.busy) return; // nobody is woken up, or taken away from their plate
    if (this.warned < 2 && mine) { this.warned = 2; this.late = 0; g.hud.say('Reception', 'Your time is up. Please pay for more hours, or come down to the lobby.'); } if ((this.late += dt) < GRACE && mine) return; this.late = this.warned = 0; this.order = null; if (g.menus.open) g.menus.close(); checkOut(); saveGame(); this.go(a.id, 'lobby', 'lobby:' + a.id, 'lift', false, () => g.hud.say('Reception', 'We had to give your room to the next guest. You are welcome back any time.'));
  }
  /** Doors that open for whoever comes near, and stay shut while the lift moves. */
  private doors(R: Room, dt: number) {
    const g = this.g, p = g.player; for (const s of R.slides || []) { const lift = s.id === 'lift', near = (x: number, z: number) => Math.hypot(x - s.x, z - s.z) < (lift ? 1.75 : 1.9), open = !(lift && this.riding) && (near(p.x, p.z) || [...g.net.remotes.values()].some((r) => r.inst === g.net.here && near(r.x, r.z))), id = R.kind + s.id; if (open !== !!this.slid.get(id)) { this.slid.set(id, open); g.audio.slide(); if (lift && open) g.audio.ding(); }
      const was = s.open; s.open = clamp01(damp(s.open, open ? 1.02 : -0.02, 4.5, dt)); if (s.open !== was) settle(s); }
  }
  /** Someone from the kitchen knocks, waits at the door with the plate, and leaves again. */
  private service(R: Room, dt: number) {
    const g = this.g, o = this.order, b = this.bell; if (o && !b) { const was = o.t; o.t -= dt; if (was > 1.2 && o.t <= 1.2) { g.audio.knock(); g.hud.toast(`Room service: your ${DISHES[o.dish].name.toLowerCase()} is at the door`, 'good'); } if (o.t > 0) return; const n = (this.bell = new Npc('actor', R.door.x, R.door.z + 1.25, roleLook('bell'), 0)); n.name = 'clerk-service'; n.persistent = true; n.heading = Math.PI; n.state = 'barber'; n.rig.dish = o.dish; g.npcs.push(n); g.audio.door(); this.away = 0; return; }
    if (!b) return; const to = this.away ? R.door.z + 1.3 : R.door.z + 0.12, d = to - b.z, go = Math.min(Math.abs(d), WALK * dt) * Math.sign(d), moving = Math.abs(d) > 0.03; b.z += go; b.rig.speed = damp(b.rig.speed, moving ? WALK : 0, 9, dt); b.rig.stance = 'move'; b.heading = dampAngle(b.heading, this.away ? 0 : Math.PI, 9, dt); if (this.away && (this.away += dt) > 0.4 && !moving) { g.audio.door(); this.dismiss(); }
  }
  private dismiss() { if (this.bell) this.bell.gone = true; this.bell = null; this.away = 0; }
}
