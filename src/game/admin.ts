import { order, weatherNow, type Weather } from '../core/forecast';
import { VEHICLES } from '../render/vehicleSpecs';
import { vault } from '../render/avatars';
import { groundHeight } from '../world/citymap';
import { WEAPON_ORDER } from './combat';
import { CHOICES, findPlace, plain, press, suggest, uncheated, type Hint, type Known } from './commands';
import type { Game } from './game';
import type { Panel, Row } from './interact';
import { curb } from './phone';
import { HEROES } from './hero';
import { BossMenu } from './bossmenu';
import type { BossPage } from './bulkan';
import { PowerMenu } from './powermenu';
import type { Vehicle } from './vehicle';

const SKIES: Weather[] = ['clear', 'cloudy', 'rain', 'storm', 'fog'];
const COLORS = ['#c8102e', '#1f4fa3', '#f2b705', '#141517', '#e9e6df', '#1d7a4c'];
/** What the city says when it was asked to change the library. */
export interface Answer { ok?: boolean; id?: string; why?: string; ticket?: string }
interface Order { do: string; by?: string; n?: number; on?: boolean; id?: string; x?: number; z?: number; to?: string }

/**
 * Commands for admins, and what they do in the player's own game. The city decides who is an admin and passes orders on;
 * nothing here gives anyone a right they do not have there.
 */
export class Admin {
  rank: 'host' | 'admin' | '' = ''; private ghost = false; private pull = 1; /** The last vehicle that came out of nowhere. */ private last: Vehicle | null = null;
  constructor(private g: Game) { this.powers = new PowerMenu(g, this); this.bosses = new BossMenu(g, this); }
  get on() { return !!this.rank; }
  /** Nobody sees them, and nothing goes after them. */
  get unseen() { return this.ghost; }
  /** The cheats that are on, in words. */
  get now(): string[] { const c = this.g.player.cheat; return [this.g.hero?.now?.hero.name, this.g.god && 'cannot be hurt', c.fly && 'flying', this.ghost && 'invisible', this.g.speedster.on && `running with Flash at level ${this.g.speedster.on}`, c.jump > 1 && 'jumping high'].filter((s) => !!s) as string[]; }
  /** Coming into the city, or back into it after an interruption. The city no longer knows who was invisible or frozen. */
  welcome(rank: string) { const c = this.g.player.cheat, was = this.ghost; c.held = false; this.ghost = false; this.ranked(rank); if (was && this.on) this.say('Others can see you again', 'warn'); }
  ranked(rank: string) { const had = this.rank; this.rank = rank === 'host' || rank === 'admin' ? rank : ''; if (!this.rank) this.off(); this.g.menus?.redraw?.(); return this.rank && !had; }
  private off() { const g = this.g, held = g.player.cheat.held; g.god = false; Object.assign(g.player.cheat, uncheated(), { held }); this.ghost = false; }
  /** The player has left the city. */
  reset() { this.rank = ''; this.last = null; this.off(); this.g.player.cheat.held = false; this.sets({ weather: null, gravity: 1, zombies: false }); }
  private say(t: string, kind = 'good') { this.g.hud.toast(t, kind); }

  // ------------------------------------------------------------ what changes for everyone
  sets(w?: { weather?: unknown; gravity?: unknown; zombies?: unknown }) {
    const g = this.g, sky = SKIES.includes(w?.weather as Weather) ? (w!.weather as Weather) : null, k = Number(w?.gravity), pull = k >= 0.05 && k <= 2 ? k : 1; if (sky !== order.weather) { order.weather = sky; g.sky.setWeather(weatherNow(), 1); }
    if (pull !== this.pull) this.say(pull === 1 ? 'Gravity is back to normal' : pull < 0.3 ? 'Gravity is as weak as on the moon' : 'Gravity is weaker now', ''); this.pull = g.phys.pull = pull; g.undead.set(w?.zombies === true);
  }

