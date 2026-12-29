import { money } from '../core/math';
import type { Admin } from './admin';
import BOSS from './bulkan.json';
import type { BossPage, BossSettings, Top } from './bulkan';
import type { Game } from './game';
import type { Panel, Row } from './interact';

const NAME = BOSS.name, num = (n: number) => Math.round(n).toLocaleString('en-US'), PERCENT = [0, 25, 50, 75, 100, 125, 150, 200, 300];
/** Settings that are a number: the word for it in a command, its name, what it means, and the steps to choose from. */
const NUMBERS: [keyof BossSettings & string, string, string, number[], (n: number) => string][] = [
  ['health', 'Health', 'How much it takes to beat it. By itself it grows with the number of players', [0, 5000, 10000, 20000, 50000, 100000, 250000, 500000], (n) => (n ? num(n) : 'By the number of players')], ['height', 'Height', 'A house of four floors is about 13 metres high', [20, 28, 36, 44, 52, 60], (n) => `${n} m`],
  ['damage', 'Blows', 'How much its feet, fists and rocks hurt', PERCENT, (n) => `${n}%`], ['steam', 'Heat of the steam', 'How much its steam hurts', PERCENT, (n) => `${n}%`], ['speed', 'Walking', 'How fast it walks', [25, 50, 75, 100, 125, 150, 200, 250], (n) => `${n}%`], ['reward', 'Reward', 'For everyone who helps to beat it, by how much each of them did', [0, 100000, 250000, 500000, 750000, 1000000], (n) => (n ? money(n) : 'Nothing')],
];

