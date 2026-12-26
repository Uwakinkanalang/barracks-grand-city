import { swap, type Stock } from '../../server/pantry.mjs';
import { saveGame } from '../core/store';
import { serve } from './food';
import type { Game } from './game';

/** What came of reaching into someone else's fridge: what they got, what went in, and the reason if nothing did. */
export interface Served { took: Stock; kept: Stock; why: string }

/** Using the kitchen and the television in someone else's home. The owner's own game keeps count of the food, so it is never there twice. */
export class Hosts {
  private waiting = new Map<string, (r: Served) => void>(); private n = 0;
  constructor(private g: Game) {}
  /** Whose home the player is in: `me`, or the owner's id. */
  get owner() { const [k, , who] = this.g.player.inst.split(':'); return k === 'home' ? who : ''; }
  /** Whether the player may use the kitchen and the television here. */
  get welcome() { const g = this.g, [k, id, who] = g.player.inst.split(':'); if (k !== 'home' || !g.player.interior) return false; if (who === 'me') return true; const h = g.net.people.get(who)?.homes[id]; return g.net.on && !!h && !h.keep; }
  /** Still waiting to hear about the last time. */
  get busy() { return this.waiting.size > 0; }
  /** Take something out of the fridge here, put something in, or both. With `all` it is everything or nothing at all. */
  swap(take: Stock, put: Stock, all = false): Promise<Served> { const [, home, owner] = this.g.player.inst.split(':'); return new Promise((done) => { const id = `f${++this.n}`; this.waiting.set(id, (r) => { /* show it at once, without waiting for the owner's next word */ const h = this.g.net.people.get(owner)?.homes[home]; if (h) h.fridge = swap(h.fridge || {}, r.took, r.kept).fridge; done(r); }); if (this.g.net.on) this.g.net.send({ t: 'pantry', id, home, owner, take, put, all }); else this.reset(); }); }
  served(m: { id: string; took?: Stock; kept?: Stock; why?: string }) { const r = this.waiting.get(m.id); this.waiting.delete(m.id); r?.({ took: m.took || {}, kept: m.kept || {}, why: m.why || '' }); }
  /** A guest reaches into the player's own fridge. */
  asked(m: { id: string; home: string; take: Stock; put: Stock; all: boolean }) { const r = serve(m.home, m.take || {}, m.put || {}, m.all); if (Object.keys(r.took).length || Object.keys(r.kept).length) saveGame(); this.g.net.send({ t: 'served', id: m.id, ...r }); }
  /** The city is gone, so nobody will answer any more. */
  reset() { const l = [...this.waiting.values()]; this.waiting.clear(); for (const r of l) r({ took: {}, kept: {}, why: 'The connection was lost. Try again.' }); }
}
