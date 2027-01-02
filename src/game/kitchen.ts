import * as THREE from 'three';
import { DISHES, FOODS, ROOM, lacking, nameOf, packs, type Stock } from '../../server/pantry.mjs';
import { clamp01, damp } from '../core/math';
import { profile, saveGame } from '../core/store';
import { BITE, PAN, lifted, stirAt } from '../render/chores';
import { palmsOf, type CharView } from '../render/characters';
import type { Room, RoomKind } from '../world/interiors';
import { OPEN, finish, lamp, shape, spotOn, ware, type Appliance } from '../world/ware';
import { WELL, bagOf, biteOf, cook, eat, fetch, fits, fridgeOf, hand, needs, pack, split, stow, unpack, type Bite } from './food';
import type { Game } from './game';
import type { Panel, Row } from './interact';
import { dishName } from './treats';

/** Three shelves with four places each: how high they are, and where on them things stand. */
const SHELVES = [0.959, 1.219, 1.479], PLACES: [number, number][] = [[-0.155, -0.13], [0.155, -0.13], [-0.155, 0.115], [0.155, 0.115]];
/** Stirs it takes to cook something, and mouthfuls in a plate. */
export const STIRS = 5, MOUTHFULS = 4;
/** How long a proper meal keeps someone going, in seconds. */
export const FED = 180;
/** How raw food differs from cooked food: paler, and pinker or greyer. */
const RAW = new THREE.Color(1.75, 1.35, 1.3), DONE = new THREE.Color(1, 1, 1);
/** Where in the fridge everything stands, eye level first. Nothing is larger than its place. */
export function laid(s: Stock) { return packs(s).slice(0, 12).map((k, i) => { const [x, z] = PLACES[(i % 4) ^ 2], b = shape(k)?.boundingBox, w = b ? Math.max(-b.min.x, b.max.x) * 2 : 0.2, d = b ? Math.max(-b.min.z, b.max.z) * 2 : 0.2, h = b ? b.max.y : 0.2; return { k, x, y: SHELVES[[1, 2, 0][Math.floor(i / 4)]], z, size: Math.min(1, 0.295 / w, 0.245 / d, 0.235 / h) }; }); }

const R = new THREE.Vector3(), L = new THREE.Vector3(), nR = new THREE.Vector3(), nL = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion(), FOV = 50;
/** Opening the fridge, cooking, and carrying and eating what comes out of it, for the player and for everyone who can be seen in the room. */
export class Kitchen {
  /** Looking into the fridge. */ open = false; draw: (() => void) | null = null; /** What is on the stove, for how long, and how lively it was stirred a moment ago. */ pan = { dish: '', t: 0, toss: 9, done: 0 }; private meal: { t: number; last: number } | null = null; private ajar = 0; private shut = true; private glide = 0; private from = new THREE.Vector3(); private turn = new THREE.Quaternion();
  private set: { group: THREE.Group; pan: THREE.Mesh; fry: THREE.Mesh; hue: THREE.MeshStandardMaterial; stirrer: THREE.Mesh; flame: THREE.Mesh; shelf: THREE.Mesh[]; plates: THREE.Mesh[]; spoons: THREE.Mesh[] } | null = null; private steam = 0; private spit = 0; private stocked = '';
  constructor(private g: Game) { addEventListener('pagehide', () => { const r = g.player.rig; if (r.dish && r.stance !== 'cook' && pack(r.dish)) { r.dish = ''; r.eating = false; saveGame(); } }, { capture: true }); } // before the last save to the server
  private get room(): Room | null { const p = this.g.player; return (p.inst.startsWith('home:') || p.inst.startsWith('stay:')) && p.interior ? this.g.rooms[p.interior as RoomKind] : null; }
  /** Whose home this is, and which one. */
  private get home() { const [, id, who] = this.g.player.inst.split(':'); return { id, mine: who === 'me' }; }
  /** What is in the fridge here, the player's own or their host's. */
  get stock(): Stock { const { id, mine } = this.home; return mine ? fridgeOf(id) : (this.g.net.people.get(this.g.player.inst.split(':')[2])?.homes[id]?.fridge || {}); }

