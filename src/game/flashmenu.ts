import type { Admin } from './admin';
import { LEVELS } from './flash';
import type { Game } from './game';
import type { Panel, Row } from './interact';

interface Runner { id: string; name: string; here: boolean; admin: boolean; may: boolean; on: number; level: number }
interface Entry { at: number; by: string; what: string; who: string; n?: number }
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? v : []);
/** One line of the history, in words. */
export function told(e: Entry) {
  const own = e.by === e.who, n = e.n ? `, level ${e.n}` : ''; switch (e.what) {
    case 'give': return `${e.by} gave Flash to ${e.who}`; case 'remove': return `${e.by} took Flash away from ${e.who}`; case 'on': return own ? `${e.who} switched it on${n}` : `${e.by} switched it on for ${e.who}${n}`; case 'off': return own ? `${e.who} switched it off` : `${e.by} switched it off for ${e.who}`;
    case 'level': return own ? `${e.who} chose level ${e.n}` : `${e.by} set ${e.who} to level ${e.n}`; case 'max': return `${e.by} set the highest level to ${e.n}`; case 'stop': return `${e.by} stopped Flash for everyone`; case 'allow': return `${e.by} allowed Flash again`; default: return `${e.by}: ${e.what} ${e.who}`.trim();
  }
}
/** The part of the Admin menu about Flash. Everything it shows comes from the city, and every button is a command the city checks again. */
export class FlashMenu {
  private people: Runner[] = []; private log: Entry[] = []; private max = LEVELS.length; private locked = false; private reads = false; private word = '';
  constructor(private g: Game, private a: Admin) {}
  heard(m: any) { this.people = list<Runner>(m.people); this.log = list<Entry>(m.log); if (Number.isInteger(m.max)) this.max = m.max; this.locked = m.locked === true; if (this.reads) this.g.menus.redraw?.(); }
  /** Stop listening once nobody looks any more. */
  update() { if (this.reads && !this.g.menus.open) { this.reads = false; this.g.net.send({ t: 'flashes', off: true }); } }
  private ask() { if (!this.reads) { this.reads = true; this.g.net.send({ t: 'flashes' }); } }
  private cmd(label: string, note: string, cmd: string, on = false, off = false): Row { return { label, note, on, off, act: () => this.a.run('flash ' + cmd) }; }
  private page(title: string, sub: Panel['sub'], rows: () => Row[], back: [string, () => void], more: Partial<Panel> = {}) { this.ask(); this.g.menus.panel({ title, sub, rows: () => (this.a.on ? [...rows(), { label: 'Back', note: back[0], act: back[1] }] : []), ...more }); }
  show() {
    const F = this.g.speedster, open = (label: string, note: string, act: () => void): Row => ({ label, note, act }), sort = (p: Runner) => (p.on ? 0 : p.may && !p.admin ? 1 : p.admin ? 2 : 3); this.word = '';
    this.page('Flash', () => { const n = this.people.filter((p) => p.on).length; return this.locked ? 'Stopped for everyone except admins.' : `${n || 'Nobody'} ${n === 1 ? 'is' : n ? 'are' : 'is'} running with Flash right now. The highest level is ${this.max}.`; }, () => {
      const w = this.word, hit = this.people.filter((p) => String(p.name).toLowerCase().includes(w)).sort((a, b) => sort(a) - sort(b) || String(a.name).localeCompare(String(b.name))), names = hit.slice(0, 40).map((p): Row => ({ label: p.name, on: !!p.on, note: p.on ? `Running now, level ${p.on}` : (p.admin ? 'Admin, always has it' : p.may ? 'May use it' : 'Cannot use it') + (p.here ? '' : ', away'), act: () => this.one(p.id) }));
      if (w) return names.length ? names : [{ label: 'No player with that name', off: true }];
      return [this.cmd(F.on ? 'Switch it off for yourself' : 'Switch it on for yourself', this.g.input.touch.on ? 'Push the stick all the way out to run' : 'Hold Shift to run, R to dash, Space to jump', F.on ? 'off' : 'on', !!F.on), open('Highest level allowed', `${this.max}, ${LEVELS[this.max - 1]?.name || ''}. Nobody gets faster than this`, () => this.top()),
        ...(this.locked ? [this.cmd('Allow it again', 'Players who have it can switch it on again', 'all allow')] : [this.cmd('Off for everyone', 'They can switch it on again', 'all off'), this.cmd('Emergency stop', 'Off for everyone, and only admins can use it until you allow it again', 'all stop')]), open('History', 'Who gave, took or used it, and when', () => this.past()), ...names];
    }, ['To all commands', () => this.a.show()], { find: { label: 'Search for a player', set: (v) => { this.word = v.trim().toLowerCase(); } } });
  }
  private levels(now: number, cmd: (n: number) => string): Row[] { return LEVELS.map((l, i) => this.cmd(l.name, i < this.max ? `Level ${i + 1}, ${Math.round(l.run * 3.6)} km/h` : `Level ${i + 1}, higher than you allow`, cmd(i + 1), now === i + 1, i >= this.max)); }
  private top() { this.page('Highest level allowed', 'Whoever runs faster slows down at once.', () => { const m = this.max; return LEVELS.map((l, i) => this.cmd(l.name, `Level ${i + 1}, ${Math.round(l.run * 3.6)} km/h`, `max ${i + 1}`, m === i + 1)); }, ['To Flash', () => this.show()]); }
  /** Everything about one player. */
  one(id: string) {
    const p = () => this.people.find((q) => q.id === id), name = () => p()?.name || this.g.net.people.get(id)?.name || 'Someone', ref = () => (p()?.here === false ? id : this.a.ref({ id, name: name() })); this.page(name(), () => { const q = p(); return !q ? 'One moment.' : q.on ? `Running now, level ${q.on}.` : q.admin ? 'Admins always have it.' : q.may ? 'May use Flash.' : 'Cannot use Flash.'; }, () => {
      const q = p(); if (!q) return []; const r = ref(); return [...(q.admin ? [] : q.may ? [this.cmd('Take it away', 'It also stops at once', `remove ${r}`)] : [this.cmd('Give Flash', 'They can switch it on and off themselves', `give ${r}`)]), ...(q.may && q.here ? [this.cmd(q.on ? 'Switch it off for them' : 'Switch it on for them', '', `${q.on ? 'off' : 'on'} ${r}`, !!q.on)] : []), ...(q.may ? this.levels(q.level, (n) => `speed ${r} ${n}`) : [])];
    }, ['To Flash', () => this.show()]);
  }
  private past() { const when = (t: number) => new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); this.page('History', 'The latest first.', () => { const l = [...this.log].reverse(); return l.length ? l.map((e): Row => ({ label: told(e), note: when(e.at) })) : [{ label: 'Nothing has happened yet', off: true }]; }, ['To Flash', () => this.show()]); }
}
