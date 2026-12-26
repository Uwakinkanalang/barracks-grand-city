import { DISHES, FOODS, ROOM, nameOf, packs, type Stock } from '../../server/pantry.mjs';
import { saveGame } from '../core/store';
import { bagOf, fits } from '../game/food';
import type { Game } from '../game/game';

/** The list beside the open fridge: what is in it, what is in the bag, and what to do with either. */
export function larder(g: Game, home: string, done: () => void) {
  const t = document.createElement('template'); t.innerHTML = '<div class="screen" style="background:none"><div class="panel side cut larder"><header><h2>Fridge</h2><p></p></header><div class="rows"></div><footer><span class="msg" role="status"></span><button class="btn alt cut" data-all>Put everything in</button><button class="btn cut" data-done data-focus>Close</button></footer></div></div>';
  const el = t.content.firstElementChild as HTMLElement, q = <E extends HTMLElement>(s: string) => el.querySelector<E>(s)!, rows = q('.rows'), msg = q('.msg'), all = q<HTMLButtonElement>('[data-all]'), K = g.kitchen; let was = ''; q('[data-done]').onclick = done;
  const left = (k: string, n: number) => (DISHES[k] ? `${n} ${n > 1 ? 'plates' : 'plate'}, +${DISHES[k].hp} health` : `${n} left${FOODS[k].hp ? `, +${FOODS[k].hp} health${n > 1 ? ' each' : ''}` : ', to cook with'}`);
  const list = (title: string, s: Stock, inside: boolean, empty: string) => {
    const h = document.createElement('h3'), box = document.createElement('div'); h.textContent = `${title}  ${packs(s).length} of ${ROOM}`; box.className = 'list'; const keys = Object.keys(s); if (!keys.length) { const p = document.createElement('p'); p.textContent = empty; box.append(p); }
    for (const k of keys) { const it = document.createElement('div'), sp = document.createElement('span'), b = document.createElement('b'), sm = document.createElement('small'); it.className = 'it'; b.textContent = nameOf(k); sm.textContent = left(k, s[k]); sp.append(b, sm); it.append(sp); const btn = (text: string, id: string, act: () => Promise<string | void>) => { const x = document.createElement('button'); x.className = 'btn alt cut'; x.textContent = text; x.dataset.id = `${title}/${k}/${id}`; x.setAttribute('aria-label', `${text}: ${nameOf(k)}`); x.disabled = g.hosts.busy; x.onclick = async () => { const p = act(); draw(); msg.textContent = (await p) || ''; draw(); }; it.append(x); };
      if (DISHES[k] || FOODS[k].hp) btn(DISHES[k] ? 'Take a plate' : FOODS[k].drink ? 'Drink' : 'Eat', 'have', () => K.have(k, inside ? home : '')); btn(inside ? 'To bag' : 'Put in', 'move', async () => { const n = await (inside ? K.grab(home, k) : K.store(home, k)); g.audio.ui(n ? 'move' : 'bad'); saveGame(); return n ? '' : inside ? 'Your bag is full' : 'The fridge is full'; }); box.append(it); }
    return [h, box];
  };
  /** Called every frame, and only touches the page when something is different. */
  const draw = () => {
    const f = K.stock, b = bagOf(), d = g.player.rig.dish, wait = g.hosts.busy, key = JSON.stringify([f, b, d, wait]); if (key === was) return; was = key; const on = (document.activeElement as HTMLElement | null)?.dataset?.id, top = rows.scrollTop; q('header p').textContent = d ? `You are holding ${DISHES[d].name.toLowerCase()}.` : 'Food you buy at Suki 24 goes in your bag first.';
    rows.replaceChildren(...list('In the fridge', f, true, 'Empty.'), ...list('In your bag', b, false, 'Nothing to put in. Suki 24 sells groceries.')); rows.scrollTop = top; all.disabled = wait || !d && !Object.keys(b).some((k) => fits(f, k, b[k]) > 0); if (on && el.isConnected) (rows.querySelector<HTMLElement>(`[data-id="${CSS.escape(on)}"]`) || q('[data-done]')).focus({ preventScroll: true });
  }; all.onclick = async () => { const n = await K.stowAll(home); msg.textContent = n ? '' : 'The fridge is full'; draw(); }; draw(); return { el, draw };
}