  // ------------------------------------------------------------ the fridge
  look(id: string, S: { x: number; z: number; h: number }) {
    const g = this.g, c = g.cam.cam; if (this.open || this.queue('reach', 'at the fridge')) return; this.from.copy(c.position); this.turn.copy(c.quaternion); this.glide = 0; this.open = true; document.body.classList.add('peeking'); g.cam.yaw = S.h; g.cam.pitch = -0.15; const end = () => { this.leave(); if (g.menus.open === 'fridge') g.menus.close(); };
    g.tasks.start({ label: 'Close the fridge', pin: { x: S.x, z: S.z, h: S.h, stance: 'reach' }, done: end, quit: end }); g.menus.fridge(id);
  }
  leave() { if (!this.open) return; this.open = false; this.draw = null; document.body.classList.remove('peeking'); this.g.cam.cam.clearViewOffset(); this.g.tasks.cancel(); (document.activeElement as HTMLElement | null)?.blur?.(); this.g.cam.swap(); }
  /** Look into the fridge, with room for the list beside it. */
  aim(dt: number) {
    const g = this.g, c = g.cam.cam, f = this.room?.fridge; if (!f) { g.menus.close(); return; } this.glide = Math.min(1, this.glide + dt * 2); const e = this.glide * this.glide * (3 - 2 * this.glide), el = document.querySelector('.panel.side') as HTMLElement | null, wide = innerWidth / innerHeight > 1, list = el ? (wide ? (innerWidth - el.offsetLeft) / innerWidth : el.offsetHeight / innerHeight) : 0, tan = Math.tan((FOV * Math.PI) / 360), d = wide ? 1.72 : Math.min(2.3, Math.max(1.72, 0.95 / (2 * tan * c.aspect))), [x, z] = spotOn(f, 0, d), y = 1.27, W = innerWidth, H = innerHeight;
    c.position.set(x, y + 0.12, z).lerp(this.from, 1 - e); Q.setFromEuler(new THREE.Euler(-0.07, f.rot, 0, 'YXZ')); c.quaternion.copy(this.turn).slerp(Q, e); c.fov = FOV; c.setViewOffset(W, H, wide ? (list / 2) * W * e : 0, wide ? 0 : (list / 2) * H * e, W, H); g.cam.pos.copy(c.position); // the picture moves aside, not the camera: there may be a wall
  }
  /** Someone else is there already. */
  private queue(stance: 'reach' | 'cook', where: string) { const N = this.g.net, r = [...N.remotes.values()].find((q) => q.inst === N.here && q.rig.stance === stance); if (r) this.no(`${r.name} is ${where}`); return !!r; }
  /** Eat or drink something straight away, or take a plate into the hands. */
  async have(k: string, from: string) {
    const g = this.g, r = g.player.rig, plate = !!DISHES[k]; if (plate && r.dish) return this.no('Your hands are full'); if (from && !this.home.mine) { const q = await g.hosts.swap({ [k]: 1 }, {}); if (!q.took[k]) return this.no(q.why || 'That is gone'); } else if (!eat(k, from)) return this.no('That is gone');
    if (!plate) this.good(biteOf(k)!, nameOf(k)); else if (this.room && !r.dish) { r.dish = k; g.audio.ui('ok'); if (g.menus.open === 'fridge') g.menus.close(); } else pack(k); saveGame();
  }
  /** Put all of one thing from the bag in the fridge, as far as it fits. Says how many portions went in. */
  async store(id: string, k: string): Promise<number> { if (this.home.mine) return stow(id, k); const n = fits(this.stock, k, bagOf()[k] || 0); if (!n || !unpack({ [k]: n })) return 0; saveGame(); const q = await this.g.hosts.swap({}, { [k]: n }), m = q.kept[k] || 0; if (m < n) pack(k, n - m); if (q.why) this.no(q.why); return m; }
  /** Take one pack out of the fridge, into the bag. */
  async grab(id: string, k: string): Promise<number> { if (this.home.mine) return fetch(id, k); const n = fits(bagOf(), k, Math.min(this.stock[k] || 0, FOODS[k]?.n || 1)); if (!n) return 0; const q = await this.g.hosts.swap({ [k]: n }, {}), m = q.took[k] || 0; if (m) pack(k, m); else this.no(q.why || 'That is gone'); return m; }
  private no(why: string) { this.g.audio.ui('bad'); this.g.hud.toast(why, 'warn'); }
  // ------------------------------------------------------------ from one player to another
  /** The plate in the hands, if it could go to someone else: cooked, and not started on. */
  get spare() { const r = this.g.player.rig; return r.dish && r.stance !== 'cook' && !this.meal ? r.dish : ''; }
  /** Give one portion away, from the hands or else out of the bag. False when there is none any more. */
  part(k: string) { const r = this.g.player.rig, ok = this.spare === k ? !(r.dish = '') : hand(k); if (ok) saveGame(); return ok; }
  /** Food from another player: on a plate at home, eaten straight away by someone who is hurt or whose bag is full, and otherwise into the bag. Without a name it is their own food coming back. */
  receive(k: string, from: string) {
    const g = this.g, p = g.player, r = p.rig, D = DISHES[k], F = FOODS[k], what = `${D ? 'a plate of ' : 'some '}${dishName(k)}`, hp = D?.hp || F?.hp || 0;
    if (from && D && this.room && !r.dish && r.stance !== 'cook' && r.stance !== 'reach') { r.dish = k; g.hud.toast(`${from} gave you ${what}`, 'good'); } else if ((from && p.hp < 99.5 && hp) || !pack(k, 1)) { if (hp) this.good({ hp, pep: F?.pep || 0, drink: !!F?.drink, meal: !!D }, from ? `${from} gave you ${what}` : nameOf(k)); else g.hud.toast('Your bag is full', 'warn'); } else g.hud.toast(from ? `${from} gave you ${what}. It is in your bag` : `The ${dishName(k)} went back in your bag`, 'good'); saveGame();
  }
  private good(b: Bite, name: string) { const p = this.g.player, was = p.hp; p.heal(b.hp); this.g.needs?.eat(b.meal ? 50 : b.drink ? 10 : 20); if (b.pep) p.stamina = Math.min(100, p.stamina + b.pep); if (b.meal) p.fed = FED; if (b.drink) this.g.audio.gulp(); else this.g.audio.munch(); const up = Math.round(p.hp - was); this.g.hud.toast(`${name}: ${up ? `+${up} health` : b.meal ? 'delicious' : b.drink ? 'refreshing' : 'tasty'}${b.meal ? '. You tire less for 3 minutes' : ''}`, 'good'); }

