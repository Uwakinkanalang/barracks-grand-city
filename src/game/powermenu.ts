import type { Admin } from './admin';
import { LEVELS } from './flash';
import type { Game } from './game';
import { HEROES, POWERS } from './hero';
import BOOK from './heroes.json';
import type { Panel, Row } from './interact';

interface Entry { at: number; by: string; what: string; who: string; n?: number }
interface Runner { id: string; name: string; here: boolean; admin: boolean; may: boolean; on: number; level: number }
interface Person { id: string; name: string; here: boolean; admin: boolean; may: string[]; on: string; form: string; off: string[]; tough: boolean }
/** A 3D model somebody brought in, and which heroes look like it. */
export interface Model { id: string; name: string; from: string; by: string; tris: number; size: number; at: number; used: string[] }
type Tune = typeof BOOK.tune;
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? v : []), people = <T extends { id: string }>(v: unknown) => list<T>(v).filter((p) => typeof p?.id === 'string');
const heroOf = (id: string) => HEROES.find((h) => h.id === id), nameOf = (id: string) => heroOf(id)?.name || id, formOf = (id: string, f: string) => heroOf(id)?.forms.find((q) => q.id === f)?.name || f, powerOf = (id: string) => POWERS.get(id)?.name || id;
const TUNES: [keyof Tune, string, string][] = [['damage', 'Damage', 'How much every blow, bolt and beam hurts'], ['speed', 'Speed', 'How fast heroes fly and run'], ['energy', 'Energy', 'How quickly their energy comes back'], ['rest', 'Waiting time', 'How long a power has to rest. More is slower']], STEPS = [25, 50, 75, 100, 125, 150, 200, 300];

/** One line of the history of Flash, in words. */
export function told(e: Entry) {
  const own = e.by === e.who, n = e.n ? `, level ${e.n}` : ''; switch (e.what) {
    case 'give': return `${e.by} gave Flash to ${e.who}`; case 'remove': return `${e.by} took Flash away from ${e.who}`; case 'on': return own ? `${e.who} switched Flash on${n}` : `${e.by} switched Flash on for ${e.who}${n}`; case 'off': return own ? `${e.who} switched Flash off` : `${e.by} switched Flash off for ${e.who}`;
    case 'level': return own ? `${e.who} chose level ${e.n}` : `${e.by} set ${e.who} to level ${e.n}`; case 'max': return `${e.by} set the highest level to ${e.n}`; case 'stop': return `${e.by} stopped Flash for everyone`; case 'allow': return `${e.by} allowed Flash again`; default: return `${e.by}: ${e.what} ${e.who}`.trim();
  }
}
/** And one of the history of heroes. */
export function tale(e: Entry) {
  const [a, b = '', , c = ''] = String(e.what).split(' '), rest = String(e.what).slice(a.length + 1), own = e.by === e.who; switch (a) {
    case 'give': return `${e.by} gave ${nameOf(b)} to ${e.who}`; case 'remove': return `${e.by} took ${nameOf(b)} away from ${e.who}`; case 'off': return own ? `${e.who} is themselves again` : `${e.by} turned ${e.who} back`; case 'stop': return `${e.by} stopped heroes for everyone`; case 'allow': return `${e.by} allowed heroes again`;
    case 'create': return `${e.by} made the hero ${nameOf(b)}`; case 'change': return `${e.by} changed the hero ${nameOf(b)}`; case 'delete': return `${e.by} deleted the hero ${nameOf(b)}`; case 'show': return `${e.by} switched ${nameOf(b)} on again`; case 'hide': return `${e.by} switched ${nameOf(b)} off for everyone`; case 'model': return `${e.by} added the 3D model ${rest}`; case 'drop': return `${e.by} deleted the 3D model ${rest}`;
    case 'tough': return `${e.by} made ${e.who} ${b === 'on' ? 'impossible to hurt' : 'able to be hurt again'}`;
  }
  if (POWERS.has(a)) return `${e.by} switched ${powerOf(a)} ${b} for ${e.who || (c === 'all' ? 'everyone' : nameOf(c))}`; const t = TUNES.find(([k]) => k === a); if (t) return `${e.by} set ${t[1].toLowerCase()} to ${b} percent`; if (heroOf(a)) return own ? `${e.who} became ${nameOf(a)}, ${formOf(a, b)}` : `${e.by} turned ${e.who} into ${nameOf(a)}, ${formOf(a, b)}`; return `${e.by}: ${e.what} ${e.who}`.trim();
}