  // ------------------------------------------------------------ orders from the city
  order(m: Order) {
    const g = this.g, p = g.player, c = p.cheat, by = m.by, on = (b: boolean, yes: string, no: string) => this.say(b ? yes : no, b ? 'good' : ''), high = () => { c.jump = m.n ? Math.min(5, Math.max(1, m.n)) : c.jump > 1 ? 1 : 3; on(c.jump > 1, 'You jump higher now', 'You jump normally again'); };
    switch (m.do) {
      case 'god': on((g.god = !g.god), 'Nothing can hurt you now', 'You can be hurt again'); break;
      case 'fly': on((c.fly = !c.fly), g.input.touch.on ? 'Flying. Jump goes up, crouch goes down' : 'Flying. Space goes up, C goes down, Shift is fast', 'No longer flying'); break;
      case 'ghost': on((this.ghost = !!m.on), 'Nobody can see you now', 'Others can see you again'); break;
      case 'jump': high(); break;
      case 'heal': if (!p.alive) break; p.heal(100); p.stamina = 100; this.say(by ? `${by} healed you` : 'Healed'); break;
      case 'armor': p.armor = 100; this.say(by ? `${by} gave you full armor` : 'Full armor'); break;
      case 'guns': for (const w of WEAPON_ORDER) if (w !== 'fists') p.give(w, 500); this.say(by ? `${by} gave you every weapon` : 'You have every weapon'); break;
      case 'wanted': { const n = Math.min(5, Math.max(0, Math.round(m.n || 0))), at = p.interior ? g.returnTo : p; g.wanted.clear(); g.police.reset(true); if (n) g.wanted.atLeast(n, at.x, at.z); else this.say(by ? `${by} called the police off` : 'The police are gone'); break; }
      case 'fix': if (p.wheel) { this.mend(p.wheel); this.say('Good as new'); } else this.say('Get into a vehicle first', 'warn'); break;
      case 'car': this.car(m.id || ''); break;
      case 'put': this.put(m.x!, m.z!, m.to ? `You are with ${m.to}` : by ? `${by} brought you here` : 'You were brought here', !!m.to); break;
      case 'go': this.go(m.to || ''); break;
      case 'freeze': c.held = !!m.on; if (c.held) this.stop(); if (c.held) this.say(by ? `${by} froze you. You cannot move for now` : 'You cannot move for now', 'warn'); else this.say('You can move again'); break;
      case 'help': this.show(); break;
    }
    g.menus.redraw?.();
  }
  private mend(v: Vehicle) { if (v.dead) return; v.hp = v.maxHp; v.damage = 0; v.fire = 0; }
  /** The page about superpowers, and what the city says for it. */
  readonly powers: PowerMenu; flashes(m: any) { this.powers.flashes(m); } heroes(m: any) { this.powers.heroes(m); }
  /** The page about the monster boss, and what the city says for it. */ readonly bosses: BossMenu; boss(m: BossPage) { this.bosses.news(m); }
  // ------------------------------------------------------------ the library of heroes
  private waits = new Map<number, (r: Answer) => void>(); private asked = 0;
  /** Ask the city to change something in the library. It answers with what came of it, or with what has to be different. */
  ask(m: { do: string; [k: string]: unknown }) { const n = ++this.asked; return new Promise<Answer>((ok) => { const late = setTimeout(() => done({ why: 'The city did not answer. Try again.' }), 15000), done = (r: Answer) => { clearTimeout(late); this.waits.delete(n); ok(r); }; this.waits.set(n, done); this.g.net.send({ t: 'library', n, ...m }); }); }
  answered({ t: _t, n, ...r }: any) { this.waits.get(n)?.(r); }
  /** Send a 3D model to the city, which has a look at it and keeps it if it can be used. */
  async bring(file: Blob, about: { name: string; from: string; right: boolean }, fetcher: typeof fetch = fetch): Promise<Answer> { const t = await this.ask({ do: 'ticket', ...about, size: file.size }); if (!t.ticket) return t; try { return await (await fetcher(vault.root + '/api/model', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-ticket': t.ticket }, body: file })).json(); } catch { return { why: 'The model did not arrive. Check your connection and try again.' }; } }
  update() { const g = this.g; this.powers.update(); this.bosses.update(); if (g.god && g.player.wheel) this.mend(g.player.wheel); }
  /** Whatever the player is in the middle of ends. */
  private stop() { const g = this.g; if (g.menus.open) g.menus.close(); g.tasks.cancel(); g.company.loose(); }
  private go(to: string) {
    const g = this.g, p = g.player; if (!to) { const w = g.waypoint; if (!w) return this.say('Set a marker on the map first', 'warn'); g.waypoint = null; return this.put(w.x, w.z, 'Here is your marker', true); }
    const q = findPlace(g.city.pois, to, p.interior ? g.returnTo : p); if (!q) return this.say(`There is no player or place called ${to}`, 'warn'); this.put(q.x + Math.sin(q.rot) * 1.6, q.z + Math.cos(q.rot) * 1.6, q.name, true);
  }
  /** Move the player, with the car they drive if they chose to go themselves. */
  private put(x: number, z: number, why: string, own: boolean) {
    const g = this.g, p = g.player; if (!p.alive || !Number.isFinite(x) || !Number.isFinite(z)) return; this.stop(); g.fade(0, 1); g.after(0.5, () => {
      g.fade(1, 0); if (!p.alive || g.mode === 'title') return; const v = own && !p.interior ? p.wheel : null; let h = g.cam.yaw; if (v && !v.dead) { const c = curb(g.nav, x, z); if (c.far < 60) { v.teleport(c.x, c.z, c.h); g.cam.yaw = c.h; g.cam.snap(); g.reroute(true); return this.say(why); } }
      if (p.ride) p.exit(true); if (p.interior) g.leaveRoom(true); g.fade(1, 0); const a = Math.random() * 6.28, r = own ? 0 : 1.6, s = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }; if (groundHeight(s.x, s.z) < -0.3) { const c = curb(g.nav, s.x, s.z); Object.assign(s, { x: c.x, z: c.z }); h = c.h; } g.nav.pushOut(s, 0.5); p.place(s.x, s.z, h); g.cam.yaw = h; g.cam.snap(); g.reroute(true); this.say(why);
    });
  }
  /** Go somewhere from a page of the menu. */ place(x: number, z: number, why: string) { this.put(x, z, why, true); }
  private car(what: string) {
    const g = this.g, p = g.player, w = plain(what), spec = VEHICLES.find((v) => v.id === w) || VEHICLES.find((v) => v.id.startsWith(w)) || VEHICLES.find((v) => plain(v.name).includes(w)); if (!w || !spec) return this.say(`There is no vehicle called ${what}. Try vanta or jeepney`, 'warn'); if (!p.alive) return; if (p.interior) return this.say('Go outside first', 'warn');
    this.stop(); const at = curb(g.nav, p.x, p.z), s = at.far < 14 ? at : { x: p.x, z: p.z, h: p.heading }; if (at.far >= 14) g.nav.pushOut(s, 2.4); if (p.ride) p.exit(true); if (this.last && g.vehicles.includes(this.last)) g.removeVehicle(this.last); for (const q of [...g.vehicles]) if (!q.remote && Math.hypot(q.x - s.x, q.z - s.z) < 5) g.removeVehicle(q);
    const v = g.spawnVehicle(spec.id, COLORS[Math.floor(Math.random() * COLORS.length)], s.x, s.z, s.h); v.persistent = v.stolen = true; this.last = v; p.place(s.x, s.z, s.h); p.seat(v); g.cam.yaw = s.h; g.cam.snap(); this.say(spec.name);
  }

  // ------------------------------------------------------------ typing commands, or choosing them
  run(text: string) { this.g.net.send({ t: 'cmd', text: '/' + text }); }
  /** How to name a player in a command. Two with the same name, or one without letters, go by their number. */
  ref(p: { id: string; name: string }) { const w = plain(p.name); return !w || w === 'all' || this.g.net.others.some((q) => q.id !== p.id && plain(q.name) === w) ? p.id : p.name; }
  hints(text: string): Hint[] { return this.on ? suggest(text, this.known) : this.given(text); }
  /** Someone who was given Flash or a hero, and is not an admin, only gets to see how to switch that on and off. */
  private given(text: string): Hint[] {
    const g = this.g, h = g.hero, l: Hint[] = g.speedster.may ? [{ fill: '/flash on', note: 'Run like lightning' }, { fill: '/flash off', note: 'Run like everyone else again' }] : []; for (const q of HEROES) if (h?.may.includes(q.id)) { l.push({ fill: `/hero ${q.id}`, note: `Become ${q.name}` }); if (q.forms.length > 1) for (const f of q.forms) l.push({ fill: `/hero ${q.id} ${f.id}`, note: f.name }); } if (h?.on) l.push({ fill: '/hero off', note: 'Be yourself again' });
    return text[0] === '/' ? l.filter((q) => q.fill.startsWith(text.toLowerCase()) && q.fill !== text) : [];
  }
  /** What Enter in the chat box does with what was typed and the line that is lit up. */
  enter(text: string, chosen: number, picked: boolean) { if (this.on) return press(text, this.known, chosen, picked); const h = this.given(text)[chosen]; return { run: h ? h.fill : text.trim() }; }
  private get known(): Known { const g = this.g, p = g.player.interior ? g.returnTo : g.player; return { host: this.rank === 'host', players: g.net.others.map((q) => this.ref(q)), cars: VEHICLES.map((v) => ({ id: v.id, name: v.name })), places: [...new Set([...g.city.pois].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).map((q) => q.name))] }; }
  private do(label: string, note: string, cmd: string, on = false): Row { return { label, note, on, act: () => this.run(cmd) }; }
  private list(title: string, sub: string, rows: () => Row[]) { const g = this.g, back: Row = { label: 'Back', note: 'To all commands', act: () => this.show() }; g.menus.panel({ title, sub, rows: () => [...rows(), back] }); }
  show() { this.g.menus.panel(this.panel()); }
  panel(): Panel {
    const g = this.g, c = g.player.cheat, open = (label: string, note: string, act: () => void): Row => ({ label, note, act }), pick = (k: keyof typeof CHOICES, title: string) => () => this.list(title, 'This changes it for everyone in the city.', () => CHOICES[k].map(([w, note]) => this.do(w[0].toUpperCase() + w.slice(1), note, `${k} ${w}`, k === 'weather' && order.weather === w)));
    return { title: 'Admin', sub: () => (this.now.length ? `Right now you are ${this.now.join(', ')}.`.replace('you are cannot', 'you cannot') : g.input.touch.on ? 'Every command also works in the chat, such as /time night.' : 'Every command also works in the chat: press Enter and type /time night.'), rows: () => [
      open('Players', 'Go to them, bring them here, heal, freeze or remove them', () => this.players()), open('Get a vehicle', 'Any car, bike, jeepney or tricycle, right here', () => this.list('Get a vehicle', 'It appears at the side of the road with you in it.', () => VEHICLES.map((v) => this.do(v.name, v.id, 'car ' + v.id)))),
      this.do('Nothing can hurt you', 'Also protects what you drive', 'god', g.god), this.do('Fly', g.input.touch.on ? 'Jump goes up, crouch goes down' : 'Space goes up, C goes down, Shift is fast', 'fly', c.fly), this.do('Be invisible', 'Nobody can see you, or find you on the map', 'ghost', this.ghost), this.do('Jump higher', 'And land softly', 'jump', c.jump > 1), { label: 'Superpowers', note: 'Heroes and Flash: become one, choose who may, and see what happened', on: !!g.speedster.on || !!g.hero?.on, act: () => this.powers.show() },
      this.do('Heal yourself', 'Full health and stamina', 'heal'), this.do('Full armor', '', 'armor'), this.do('Every weapon', 'Fully loaded', 'guns'), this.do('Call the police off', 'No more stars', 'wanted 0'), this.do('Repair your vehicle', '', 'fix'), this.do('Go to your map marker', 'Tap or click the map to set one', 'go'),
      open('Time of day', 'For everyone', pick('time', 'Time of day')), open('Weather', 'For everyone', pick('weather', 'Weather')), open('Gravity', 'For everyone', pick('gravity', 'Gravity')), this.do('Giant', 'A Kapre walks the city and drops money when it is hurt. Again sends it away', 'monster', !!g.giant.here), { label: 'Monster boss', note: 'Bulkan, a volcano giant that everyone fights together: call it, and choose how hard it is', on: !!g.bulkan.here, act: () => this.bosses.show() }, this.do('Zombies', 'Everyone in the streets wants to eat the players. Again ends it', 'zombies', g.undead.on), open('Message to everyone', 'Shown big on every screen', () => { g.menus.close(); g.hud.social.open('/say '); }), this.do('Who is banned', 'Type /unban and a name to let someone back in', 'unban'),
    ] };
  }
  private players() { const g = this.g; this.list('Players', 'Choose who it is for.', () => { const l = g.net.others; return l.length ? [...l.map((p): Row => ({ label: p.name, note: g.net.remotes.has(p.id) ? 'In the city now' : 'Not in sight', act: () => g.menus.panel(this.person(p.id)) })), this.do('Bring everyone here', '', 'bring all'), this.do('Heal everyone', '', 'heal all'), this.do('Freeze everyone', 'Nobody can move, except admins', 'freeze all'), this.do('Let everyone move again', '', 'free all')] : [{ label: 'Nobody else is here right now', off: true }]; }); }
  person(id: string): Panel {
    const g = this.g, p = () => g.net.people.get(id), n = () => p()?.name || 'Someone', cmd = (label: string, note: string, c: string) => this.do(label, note, `${c} ${this.ref({ id, name: n() })}`); return { title: n(), sub: () => (p()?.on ? 'In the city now' : 'Away'), rows: () => !this.on || !p()?.on ? [] : [
      cmd('Go to them', 'With your car, if you drive one', 'go'), cmd('Bring them here', '', 'bring'), cmd('Heal them', '', 'heal'), cmd('Give them armor', '', 'armor'), cmd('Give them every weapon', '', 'guns'), cmd('Call their police off', '', 'wanted 0'), cmd('Send the police after them', 'Three stars', 'wanted 3'), cmd('Freeze them', 'They cannot move until you free them', 'freeze'), cmd('Let them move again', '', 'free'), { label: 'Superpowers', note: 'Heroes and Flash: give them, take them away, or switch them on', act: () => this.powers.one(id) }, cmd('Remove them from the city', 'They can come back', 'kick'), cmd('Ban them', 'They stay out until you type /unban', 'ban'),
      ...(this.rank === 'host' ? [cmd('Make them an admin', 'They can use every command here except this one', 'admin'), cmd('No longer an admin', '', 'unadmin')] : []), { label: 'Back', note: 'To all commands', act: () => this.show() },
    ] };
  }
}