  // ------------------------------------------------------------ the stove
  recipes(id: string, S: { x: number; z: number; h: number }): Panel {
    const g = this.g; return { title: 'Cook something', sub: `Uses what is in ${this.home.mine ? 'your' : 'the'} fridge and your bag. Stir in time and you get a second plate.`, rows: () => Object.entries(DISHES).map(([k, d]): Row => { const miss = Object.keys(lacking(k, this.stock, bagOf())); return { label: d.name, note: needs(k, miss), price: `+${d.hp} health`, off: miss.length > 0, act: () => { g.menus.close(); this.start(id, k, S); } }; }) };
  }
  start(id: string, dish: string, S: { x: number; z: number; h: number }) {
    const g = this.g, p = g.player, off = () => { this.pan.dish = ''; if (p.rig.stance === 'cook') p.rig.dish = ''; }; if (Object.keys(lacking(dish, this.stock, bagOf())).length || p.rig.dish || this.queue('cook', 'at the stove')) return; p.rig.dish = dish; Object.assign(this.pan, { dish, t: 0, toss: 9, done: 0 }); g.audio.clack();
    g.tasks.start({ label: `Cooking ${DISHES[dish].name.toLowerCase()}`, taps: STIRS, pace: 0.5, pin: { x: S.x, z: S.z, h: S.h, stance: 'cook' }, view: 1.1, beat: (good) => { this.pan.done += 1 / STIRS; if (good) { this.pan.toss = 0; g.audio.toss(); } else g.audio.clack(); }, quit: off, done: (form) => {
      off(); if (!this.home.mine) { this.share(dish, form); return; } const q = cook(id, dish, form); if (!q.plates) return this.no('Something is missing'); this.dished(dish, q.spare && `your ${q.spare}`);
    } }); g.cam.pitch = -0.42;
  }
  /** The food is done: a plate in the hands, and maybe a second one somewhere. */
  private dished(dish: string, spare: string) { const g = this.g, r = g.player.rig; if (this.room && !r.dish) r.dish = dish; else pack(dish); g.audio.ui('pass'); g.hud.toast(spare ? `${DISHES[dish].name}, cooked well. A second plate is in ${spare}` : `${DISHES[dish].name} is ready`, 'good'); saveGame(); }
  /** Cooked in someone else's kitchen: the groceries come out of their fridge first. */
  private async share(dish: string, form: number) {
    const s = split(dish, this.stock, bagOf()), more = form >= WELL, gone = 'Something is missing'; if (!s || !unpack(s.bag)) return this.no(gone); const all = Object.entries(s.fridge), q = all.length || more ? await this.g.hosts.swap(s.fridge, more ? { [dish]: 1 } : {}, true) : null;
    if (all.some(([k, n]) => q!.took[k] !== n)) { for (const [k, n] of Object.entries(s.bag)) pack(k, n); saveGame(); return this.no(q!.why || gone); } this.dished(dish, !more ? '' : q!.kept[dish] ? 'the fridge' : pack(dish, 1) ? 'your bag' : '');
  }

