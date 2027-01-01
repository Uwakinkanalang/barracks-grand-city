import { chance, clamp, dampAngle, damp, pick, rand, wrapAngle } from '../core/math';
import type { Ghost } from '../net/streets';
import { Rig, mint, someone, type CharView, type Look } from '../render/characters';
import { BLOCK_HALF, CITY_X, NX, NZ, blockX, blockZ, groundHeight, isWater } from '../world/citymap';
import type { Footpaths, Way } from '../world/footpaths';
import { LAND, outside } from '../world/land';
import { MOVES, REEL, type Blow } from '../render/moves';
import { WEAPONS } from './combat';
import type { WeaponId } from '../core/store';
import { footing } from './footing';
import type { Game } from './game';
import { CUSHION, type Seat } from './seats';
import type { Vehicle } from './vehicle';

export type NpcKind = 'ped' | 'cop' | 'swat' | 'gang' | 'boss' | 'actor' | 'thief' | 'spar';
export type NpcState = 'walk' | 'wander' | 'idle' | 'phone' | 'talk' | 'flee' | 'cower' | 'down' | 'dead' | 'guard' | 'fight' | 'board' | 'leave' | 'handsup' | 'follow' | 'sit' | 'dance' | 'reel' | 'spar' | 'toseat' | 'rest' | 'hauled' | 'barber' | 'zombie' | 'bite' | 'feast' | 'commute';
let ids = 1;

