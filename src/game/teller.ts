import { coin } from '../core/math';
import { profile, type HomeState } from '../core/store';
import LIFE from './life.json';

export type Kind = 'earn' | 'spend' | 'fee' | 'home' | 'sell' | 'biz' | 'up' | 'take' | 'in' | 'out' | 'wire';
/** One change of money, named so that asking for it twice never makes it twice. */
export interface Op { id: string; k: Kind; n: number; x: string; what: string }
export interface Answer { id: string; ok: boolean; why: string; n: number; again?: boolean }
/** What the city says a player has: what they carry and what is in the bank. `real` means both are their Bcash. `space` is how much still fits in the bank, `held` is pay that has to wait for the hourly limit, and `owed` is what the next pay settles first. */
export interface Money { cash: number; bank: number; real: boolean; away: boolean; space: number | null; held: number; owed: number; homes: Record<string, object>; biz: Record<string, { level: number; stored: number }>; done?: Answer[] }

const KEY = 'barracks-grand-city/queue', PATIENCE = 5, OWNING: Kind[] = ['home', 'sell', 'biz', 'up', 'take'];
/** What one source can pay of an amount. */
export const split = (n: number, cash: number) => Math.min(Math.max(cash, 0), n);

/** For players with an account the city's server carries out every change. The game shows it at once and corrects itself if the answer differs. */
class Teller {
  live = false; real = false; away = false; space = Infinity; held = 0; owed = 0; queue: Op[] = []; private key = ''; private t = 0; private send: (o: Op) => void = () => {}; private heard: (o: Op, a: Answer) => void = () => {};
  open(key: string, m: Money, send: (o: Op) => void, heard: (o: Op, a: Answer) => void) { this.live = true; if (this.key !== key) this.queue = []; this.key = key; this.send = send; this.heard = heard; this.t = 0; try { const q = JSON.parse(localStorage.getItem(KEY) || 'null'); if (q?.key === key && Array.isArray(q.ops)) this.queue = q.ops; } catch { /* nothing was left over */ } this.settle(m); for (const o of this.queue.slice(0, 30)) send(o); }
  close() { this.live = this.real = this.away = false; this.space = Infinity; this.held = this.owed = 0; coin.sign = '$'; this.queue = []; this.send = this.heard = () => {}; }
  static id(p = 'o') { return p + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
  /** Tell the city about a change that was just shown. */
  post(k: Kind, n: number, what = '', x = '', id = Teller.id()) { if (!this.live || n <= 0) return; const o: Op = { id, k, n, x, what }; this.queue.push(o); this.note(); this.send(o); }
  private note() { try { if (this.queue.length) localStorage.setItem(KEY, JSON.stringify({ key: this.key, ops: this.queue })); else localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
  settle(m: Money) {
    for (const a of m.done || []) { const i = this.queue.findIndex((o) => o.id === a.id); if (i >= 0) this.heard(this.queue.splice(i, 1)[0], a); } if (m.done) { this.note(); this.t = 0; }
    this.real = m.real; this.away = m.away; this.space = m.space ?? Infinity; this.owed = m.owed || 0; this.held = m.held || 0; coin.sign = m.real ? '₱' : '$'; let { cash, bank } = m; for (const o of this.queue) { if (o.k === 'earn' || o.k === 'take') cash += o.n; else if (o.k === 'fee') cash -= split(o.n, cash); else if (o.k === 'in') { cash -= o.n; bank += o.n; this.space -= o.n; } else if (o.k === 'out') { cash += o.n; bank -= o.n; } else if (o.k === 'wire') cash -= o.n; else if (o.k !== 'sell') { const h = split(o.n, this.held), c = split(o.n - h, cash); this.held -= h; cash -= c; bank -= o.n - h - c; } }
    if (this.queue.some((o) => OWNING.includes(o.k))) { profile.setState({ cash, bank }); return; } // the purchase is already shown, so wait for its answer
    const s = profile.getState(), homes: Record<string, HomeState> = {}; for (const id of Object.keys(m.homes)) { const h = LIFE.homes.find((q) => q.id === id)!; homes[id] = s.homes[id] || { wall: h.wall, accent: h.accent, open: 'ask' }; } profile.setState({ cash, bank, homes, properties: Object.fromEntries(Object.entries(m.biz).map(([id, b]) => [id, { level: b.level, stored: b.stored }])) });
  }
  update(dt: number) { if (!this.live || !this.queue.length) { this.t = 0; return; } if ((this.t += dt) < PATIENCE) return; this.t = 0; for (const o of this.queue.slice(0, 10)) this.send(o); }
}
export const teller = new Teller(), opId = Teller.id;
