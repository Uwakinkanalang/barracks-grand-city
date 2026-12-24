import * as THREE from 'three';
import { esc, money, pick, rand } from '../core/math';
import { profile, saveGame } from '../core/store';
import { randomLook } from '../render/characters';
import { blockX, blockZ, type Poi } from '../world/citymap';
import type { RoomKind } from '../world/interiors';
import { WORK, earn, wageAt, type WorkId } from './economy';
import type { Game } from './game';
import { Npc } from './npc';
import type { Vehicle } from './vehicle';

interface Load { size: [number, number, number]; color: string }
interface Stop { at: string; text: string; secs?: number; taps?: number; load?: Load; drop?: boolean }
const BOWL: Load = { size: [0.3, 0.12, 0.3], color: '#e8e2d2' }, COINS: Load = { size: [0.3, 0.2, 0.22], color: '#c9a45a' }, GLASS: Load = { size: [0.42, 0.14, 0.3], color: '#b8c8d0' }, CRATE: Load = { size: [0.56, 0.44, 0.44], color: '#a07a4a' };
/** What one finished job consists of at each workplace. */
const PLAN: Record<Exclude<WorkId, 'depot'>, () => Stop[]> = {
  noodle: () => { const t = pick(['t1', 't2', 't3']); return [{ at: t, text: 'Take the order', secs: 1.3 }, { at: 'prep', text: 'Chop in time', taps: 3 }, { at: 'wok', text: 'Toss the wok in time', taps: 3, load: BOWL }, { at: t, text: 'Serve the bowl', secs: 0.8, drop: true }]; },
  arcade: () => { const m = 'm' + Math.floor(rand(0, 6)); return [{ at: m, text: 'Open the dead machine', secs: 1.4 }, { at: m, text: 'Reseat the board', taps: 4 }, { at: m, text: 'Empty the coin box', secs: 1.1, load: COINS }, { at: 'desk', text: 'Bag the coins at the counter', secs: 0.8, drop: true }]; },
  club: () => { const a = pick(['t1', 't2', 't3']), b = pick(['t1', 't2', 't3']); return [{ at: 'bar', text: 'Mix the order in time', taps: 4, load: GLASS }, { at: a, text: 'Serve the table', secs: 0.8, drop: true }, { at: b, text: 'Clear the empties', secs: 1.1, load: GLASS }, { at: 'sink', text: 'Rack the glasses', secs: 0.8, drop: true }]; },
  carwash: () => [{ at: 'front', text: 'Foam the hood', secs: 1.5 }, { at: 'left', text: 'Scrub the doors in time', taps: 3 }, { at: 'back', text: 'Rinse the trunk', secs: 1.5 }, { at: 'right', text: 'Wax the doors in time', taps: 3 }],
  freight: () => [{ at: 'stack', text: 'Lift a crate', secs: 0.8, load: CRATE }, { at: 'truck', text: 'Load the crate', secs: 0.8, drop: true }],
};
export const ROOM_OF: Partial<Record<string, RoomKind>> = { noodle: 'kitchen', arcade: 'arcade', club: 'club' };
/** `owner` is '' for the city, 'me' for the player's own business, or another player's id. */
interface Shift { biz: WorkId; owner: string; boss: string; level: number; stops: Stop[]; i: number; jobs: number; earned: number; form: number[]; last: number; at: Poi; car: Vehicle | null; rider: Npc | null; dest: { x: number; z: number } | null; away: number }