/**
 * The page of the Admin menu about superpowers: heroes and Flash together. Everything on it comes from the city, and every button is a
 * command the city checks again.
 */
export class PowerMenu {
  /** What the city says about Flash. */ private F = { people: [] as Runner[], log: [] as Entry[], max: LEVELS.length, locked: false };
  /** And about heroes: which powers are off for everyone, which heroes are, who made them, and the 3D models there are. */ H = { people: [] as Person[], log: [] as Entry[], off: [] as string[], hidden: [] as string[], made: [] as { id: string; by: string; at: number }[], models: [] as Model[], tune: { ...BOOK.tune }, locked: false };
  private reads = false; private word = '';
  constructor(private g: Game, private a: Admin) {}
  /** What the city says when it was asked, and again whenever something changes. */
  flashes(m: any) { this.F = { people: people<Runner>(m?.people), log: list<Entry>(m?.log), max: Number.isInteger(m?.max) ? m.max : this.F.max, locked: m?.locked === true }; if (this.reads) this.g.menus.redraw?.(); }
  heroes(m: any) { this.H = { people: people<Person>(m?.people).map((p) => ({ ...p, may: list(p.may), off: list(p.off) })), log: list(m?.log), off: list(m?.off), hidden: list(m?.hidden), made: list(m?.made), models: list(m?.models), tune: { ...BOOK.tune, ...(m?.tune && typeof m.tune === 'object' ? m.tune : {}) }, locked: m?.locked === true }; if (this.reads) this.g.menus.redraw?.(); }
  /** Stop listening once nobody looks any more. */
  update() { if (this.reads && !this.g.menus.open) { this.reads = false; for (const t of ['flashes', 'heroes']) this.g.net.send({ t, off: true }); } }
  listen() { if (!this.reads) { this.reads = true; for (const t of ['flashes', 'heroes']) this.g.net.send({ t }); } }