/** How far along a line a car stands in the way, from 0 to 1, or 1 if it does not. */
function through(c: Vehicle, ax: number, az: number, bx: number, bz: number, pad: number) {
  const s = Math.sin(c.heading), q = Math.cos(c.heading), ox = ax - c.x, oz = az - c.z, dx = bx - ax, dz = bz - az; let t0 = 0, t1 = 1; for (const [o, d, h] of [[ox * s + oz * q, dx * s + dz * q, c.spec.len / 2 + pad], [ox * q - oz * s, dx * q - dz * s, c.spec.wid / 2 + pad]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return 1; continue; } const a = (-h - o) / d, b = (h - o) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } return t0 < t1 ? t0 : 1;
}
/** Sparring partners shrug it off: they catch their breath instead of staying down. */
const SPAR_HP = 600;
export class Npc implements CharView {
  id = ids++; x: number; y: number; z: number; heading = rand(-3, 3); rig = new Rig(); look: Look; hp: number; state: NpcState; t = 0; age = 0; persistent = false; /** Part of a street event: whoever hits them has them in their own game from then on. */ loose = false; gone = false; female: boolean;
  weapon: WeaponId = 'fists'; homeX: number; homeZ: number; alerted = false; onDown: (() => void) | null = null; car: Vehicle | null = null; cash = Math.floor(rand(8, 60)); name = ''; blip = ''; followSpeed = 4.6;
  /** Set while another player's game decides what this person does. */ ghost: Ghost | null = null; /** The name everyone's game knows them by. */ tag = ''; /** Since when nobody here looks after them. */ parting = 0; /** Shots fired and blows dealt. */ shots = 0; /** Seconds they cannot move, frozen or caught in a net. */ stiff = 0; private shoved = -9;
  /** Where this person is sitting or about to. */ seat: Seat | null = null; private tired = rand(2, 9);
  private c = 0; private r = 0; private corner = 0; private turn: 1 | -1 = 1; private off = rand(1.3, 3); private tx = 0; private tz = 0; private pace = rand(1.15, 1.75); private fx = 0; private fz = 0; private cd = rand(0.4, 1.4); private burst = 0; private strafe = chance() < 0.5 ? 1 : -1; private vx = 0; private vy = 0; private vz = 0; private stuck = 0; private lx = 0; private lz = 0; private detour = 0; private crossing = false; private float = 0; private next: NpcState = 'walk'; private ground = 0;
  /** Outside EDSA: the pavement they are on, which end they walk to, the points on the way there, and how far from its middle they keep. */ private path: { way: Way; end: 0 | 1 } | null = null; private trail: { x: number; z: number; over?: boolean }[] = []; private lean = rand(-0.2, 1); /** Running away along a pavement. */ private dash = false; /** Seconds without getting anywhere. */ private lost = 0; private lostX = 0; private lostZ = 0; /** The corner of a parked car they are walking around. */ private bend: { x: number; z: number; t: number } | null = null; private look_ = rand(0, 0.3);
  constructor(readonly kind: NpcKind, x: number, z: number, look?: Look, y?: number) {
    this.x = x; this.z = z; this.y = y ?? groundHeight(x, z); this.homeX = x; this.homeZ = z; this.look = look || mint(someone(kind === 'ped' ? (z > 346 && x < 1500 ? 'beach' : 'ped') : kind === 'actor' || kind === 'thief' || kind === 'spar' ? 'ped' : kind)); this.female = this.look.gender > 0.5;
    this.hp = { ped: 55, cop: 95, swat: 170, gang: 80, boss: 420, actor: 9999, thief: 60, spar: SPAR_HP }[kind]; this.state = kind === 'spar' ? 'spar' : kind === 'gang' || kind === 'boss' ? 'guard' : kind === 'cop' || kind === 'swat' ? 'fight' : kind === 'actor' ? 'idle' : kind === 'thief' ? 'flee' : 'walk'; if (this.state === 'fight') this.alerted = true; this.rig.snap = true;
  }
  private get crook() { return this.kind === 'gang' || this.kind === 'boss'; }
  /** One of a gang that nobody has hit yet. They mind their own business. */
  get peaceful() { return this.crook && this.state === 'guard'; }
  /** After the player, or about to be. */
  get angry() { return this.hostile && !this.peaceful; }
  get hostile() { return (this.kind === 'gang' || this.kind === 'boss' || this.kind === 'cop' || this.kind === 'swat') && this.state !== 'dead'; }
  /** Knocked off their feet and not back on the ground yet. */
  get aloft() { return (this.state === 'down' || this.state === 'dead') && this.y > this.ground + 0.35; }
  get out() { return this.state === 'dead'; }
  get police() { return this.kind === 'cop' || this.kind === 'swat'; }
  /** Put a pedestrian on the sidewalk ring of a block. */
  onBlock(c: number, r: number, corner: number, t: number) { this.path = null; this.c = c; this.r = r; this.corner = corner; this.turn = Math.random() < 0.5 ? 1 : -1; const a = this.cornerPos(corner), b = this.cornerPos((corner + this.turn + 4) % 4); this.x = this.homeX = a.x + (b.x - a.x) * t; this.z = this.homeZ = a.z + (b.z - a.z) * t; this.y = groundHeight(this.x, this.z); this.corner = (corner + this.turn + 4) % 4; this.aimCorner(); this.heading = Math.atan2(b.x - a.x, b.z - a.z); }
  /** Put a pedestrian on a pavement of the wider city, `t` of the way along it, walking towards one of its ends. */
  onPath(F: Footpaths, way: Way, t: number, end: 0 | 1 = Math.random() < 0.5 ? 1 : 0) {
    let d = way.len * t, i = 1; while (i < way.pts.length - 1) { const l = Math.hypot(way.pts[i][0] - way.pts[i - 1][0], way.pts[i][1] - way.pts[i - 1][1]); if (d <= l) break; d -= l; i++; } const a = this.beside(way, i - 1), b = this.beside(way, i), l = Math.hypot(way.pts[i][0] - way.pts[i - 1][0], way.pts[i][1] - way.pts[i - 1][1]) || 1, k = Math.min(1, d / l);
    this.x = this.homeX = a.x + (b.x - a.x) * k; this.z = this.homeZ = a.z + (b.z - a.z) * k; this.y = groundHeight(this.x, this.z); this.trail = []; this.along(way, i - 1, end); this.stride(); this.heading = Math.atan2(this.tx - this.x, this.tz - this.z); void F;
  }
  /** A bend of a pavement, on the line this person keeps to. */
  private beside(w: Way, i: number) { const p = w.pts[i], a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(w.pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = w.side * this.lean * (w.w / 2 - 0.45); return { x: p[0] - ((b[1] - a[1]) / l) * o, z: p[1] + ((b[0] - a[0]) / l) * o }; }
  /** Walk a pavement from between bends `i` and `i` + 1 to one of its ends. */
  private along(way: Way, i: number, end: 0 | 1) { this.path = { way, end }; if (end) for (let k = i + 1; k < way.pts.length; k++) this.trail.push(this.beside(way, k)); else for (let k = i; k >= 0; k--) this.trail.push(this.beside(way, k)); }
  private stride() { const p = this.trail.shift(); if (p) { this.tx = p.x; this.tz = p.z; this.crossing = !!p.over; } }
  /** Reached a point on the way. At the end of a pavement: around the corner, over the street, or back. */
  private nextWay(g: Game) {
    if (this.trail.length) { this.stride(); return; } const { way, end } = this.path!, l = way.links[end], over = l.find((q) => q.over), on = l.find((q) => !q.over); let q = over && (!on || Math.random() < 0.3) ? over : on; this.crossing = false;
    if (this.dash) { const far = (o: typeof q) => { const w = g.nav.paths.ways[o!.way], p = w.pts[o!.end ? 0 : w.pts.length - 1]; return Math.hypot(p[0] - this.fx, p[1] - this.fz); }; q = l.length > 1 ? (far(l[0]) > far(l[1]) ? l[0] : l[1]) : l[0]; }
    else if (q?.over?.node && g.nav.signal(q.over.node, q.over.ns, g.drive.time) !== 'red') { if (!on || Math.random() < 0.6) { this.state = 'idle'; this.t = 1.6; return; } q = on; }
    if (!q) { this.along(way, end ? way.pts.length - 1 : 0, end ? 0 : 1); this.stride(); return; }
    const w = g.nav.paths.ways[q.way]; q.via.forEach(([x, z], i) => this.trail.push({ x, z, over: i > 0 && !!q.over })); this.along(w, q.end ? w.pts.length - 1 : -1, q.end ? 0 : 1); this.stride(); if (!q.over && !this.dash && Math.random() < 0.1) { this.state = pick(['idle', 'phone'] as const); this.t = rand(4, 13); }
  }
  /** Run from what is frightening along the closest pavement. Between the houses there is no way through. */
  private escape(g: Game) {
    const n = g.nav.paths.closest(this.x, this.z); if (!n || n.d > 7 || !g.nav.clear(this.x, this.z, n.x, n.z)) return false; const a = n.way.pts[n.i], b = n.way.pts[n.i + 1], gap = (p: readonly number[]) => { const dx = p[0] - n.x, dz = p[1] - n.z, l = Math.hypot(dx, dz) || 1; return Math.hypot(n.x + (dx / l) * 3 - this.fx, n.z + (dz / l) * 3 - this.fz); };
    this.trail = []; this.along(n.way, n.i, gap(b) >= gap(a) ? 1 : 0); this.stride(); return true;
  }
  private cornerPos(k: number) { const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k], h = BLOCK_HALF - this.off; return { x: blockX(this.c) + s[0] * h, z: blockZ(this.r) + s[1] * h, sx: s[0], sz: s[1] }; }
  private aimCorner() { const p = this.cornerPos(this.corner); this.tx = p.x; this.tz = p.z; }
  private nextCorner(g: Game) {
    if (this.path) { this.nextWay(g); return; }
    const p = this.cornerPos(this.corner); this.crossing = false;
    if (Math.random() < 0.38) { // use the crosswalk to a neighbouring block
      const alongX = Math.random() < 0.5, nc = this.c + (alongX ? p.sx : 0), nr = this.r + (alongX ? 0 : p.sz); if (nc >= 0 && nc < NX && nr >= 0 && nr < NZ) { const node = g.city.nodes[(this.r + (p.sz > 0 ? 1 : 0)) * (NX + 1) + this.c + (p.sx > 0 ? 1 : 0)]; if (g.nav.signal(node, alongX, g.drive.time) !== 'red') { this.state = 'idle'; this.t = 2.2; return; } this.c = nc; this.r = nr; const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; this.corner = q.findIndex((s) => s[0] === (alongX ? -p.sx : p.sx) && s[1] === (alongX ? p.sz : -p.sz)); this.crossing = true; this.aimCorner(); return; }
    }
    if (Math.random() < 0.12) this.turn = -this.turn as 1 | -1; this.corner = (this.corner + this.turn + 4) % 4; this.aimCorner(); if (Math.random() < 0.13) { this.state = pick(['idle', 'phone'] as const); this.t = rand(4, 13); }
  }
  /** Whoever is in the care of another player's game is taken over first. If that cannot be, their own game hears what happened. */
  private mine(g: Game, n: number, by: 'player' | Npc | null, vx: number, vz: number) {
    if (!this.ghost) return true; if (by !== 'player' || this.state === 'dead') return false; if (g.streets.claim(this)) return true;
    if (this.age - this.shoved > 0.05) { this.shoved = this.age; this.rig.hit = 1; g.streets.wound(this.tag, n, vx, vz); if (this.police) g.crime('officer', 1.6, this.x, this.z); } return false;
  }
  /** From here on this game decides what they do. */
  wake(g: Game) { this.ghost = null; this.homeX = this.x; this.homeZ = this.z; this.t = rand(3, 7); if (this.state === 'walk' || this.state === 'toseat' || this.state === 'rest' || this.state === 'wander') { this.tired = rand(20, 60); this.state = this.z > 346 ? 'wander' : 'walk'; if (this.state === 'walk') this.rejoin(g); } else if (this.state === 'flee' || this.state === 'cower') { this.fx = this.x - Math.sin(this.heading) * 4; this.fz = this.z - Math.cos(this.heading) * 4; } else if (this.state === 'dead') this.t = 0; else if (this.state === 'fight' && this.crook) this.forget(); }
  hurt(g: Game, n: number, by: 'player' | Npc | null, dx = 0, dz = 0, melee = false) {
    if (this.state === 'dead' || this.state === 'commute' || this.kind === 'actor' || !this.mine(g, n, by, dx, dz)) return; this.hp -= n; this.rig.hit = 1; this.x += dx * 0.12; this.z += dz * 0.12; if (Math.random() < 0.7) g.audio.yelp(this.x, this.z, this.female);
    if (by === 'player') { if (this.police) g.crime('officer', this.hp <= 0 ? 3 : 1.6, this.x, this.z); else if (this.kind === 'ped') g.crime(this.hp <= 0 ? 'takedown' : 'assault', this.hp <= 0 ? 1.7 : 0.7, this.x, this.z); }
    if (this.hp <= 0) { if (this.kind === 'spar') this.hp = SPAR_HP; else { this.die(g, by, dx, dz); return; } }
    if (this.kind === 'ped' || this.kind === 'thief') { if (this.state !== 'down') { if (melee && Math.random() < 0.3) { this.state = 'down'; this.t = 2.4; this.vx = dx * 2; this.vz = dz * 2; this.vy = 1; } else if (!g.undead?.on) this.scare(g.player.x, g.player.z); } } else if (!g.undead?.on && (this.police || by === 'player')) this.alert(g);
  }
  private die(g: Game, by: 'player' | Npc | null, dx: number, dz: number) { this.state = 'dead'; this.t = 0; this.vx = dx * 1.6; this.vz = dz * 1.6; this.vy = 0; if (this.cash > 0 && !g.undead?.has(this)) { g.pickups.drop('cash', this.x + rand(-0.5, 0.5), this.z + rand(-0.5, 0.5), this.cash, this.y); if (this.hostile || this.weapon !== 'fists') { if (WEAPONS[this.weapon].mag) g.pickups.drop('ammo', this.x + 0.6, this.z, WEAPONS[this.weapon].mag, this.y, this.weapon); } } if (by === 'player') g.stat('knockouts'); this.onDown?.(); }
  /** Take a hand-to-hand blow: stagger back, get launched, stay up while being hit in the air, or be driven into the ground. */
  strike(g: Game, dmg: number, dx: number, dz: number, b: Blow) {
    if (this.kind === 'actor' || this.state === 'commute' || !this.mine(g, dmg, 'player', dx * b.push, dz * b.push)) return; this.ground = this.x > 1500 ? 0 : groundHeight(this.x, this.z, this.y + 0.5); const was = this.state, up = this.aloft; if (was !== 'dead') { this.hurt(g, dmg, 'player'); if (was !== 'reel' && was !== 'down') this.next = this.state; else if (this.state !== ('dead' as NpcState)) this.state = was; } const out = this.state === ('dead' as NpcState), tough = this.kind === 'boss' && this.hp > 200;
    this.vx = dx * b.push; this.vz = dz * b.push; this.heading = Math.atan2(-dx, -dz); if (b.drop && up) { this.vy = -16; this.float = 0; this.t = 1.1; if (!out) this.state = 'down'; return; }
    if (up || (b.lift && !tough) || out) { this.vy = up ? Math.max(b.lift || 0, 1.6) : Math.max(b.lift || 0, out ? 2.6 : 0); this.float = up || (b.lift || 0) > 6 ? b.stun : 0; if (!out) { this.state = 'down'; this.t = 0.9; } this.y += 0.02; return; }
    if (was === 'down') return; this.state = 'reel'; this.t = b.stun * (tough ? 0.5 : 1); this.rig.play(REEL[Math.random() < 0.5 ? 0 : 1], 0.5 / Math.max(0.3, b.stun));
  }
  fling(g: Game, dmg: number, vx: number, vy: number, vz: number, by: 'player' | null) { if (this.kind === 'actor' || this.state === 'dead' || this.state === 'commute') return; if (dmg > 12) { const l = Math.hypot(vx, vz) || 1; g.gore?.wound(this.x, this.y + 0.9, this.z, vx / l, vz / l, Math.min(12, 3 + dmg / 8), this.y); } if (this.ghost && this.age - this.shoved < 0.6) return; if (!this.mine(g, dmg, by, vx, vz)) return; this.hurt(g, dmg, by, 0, 0); this.vx = vx; this.vy = vy; this.vz = vz; if ((this.state as NpcState) !== 'dead') { this.state = 'down'; this.t = 2.6; } }
  /** Thrown from a vehicle: land, lie there a moment, then get up. */
  toss(vx: number, vy: number, vz: number, t = 2.6) { this.state = 'down'; this.t = t; this.vx = vx; this.vy = vy; this.vz = vz; this.y += 0.4; this.rig.stance = 'down'; }
  scare(x: number, z: number) { if (this.ghost || this.kind !== 'ped' || this.state === 'commute' || this.state === 'dead' || this.state === 'down') return; this.fx = x; this.fz = z; if (this.state !== 'flee' && this.state !== 'cower') { this.dash = false; this.state = Math.random() < 0.24 ? 'cower' : 'flee'; this.t = rand(6, 11); } else this.t = Math.max(this.t, 5); }
  /** Whoever they were after is gone. */
  private forget() { this.alerted = false; this.state = 'guard'; this.t = rand(3, 7); this.burst = 0; }
  alert(g: Game) { if (this.ghost || !this.hostile || this.alerted) return; this.alerted = true; this.state = 'fight'; this.cd = rand(0.4, 1.1); if (this.crook) for (const n of g.npcs) if (n !== this && n.crook && n.state !== 'dead' && Math.hypot(n.x - this.x, n.z - this.z) < 26 && (!n.ghost || g.streets.claim(n))) n.alert(g); }
  /** The first car standing between here and a point: people see it coming and walk around the corner that is the shortest way, over the road if they must. */
  private around(g: Game, x: number, z: number) {
    const dx = x - this.x, dz = z - this.z, l = Math.hypot(dx, dz), far = Math.min(1, 11 / l), tx = this.x + dx * far, tz = this.z + dz * far, still = (g.vehicles as Vehicle[]).filter((c) => Math.abs(c.x - this.x) < 18 && Math.abs(c.z - this.z) < 18 && Math.hypot(c.vx, c.vz) < 1.2 && Math.abs(c.y - this.y) < 2.5 && !(c === this.car && this.state === 'board'));
    let first: Vehicle | null = null, at = 1; for (const c of still) { const t = through(c, this.x, this.z, tx, tz, 0.4); if (t < at && !c.touch(x, z, 0.4)) { at = t; first = c; } } if (!first) return null;
    const c = first, s = Math.sin(c.heading), q = Math.cos(c.heading), L = c.spec.len / 2 + 0.62, W = c.spec.wid / 2 + 0.62, ends = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, e]) => ({ x: c.x + s * L * f + q * W * e, z: c.z + q * L * f - s * W * e })), ok = ends.map((p) => !g.nav.inside(p.x, p.z, 0.36) && !isWater(p.x, p.z) && !still.some((o) => o !== c && o.touch(p.x, p.z, 0.36))), open = (ax: number, az: number, p: { x: number; z: number }) => through(c, ax, az, p.x, p.z, 0.3) >= 1 && g.nav.clear(ax, az, p.x, p.z, 0.3);
    let best: { x: number; z: number; t: number } | null = null, least = 1e9; const on = (i: number) => { const p = ends[i], w = Math.hypot(p.x - tx, p.z - tz); return through(c, p.x, p.z, tx, tz, 0.3) >= 1 ? w : w + 40; };
    ends.forEach((p, i) => { if (!ok[i] || !open(this.x, this.z, p)) return; const w = Math.hypot(p.x - this.x, p.z - this.z); let rest = on(i); if (rest > 40) rest = Math.min(rest, ...[1, 3].map((k) => (i + k) % 4).filter((k) => ok[k] && open(p.x, p.z, ends[k])).map((k) => Math.hypot(ends[k].x - p.x, ends[k].z - p.z) + on(k))); if (w > 0.3 && w + rest < least) { least = w + rest; best = { x: p.x, z: p.z, t: 1 + w / 1.1 }; } }); return best as { x: number; z: number; t: number } | null;
  }
  /** Stop being a zombie: back to whatever they were doing. With `stroll` they stay one, but walk on because nobody is near. */
  calm(g: Game, stroll = false) { this.t = rand(6, 12); const odd = this.state === 'zombie' || this.state === 'bite' || this.state === 'feast'; if (!stroll && !odd) return; this.seat = null; if (!stroll && this.police) { this.state = g.wanted.stars > 0 ? 'fight' : 'leave'; this.tx = this.x; this.tz = this.z; this.t = 0; } else if (!stroll && (this.kind === 'gang' || this.kind === 'boss')) this.state = 'guard'; else { this.state = 'walk'; this.rejoin(g); } }
  /** Go for someone, and look at them. */
  hunt(g: Game, x: number, z: number, speed: number, dt: number, near = 0.8) { return this.go(g, x, z, speed, dt, near); }
  toward(x: number, z: number, dt: number) { this.face(x, z, dt, 7); }
  private go(g: Game, x: number, z: number, speed: number, dt: number, near = 0.5) {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz); if (d < near) { this.rig.speed = damp(this.rig.speed, 0, 10, dt); return d; } let a = Math.atan2(dx, dz); if (this.bend && ((this.bend.t -= dt) < 0 || Math.hypot(this.bend.x - this.x, this.bend.z - this.z) < 0.35)) { this.bend = null; this.look_ = 0; } if (!this.bend && (this.look_ -= dt) <= 0) { this.look_ = 0.35; this.bend = this.around(g, x, z); } if (this.bend) { a = Math.atan2(this.bend.x - this.x, this.bend.z - this.z); this.detour = 0; }
    if (this.detour > 0) { this.detour -= dt; a += this.strafe * 1.5; } this.heading = dampAngle(this.heading, a, 8, dt); const k = Math.max(0.25, Math.cos(wrapAngle(a - this.heading))), v = speed * k, ox = this.x, oz = this.z; this.x += Math.sin(this.heading) * v * dt; this.z += Math.cos(this.heading) * v * dt; for (const o of g.npcs) if (o !== this && Math.abs(o.x - this.x) < 0.55 && Math.abs(o.z - this.z) < 0.55 && Math.abs(o.y - this.y) < 1 && o.state !== 'dead' && o.state !== 'down') { const ex = this.x - o.x || (this.id - o.id) * 1e-3, ez = this.z - o.z, e = Math.hypot(ex, ez); if (e < 0.55) { this.x += (ex / e) * (0.55 - e) * Math.min(1, 6 * dt); this.z += (ez / e) * (0.55 - e) * Math.min(1, 6 * dt); } } g.nav.pushOut(this, 0.36);
    for (const c of g.vehicles) { const wide = c.spec.len / 2 + 1.5; if (Math.abs(c.x - this.x) > wide || Math.abs(c.z - this.z) > wide || c === this.car && this.state === 'board') continue; const h = c.touch(this.x, this.z, 0.38); if (!h) continue; const s = Math.sin(c.heading), q = Math.cos(c.heading), ex = c.spec.len / 2 + 0.38 - Math.abs(h.f), es = c.spec.wid / 2 + 0.38 - Math.abs(h.l), sg = es < ex ? Math.sign(h.l || 1) * es : 0, sf = es < ex ? 0 : Math.sign(h.f || 1) * ex; this.x += s * sf + q * sg; this.z += q * sf - s * sg; }
    if (isWater(this.x, this.z)) { this.x = ox; this.z = oz; this.detour = 0.8; } this.rig.speed = damp(this.rig.speed, Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3), 9, dt); this.stuck += dt; if (this.stuck > 0.9) { if (Math.hypot(this.x - this.lx, this.z - this.lz) < speed * 0.25) { this.strafe = -this.strafe; this.detour = rand(0.7, 1.5); } this.lx = this.x; this.lz = this.z; this.stuck = 0; } return d;
  }
  private face(x: number, z: number, dt: number, rate = 9) { this.heading = dampAngle(this.heading, Math.atan2(x - this.x, z - this.z), rate, dt); this.rig.speed = damp(this.rig.speed, 0, 9, dt); }
  update(g: Game, dt: number) {
    if (this.ghost) return void (this.age += dt); this.age += dt; /* the others are placed by Streets */ if (this.stiff > 0 && (this.stiff -= dt) > 0 && this.state !== 'dead' && this.state !== 'down') { this.rig.speed = this.rig.aim = 0; this.rig.guard = 0; return void this.rig.update(dt); } this.t -= dt; if ((this.tired -= dt) < 0) { this.tired = rand(5, 14); if (this.kind === 'ped' && !this.crossing && (this.state === 'walk' || this.state === 'wander') && this.x < 1500) { const s = g.seats.near(this.x, this.z, this.y, undefined, 7)?.seat; if (s) { this.seat = s; this.state = 'toseat'; this.t = 9; } } } const r = this.rig, p = g.player, pd = Math.hypot(p.x - this.x, p.z - this.z); r.aim = 0; r.weapon = this.weapon; r.stance = 'move'; const gy = (this.ground = this.x > 1500 ? 0 : groundHeight(this.x, this.z, this.y + 0.5)); if (g.undead?.has(this) && g.undead.think(this, dt)) { this.y = damp(this.y, gy, 14, dt); if (pd < 30) footing(r, this.x, this.y, this.z, this.heading, g.surface); return void r.update(dt); } r.guard = this.state === 'spar' || this.state === 'reel' || (this.state === 'fight' && !WEAPONS[this.weapon].mag && pd < 7) ? 1 : 0;
    switch (this.state) {
      case 'commute': return void r.update(dt); // see Commuters
      case 'toseat': { const s = this.seat; if (!s || this.t < 0 || !g.seats.free(s, this)) { this.seat = null; this.state = 'walk'; this.rejoin(g); break; } if (this.go(g, s.x + Math.sin(s.h) * 0.5, s.z + Math.cos(s.h) * 0.5, this.pace, dt, 0.35) < 0.4) { this.state = 'rest'; this.t = rand(14, 50); } break; }
      case 'rest': { const s = this.seat; if (!s || this.t < 0 || (s.prop && g.props.batches.get(s.prop.kind)?.live[s.prop.i])) { this.seat = null; this.tired = rand(40, 120); this.state = this.homeZ > 346 || g.inPark(this.homeX, this.homeZ) ? 'wander' : 'walk'; this.t = 20; if (this.state === 'walk') this.rejoin(g); break; } this.heading = dampAngle(this.heading, s.h, 7, dt); this.x = damp(this.x, s.x, 6, dt); this.z = damp(this.z, s.z, 6, dt); r.speed = 0; r.stance = s.lie ? 'recline' : 'lounge'; const top = s.base + s.top + CUSHION; this.y = damp(this.y, top, 8, dt); r.seat = top - gy; r.under = [gy - this.y, gy - this.y]; return void r.update(dt); }
      case 'walk': if (Math.hypot(this.x - this.lostX, this.z - this.lostZ) > 2.5) { this.lost = 0; this.lostX = this.x; this.lostZ = this.z; } else { const was = this.lost; this.lost += dt; if (was < 5 && this.lost >= 5) this.back(); if (this.lost > 14 && pd > 30 && !this.persistent) { this.gone = true; break; } } /* no way through: they turn back, and whoever is caught between the houses is not there the next time somebody looks */ if (this.go(g, this.tx, this.tz, this.crossing ? this.pace * 1.35 : this.pace, dt, 0.8) < 0.8) this.nextCorner(g); break;
      case 'wander': if (this.t < 0 || this.go(g, this.tx, this.tz, this.pace * 0.85, dt, 0.8) < 0.8) { if (Math.random() < 0.5) { this.state = pick(['idle', 'phone', 'talk'] as const); this.t = rand(4, 12); } else { this.tx = this.homeX + rand(-16, 16); this.tz = this.homeZ + rand(-9, 9); this.t = 20; } } break;
      case 'idle': case 'phone': case 'talk': r.speed = damp(r.speed, 0, 8, dt); r.stance = this.state === 'idle' ? 'move' : this.state; if (this.kind === 'actor') { if (pd < 7) { this.face(p.x, p.z, dt, 5); } } else if (this.t < 0) { this.state = this.homeZ > 346 || g.inPark(this.homeX, this.homeZ) ? 'wander' : 'walk'; this.t = 20; if (this.state === 'walk' && !(this.path && Math.hypot(this.tx - this.x, this.tz - this.z) > 0.9)) this.nextCorner(g); } break;
      case 'barber': return void r.update(dt); // see Salon
      case 'sit': r.stance = 'lounge'; r.speed = 0; this.y = 0.56; return void r.update(dt); case 'dance': r.stance = 'dance'; r.speed = 0; break;
      case 'follow': { const v = p.vehicle ? 0 : this.followSpeed; if (pd > 2.6) this.go(g, p.x, p.z, v, dt, 2.2); else this.face(p.x, p.z, dt); break; }
      case 'flee': { let ax = this.x - this.fx, az = this.z - this.fz; if (this.kind === 'thief') { ax = this.x - p.x; az = this.z - p.z; } const l = Math.hypot(ax, az) || 1, sp = this.kind === 'thief' ? 5.7 : 5.1; const far = outside(this.x, this.z); if (far && this.kind === 'ped' && (this.dash ||= this.escape(g))) { if (this.go(g, this.tx, this.tz, sp, dt, 0.8) < 0.8) this.nextWay(g); if (this.t < 0) { this.state = 'walk'; this.dash = false; } break; } const X = far ? LAND.x - 8 : CITY_X + 30, N = far ? LAND.north + 8 : -360; this.go(g, clamp(this.x + (ax / l) * 12, -X, X), clamp(this.z + (az / l) * 12, N, 366), sp, dt, 0.4); if (this.kind === 'ped' && this.t < 0) { this.state = 'walk'; this.rejoin(g); } break; }
      case 'hauled': r.weapon = 'fists'; r.stance = 'haul'; r.speed = 0; return void r.update(dt); // whoever is pulling decides where they go
      case 'reel': { const f = Math.exp(-4.5 * dt); this.vx *= f; this.vz *= f; this.x += this.vx * dt; this.z += this.vz * dt; g.nav.pushOut(this, 0.38); r.speed = damp(r.speed, 0, 9, dt); if (this.t < 0) { this.state = this.next; if (this.state === 'flee' || this.state === 'cower') this.t = 7; } break; }
      case 'spar': if (Math.hypot(this.homeX - this.x, this.homeZ - this.z) > 0.7 && (this.t < 0 || r.speed > 0.4)) this.go(g, this.homeX, this.homeZ, 1.7, dt, 0.3); else if (pd < 9) this.face(p.x, p.z, dt, 6); else r.speed = damp(r.speed, 0, 8, dt); this.hp = Math.min(SPAR_HP, this.hp + dt * 30); break;
      case 'cower': r.stance = 'cower'; r.speed = 0; if (this.t < 0) { this.state = 'flee'; this.t = 4; } break;
      case 'handsup': r.stance = 'handsup'; r.speed = 0; if (this.t < 0) { this.state = 'flee'; this.t = 6; this.fx = p.x; this.fz = p.z; } break;
      case 'down': case 'dead': {
        r.stance = this.state === 'dead' ? 'dead' : 'down'; r.speed = 0; this.vy -= 16 * dt; if (this.float > 0) { this.float -= dt; this.vy = Math.max(this.vy, -0.7); } this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; const air = this.y > gy + 0.05; r.flail = air ? 1 : damp(r.flail, 0, 4, dt); if (this.y <= gy) { this.y = gy; if (this.vy < -4) this.vy *= -0.25; else this.vy = 0; const f = Math.exp(-5 * dt); this.vx *= f; this.vz *= f; } else if (this.state === 'down') this.t = Math.max(this.t, 0.6); g.nav.pushOut(this, 0.4);
        if (this.state === 'down' && this.t < 0 && !air) { if (this.kind === 'ped') { this.state = 'flee'; this.fx = p.x; this.fz = p.z; this.t = 7; } else { this.state = this.kind === 'thief' ? 'flee' : this.kind === 'spar' ? 'spar' : this.crook && !this.alerted ? 'guard' : 'fight'; this.t = 1; } } return void r.update(dt);
      }
      case 'guard': {
        r.speed = damp(r.speed, 0, 8, dt); if (this.t < 0) { this.tx = this.homeX + rand(-7, 7); this.tz = this.homeZ + rand(-7, 7); this.t = rand(4, 10); } if (p.alive && pd < 4) this.toward(p.x, p.z, dt); /* they keep an eye on whoever comes close, and nothing more */ else if (this.t > 3) this.go(g, this.tx, this.tz, 1.3, dt, 0.8); break;
      }
      case 'board': if (!this.car || this.car.dead || this.go(g, this.car.x, this.car.z, 5, dt, 2.6) < 2.7) this.gone = true; break;
      case 'leave': this.go(g, this.tx, this.tz, 1.6, dt, 0.8); if (this.t < 0) { const a = rand(0, 6.28); this.tx = this.x + Math.sin(a) * 30; this.tz = this.z + Math.cos(a) * 30; this.t = 14; } if (pd > 70) this.gone = true; break;
      case 'fight': if (this.crook && (!p.alive || pd > 60)) this.forget(); else this.fight(g, dt, pd); break;
    }
    this.y = damp(this.y, gy, 14, dt); if (pd < 30) footing(r, this.x, this.y, this.z, this.heading, g.surface); r.update(dt);
  }
  /** There is no way on here, so back the way they came. */
  private back() { this.bend = null; this.detour = 0; if (this.path) { const { way, end } = this.path; let i = 0, b = 1e9; way.pts.forEach((p, k) => { const d = Math.hypot(p[0] - this.x, p[1] - this.z); if (d < b) { b = d; i = k; } }); this.trail = []; this.along(way, clamp(end ? i - 1 : i, 0, way.pts.length - 2), end ? 0 : 1); this.stride(); } else { this.turn = -this.turn as 1 | -1; this.corner = (this.corner + this.turn + 4) % 4; this.crossing = false; this.aimCorner(); } }
  rejoin(g: Game) {
    const n = outside(this.x, this.z) ? g.nav.paths.closest(this.x, this.z) : null; this.path = null; this.trail = []; if (n) { this.trail.push({ x: n.x, z: n.z }); this.along(n.way, n.i, Math.random() < 0.5 ? 1 : 0); this.stride(); return; }
    let b = 1e9; for (let r = 0; r < NZ; r++) for (let c = 0; c < NX; c++) { const d = Math.max(Math.abs(this.x - blockX(c)), Math.abs(this.z - blockZ(r))); if (d < b) { b = d; this.c = c; this.r = r; } } let k = 0, kd = 1e9; for (let i = 0; i < 4; i++) { const p = this.cornerPos(i), d = Math.hypot(p.x - this.x, p.z - this.z); if (d < kd) { kd = d; k = i; } } this.corner = k; this.aimCorner(); }
  private fight(g: Game, dt: number, pd: number) {
    const p = g.player, w = WEAPONS[this.weapon], gun = w.mag > 0, r = this.rig; this.cd -= dt; if (!p.alive || p.interior) { this.rig.speed = damp(r.speed, 0, 8, dt); return; }
    const los = pd < w.range * 0.8 && g.nav.clear(this.x, this.z, p.x, p.z, 0.1), shoot = gun && (!this.police || g.wanted.stars >= 3 || g.police.provoked > 0);
    if (this.police && !shoot) { if (pd > 1.5) this.go(g, p.x, p.z, 6.0, dt, 1.4); else this.face(p.x, p.z, dt); if (g.wanted.stars === 2 && pd < 14) { r.aim = 1; r.weapon = this.weapon; } return; }
    if (!gun) { if (pd > w.range * 0.85) this.go(g, p.x, p.z, 5.5, dt, 1.2); else { this.face(p.x, p.z, dt); if (this.cd < 0 && !p.vehicle && g.fight.turn()) { this.cd = rand(0.9, 1.6); const heavy = Math.random() < 0.35, m = MOVES[w.id === 'bat' ? (heavy ? 'b4' : 'b1') : heavy ? 'f4' : 'f2'], k = heavy ? 0.7 : 0.55; r.play(m, k); this.shots++; g.after(m.blows[0].t / k, () => { if (this.state === 'fight') g.combat.melee(this, w, this.x, this.y, this.z, this.heading); }); } } return; }
    const ideal = this.weapon === 'shotgun' ? 9 : this.kind === 'swat' ? 15 : 19; if (!los || pd > ideal + 9) this.go(g, p.x, p.z, this.kind === 'swat' ? 5.2 : 4.7, dt, 2);
    else { this.t -= dt; if (this.t < -3) { this.t = rand(1, 3); this.strafe = -this.strafe; } const a = Math.atan2(p.x - this.x, p.z - this.z), sp = this.t > 0 ? 1.9 : 0, back = pd < ideal * 0.45 ? -1.5 : 0, ox = this.x, oz = this.z; this.x += (Math.cos(a) * this.strafe * sp + Math.sin(a) * back) * dt; this.z += (-Math.sin(a) * this.strafe * sp + Math.cos(a) * back) * dt; g.nav.pushOut(this, 0.36); this.heading = dampAngle(this.heading, a, 10, dt); r.speed = damp(r.speed, Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3), 8, dt); }
    if (los) { r.aim = 1; const ty = p.y + (p.vehicle ? 0.9 : p.crouch ? 0.8 : 1.2), oy = this.y + 1.42; r.aimPitch = Math.atan2(ty - oy, pd); if (this.cd < 0 && Math.abs(wrapAngle(Math.atan2(p.x - this.x, p.z - this.z) - this.heading)) < 0.25) { if (this.burst <= 0) this.burst = w.auto ? Math.floor(rand(3, 6)) : Math.floor(rand(1, 3)); this.burst--; this.cd = this.burst > 0 ? w.rate * 1.4 : rand(0.8, 1.9) * (this.kind === 'swat' ? 0.7 : 1); r.recoil = 1; this.shots++;
      const s = Math.sin(this.heading), c = Math.cos(this.heading), ox = this.x + s * 0.75 - c * 0.14, oz = this.z + c * 0.75 + s * 0.14, dx = p.x - ox, dz = p.z - oz, dy = ty - oy, l = Math.hypot(dx, dy, dz) || 1, mv = p.vehicle ? Math.abs(p.vehicle.speed) * 0.0035 : p.speed * 0.008; g.combat.fire(this, w, ox, oy, oz, dx / l, dy / l, dz / l, 0.035 + mv + (this.kind === 'swat' ? 0 : 0.02) + w.spread, 0.32, this.car); } }
  }
}