export class Jobs {
  now: Shift | null = null; private box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 })); private load: Load | null = null;
  constructor(private g: Game) { this.box.visible = false; this.box.castShadow = true; g.scene.add(this.box); this.pile(); }
  /** Crates waiting to be loaded at the freight yard. */
  private pile() { const g = this.g, x = blockX(4) + 4.75, z = blockZ(0) + 9.4, geo = new THREE.BoxGeometry(...CRATE.size), mat = new THREE.MeshStandardMaterial({ color: CRATE.color, roughness: 0.85 }), slat = new THREE.MeshStandardMaterial({ color: '#7c5a34', roughness: 0.9 }), pile = new THREE.Group(), y0 = g.surface(x, z); for (const [i, j, k, r] of [[0, -1, 0, 0.05], [0, 0, 0, -0.04], [0, 1, 0, 0.08], [1, -0.5, 0.03, -0.1], [1, 0.55, 0, 0.06], [2, 0, 0.02, 0.2]]) { const c = new THREE.Mesh(geo, mat), t = new THREE.Mesh(new THREE.BoxGeometry(CRATE.size[0] + 0.02, 0.05, CRATE.size[2] + 0.02), slat), b = t.clone(); t.position.y = 0.17; b.position.y = -0.17; c.add(t, b); c.position.set(k, y0 + 0.22 + i * 0.44, j * 0.5); c.rotation.y = Math.PI / 2 + r; c.castShadow = c.receiveShadow = true; pile.add(c); } pile.position.set(x, 0, z); g.props.group.add(pile); g.phys.box(x, y0 + 0.65, z, 0.3, 0.65, 0.8); }
  start(biz: WorkId, owner: string) {
    const g = this.g; if (g.missions.active) { g.hud.toast('Finish your mission first', 'warn'); return; } if (g.wanted.stars) { g.hud.toast('Lose the police first', 'warn'); return; } if (this.now) this.stop(); const at = g.city.pois.find((q) => q.id === biz)!, boss = owner && owner !== 'me' ? g.net.nameOf(owner) : '', level = owner === 'me' ? profile.getState().properties[biz]?.level || 1 : owner ? g.net.people.get(owner)?.biz[biz]?.level || 1 : 1;
    const begin = () => { this.now = { biz, owner, boss, level, stops: [], i: 0, jobs: 0, earned: 0, form: [], last: -99, at, car: null, rider: null, dest: null, away: 0 }; g.waypoint = null; g.hud.banner(WORK[biz].title, boss ? `Working for ${boss}` : owner === 'me' ? 'Your business' : 'Shift started'); g.audio.ui('star'); this.next(); };
    const room = ROOM_OF[biz]; if (room && g.player.inst !== 'biz:' + biz) g.enterRoom(room, at, 'biz:' + biz, begin); else begin();
  }
  private next() {
    const g = this.g, s = this.now!; s.i = 0; s.form = []; if (s.biz === 'depot') { s.car ??= this.cab(); this.fare(); return; } s.stops = PLAN[s.biz](); if (s.biz === 'carwash') { this.sendOff(); const id = pick(['marlowe', 'pip', 'ridgeback', 'brawler', 'haulmark', 'vanta']), n = Math.cos(s.at.rot), x = s.at.x, z = s.at.z + n * 4.1; for (const v of [...g.vehicles]) if (Math.hypot(v.x - x, v.z - z) < 5 && v !== g.player.vehicle) g.removeVehicle(v); const v = g.spawnVehicle(id, pick(['#c2281d', '#1f4fae', '#e9e8e4', '#e2b714', '#2f8f4e', '#6a2ca0', '#17181b']), x, z, n < 0 ? Math.PI / 2 : -Math.PI / 2); v.persistent = v.locked = true; v.burnt = 0.5; s.car = v; }
    if (s.biz === 'freight' && !s.car) { const x = blockX(4) + 21, z = blockZ(0) + 8.6; for (const v of [...g.vehicles]) if (Math.hypot(v.x - x, v.z - z) < 5 && v !== g.player.vehicle) g.removeVehicle(v); const v = g.spawnVehicle('parcel', '#5f7f9a', x, z, Math.PI / 2); v.persistent = v.locked = true; s.car = v; }
  }
  /** The clean car's owner takes it away. */
  private sendOff() { const s = this.now, v = s?.car; if (!s || !v) return; s.car = null; v.persistent = v.locked = false; this.g.removeVehicle(v); }
  private cab() { const g = this.g, p = g.player; if (p.vehicle?.spec.role === 'taxi') return p.vehicle; for (const v of [...g.vehicles]) if (Math.hypot(v.x - 118, v.z - 131) < 5 && v !== p.vehicle) g.removeVehicle(v); const v = g.spawnVehicle('taxi', '#e8a91c', 118, 131, -Math.PI / 2); v.persistent = v.stolen = true; return v; }
  private corner(min: number, max: number) { const g = this.g, p = g.player; for (let i = 0; i < 80; i++) { const e = pick(g.city.edges); if (!e.traffic || e.kind === 'freeway') continue; const t = rand(16, e.len - 16), s = Math.random() < 0.5 ? 1 : -1, x = e.x1 + e.dx * t - e.dz * s * 9.3, z = e.z1 + e.dz * t + e.dx * s * 9.3, d = Math.hypot(x - p.x, z - p.z); if (d > min && d < max && Math.abs(x) < 350 && Math.abs(z) < 310 && !g.nav.inside(x, z, 0.5)) return { x, z }; } return { x: 0, z: 38 }; }
  private fare() { const g = this.g, s = this.now!, q = this.corner(35, 130), n = new Npc('actor', q.x, q.z, randomLook()); n.persistent = true; n.name = 'fare'; g.npcs.push(n); s.rider = n; s.dest = null; }
  /** Where a stop is, and which way to face there. */
  private where(id: string) {
    const g = this.g, s = this.now!, v = s.car; if (s.biz === 'carwash' && v) { const k = id === 'left' ? [v.spec.wid / 2 + 0.42, 0, 0.1] : id === 'right' ? [-v.spec.wid / 2 - 0.42, 0, 0.1] : id === 'front' ? [0, 0, v.spec.len / 2 + 0.45] : [0, 0, -v.spec.len / 2 - 0.45], p = v.point(k[0], 0, k[2]); return { x: p.x, z: p.z, h: Math.atan2(v.x - p.x, v.z - p.z) }; }
    if (s.biz === 'freight') return id === 'stack' ? { x: blockX(4) + 5.6, z: blockZ(0) + 9.4, h: -Math.PI / 2 } : { x: blockX(4) + 21 - 3.15, z: blockZ(0) + 8.6, h: Math.PI / 2 }; const r = g.rooms[g.player.interior as RoomKind]?.spots?.[id]; return r || { x: s.at.x, z: s.at.z, h: 0 };
  }
  private work() {
    const g = this.g, s = this.now!, st = s.stops[s.i], w = this.where(st.at), v = s.car, dirt = v?.burnt || 0; g.tasks.start({ label: st.text, secs: st.secs, taps: st.taps, view: 0.75, pin: { x: w.x, z: w.z, h: w.h, stance: 'work' }, tick: () => { if (s.biz === 'carwash' && v && Math.random() < 0.25) g.fx.dust(w.x + Math.sin(w.h) * 0.5 + rand(-0.5, 0.5), rand(0.5, 1.2), w.z + Math.cos(w.h) * 0.5 + rand(-0.3, 0.3), 1, [0.92, 0.95, 1], 0.5, 0.3); if (s.biz === 'noodle' && st.at === 'wok' && Math.random() < 0.3) g.fx.smoke(w.x, 1.3, w.z - 0.6, 0.35, 0.9, 0.9, 0.2); },
      done: (form) => { if (this.now !== s) return; if (st.taps) s.form.push(form); if (v && s.biz === 'carwash') v.burnt = Math.max(0, dirt - 0.13); if (st.load) this.hold(st.load); if (st.drop) this.hold(null); if (++s.i >= s.stops.length) this.finish(); } });
  }
  private hold(l: Load | null) { this.load = l; this.g.player.carry = !!l; if (l) { this.box.scale.set(...l.size); (this.box.material as THREE.MeshStandardMaterial).color.set(l.color); } }
  private finish(scale = 1) {
    const g = this.g, s = this.now!, form = s.form.length ? s.form.reduce((a, b) => a + b, 0) / s.form.length : 0.6; s.jobs++; g.stat('jobs');
    if (s.owner && s.owner !== 'me') { const wait = Math.max(0, WORK[s.biz].min - (g.time - s.last)); s.last = g.time + wait; g.after(wait, () => g.net.send({ t: 'job', owner: s.owner, biz: s.biz })); g.audio.ui('check'); } else { const n = Math.round(wageAt(s.biz, s.level, s.owner === 'me') * (0.85 + form * 0.25) * scale); earn(n); s.earned += n; g.hud.toast(`${form > 0.85 ? 'Perfect. ' : ''}${money(n)} earned`, 'cash'); g.audio.ui('buy'); profile.setState((q) => ({ stats: { ...q.stats, wages: q.stats.wages + n } })); } if (s.jobs % 3 === 0) saveGame(); this.next();
  }
  /** Wages from another player's business arrive through the server. */
  paid(n: number) { if (this.now) this.now.earned += n; }
  stop(quiet = false) { const g = this.g, s = this.now; if (!s) return; this.now = null; g.tasks.cancel(); this.hold(null); g.setObjective(null); if (s.rider) s.rider.gone = true; if (s.car) { s.car.persistent = s.biz === 'depot' && s.car === g.player.vehicle; s.car.locked = false; if (s.biz === 'carwash') s.car.burnt = 0; } if (!quiet && g.mode !== 'title') { g.hud.toast(s.jobs ? `Shift over: ${s.jobs} job${s.jobs === 1 ? '' : 's'}, ${money(s.earned)}` : 'Shift over', s.jobs ? 'good' : ''); g.persist(); saveGame(); } }
  prompts(add: (k: 'interact' | 'job', t: string, a: () => void) => void) {
    const g = this.g, s = this.now, p = g.player; if (!s) return; add('job', 'Finish shift', () => this.stop()); if (s.biz === 'depot' || p.vehicle) return; const st = s.stops[s.i], w = st && this.where(st.at); if (w && Math.hypot(p.x - w.x, p.z - w.z) < 1.25) add('interact', st.text, () => this.work());
  }
  update(dt: number) {
    const g = this.g, s = this.now, p = g.player; if (!s) return; const room = ROOM_OF[s.biz]; if (g.missions.active || !p.alive || (room && p.interior !== room) || (!room && s.biz !== 'depot' && Math.hypot(p.x - s.at.x, p.z - s.at.z) > 60)) return this.stop(); if (s.owner && s.owner !== 'me' && !g.net.bosses(s.biz).some((c) => c.owner === s.owner)) { g.hud.toast(g.net.on ? 'You no longer work there' : 'Lost the connection to your employer', 'warn'); return this.stop(); }
    const count = `${s.jobs ? `  ·  ${s.jobs} done` : ''}${s.boss ? `  ·  for ${esc(s.boss)}` : ''}`; if (s.biz === 'depot') return this.taxi(dt, count); if (s.car && (s.car.dead || !g.vehicles.includes(s.car))) { s.car = null; if (!g.tasks.now) this.next(); } const st = s.stops[s.i], w = this.where(st.at); g.setObjective({ text: st.text + count, at: { x: w.x, z: w.z }, r: 0.5, ring: false, timer: -1 });
  }
  private taxi(dt: number, count: string) {
    const g = this.g, s = this.now!, v = s.car!, p = g.player; if (v.dead || !g.vehicles.includes(v)) { g.hud.toast('The cab is wrecked', 'warn'); return this.stop(); } s.away = p.vehicle === v ? 0 : s.away + dt; if (s.away > 45) return this.stop(); if (p.vehicle !== v) { g.setObjective({ text: 'Get in the cab', at: { x: v.x, z: v.z }, r: 2, ring: false, timer: -1 }); return; }
    const at = s.dest || s.rider!; g.setObjective({ text: (s.dest ? 'Drop off your rider' : 'Pick up a rider') + count, at: { x: at.x, z: at.z }, r: 7, ring: true, timer: -1 }); if (Math.hypot(v.x - at.x, v.z - at.z) > 7.5 || Math.abs(v.speed) > 1.6) return; g.audio.door(); if (!s.dest) { s.rider!.gone = true; s.dest = this.corner(140, 380); s.last = Math.min(s.last, g.time); g.hud.say('Rider', pick(['Take the scenic route. There is no scenic route.', 'I am late for a thing I do not want to go to.', 'You drive like my aunt. She has trophies.', 'Is that seat meant to do that?', 'Keep the change. There is no change.'])); } else this.finish();
  }
  /** Keep the carried item in the player's hands. */
  draw() { const p = this.g.player, l = this.load; this.box.visible = !!l && p.carry && !p.vehicle; if (!this.box.visible) return; const s = Math.sin(p.heading), c = Math.cos(p.heading), f = 0.36 + l!.size[2] / 2; this.box.position.set(p.pos.x + s * f, p.pos.y + p.rig.y + 0.98 + l!.size[1] / 2, p.pos.z + c * f); this.box.rotation.y = p.heading; }
}