  // ------------------------------------------------------------ a plate in the hands
  /** What can be done with the plate, on T. */
  bite() { const d = this.g.player.rig.dish; return d && !this.meal && this.room && this.g.player.rig.stance !== 'cook' ? { text: `Eat the ${DISHES[d].name.toLowerCase()}`, act: () => { this.meal = { t: 0, last: 1 }; this.g.player.rig.eating = true; } } : null; }
  /** Put the plate away, in the bag. */
  packUp() { const g = this.g, r = g.player.rig, d = r.dish; r.dish = ''; r.eating = false; this.meal = null; if (d && g.tasks.now?.pin.stance !== 'cook') g.hud.toast(pack(d) ? `${DISHES[d].name} is packed in your bag` : `Your bag is full, so the ${DISHES[d].name.toLowerCase()} stays behind`, 'good'); if (d) saveGame(); }
  /** Everything in the bag that fits. Also the plate in the hands. */
  async stowAll(id: string) { const r = this.g.player.rig; if (r.dish && pack(r.dish)) { r.dish = ''; r.eating = false; this.meal = null; } let n = 0; for (const k of Object.keys(bagOf())) n += await this.store(id, k); this.g.audio.ui(n ? 'move' : 'bad'); saveGame(); return n; }
  private dine(dt: number) {
    const g = this.g, m = this.meal, r = g.player.rig; if (!m) return; if (!r.dish) { this.meal = null; r.eating = false; return; } const now = lifted(r.time); m.t += dt; r.eating = true; if (m.last < 0.98 && now >= 0.98) g.audio.munch(); m.last = now; if (m.t < BITE * MOUTHFULS) return;
    const d = r.dish; r.dish = ''; r.eating = false; this.meal = null; this.good({ hp: DISHES[d].hp, pep: 0, drink: false, meal: true }, DISHES[d].name);
  }
  /** Shown like any other timed action. */
  get meter() { const m = this.meal; return m ? { label: 'Eating', secs: clamp01(m.t / (BITE * MOUTHFULS)), at: -1, zone: 0, n: 0, of: 0, flash: 0, good: true } : null; }

