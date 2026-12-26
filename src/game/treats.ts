import { DISHES, FOODS, nameOf } from '../../server/pantry.mjs';
import type { Remote } from '../net/net';
import { GIVE } from '../render/moves';
import { bagOf } from './food';
import type { Game } from './game';
import type { Panel, Row } from './interact';

const known = (k: string) => Object.hasOwn(FOODS, k) || Object.hasOwn(DISHES, k), health = (k: string) => FOODS[k]?.hp || DISHES[k]?.hp || 0;
/** Food by name in the middle of a sentence. */
export const dishName = (k: string) => (k === 'cola' ? nameOf(k) : nameOf(k).toLowerCase());

/** Offering food to other players. It stays with the giver until the other one has said yes, so it is never lost and never there twice. */
export class Treats {
  constructor(private g: Game) {}
  /** What the player could offer right now: the plate in their hands, and anything in the bag that needs no cooking. */
  menu(r: Remote): Panel {
    const g = this.g, offer = (k: string, note: string): Row => ({ label: nameOf(k), note, price: `+${health(k)} health`, act: () => { g.net.send({ t: 'treat', to: r.id, k }); g.menus.close(); } });
    return { title: `Offer ${r.name} food`, sub: 'They get it if they say yes.', rows: () => { const bag = bagOf(), plate = g.kitchen.spare, l = [...(plate ? [offer(plate, 'The plate in your hands')] : []), ...Object.keys(bag).filter(health).map((k) => offer(k, `${bag[k]} in your bag`))]; return l.length ? l : [{ label: 'You have nothing to offer', note: 'Suki 24 sells snacks and drinks, or cook something at home', off: true }]; } };
  }
  /** Word from the city: hand something over, take something back, or here is something from another player. */
  heard(m: { k: string; id?: string; to?: string; from?: string; back?: boolean }) { const g = this.g, K = g.kitchen; if (!known(m.k)) return; if (m.id) g.net.send({ t: 'handed', id: m.id, ok: K.part(m.k) }); else if (m.back) K.receive(m.k, ''); else if (m.from) K.receive(m.k, g.net.nameOf(m.from)); }
  /** Something goes from one hand to the other, for everyone who can see it. */
  passed(m: { from: string; to: string; k: string }) {
    const g = this.g, p = g.player, who = (id: string) => (id === g.net.me ? { x: p.x, z: p.z, rig: p.rig } : g.net.remotes.get(id)), a = who(m.from), b = who(m.to); if (!a || !b) return; for (const q of [a, b]) if (q.rig.stance === 'move' && !q.rig.clip) q.rig.play(GIVE); const o = a.rig === p.rig ? b : b.rig === p.rig ? a : null; if (!o) return; g.audio.rustle(0.5); if (!p.pin && p.rig.stance === 'move') p.heading = Math.atan2(o.x - p.x, o.z - p.z);
  }
}