  private cmd(label: string, note: string, cmd: string | string[], on = false, off = false): Row { return { label, note, on, off, act: () => { for (const c of [cmd].flat()) this.a.run(c); } }; }
  private open(label: string, note: string, act: () => void): Row { return { label, note, act }; }
  private page(title: string, sub: Panel['sub'], rows: () => Row[], back: [string, () => void], more: Partial<Panel> = {}) { this.g.menus.panel({ title, sub, rows: () => (this.a.on ? [...rows(), { label: 'Back', note: back[0], act: back[1] }] : []), ...more }); this.listen(); }
  private get locked() { return this.F.locked || this.H.locked; }
  /** Everyone there is something to say about: those who are here, and those who were given something. */
  private get crowd() { const l = new Map<string, { id: string; name: string; here: boolean; admin: boolean; f?: Runner; h?: Person }>(); for (const f of this.F.people) l.set(f.id, { ...f, f }); for (const h of this.H.people) l.set(h.id, { ...h, f: l.get(h.id)?.f, h }); return [...l.values()]; }
  private word1(p: { here: boolean; admin: boolean; f?: Runner; h?: Person }) {
    const now = [p.h?.on && `${nameOf(p.h.on)}, ${formOf(p.h.on, p.h.form)}`, p.f?.on && `Flash, level ${p.f.on}`].filter(Boolean), may = [...(p.h?.may || []).map(nameOf), ...(p.f?.may ? ['Flash'] : [])]; return (now.length ? `Right now: ${now.join(' and ')}` : p.admin ? 'Admin, may use everything' : may.length ? `May use ${may.join(', ')}` : 'No superpowers') + (p.here ? '' : ', away');
  }
  show() {
    this.word = ''; const on = (p: { f?: Runner; h?: Person }) => !!(p.f?.on || p.h?.on), sort = (p: { admin: boolean; f?: Runner; h?: Person }) => (on(p) ? 0 : p.admin ? 2 : p.f?.may || p.h?.may.length ? 1 : 3);
    this.page('Superpowers', () => { const n = this.crowd.filter(on).length; return this.locked ? 'Stopped for everyone except admins.' : `${n || 'Nobody'} ${n === 1 ? 'player uses' : n ? 'players use' : 'uses'} superpowers right now.`; }, () => {
      const F = this.g.speedster, touch = this.g.input.touch.on, w = this.word, names = this.crowd.filter((p) => String(p.name).toLowerCase().includes(w)).sort((a, b) => sort(a) - sort(b) || String(a.name).localeCompare(String(b.name))).slice(0, 40).map((p): Row => ({ label: p.name, on: on(p), note: this.word1(p), act: () => this.one(p.id) })); if (w) return names.length ? names : [{ label: 'No player with that name', off: true }];
      return [this.open('Heroes', 'See them all, become one, make your own, or bring a 3D model', () => this.g.menus.heroes(true)), this.cmd(F.on ? 'Flash off for yourself' : 'Flash on for yourself', touch ? 'Push the stick all the way out to run' : 'Hold Shift to run, R to dash, Space to jump', F.on ? 'flash off' : 'flash on', !!F.on),
        this.open('Powers for everyone', this.H.off.length ? `Off: ${this.H.off.map(powerOf).join(', ')}` : 'Switch single powers off and on', () => this.powers()), this.open('How strong heroes are', TUNES.map(([k, n]) => `${n} ${this.H.tune[k]}%`).join(', '), () => this.tunes()), this.open('Highest Flash level', `${this.F.max}, ${LEVELS[this.F.max - 1]?.name || ''}. Nobody gets faster than this`, () => this.top()),
        ...(this.locked ? [this.cmd('Allow it again', 'Players who have powers can use them again', ['hero all allow', 'flash all allow'])] : [this.cmd('Off for everyone', 'They can switch them on again', ['hero all off', 'flash all off']), this.cmd('Emergency stop', 'Off for everyone, and only admins can use powers until you allow it again', ['hero all stop', 'flash all stop'])]), this.open('History', 'Who gave, took or used something, and when', () => this.past()), ...names];
    }, ['To all commands', () => this.a.show()], { find: { label: 'Search for a player', set: (v) => { this.word = v.trim().toLowerCase(); } } });
  }
  private powers() { this.page('Powers for everyone', 'What is off here nobody can use, whichever hero they are.', () => BOOK.powers.map((p) => { const on = !this.H.off.includes(p.id); return this.cmd(p.name, on ? p.what : 'Off for everyone', `hero power all ${p.id} ${on ? 'off' : 'on'}`, on); }), ['To superpowers', () => this.show()]); }
  private tunes() { this.page('How strong heroes are', 'This counts for every hero in the city. 100 percent is normal.', () => TUNES.map(([k, n, note]) => ({ ...this.open(n, note, () => this.tuned(k, n)), price: `${this.H.tune[k]}%` })), ['To superpowers', () => this.show()]); }
  private tuned(k: keyof Tune, name: string) { this.page(name, TUNES.find((t) => t[0] === k)![2] + '.', () => STEPS.map((n) => this.cmd(`${n} percent`, n === 100 ? 'Normal' : '', `hero set ${k} ${n}`, this.H.tune[k] === n)), ['To how strong heroes are', () => this.tunes()]); }
  private top() { this.page('Highest Flash level', 'Whoever runs faster slows down at once.', () => LEVELS.map((l, i) => this.cmd(l.name, `Level ${i + 1}, ${Math.round(l.run * 3.6)} km/h`, `flash max ${i + 1}`, this.F.max === i + 1)), ['To superpowers', () => this.show()]); }