  // ------------------------------------------------------------ what everyone sees
  private build() {
    const pan = ware('pan'), hue = finish(), fry = ware('panegg', hue), stirrer = ware('spatula'); if (!pan || !fry || !stirrer) return null; const group = new THREE.Group(), many = (n: number) => Array.from({ length: n }, () => { const m = ware('cola')!; m.visible = false; group.add(m); return m; }), cones: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) { const c = new THREE.ConeGeometry(0.0085, 0.028, 5, 1, true); c.translate(0, 0.014, 0); c.rotateX(0.5); c.translate(0, 0, 0.052); c.rotateY((i / 14) * Math.PI * 2); cones.push(c); } const flame = new THREE.Mesh(join(cones), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.75, 2.6), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ced2', roughness: 0.25, metalness: 0.9 }), spoon = () => { const h = new THREE.CylinderGeometry(0.0028, 0.0036, 0.13, 6), b = new THREE.SphereGeometry(0.019, 10, 6); h.rotateX(Math.PI / 2); b.scale(0.75, 0.28, 1.15); b.translate(0, 0.002, 0.08); return join([h, b]); }, s = spoon(), spoons = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(s, steel); m.visible = false; m.castShadow = true; group.add(m); return m; });
    group.add(pan, fry, stirrer, flame); this.g.scene.add(group); return { group, pan, fry, hue, stirrer, flame, shelf: many(12), plates: many(10), spoons };
  }
  update(dt: number) {
    const g = this.g, p = g.player, k = this.room; if (p.rig.dish && !k) this.packUp(); if (this.open && (!k || !p.alive || g.menus.open !== 'fridge')) this.leave(); this.dine(dt); if (this.set) this.set.group.visible = !!k; if (!k?.stove || !k.fridge) { g.audio.fry(0); lamp.on.value = 0; this.ajar = 0; this.shut = true; const s = k && (this.set ??= this.build()); if (s) { for (const m of [s.pan, s.fry, s.flame, s.stirrer, ...s.shelf]) m.visible = false; this.serve(s, this.folk); } return; } const s = (this.set ??= this.build()); if (!s) return; s.pan.visible = true;
    const folk = this.folk; this.fridge(dt, s, k.fridge, folk.some((c) => c.rig.stance === 'reach')); this.stove(dt, s, k.stove, folk.find((c) => c.rig.stance === 'cook')); this.serve(s, folk);
  }
  /** Everyone in the room who may have a plate in their hands. */
  private get folk(): CharView[] { const g = this.g; return [g.me(), ...[...g.net.remotes.values()].filter((r) => r.inst === g.net.here), ...g.npcs.filter((n) => n.rig.dish && !n.gone)]; }
  /** Put the plates in their hands. */
  private serve(s: NonNullable<Kitchen['set']>, folk: CharView[]) {
    const g = this.g, p = g.player; let i = 0, j = 0;
    for (const c of folk) { const r = c.rig; if (!r.dish || r.stance === 'cook' || r.stance === 'reach' || (r === p.rig ? this.open || g.tv.watching : g.tv.blocks(c.x, c.z)) || i >= s.plates.length) continue; const geo = shape(r.dish); if (!geo) continue; const m = s.plates[i++], sn = Math.sin(c.heading), cs = Math.cos(c.heading); palmsOf(c, R, L, nR, nL); m.geometry = geo; m.visible = true; m.position.set(L.x + sn * 0.07 - cs * 0.02, L.y + 0.022, L.z + cs * 0.07 + sn * 0.02); m.rotation.set(0, c.heading, 0); if (r.eating && j < s.spoons.length) { const q = s.spoons[j++]; q.visible = true; q.position.copy(R); V.copy(m.position).addScaledVector(UP, 0.03); V.lerp(V.clone().set(c.x + sn * 0.12, R.y + 0.1, c.z + cs * 0.12), lifted(r.time)); q.lookAt(V); } }
    for (; i < s.plates.length; i++) s.plates[i].visible = false; for (; j < s.spoons.length; j++) s.spoons[j].visible = false;
  }
  private fridge(dt: number, s: NonNullable<Kitchen['set']>, f: Appliance, open: boolean) {
    const g = this.g, far = f.open ?? OPEN; if (open === this.shut) { this.shut = !open; if (open) g.audio.fridge(true); } const was = this.ajar; this.ajar = Math.abs(this.ajar - (open ? 1 : 0)) < 0.002 ? (open ? 1 : 0) : damp(this.ajar, open ? 1 : 0, open ? 5 : 6.5, dt); if (was > 0.03 && this.ajar <= 0.03) g.audio.fridge(false); if (f.door) f.door.rotation.y = f.rot + this.ajar * far; const lit = clamp01(this.ajar * 6), [x, z] = spotOn(f, 0, 0.02); lamp.at.value.set(x, 1.62, z); lamp.on.value = lit * 0.85;
    const stock = this.stock, key = JSON.stringify([f.x, stock]); if (this.ajar > 0 && key !== this.stocked) { this.stocked = key; const all = laid(stock); s.shelf.forEach((m, i) => { const q = all[i], geo = q && shape(q.k); m.userData.on = !!geo; if (!q || !geo) return; const [u, v] = spotOn(f, q.x, q.z); m.geometry = geo; m.position.set(u, q.y, v); m.rotation.y = f.rot; m.scale.setScalar(q.size); }); } for (const m of s.shelf) m.visible = this.ajar > 0 && !!m.userData.on;
  }
  private stove(dt: number, s: NonNullable<Kitchen['set']>, a: Appliance, c?: CharView) {
    const g = this.g, own = c?.rig === g.player.rig, q = this.pan, rot = a.rot, dish = c?.rig.dish || ''; if (!own) { if (dish !== q.dish) Object.assign(q, { dish, t: 0, toss: 9, done: 0 }); if (dish) { q.done = Math.min(1, q.t / 9); if (q.toss > 2.6 && q.t > 2.5) q.toss = 0; } } q.t += dt; q.toss += dt; const [x, z] = spotOn(a, -0.14, 0.075), on = !!dish && !!DISHES[dish], u = clamp01(q.toss / 0.55), hop = on && q.toss < 0.55 ? Math.sin(u * Math.PI) : 0, [i, j] = spotOn({ x, z, rot }, 0, -hop * 0.03);
    s.pan.position.set(i, PAN.y + hop * 0.03, j); s.pan.rotation.set(0, rot, 0); s.pan.rotateX(hop * 0.16); s.fry.visible = s.flame.visible = s.stirrer.visible = on; g.audio.fry(on ? 0.35 + 0.65 * clamp01(q.t / 2) : 0); if (!on || !c) return;
    const geo = shape(DISHES[dish].pan); if (geo) s.fry.geometry = geo; const [su, sv] = stirAt(c.rig.time); s.fry.position.set(i, PAN.y + hop * 0.13, j); s.fry.rotation.set(0, rot + q.t * 0.35 + hop * 0.5, 0); s.fry.position.x += su * 0.12; s.fry.position.z += sv * 0.12; s.hue.color.copy(RAW).lerp(DONE, clamp01(own ? q.done + 0.05 : q.done)); s.flame.position.set(x, 0.934, z); s.flame.scale.set(1, 0.85 + 0.3 * Math.sin(g.time * 31) * Math.sin(g.time * 17), 1); s.flame.rotation.y = g.time * 0.7;
    palmsOf(c, R, L, nR, nL); const [tx, tz] = spotOn({ x: i, z: j, rot }, -su, -sv); V.set(tx, PAN.y + 0.03 + hop * 0.05, tz); s.stirrer.position.copy(R); s.stirrer.lookAt(V); s.stirrer.position.lerp(V, clamp01((R.distanceTo(V) - 0.2) / Math.max(0.01, R.distanceTo(V))) * 0.9);
    if ((this.steam -= dt) < 0) { this.steam = 0.09; g.fx.steam(i, PAN.y + 0.05, j, 0.4 + 0.6 * q.done); } if ((this.spit -= dt) < 0) { this.spit = 0.05 + Math.random() * 0.3; g.audio.spit(); }
  }
}
/** Several shapes as one, positions and normals only. */
function join(list: THREE.BufferGeometry[]) { const pos: number[] = [], nor: number[] = [], idx: number[] = []; for (const g of list) { const n = pos.length / 3, p = g.getAttribute('position'), q = g.getAttribute('normal'), I = g.index!; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.getX(i), q.getY(i), q.getZ(i)); } for (let i = 0; i < I.count; i++) idx.push(n + I.getX(i)); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; }