/** The page of the Admin menu about Bulkan. What it shows comes from the city, and every button is a command that the city checks again. */
export class BossMenu {
  private set: BossSettings = structuredClone(BOSS.start); private here: BossPage['here'] = null; private reads = false;
  constructor(private g: Game, private a: Admin) {}
  news(m: BossPage) {
    const s: any = m?.set, h: any = m?.here, n = (v: unknown, or: number) => (Number.isFinite(v) ? (v as number) : or); this.set = { ...structuredClone(BOSS.start), ...(s && typeof s === 'object' ? s : {}) }; if (!Array.isArray(this.set.off)) this.set.off = [];
    this.here = h && typeof h === 'object' ? { hp: n(h.hp, 0), max: n(h.max, 1), x: n(h.x, 0), z: n(h.z, 0), phase: n(h.phase, 0), frozen: h.frozen === true, since: n(h.since, 0), top: (Array.isArray(h.top) ? h.top : []) as Top[] } : null; if (this.reads) this.g.menus.redraw?.();
  }
  /** Stop listening once nobody looks any more. */
  update() { if (this.reads && !this.g.menus.open) { this.reads = false; this.g.net.send({ t: 'bulkan', ask: false }); } }
  private page(title: string, sub: Panel['sub'], rows: () => Row[], back: [string, () => void]) { this.g.menus.panel({ title, sub, rows: () => (this.a.on ? [...rows(), { label: 'Back', note: back[0], act: back[1] }] : []) }); if (!this.reads) { this.reads = true; this.g.net.send({ t: 'bulkan', ask: true }); } }
  private cmd(label: string, note: string, cmd: string, on = false, off = false): Row { return { label, note, on, off, act: () => this.a.run('bulkan ' + cmd) }; }
  private get back(): [string, () => void] { return ['To the monster boss', () => this.show()]; }
  show() {
    this.page('Monster boss', () => { const h = this.here; return h ? `${NAME} has ${num(h.hp)} of ${num(h.max)} health. ${BOSS.phases[h.phase]?.name || ''}${h.frozen ? ', frozen' : ''}, here for ${Math.floor(h.since / 60000)} min.` : `${NAME}, the volcano giant, sleeps. Call it, and everyone in the city can fight it together.`; }, () => {
      const h = this.here, w = this.g.waypoint, S = this.set; return [
        ...(h ? [this.cmd('Send it away', 'It sinks back into the ground. Nobody gets the reward', 'despawn'), h.frozen ? this.cmd('Let it move again', '', 'unfreeze', true) : this.cmd('Freeze it', 'It stands still and hurts nobody', 'freeze'), this.cmd('Heal it', 'Back to full health', 'heal', false, h.hp >= h.max), this.cmd('Hurt it', `Takes ${num(Math.ceil(h.max / 10))} health. This counts for nobody`, `hurt ${Math.ceil(h.max / 10)}`), { label: 'Who fights it', note: h.top.length ? `Most so far: ${h.top[0][1]}` : 'Nobody has hurt it yet', act: () => this.fight() }, { label: 'Go to it', note: 'You land a little way off', act: () => this.near() }]
          : [this.cmd('Call it here', 'It rises out of the street close to you', 'spawn'), { label: 'Call it next to a player', note: 'Choose who', act: () => this.who() }, { label: 'Call it at your map marker', note: w ? 'Where your marker is' : 'Tap or click the map to set a marker first', off: !w, act: () => { const q = this.g.waypoint; if (q) this.a.run(`bulkan spawn ${Math.round(q.x)} ${Math.round(q.z)}`); } }]),
        { label: 'Difficulty', note: 'How hard it hits and how little it rests', price: (BOSS.levels as Record<string, { name: string }>)[S.level]?.name, act: () => this.level() }, ...NUMBERS.map(([k, name, note, , say]): Row => ({ label: name, note, price: say(S[k] as number), act: () => this.number(k) })),
        { label: 'What it can do', note: S.off.length ? `Off: ${BOSS.powers.filter((p) => S.off.includes(p.id)).map((p) => p.name).join(', ')}` : 'Switch single attacks off and on', act: () => this.powers() }, this.cmd('Everything as at first', 'All of these settings', 'reset'),
      ];
    }, ['To all commands', () => this.a.show()]);
  }
  private near() { const h = this.here; if (!h) return; this.g.menus.close(); this.a.place(h.x + 45, h.z, `${NAME} is right there`); }
  private who() { this.page('Next to whom?', 'It rises close to them.', () => { const l = this.g.net.others; return l.length ? l.map((p) => this.cmd(p.name, '', `spawn ${this.a.ref(p)}`)) : [{ label: 'Nobody else is here right now', off: true }]; }, this.back); }
  private level() { this.page('Difficulty', 'How hard it hits and how little it rests.', () => Object.entries(BOSS.levels).map(([id, l]) => this.cmd(l.name, `Hurts ${Math.round(l.dmg * 100)}%, rests ${Math.round(l.rest * 100)}%`, `difficulty ${id}`, this.set.level === id)), this.back); }
  private number(k: string) { const [, name, note, steps, say] = NUMBERS.find((q) => q[0] === k)!; this.page(name, note + '.', () => { const now = this.set[k as 'health'], l = steps.includes(now) ? steps : [...steps, now].sort((p, q) => p - q); return l.map((n) => this.cmd(say(n), n === (BOSS.start as Record<string, unknown>)[k] ? 'As at first' : '', `${k} ${k === 'health' && !n ? 'auto' : n}`, n === now)); }, this.back); }
  private powers() { this.page('What it can do', 'What is off here it does not do any more.', () => BOSS.powers.map((p) => { const on = !this.set.off.includes(p.id); return this.cmd(p.name, on ? p.what : 'Off', `ability ${p.id} ${on ? 'off' : 'on'}`, on); }), this.back); }
  private fight() { this.page('Who fights it', () => (this.here ? `${num(this.here.max - this.here.hp)} of ${num(this.here.max)} health are gone.` : `${NAME} is not here any more.`), () => (this.here?.top.length ? this.here.top.map(([, name, n]): Row => ({ label: name, note: `${num(n)} damage` })) : [{ label: 'Nobody yet', off: true }]), this.back); }
}