  // ------------------------------------------------------------ one player
  private who(id: string) { return this.crowd.find((q) => q.id === id); }
  private name(id: string) { return this.who(id)?.name || this.g.net.people.get(id)?.name || 'Someone'; }
  /** How to name them in a command. Whoever is away goes by their number. */ private ref(id: string) { return this.who(id)?.here === false ? id : this.a.ref({ id, name: this.name(id) }); }
  one(id: string) {
    this.page(this.name(id), () => { const p = this.who(id); return p ? this.word1(p) + '.' : 'One moment.'; }, () => {
      const p = this.who(id); if (!p) return []; const r = this.ref(id), { f, h } = p; return [
        ...(h && p.here ? [this.open('Turn them into a hero', 'Right away, also if it is not theirs to choose', () => this.turn(id))] : []), ...(h?.on ? [this.cmd('Back to themselves', `No longer ${nameOf(h.on)}`, `hero undo ${r}`)] : []), ...(h && !p.admin ? [this.open('Heroes they may be', h.may.length ? h.may.map(nameOf).join(', ') : 'None yet. They can switch what you give them on and off', () => this.given(id))] : []),
        ...(h ? [this.open('Their powers', h.off.length ? `Off: ${h.off.map(powerOf).join(', ')}` : 'Switch single powers off and on', () => this.theirs(id)), this.cmd('Cannot be hurt as a hero', '', `hero tough ${r} ${h.tough ? 'off' : 'on'}`, h.tough)] : []),
        ...(!f ? [] : f.admin ? [] : f.may ? [this.cmd('Take Flash away', 'It also stops at once', `flash remove ${r}`)] : [this.cmd('Give Flash', 'They can switch it on and off themselves', `flash give ${r}`)]), ...(f?.may && f.here ? [this.cmd(f.on ? 'Switch Flash off for them' : 'Switch Flash on for them', '', `flash ${f.on ? 'off' : 'on'} ${r}`, !!f.on)] : []), ...(f?.may ? [this.open('Flash speed', LEVELS[f.level - 1]?.name || '', () => this.speed(id))] : []),
      ];
    }, ['To superpowers', () => this.show()]);
  }
  private back(id: string): [string, () => void] { return [`To ${this.name(id)}`, () => this.one(id)]; }
  private speed(id: string) { this.page('Flash speed', () => `For ${this.name(id)}.`, () => { const now = this.who(id)?.f?.level; return LEVELS.map((l, i) => this.cmd(l.name, i < this.F.max ? `Level ${i + 1}, ${Math.round(l.run * 3.6)} km/h` : `Level ${i + 1}, higher than you allow`, `flash speed ${this.ref(id)} ${i + 1}`, now === i + 1, i >= this.F.max)); }, this.back(id)); }
  private theirs(id: string) { this.page('Their powers', () => `What is off here ${this.name(id)} cannot use, whichever hero they are.`, () => BOOK.powers.map((p) => { const on = !this.who(id)?.h?.off.includes(p.id); return this.cmd(p.name, on ? p.what : 'Off for them', `hero power ${this.ref(id)} ${p.id} ${on ? 'off' : 'on'}`, on); }), this.back(id)); }
  private given(id: string) { this.page('Heroes they may be', () => `${this.name(id)} can become these at any time, and turn back.`, () => HEROES.map((q) => { const has = !!this.who(id)?.h?.may.includes(q.id), gone = this.H.hidden.includes(q.id); return this.cmd(q.name, gone ? 'Switched off for everyone' : q.about, `hero ${has ? 'remove' : 'give'} ${this.ref(id)} ${q.id}`, has, gone && !has); }), this.back(id)); }
  private turn(id: string) { this.page('Turn them into a hero', () => `${this.name(id)} changes at once.`, () => HEROES.filter((q) => !this.H.hidden.includes(q.id)).map((q) => ({ ...this.open(q.name, q.about, () => this.form(id, q.id)), on: this.who(id)?.h?.on === q.id })), this.back(id)); }
  private form(id: string, hero: string) { const forms = heroOf(hero)?.forms || []; if (forms.length === 1) { this.a.run(`hero make ${this.ref(id)} ${hero} ${forms[0].id}`); return this.one(id); } this.page(nameOf(hero), `Which form should ${this.name(id)} have?`, () => (heroOf(hero)?.forms || []).map((f) => { const h = this.who(id)?.h; return this.cmd(f.name, '', `hero make ${this.ref(id)} ${hero} ${f.id}`, h?.on === hero && h.form === f.id); }), ['To the heroes', () => this.turn(id)]); }
  private past() { const when = (t: number) => new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); this.page('History', 'The latest first.', () => { const l = [...this.F.log.map((e) => ({ at: e.at, s: told(e) })), ...this.H.log.map((e) => ({ at: e.at, s: tale(e) }))].sort((a, b) => a.at - b.at).reverse(); return l.length ? l.map((e): Row => ({ label: e.s, note: when(e.at) })) : [{ label: 'Nothing has happened yet', off: true }]; }, ['To superpowers', () => this.show()]); }
}
