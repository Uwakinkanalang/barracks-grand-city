import * as THREE from 'three';
import { clamp01 } from '../core/math';
import { settings } from '../core/store';
import type { Game } from '../game/game';
import { crown } from '../render/characters';
import { tagOver } from '../game/lifts';
import { band } from '../game/tasks';
import { stamp } from '../net/chat';
import { onTap } from './touch';

const el = (cls: string, p: HTMLElement, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; p.append(e); return e; };
/** Chat, name tags, requests from other players and the timing meter. Names and messages from others are only ever set as plain text. */
export class SocialHud {
  typing = false; private chat; private lines; private past; private input; private card; private tags; private meter; private badge; private pool: HTMLElement[] = []; private shown = ''; private v = new THREE.Vector3();
  constructor(private g: Game, root: HTMLElement) {
    this.tags = el('tags', root); this.chat = el('chat', root, '<div class="now"></div><header><b>Everyone in the city</b><button aria-label="Close the chat">×</button></header><div class="past" role="log" tabindex="-1"></div><input maxlength="120" aria-label="Message to everyone" placeholder="Say something">'); const [now, head, past] = this.chat.children as unknown as HTMLElement[]; this.lines = now; this.past = past; for (const e of [head, past]) e.onmousedown = (q) => q.preventDefault(); /* reading back does not take the cursor out of the message */ onTap(head.querySelector('button')!, () => this.close()); this.input = this.chat.querySelector('input')!; this.badge = el('online', root); this.meter = el('meter cut', root, '<b></b><div class="track"><i></i><em></em></div><small></small>'); this.card = el('ask cut', root, '<b></b><div><button><kbd>Y</kbd>Accept</button><button><kbd>X</kbd>Refuse</button></div>');
    const [y, n] = this.card.querySelectorAll('button'); onTap(y, () => this.reply(true)); onTap(n, () => this.reply(false)); this.meter.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); this.g.tasks.tap(); }; this.input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const t = this.input.value.trim(); if (t) this.g.net.send({ t: 'chat', text: t }); this.input.value = ''; if (!t || !this.g.input.touch.on) this.close(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); this.past.scrollTop += (e.key.endsWith('Up') ? -1 : 1) * (e.key.startsWith('Page') ? this.past.clientHeight * 0.9 : 48); } else if (e.key === 'Escape') { e.preventDefault(); this.close(); } }; this.input.onblur = () => { if (this.typing && !this.g.input.touch.on) this.close(); };
  }
  /** One name with a health bar under it. Tags are reused, and only touched when something on them changed. */
  private tag(i: number, name: string, kind: string, hp: number, x: number, y: number, z: number) {
    const c = this.g.cam.cam, v = this.v.set(x, y, z), d = v.distanceTo(c.position); v.project(c); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return false; const e = (this.pool[i] ??= el('tag', this.tags, '<span></span><i><b></b></i>')), [n, bar] = e.children as unknown as HTMLElement[], k = Math.min(1, Math.max(0.62, 9 / d));
    if (n.textContent !== name) n.textContent = name; if (e.className !== 'tag ' + kind) e.className = 'tag ' + kind; const h = hp < 0 ? 'off' : hp < 28 ? 'low' : ''; if (bar.className !== h) bar.className = h; const w = `scaleX(${clamp01(hp / 100)})`, fill = bar.firstChild as HTMLElement; if (fill.style.transform !== w) fill.style.transform = w;
    e.style.display = ''; e.style.opacity = String(clamp01((70 - d) / 20)); e.style.transform = `translate(${(((v.x + 1) * innerWidth) / 2).toFixed(1)}px,${(((1 - v.y) * innerHeight) / 2).toFixed(1)}px) scale(${k.toFixed(3)}) translate(-50%,-100%)`; return true;
  }
  /** What the player's own tag shows: their name, unless it would be in the way. */
  private mine(i: number) {
    const g = this.g, p = g.player, v = p.vehicle; if (!settings.getState().tags || g.mode !== 'play' || !p.alive || p.aiming || g.phone.lens || g.cam.first || p.rig.stance === 'asleep') return false; /* in a shared bed the two names would cover each other */ const name = g.net.people.get(g.net.me)?.name || settings.getState().name || 'You'; if (p.guest) { const c = g.me(); return this.tag(i, name, 'me', p.hp, c.x, tagOver(p.guest.v, p.guest.n), c.z); } return this.tag(i, name, 'me', p.hp, p.pos.x, v && v.spec.kind !== 'moto' ? v.pos.y + v.spec.ht + 0.3 : crown(p.rig, p.pos.y, p.look.scale), p.pos.z);
  }
  reply(yes: boolean) { const a = this.g.net.asks[0]; if (a) this.g.net.answer(a, yes); }
  /** Everything that was said, oldest first, with the newest in view unless the player has scrolled back. */
  private tell(end: boolean) {
    const N = this.g.net, P = this.past, now = Date.now(); end ||= P.scrollTop + P.clientHeight > P.scrollHeight - 30; const row = (cls: string, ...kids: (string | HTMLElement)[]) => { const e = document.createElement('p'); e.className = cls; e.append(...kids); return e; }, bit = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; return e; };
    const l = N.spoken; P.replaceChildren(...(l.length ? l.map((m) => row(m.from === N.me ? 'me' : '', bit('time', stamp(m.at, now)), bit('b', m.name), ' ' + m.text)) : [row('none', 'Nobody has said anything yet.')])); if (end) P.scrollTop = P.scrollHeight;
  }
  open() { const g = this.g; if (!g.net.on || this.typing) return; this.typing = true; g.input.clear(); g.input.enabled = false; this.chat.classList.add('on'); this.input.value = ''; this.tell(true); g.input.unlock(); if (!g.input.touch.on) this.input.focus(); /* on a phone the keyboard would cover what was said */ }
  private close() { const g = this.g; this.typing = false; this.chat.classList.remove('on'); this.input.blur(); g.input.clear(); if (g.mode === 'play') { g.input.enabled = true; if (!g.input.touch.on) g.input.lock(); } }
  line(name: string, text: string, mine: boolean) { const e = document.createElement('p'), b = document.createElement('b'); b.textContent = name; e.append(b, ' ' + text); if (mine) e.className = 'me'; this.lines.append(e); while (this.lines.children.length > 6) this.lines.firstChild!.remove(); setTimeout(() => e.remove(), 14000); if (this.typing) this.tell(mine); }
  update() {
    const g = this.g, N = g.net, m = g.kitchen.meter || (g.kitchen.open ? null : g.tasks.meter), a = N.asks[0]; this.meter.classList.toggle('on', !!m); if (m) { const [b, t, s] = this.meter.children as unknown as HTMLElement[], [bar, z] = t.children as unknown as HTMLElement[]; b.textContent = m.label; t.style.display = m.secs < 0 && m.at < 0 ? 'none' : ''; z.style.display = m.at >= 0 ? '' : 'none'; if (m.at >= 0) { bar.className = 'pin'; bar.style.transform = ''; bar.style.left = `${m.at * 100}%`; const Z = band(); z.style.left = `${(m.zone - Z) * 100}%`; z.style.width = `${Z * 200}%`; z.className = Math.abs(m.at - m.zone) < Z ? 'hot' : ''; } else { bar.className = ''; bar.style.left = ''; bar.style.transform = `scaleX(${Math.max(0, m.secs)})`; } this.meter.classList.toggle('ok', m.flash > 0 && m.good); this.meter.classList.toggle('miss', m.flash > 0 && !m.good); s.textContent = m.of ? `${m.n} of ${m.of}  ·  press ${g.input.device === 'pad' ? 'X' : g.input.touch.on ? 'here' : 'E'} inside the band` : m.secs < 0 ? `Press ${g.input.device === 'pad' ? 'X' : g.input.touch.on ? 'here' : 'E'}` : ''; }
    const key = a ? a.id : ''; if (key !== this.shown) { this.shown = key; this.card.classList.toggle('on', !!a); if (a) this.card.firstElementChild!.textContent = g.life.asking(a); } const n = N.on ? N.others.length + 1 : 0; this.badge.textContent = N.on ? `${n} online` : N.status; this.badge.style.display = N.on || N.status ? '' : 'none'; let i = 0; if (this.mine(0)) i = 1;
    if (N.on) { const c = g.cam.cam, here = N.here; for (const r of N.remotes.values()) { if (r.inst !== here) continue; const d = Math.hypot(r.x - c.position.x, r.z - c.position.z); if (d > 70) continue; if (!g.player.interior && d > 6 && !g.nav.clear(c.position.x, c.position.z, r.x, r.z)) continue; const R = r.car, G = g.lifts.of(r.id); if (this.tag(i, r.quiet > 6 ? `${r.name} (away)` : r.name, N.book.friends.includes(r.id) ? 'pal' : '', r.hp, r.x, G ? tagOver(G.v, G.n) : R && R.spec.kind !== 'moto' ? r.y + R.spec.ht + 0.3 : R ? r.y + 1.95 : crown(r.rig, r.y, r.look.scale), r.z)) i++; } }
    for (; i < this.pool.length; i++) this.pool[i].style.display = 'none';
  }
}
