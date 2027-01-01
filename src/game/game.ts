import * as THREE from 'three';
import { GameAudio, STATIONS } from '../core/audio';
import { Input } from '../core/input';
import { clamp, clamp01, damp, lerp, money, phHour } from '../core/math';
import { profile, saveGame, settings, type HomeState } from '../core/store';
import { CharacterRenderer, Rig, mint, roleLook, someone, wearCap, type CharView, type Look, type Role } from '../render/characters';
import { Fx } from '../render/fx';
import { Glow } from '../render/glow';
import { Post } from '../render/post';
import { U } from '../render/shared';
import { Shade } from '../render/shade';
import { VehicleRenderer, astride, specOf, LooseCar } from '../render/vehicles';
import { Passengers } from './passengers';
import { Calls, voiceOf } from '../core/locals';
import { buildCity } from '../world/cityMesh';
import { inPark as greenAt, outside } from '../world/land';
import { PlazaMesh } from '../world/plazaMesh';
import { NX, WATER_Y, generateCity, groundHeight, surfaceOf, type CityData, type Poi } from '../world/citymap';
import { buildRooms, type Room, type RoomKind } from '../world/interiors';
import { FABRICS, WALLS } from '../world/places';
import { Nav } from '../world/nav';
import { Sight } from '../render/sight';
import { Blocks, solids } from '../world/blocks';
import { Suburb } from '../world/suburb';
import { Props } from '../world/props';
import { Sky } from '../world/sky';
import { cityTime, weatherNow } from '../core/forecast';
import { Streets } from '../net/streets';
import { Hud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { MapArt } from '../ui/minimap';
import { Touch } from '../ui/touch';
import { Flash } from './flash';
import { Heroes } from './hero';
import { Feats } from './feats';
import { Changes } from './change';
import { Energy } from '../render/energy';
import { Bolts } from '../render/bolts';
import { Storm } from '../render/storm';
import { Admin } from './admin';
import { Bulkan } from './bulkan';
import { Giant, load, type Beast, type Load } from './giant';
import { Undead } from './undead';
import { Gore } from './gore';
import { BULKAN, GiantBody } from '../render/giantBody';
import { CameraRig } from './camera';
import { Combat } from './combat';
import { TrafficBrain, type DriveWorld, type Obstacle } from './drivers';
import { accrue, bankClock, fee, rested, walk } from './economy';
import { Events } from './events';
import { Interact } from './interact';
import { Gigs } from './gigs';
import { Jobs } from './jobs';
import { Life } from './life';
import { Missions } from './missions';
import { Npc } from './npc';
import { Phone } from './phone';
import { Modules } from '../world/moduleMesh';
import { Manila } from '../world/manila';
import { perchIn, seatedIn } from './seating';
import { Lifts } from './lifts';
import { Rail } from './rail';
import { Commuters } from './commuters';
import { Seats } from './seats';
import { Footholds } from './footholds';
import { G_CAR, G_LEDGE, G_STATIC, Physics, STEP } from './physics';
import { Pickups } from './pickups';
import { Net } from '../net/net';
import { Player } from './player';
import { Police } from './police';
import { Tasks } from './tasks';
import { Tv, face } from './tv';
import { Kitchen } from './kitchen';
import { Traffic } from './traffic';
import { Slashes } from '../render/slash';
import { Bets } from './bets';
import { Company } from './company';
import { Hotel } from './hotel';
import { Flats } from './flats';
import { Pets } from './pets';
import { Salon } from './salon';
import { Slumber } from './slumber';
import { Decor } from './decor';
import { Fitting } from './fitting';
import { Mirror } from './mirror';
import { Hosts } from './hosts';
import { Treats } from './treats';
import { Fight } from './fight';
import { Hoops } from './hoops';
import { PRESETS, sharpness, type Preset } from './presets';
import { LEVELS, Pace, guess } from '../core/power';
import type { Tiled } from '../render/tiled';
import { Yard } from './yard';
import { Vehicle } from './vehicle';
import { Wanted } from './wanted';

export interface Objective { text: string; at: { x: number; z: number } | null; r: number; ring: boolean; timer: number }

/** Glowing floor rings and light columns for objectives and mission starts. */
class Markers {
  readonly mesh: THREE.InstancedMesh; private n = 0; private M = new THREE.Matrix4(); private C = new THREE.Color();
  constructor() { const g = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0); this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: U.time }, vertexShader: 'varying vec2 u; varying vec3 c; void main(){ u=uv; vec4 o=instanceMatrix*vec4(0.,0.,0.,1.); float r=length(instanceMatrix[0].xyz); c=instanceColor*mix(.12,1.,smoothstep(r*.8,r+1.6,distance(o.xz,cameraPosition.xz))); gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.0); }', fragmentShader: 'uniform float t; varying vec2 u; varying vec3 c; void main(){ float a=pow(max(1.0-u.y,0.0),2.4)*.8+smoothstep(.06,.0,u.y)*1.2; a*=.8+.2*sin(t*4.0+u.x*25.0); gl_FragColor=vec4(c*a,1.0); }' }), 40); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(120), 3); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; }
  begin() { this.n = 0; } add(x: number, z: number, r: number, color: string, h = 3) { if (this.n >= 40) return; const y = groundHeight(x, z); this.M.makeScale(r, h, r).setPosition(x, y + 0.02, z); this.mesh.setMatrixAt(this.n, this.M); this.mesh.setColorAt(this.n++, this.C.set(color)); } end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
}

const UP = new THREE.Vector3(0, 1, 0);
export class Game {
 main
  vehicles: Vehicle[] = []; npcs: Npc[] = []; drive: DriveWorld; mode: 'title' | 'creator' | 'play' | 'menu' | 'over' = 'title'; time = 0; hour = 9; objective: Objective | null = null; waypoint: { x: number; z: number } | null = null; route: { x: number; z: number }[] = []; lastOwned: Vehicle | null = null; ownedSlot = -1; lights: 'auto' | 'on' | 'off' = 'auto'; returnTo = { x: 0, z: 0, h: 0 }; god = false; arresting = false; creatorYaw = 0; renderInfo = '';
  private acc = 0; private timers: { t: number; f: () => void }[] = []; private routeT = 0; private spot: THREE.SpotLight; private pop: THREE.PointLight; private pr = 1; private frameAvg = 16; private scaleT = 0; private scaleFrom = 0; private scaleHold = 0; private saveT = 0; preset: Preset = PRESETS.medium; private pace = new Pace(); private tiles: Tiled[] = []; private blackout = 0; private blackTo = 0; private crimes: Record<string, number> = {}; private infoT = 0; private restedAt = -999;
  constructor(readonly canvas: HTMLCanvasElement, progress: (n: number, t: string) => void) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance', stencil: false })); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; this.suit(); progress(0.15, 'Laying out the streets');
    this.city = generateCity(); this.surface = surfaceOf(this.city.ground); this.nav = new Nav(this.city); const m = buildCity(this.city, Math.min(8, r.capabilities.getMaxAnisotropy())); this.cityGroup = m.group; this.tiles = m.tiles; this.sight = new Sight(solids(this.city)); this.blocks = new Blocks(m.group.children.filter((o) => o.name === 'buildings') as THREE.Mesh[]); this.parts = new Modules(this.city); m.group.add(this.parts.group); this.suburb = new Suburb(this.city.houses, Math.min(4, r.capabilities.getMaxAnisotropy())); m.group.add(this.suburb.group); this.manila = new Manila(this.city, m.noise, m.mould); m.group.add(this.manila.group, this.plaza.group); this.scene.add(m.group); this.props = new Props(this.city); this.props.faraway.shoot(r); this.scene.add(this.props.group); this.phys = new Physics(this.city, m.trimeshes, this.props.signals); this.holds = new Footholds(this.phys, { lumps: m.mould.list, houses: this.city.houses, placed: this.parts.list, props: this.city.props, broken: (k, i) => !!this.props?.batches.get(k)?.live[i] }); this.seats = new Seats(this.city.props, this.phys, { people: (but) => this.sitting(but), broken: (k, i) => !!this.props.batches.get(k)?.live[i], ground: this.surface, blocked: (x, z) => x < 1500 && this.nav.inside(x, z, 0.3) }); const rm = buildRooms(this.phys); this.rooms = rm.rooms; this.roomGroup = rm.group; this.scene.add(rm.group);
    this.sky = new Sky(r, this.scene, m.noise); this.scene.add(this.sky.group); this.glow = new Glow(this.city.lights.map((l) => ({ ...l }))); this.chars = new CharacterRenderer(90); this.chars.wings.onBeat = (x, y, z, k) => { this.audio.flap(k, x, z); const h = y - 1.3 - groundHeight(x, z); if (h < 2.5 && k > 0.8) { this.fx.dust(x, groundHeight(x, z) + 0.1, z, 6, [0.6, 0.56, 0.5], 3.4, 0.6); } }; this.cars = new VehicleRenderer(26); this.scene.add(this.shade.mesh, this.glow.group, this.fx.group, this.markers.mesh, this.chars.group, this.cars.group, this.kapre.group, this.stone.group, this.pets.body.group); this.spot = new THREE.SpotLight('#fff1d6', 0, 70, 0.52, 0.55, 1.2); this.pop = new THREE.PointLight('#ffc27a', 0, 30, 1.5); this.scene.add(this.spot, this.spot.target, this.pop);
    this.cam = new CameraRig(this, new THREE.PerspectiveCamera(62, 1, 0.12, 1600)); this.post = new Post(r, 2); this.input = new Input(canvas); this.drive = { nav: this.nav, time: 0, obstacles: [], honk: (v) => this.audio.honk(v.x, v.z, voiceOf(v.spec)) }; this.player = new Player(this); this.combat = new Combat(this); this.traffic = new Traffic(this); this.police = new Police(this); this.missions = new Missions(this); this.events = new Events(this); this.interact = new Interact(this); this.pickups = new Pickups(this); this.scene.add(this.slashes.group); this.scene.add(this.bolts.group, this.energy.group); this.storm = new Storm(this.bolts, this.fx, this.audio); this.scene.add(this.pickups.group); this.hoops = new Hoops(this); this.net = new Net(this); this.life = new Life(this); this.jobs = new Jobs(this); this.gigs = new Gigs(this); this.tasks = new Tasks(this); this.hud = new Hud(this, new MapArt(this.city)); this.menus = new Menus(this); this.touch = new Touch(this, this.input); this.phone = new Phone(this); this.tv = new Tv(this); this.kitchen = new Kitchen(this); bankClock.hour = () => this.hour;
    this.wanted.onChange = (s, p) => { if (s > p) { this.audio.ui('star'); if (!p) this.hud.toast('The police are looking for you', 'warn'); } }; this.sky.onThunder = () => this.audio.thunder(); this.props.onBreak = (k, x, y, z) => { this.audio.crash(5, x, z); if (k === 'hydrant') { let t = 0; const spray = () => { if ((t += 0.06) < 7) { for (let i = 0; i < 2; i++) this.fx.splash(x, y + 0.3, z, 2); this.after(0.06, spray); } }; spray(); } }; this.input.onUnlock = () => { if (this.phone.lens) return this.phone.look(null); if (this.phone.open) return; if (this.mode === 'play' && !this.input.touch.on && this.input.device === 'mouse' && !this.hud.social.typing) this.pause(); }; addEventListener('resize', () => this.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.mode === 'play') this.pause(); this.audio.silence(); } }); settings.subscribe(() => this.audio.volumes()); this.applyQuality(); this.toTitle(true);
  }
  /** Everyone else who is on a seat, or on the way to one. */
  private *sitting(but?: unknown) { const q = this.player?.pin; if (q && (q.stance === 'lounge' || q.stance === 'recline')) yield q; for (const n of this.npcs) if (n === but) continue; else if (n.state === 'sit') yield n; else if (n.seat && (n.state === 'rest' || n.state === 'toseat')) yield n.seat; for (const r of this.net.remotes.values()) if ((r.rig.stance === 'lounge' || r.rig.stance === 'recline') && r.inst === this.net.here) yield r; }
  /** Height of the ground as drawn. */
  readonly surface: (x: number, z: number, y?: number) => number;
  /** What is under a foot, also on stairs, platforms and vehicles. */
  readonly footing = (x: number, z: number, y: number) => { const t = this.phys.cast(x, y, z, 0, -1, 0, 0.8, G_STATIC | G_CAR | G_LEDGE), h = this.surface(x, z, y); return t > 0.02 ? Math.max(y - t, h) : h; };
  get isNight() { return U.night.value > 0.5; }
  inPark(x: number, z: number) { if (outside(x, z)) return greenAt(x, z); const t = this.city.types[Math.round(z / 90 + 3) * NX + Math.round(x / 90 + 3.5)]; return t === 'P' || t === 'PL'; }

  // ------------------------------------------------------------ modes
  toTitle(first = false) { this.giant.reset(); this.bulkan.reset(); this.undead.set(false, true); this.rail.drop(); this.net.leave(); this.jobs.stop(true); this.tasks.cancel(); this.missions.reset(); this.events.stop(); this.police.reset(true); this.wanted.clear(); this.mode = 'title'; if (this.player.ride) this.player.exit(true); if (this.player.interior) this.leaveRoom(true); if (first) { this.player.place(45, 20); this.hour = 18.2; } else this.hour = 18.2; this.hud.show(false); this.menus.title(); }
  creator() { this.player.revive(); this.player.interior = null; this.player.inst = ''; this.player.place(-160, 338, 0.4); this.player.refreshLook(); this.hour = 9.6; this.sky.setWeather('clear', 300); this.mode = 'creator'; this.creatorYaw = 0; this.hud.show(false); }
  play(fresh: boolean) {
    const p = this.player, s = profile.getState(); this.menus.close(); this.mode = 'play'; this.hud.show(true); this.hud.clearOver(); p.revive(); p.refreshLook(); if (fresh) { profile.setState({ started: true }); this.pickups.resetTags(); this.lastOwned = null; } this.sky.setWeather(weatherNow(), 0); if (!this.net.on) this.hour = profile.getState().hour; p.hp = fresh ? 100 : Math.max(40, s.health); p.armor = fresh ? 0 : s.armor; const at = !fresh && s.pos ? s.pos : [224, -246, Math.PI]; p.place(at[0], at[1], at[2]); this.nav.pushOut(p, 0.5); p.place(p.x, p.z, at[2]); this.cam.yaw = at[2]; this.cam.pitch = -0.12; this.cam.snap(); for (const v of [...this.vehicles]) if (Math.hypot(v.x - p.x, v.z - p.z) < 7) this.removeVehicle(v); this.time = 0; this.fade(1, 0, true); if (fresh) { this.hud.banner('Grand City', 'Day one'); this.hud.say('Odette', 'Over here. By the gate. Mind the mud.'); saveGame(); } if (!this.input.touch.on) this.input.lock();
  }
  pause() { if (this.mode !== 'play') return; this.hold(); this.menus.pause(); }
  hold() { this.mode = 'menu'; this.input.clear(); this.audio.silence(); }
  /** The shared city is gone: save and go back to the title. */
  lostCity(why: string) { if (this.mode === 'title' || this.mode === 'creator') return; this.persist(); saveGame(); this.toTitle(); this.menus.lost(why); }
  /** Online, every player shares the server's clock. Small differences only ever pull it forward, so no day is counted twice. */
  /** The time of day that is seen: the sky, the clocks, the sounds and the traffic. `hour` still counts the game's own days, for pay and hotel stays. */
  get daytime() { return this.mode === 'title' || this.mode === 'creator' ? this.hour : phHour(cityTime()); }
  syncClock(h: number, first = false) { const d = ((h - this.hour + 36) % 24) - 12; if (first || Math.abs(d) > 0.5) this.hour = h; else if (d > 0.02) this.advance(d); }
  resume() { if (this.mode === 'menu') { this.mode = 'play'; this.input.clear(); if (!this.input.touch.on) this.input.lock(); } this.input.enabled = true; }
  persist() { const p = this.player, at = p.interior ? this.returnTo : (this.rail.home ?? { x: p.x, z: p.z, h: p.heading }); profile.setState({ hour: this.hour, health: p.hp, armor: p.armor, pos: [at.x, at.z, at.h] }); }
  after(t: number, f: () => void) { this.timers.push({ t, f }); }
  fade(from: number, to: number, now = false) { if (now) this.blackout = from; this.blackTo = to; }
  setObjective(o: Objective | null) { const had = !!this.objective; this.objective = o; if (had !== !!o) this.routeT = 0; }
  stat(k: keyof ReturnType<typeof profile.getState>['stats'], n = 1) { profile.setState((s) => ({ stats: { ...s.stats, [k]: s.stats[k] + n } })); }

  // ------------------------------------------------------------ world services
  spawnVehicle(id: string, color: string, x: number, z: number, h: number) { const v = new Vehicle(this.phys, specOf(id), color, x, z, h); v.onCrash = (dv) => this.crash(v, dv); this.vehicles.push(v); return v; }
  removeVehicle(v: Vehicle) { if (v === this.player.ride || (v.ghost && !this.streets.claim(v))) return; const i = this.vehicles.indexOf(v); if (i < 0) return; this.vehicles.splice(i, 1); v.dispose(); if (this.lastOwned === v) { this.lastOwned = null; this.ownedSlot = -1; } for (const n of this.npcs) if (n.car === v) n.car = null; }
  deliver(i: number, x: number, z: number, h: number) { const c = profile.getState().garage[i]; if (!c) return; if (this.lastOwned && this.lastOwned !== this.player.vehicle) this.removeVehicle(this.lastOwned); for (const q of [...this.vehicles]) if (Math.hypot(q.x - x, q.z - z) < 5.5) this.removeVehicle(q); const v = this.spawnVehicle(c.model, c.color, x, z, h); v.persistent = v.stolen = true; v.engineLv = c.engine; v.brakesLv = c.brakes; v.armorLv = c.armor; v.hp = v.maxHp; this.lastOwned = v; this.ownedSlot = i; }
  syncOwned(v: Vehicle) { if (v === this.lastOwned && this.ownedSlot >= 0) profile.setState((s) => ({ garage: s.garage.map((c, i) => (i === this.ownedSlot ? { model: v.spec.id, color: v.color, engine: v.engineLv, brakes: v.brakesLv, armor: v.armorLv } : c)) })); }
  onEnter(v: Vehicle) { this.cam.swap(); if (this.player.guest) { if (this.audio.station < 0) this.audio.station = Math.floor(Math.random() * STATIONS.length); return this.hud.toast(`Riding with ${this.net.nameOf(v.remote)}`); } this.hud.toast(v.spec.name); if (!this.told) { this.told = true; if (this.cam.mode !== 3 && !this.input.touch.on) this.hud.toast('Press V to change the view'); } if (this.audio.station < 0) this.audio.station = Math.floor(Math.random() * STATIONS.length); if (v.spec.role === 'taxi' && profile.getState().missions.includes('boots')) this.hud.toast('Press T to start a taxi shift'); }
  private told = false;
  onExit(_v: Vehicle) { this.cam.swap(); }
  onVehicleShot(v: Vehicle) { if (v.brain instanceof TrafficBrain) v.brain.panic = 12; if (v.spec.role === 'police' && v.driver === 'ai' && (!v.remote || v.ghost)) { this.police.provoked = 10; this.crime('officer', 1.2, v.x, v.z); } }
  flash(x: number, y: number, z: number, power = 14) { this.pop.position.set(x, y, z); this.pop.intensity = Math.max(this.pop.intensity, power); }
  /** A bike has gone down: whoever was riding it comes off. */
  unseat(v: Vehicle) { if (v === this.player.vehicle) return this.player.thrown(); if (v.driver !== 'ai') return; const law = v.spec.role === 'police', q = v.point(v.spec.off || 0, 0.3, -0.18), n = new Npc(law ? 'cop' : 'ped', q.x, q.z, this.crew(v), v.y); if (law) n.weapon = 'pistol'; n.heading = v.heading; this.nav.pushOut(n, 0.4); n.toss(v.vx * 0.5 + Math.cos(v.heading) * 1.5, 2.2, v.vz * 0.5 - Math.sin(v.heading) * 1.5); this.npcs.push(n, ...this.riding.bail(v)); this.riders.delete(v); v.driver = 'none'; v.brain = null; v.throttle = v.steer = 0; }
  private crash(v: Vehicle, dv: number) { this.audio.crash(dv, v.x, v.z); if (v === this.player.vehicle) { this.cam.shake(clamp01(dv / 22)); if (dv > 9) this.player.hurt((dv - 8) * 1.5); if (dv > 4) { const s = Math.sin(v.heading), c = Math.cos(v.heading); this.fx.sparks(v.x + s * v.spec.len * 0.45, v.y + 0.5, v.z + c * v.spec.len * 0.45, 9, 5); for (const o of this.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 7) { if (o.brain instanceof TrafficBrain) { o.brain.panic = 6; this.audio.honk(o.x, o.z); } if (o.remote) continue; if (o.spec.role === 'police' && o.driver === 'ai' && dv > 5) this.crime('officer', 1, v.x, v.z); else if (dv > 7 && o.driver === 'ai') this.crime('crash', 0.35, v.x, v.z); } } } }
  /** Record a crime. Officers react at once; bystanders take a moment to phone it in. */
  crime(kind: string, heat: number, x: number, z: number) {
    if (this.mode !== 'play' || !this.player.alive || this.undead.lawless || (['gunfire', 'explosion', 'assault', 'crash'].includes(kind) && (this.giant.near(x, z) || this.bulkan.near(x, z)))) return; const cd: Record<string, number> = { gunfire: 3, crash: 5, assault: 1 }; if ((this.crimes[kind] || -99) > this.time - (cd[kind] || 0.25)) return; const seen = this.wanted.stars > 0 && this.police.seen || this.police.witness(x, z); if (kind === 'officer') { this.police.provoked = 12; this.crimes[kind] = this.time; this.wanted.add(heat, x, z); return; }
    if (seen) { this.crimes[kind] = this.time; this.wanted.add(heat, x, z); return; } const w = this.npcs.find((n) => (n.kind === 'ped' || n.kind === 'actor') && n.state !== 'dead' && n.state !== 'down' && Math.hypot(n.x - x, n.z - z) < 34 && this.nav.clear(n.x, n.z, x, z)); if (!w) return; this.crimes[kind] = this.time; this.after(1.4 + Math.random() * 2, () => { if (w.state !== 'dead' && this.player.alive) this.wanted.add(heat, x, z); });
  }
  alarm(x: number, z: number, r: number, by: 'player' | 'other') { if (by === 'player') this.streets.din(x, z, r); for (const n of this.npcs) { const d = Math.hypot(n.x - x, n.z - z); if (d > r) continue; if (n.kind === 'ped') n.scare(x, z); /* a gang only minds being hit */ } for (const v of this.vehicles) if (v.brain instanceof TrafficBrain && Math.hypot(v.x - x, v.z - z) < r * 0.7) v.brain.panic = 9; }
  onEvaded() { this.stat('evaded'); this.hud.toast('You lost them', 'good'); this.audio.ui('check'); }

  // ------------------------------------------------------------ setbacks
  downed() { const by = this.company.felled || (this.doom && this.time - this.doom.t < 0.4 ? this.doom.by : ''); if (by) { this.stat('downed'); return this.setback('KNOCKED OUT', `By ${by}. San Brano patched you up for free`, false, 'hospital', 'You were knocked out.'); } const lost = fee(Math.min(500, Math.round(profile.getState().cash * 0.12))); this.stat('downed'); this.setback('KNOCKED OUT', lost ? `San Brano billed you ${money(lost)}` : 'San Brano patched you up for free', false, 'hospital', 'You were knocked out.'); }
  detained() { if (this.mode !== 'play') return; const lost = fee(Math.min(800, Math.round(profile.getState().cash * 0.18))); this.stat('busted'); this.arresting = true; this.setback('DETAINED', lost ? `Bail cost you ${money(lost)}` : 'Released with a warning', true, 'police', 'You were detained.'); }
  private setback(t: string, l: string, law: boolean, at: 'hospital' | 'police', why: string) { if (this.menus.open) this.menus.close(); this.jobs.stop(true); this.tasks.cancel(); this.mode = 'over'; this.audio.ui('fail'); this.hud.gameOver(t, l, law); const p = this.player, mission = !!this.missions.active; this.after(2.6, () => this.fade(0, 1)); this.after(3.5, () => { if (p.ride) p.exit(true); p.interior = null; p.inst = ''; this.arresting = false; this.wanted.clear(); this.police.reset(true); this.events.stop(); const q = this.city.pois.find((k) => k.id === at)!; p.revive(); p.place(q.x, q.z + 3, 0); this.cam.yaw = Math.PI * 0.85; this.cam.snap(); this.hour = (this.hour + 3) % 24; this.hud.clearOver(); this.fade(1, 0); this.mode = 'play'; if (mission) this.missions.fail(why); this.persist(); saveGame(); }); }

  // ------------------------------------------------------------ interiors
  enterRoom(k: RoomKind, q: Poi, inst: string = k, then?: () => void, look?: HomeState | { paint: string; cloth: string }) { const own = look && 'wall' in look ? look : undefined, coat = look && 'paint' in look ? look : undefined, p = this.player; this.fade(0, 1); this.audio.door(); this.after(0.32, () => { const R = this.rooms[k]; this.returnTo = { x: q.x + Math.sin(q.rot) * 0.5, z: q.z + Math.cos(q.rot) * 0.5, h: q.rot }; p.interior = k; p.inst = inst; p.crouch = false; R.dress?.(own ? WALLS[own.wall] : coat?.paint, own ? FABRICS[own.accent] : coat?.cloth); this.life.curtain(); R.pieces?.arrange(own?.plan); p.place(R.door.x, R.door.z - 0.7, Math.PI, 0); this.cam.yaw = Math.PI; this.cam.pitch = -0.1; this.cam.snap(); for (const r of this.roomGroup.children) r.visible = r.name === 'room-' + k; const cast = (s: { x: number; z: number; h: number }, state: 'idle' | 'sit' | 'dance', role?: Role) => { const n = new Npc('actor', s.x, s.z, role && roleLook(role), 0); n.name = 'clerk-' + k; n.persistent = true; n.heading = s.h; n.state = state; this.npcs.push(n); }; this.tv.entered(); if (k !== 'hq' && !this.npcs.some((n) => n.name === 'clerk-' + k && !n.gone)) { if (R.clerk) cast(R.clerk, 'idle'); R.folk?.forEach((s) => cast(s, 'sit')); R.dance?.forEach((s) => cast(s, 'dance')); R.staff?.forEach((s) => cast(s, 'idle', s.role)); } this.fade(1, 0); then?.(); }); }
  leaveRoom(now = false) { const p = this.player; if (!p.interior) return; if (this.life.guest) this.net.send({ t: 'left' }); this.tasks.cancel(); const go = () => { p.interior = null; p.inst = ''; this.tv.left(); for (const r of this.roomGroup.children) r.visible = false; for (const n of this.npcs) if (n.name.startsWith('clerk-')) n.gone = true; p.place(this.returnTo.x, this.returnTo.z, this.returnTo.h); this.cam.yaw = this.returnTo.h; this.cam.snap(); this.fade(1, 0); }; if (now) return go(); this.audio.door(); this.fade(0, 1); this.after(0.32, go); }
  /** Sleeping skips ahead when alone. Online the clock belongs to everyone, so it only restores you, and fresh muscles take a while. The game saves by itself every 45 seconds, in bed or not. */
  rest() { const to = this.hour < 7 || this.hour > 19 ? 8 : this.hour + 8, d = (to - this.hour + 24) % 24; if (!this.net.on) { this.advance(d); rested(); } else if (this.time - this.restedAt > 240) { this.restedAt = this.time; rested(); } this.player.heal(100); this.hud.toast('Well rested', 'good'); }
  private advance(h: number) { this.hour += h; accrue(h); if (this.hour >= 24) { this.hour -= 24; profile.setState((s) => ({ day: s.day + 1 })); } }

  // ------------------------------------------------------------ display
  /** The first time on this device, or with another graphics card, choose graphics that suit it. */
  private suit() { const s = settings.getState(); if (!s.auto) return; const gl = this.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''), n = navigator as Navigator & { deviceMemory?: number }, card = gpu || 'unknown'; if (s.card !== card) settings.setState({ card, quality: guess({ gpu, cores: n.hardwareConcurrency || 4, memory: n.deviceMemory || 4, touch: matchMedia('(pointer: coarse)').matches }) }); }
  /** Let the game choose again from here on. */
  autoQuality() { settings.setState({ auto: true, card: '' }); this.pace = new Pace(); this.suit(); this.applyQuality(); }
  /** Keep the game smooth: after a while of running slowly, go a step lower. */
  private ease(ms: number, dt: number) { const s = settings.getState(); if (!s.auto || document.hidden || this.mode !== 'play') return; const way = this.pace.tick(ms, dt); if (this.pace.helped()) this.hud.toast('Graphics lowered to keep the game smooth'); const to = LEVELS[LEVELS.indexOf(s.quality) + way]; if (!way || !to) return; if (way < 0) this.pace.moved(); settings.setState({ quality: to }); this.applyQuality(); }
  applyQuality() { const p = (this.preset = PRESETS[settings.getState().quality]); this.pr = sharpness(p, devicePixelRatio, innerWidth, innerHeight); this.sky.setShadow(p.shadow, p.radius); this.post.bloom = p.bloom; U.gi.value = p.bloom ? 1 : 0; this.post.setSamples(p.msaa); this.traffic.maxCars = p.cars; this.traffic.maxPeds = p.peds; this.props.setRange(p.props, p.shadow ? p.radius : 0); this.parts.setRange(p.props); this.blocks.setRange(p.shadow ? p.radius : -60); this.suburb.setRange(p.props, p.shadow ? p.radius : 0); this.cars.shadowR = p.shadow ? p.radius : 0; this.cam.cam.far = p.far; for (const t of this.tiles) t.setReach(t.mesh.name === 'paint' ? p.paint : Infinity); this.chars.detail.fine = this.cars.fine = p.fine; this.chars.avatars.most = p.figures; this.frameAvg = 16; this.resize(); }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.post.setSize(Math.max(2, Math.floor(w * this.pr)), Math.max(2, Math.floor(h * this.pr))); this.cam.cam.aspect = w / h; this.cam.cam.updateProjectionMatrix(); }
  /** Lowers resolution only while that actually buys frame time. A throttled tab, a 30 Hz screen or a busy CPU gets full resolution back. */
  private autoScale(ms: number, dt: number) { if (document.hidden || ms > 250) return; this.frameAvg = lerp(this.frameAvg, ms, 0.05); this.scaleHold -= dt; if (!settings.getState().autoScale || (this.scaleT -= dt) > 0) return; this.scaleT = 1.5; const p = this.preset, top = sharpness(p, devicePixelRatio, innerWidth, innerHeight); let n = this.pr; if (this.scaleHold > 0) return; if (this.pr >= top - 0.01) this.scaleFrom = this.frameAvg; else if (this.pr < top * 0.8 && this.frameAvg > this.scaleFrom * 0.93) { this.pr = top; this.scaleHold = 45; this.resize(); return; } if (this.frameAvg > 21) n = Math.max(p.min, this.pr * 0.88); else if (this.frameAvg < 17.4 && this.pr < top) n = Math.min(top, this.pr * 1.06); if (Math.abs(n - this.pr) > 0.015) { this.pr = n; this.resize(); } }
  reroute(now = false) { if (now) this.routeT = 0; const o = this.objective ? this.objective.at : this.waypoint, p = this.player; if (this.routeT > 0) return; this.routeT = 0.6; if (!o || p.interior) { this.route = []; return; } if (Math.hypot(o.x - p.x, o.z - p.z) < 14) { this.route = []; if (!this.objective) { this.waypoint = null; this.audio.ui('check'); } return; } this.route = [{ x: p.x, z: p.z }, ...this.nav.route(p.x, p.z, o.x, o.z)]; }

  // ------------------------------------------------------------ simulation
  private obstacles() { const o: Obstacle[] = []; for (const v of this.vehicles) o.push({ x: v.x, z: v.z, vx: v.vx, vz: v.vz, hw: v.spec.wid / 2, hl: v.spec.len / 2, ref: v }); const p = this.player; if (!p.vehicle && !p.interior) o.push({ x: p.x, z: p.z, vx: 0, vz: 0, hw: 0.5, hl: 0.4, ref: p }); for (const r of this.net.remotes.values()) if (!r.car && !r.inst && !this.lifts.has(r.id)) o.push({ x: r.x, z: r.z, vx: 0, vz: 0, hw: 0.5, hl: 0.4, ref: r }); for (const n of this.npcs) if (n.y < 0.1 && n.state !== 'dead' && n.x < 1500) o.push({ x: n.x, z: n.z, vx: n.state === 'flee' ? Math.sin(n.heading) * 3 : 0, vz: n.state === 'flee' ? Math.cos(n.heading) * 3 : 0, hw: 0.4, hl: 0.4, ref: n }); this.drive.obstacles = o; }
  private fixed() {
    const p = this.player; this.time += STEP; this.drive.time = this.net.on ? (cityTime() / 1000) % 26000 : this.time; /* the lights change at the same moment for everyone */ this.holds.update(p.x, p.z); p.step(STEP); this.rail.step(STEP); this.feats.step(STEP); for (const v of this.vehicles) { if (v.driver === 'ai' && v.brain && !v.dead && v.stiff <= 0) v.brain.drive(v, STEP); v.preStep(v.driver === 'player' || Math.hypot(v.x - p.x, v.z - p.z) < 45); } this.phys.world.step(); for (const v of this.vehicles) v.postStep();
    for (const v of this.vehicles) { const sp = Math.hypot(v.vx, v.vz), mine = v.driver === 'player' || this.feats.threw(v); if (sp > 3) { if (sp > 4) this.props.smash(v.x + Math.sin(v.heading) * v.spec.len * 0.3, v.z + Math.cos(v.heading) * v.spec.len * 0.3, v.spec.wid / 2 + 0.55, v.vx, v.vz); for (const n of this.npcs) { if (n.state === 'dead' || n.state === 'down' || n.car === v || (v.remote && !v.ghost) || (n.ghost && !mine) || Math.abs(n.x - v.x) > 4 || Math.abs(n.z - v.z) > 4 || Math.abs(n.y - v.y) > 1.6) continue; if (v.touch(n.x, n.z, 0.12)) { const by = mine ? 'player' : null; n.fling(this, (sp - 2) * 5.2, v.vx * 0.8, 2 + sp * 0.2, v.vz * 0.8, by); this.audio.punch(n.x, n.z); if (by) this.cam.shake(0.15); } } if ((!v.remote || v.ghost) && !this.feats.threw(v) && !p.vehicle && !p.busy && p.alive && !p.interior && !p.pin && sp > 4 && Math.abs(p.y - v.y) < 1.3 && v.touch(p.x, p.z, 0.15)) p.knock(v.vx * 0.7, v.vz * 0.7, (sp - 3) * 2.6); } }
  }
  private wear(dt: number) {
    const p = this.player; for (const v of [...this.vehicles]) { const near = Math.hypot(v.x - p.x, v.z - p.z) < 110; if (v.driver !== 'none' && !v.remote && (v.fallen || (astride(v.spec) && v.hp <= 0 && v.driver === 'ai'))) this.unseat(v); if (v.dead) { v.burnt = damp(v.burnt, 1, 2, dt); v.fire -= dt; if (v.fire > -8 && near && Math.random() < dt * 14) { this.fx.fire(v.x, v.y + 0.9, v.z, 0.9); this.fx.smoke(v.x, v.y + 1.4, v.z, 1.5, 0.07, 2, 0.5); } if (v.fire < -40 && v !== p.vehicle && !v.remote) this.removeVehicle(v); continue; } if (v.remote && v.hp <= 0) { if (Math.random() < dt * 26) this.fx.fire(v.x + Math.sin(v.heading) * v.spec.len * 0.32, v.y + 0.9, v.z + Math.cos(v.heading) * v.spec.len * 0.32, 0.8); continue; } if (v.sunk && v === p.vehicle && v.y < -2.2) { v.hp = Math.max(0, v.hp - dt * 20); if (v.y < -3) { p.exit(true); this.hud.toast('Vehicle flooded', 'warn'); } continue; } if (v.hp <= 0 && !v.sunk) { if (!v.fire) this.npcs.push(...this.riding.bail(v)); v.fire += dt; if (Math.random() < dt * 26) this.fx.fire(v.x + Math.sin(v.heading) * v.spec.len * 0.32, v.y + 0.9, v.z + Math.cos(v.heading) * v.spec.len * 0.32, 0.8); if (v === p.vehicle && v.fire < dt * 1.5) this.hud.toast('Engine on fire. Get out!', 'warn'); if (v.fire > 4.5) { v.dead = true; v.fire = 0; v.body.applyImpulse({ x: 0, y: v.spec.mass * 6, z: 0 }, true); this.combat.explode(v.x, v.y + 0.5, v.z, v === p.vehicle || v.stolen ? 'player' : 'other', v); if (v === p.vehicle) { p.exit(true); p.hurt(80, v.x, v.z); } v.driver = 'none'; v.brain = null; } } else if (v.health < 0.38 && near && Math.random() < dt * (12 - v.health * 20)) this.fx.smoke(v.x + Math.sin(v.heading) * v.spec.len * 0.38, v.y + 0.95, v.z + Math.cos(v.heading) * v.spec.len * 0.38, 0.8, v.health < 0.18 ? 0.12 : 0.55, 1.3);
      const slide = v.grounded > 1 ? clamp01((v.slip - 1.6) / 5) : 0; if (near) for (let i = 0; i < 2; i++) { const q = v.point((i ? -1 : 1) * v.spec.wid * 0.42, 0, -v.spec.base / 2); this.fx.mark(v.id * 2 + i, q.x, groundHeight(q.x, q.z, q.y + 0.5), q.z, v.spec.ww, q.z > 346 ? 0 : slide); if (slide > 0.3 && Math.random() < dt * 34 * slide) { if (q.z > 346) this.fx.dust(q.x, q.y + 0.2, q.z, 1, [0.8, 0.7, 0.5], 1, 1.4); else this.fx.smoke(q.x, q.y + 0.15, q.z, 0.75, 0.8, 0.9, 0.22); } } }
  }
  private draw(alpha: number, dt: number) {
    const p = this.player, C = this.cam.cam, night = U.night.value; const again = this.sight.follow(C); this.manila.update(this.rail.clock, C.position); this.plaza.update(this.rail.clock, C.position, this.preset.fine >= 0.7); this.props.cull(C, this.sight, again); this.blocks.cull(C.position, this.sight, again); for (const t of this.tiles) t.cull(C.position, this.sight, again); this.suburb.cull(C.position, this.sight, again); if (!p.interior) this.parts.cull(C.position, this.sight, again); this.cars.begin(C, this.sight); this.chars.begin(C, this.sight, dt); this.glow.begin(); this.shade.begin(); const f = new THREE.Vector3(Math.sin(this.cam.yaw), 0, Math.cos(this.cam.yaw)), P = C.position, seen = (x: number, z: number, r: number, m: number) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); return d < m && (d < 14 || (dx * f.x + dz * f.z) / d > 0.18 - r / d); }; if (this.mode === 'title') { C.getWorldDirection(f); f.y = 0; f.normalize(); }
    for (const v of this.vehicles) { v.interpolate(alpha); if (v.hinges(dt)) this.audio.carDoor(true, v.x, v.z); if (v.berth && !astride(v.spec)) { const i = v.berth.side > 0 ? 0 : 1; v.doors[i] = Math.max(v.doors[i], 0.002); } if (!seen(v.pos.x, v.pos.z, 6, 320)) continue; const on = v.driver !== 'none' && !v.dead, mine = v.driver === 'player'; if (!v.remote) v.head = v.dead ? 0 : mine ? (this.lights === 'on' || (this.lights === 'auto' && night > 0.35) ? 1 : 0) : on && night > 0.35 ? 1 : 0; this.cars.add(v); if (!v.sunk && Math.abs(v.pos.x - P.x) < 110 && Math.abs(v.pos.z - P.z) < 110) this.shade.add(v.spec, v.pos, v.quat, v.grounded); if (on && !astride(v.spec) && this.cars.close(v)) this.driver(v, dt); const s = v.spec, d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z), hy = s.kind === 'moto' ? 0.78 : s.ht * 0.46; if (v.head) { const L = s.lamps, w = L ? L.head[0] : s.kind === 'moto' ? 0 : s.wid * 0.36, one = L ? !!s.off : !w; for (const k of one ? [1] : [-1, 1]) { const q = L ? v.point(k * w, L.head[1], L.head[2]) : v.point(k * w, hy, s.len / 2 + 0.05), a = f.x * Math.sin(v.heading) + f.z * Math.cos(v.heading); if (a < 0.2) this.glow.add(q.x, q.y, q.z, 0.95 - a * 0.35, 1, 0.93, 0.78); const t = L ? v.point(k * L.tail[0], L.tail[1], L.tail[2]) : v.point(k * w, hy + 0.08, -s.len / 2 - 0.05); if (a > -0.2) this.glow.add(t.x, t.y, t.z, v.brake ? 0.62 : 0.36, 1, 0.06, 0.04, v.brake * 0.6); } } if (v.siren) { const b = (this.time * 2.6) % 1 > 0.5, q = v.point(b ? 0.37 : -0.37, s.ht + 0.12, s.role === 'swat' ? 0.9 : -0.2); this.glow.add(q.x, q.y, q.z, 2.1, b ? 1 : 0.1, 0.1, b ? 0.1 : 1, 1); if (d < 40 && (this.time * 10) % 1 > 0.45 && night > 0.3) this.flash(q.x, q.y + 0.6, q.z, 5); } }
    if ((!p.vehicle || p.visible) && this.phone.lens !== 'back' && !this.tv.watching && !this.kitchen.open) { const v = p.vehicle; if (v) { p.pos.copy(v.point(v.spec.off || 0, 0.83, -0.18)); p.y = v.y; } if (this.mode !== 'title') this.chars.add(this.me()); } this.rail.crowd(P, dt, (c) => this.chars.add(c)); this.gigs.draw(dt, (c) => this.chars.add(c)); this.riding.begin(); for (const v of this.vehicles) if (seen(v.pos.x, v.pos.z, 5, 60)) this.riding.draw(v, P, dt, (c) => this.chars.add(c)); for (const v of this.vehicles) if (astride(v.spec) && v.driver === 'ai') { const r = this.rider(v); r.x = v.pos.x; r.y = v.pos.y; r.z = v.pos.z; r.rig.perch = perchIn(v, r.look.scale, r.rig.perch, !!v.remote); r.rig.stance = v.berth && v.remote ? 'board' : 'ride'; r.rig.update(dt); this.chars.add(seatedIn(v, r.rig, r.look)); } for (const n of this.npcs) if (seen(n.x, n.z, 2, 125)) this.chars.add(n); this.net.draw((x, z, r, m) => seen(x, z, r, m) && !this.tv.blocks(x, z)); this.lifts.draw(seen, (v) => this.cars.close(v), (c) => this.chars.add(c)); this.jobs.draw(); this.life.draw(); this.kitchen.update(dt); this.pets.draw((x, z, r, m) => seen(x, z, r, m) && !this.tv.blocks(x, z), dt); this.beast(); this.lightning(seen, dt); this.energy.begin(); this.feats.draw(dt); if (this.mode !== 'title' && this.mode !== 'creator') this.changes.draw(dt); this.energy.end(dt); this.chars.end(); this.cars.end(); this.shade.end();
  }
  /** Lightning around everyone who runs with Flash. */
  private lightning(seen: (x: number, z: number, r: number, m: number) => boolean, dt: number) {
    const p = this.player, F = this.speedster, eye = this.cam.cam.position, fine = this.preset.fine, under = (x: number, y: number, z: number) => Math.max(this.surface(x, z, y + 0.5), WATER_Y), shine = (x: number, y: number, z: number, n: number) => { const k = (0.1 + 0.03 * n) * (0.55 + Math.random() * 0.45); this.glow.add(x, y + 1, z, 1.5 + n * 0.12, 1.5 * k, 0.55 * k, 0.12 * k, 0.6); }; if (F.on && this.mode !== 'title' && p.alive && !p.vehicle && !p.interior && !this.admin.unseen) { const g = under(p.pos.x, p.pos.y, p.pos.z); this.storm.around('me', { x: p.pos.x, y: p.pos.y, z: p.pos.z, level: F.on, speed: p.blazing ? Math.max(p.speed, 10) : p.speed, ground: g, wet: g <= WATER_Y + 0.05, dash: F.dashes, mine: true, own: this.cam.first }, eye, fine, dt); if (!this.cam.first) shine(p.pos.x, p.pos.y, p.pos.z, F.on); }
    if (this.net.on && !p.interior) for (const r of this.net.remotes.values()) { const n = F.of(r.id); if (!n || r.car || r.inst || this.lifts.has(r.id) || !seen(r.x, r.z, 9, 170)) continue; const g = under(r.x, r.y, r.z); this.storm.around(r.id, { x: r.x, y: r.y, z: r.z, level: n, speed: r.rig.speed, ground: g, wet: g <= WATER_Y + 0.05 }, eye, fine, dt); shine(r.x, r.y, r.z, n); } this.storm.end();
  }
  /** Cars in the giant's hand and in the air. */
  private flying(b: Beast | null, t: number) {
    if (this.player.interior) return; const show = (l: Load, at: THREE.Vector3, q: THREE.Quaternion, size = 1) => { const k = l.id + l.color; let c = this.loose.get(k); if (!c) this.loose.set(k, (c = new LooseCar(specOf(l.id), l.color))); this.cars.add(c.place(at, q, size)); }; for (const r of this.giant.rocks) if (r.load) show(r.load, r.at, r.quat);
    const l = b && t > 0.4 && t < 1.15 ? load(b.n) : null; if (l) { const at = b!.rig.where(9, new THREE.Vector3()); at.y -= 0.4; show(l, at, this.giant.grip(b!, new THREE.Quaternion()), clamp01(0.55 + (t - 0.4) * 3)); }
  }
  private loose = new Map<string, LooseCar>();
  /** The giant, its rocks, and the light in its eyes. */
  private beast() {
    const b = this.giant.body, P = this.cam.cam.position, far = b ? Math.hypot(b.x - P.x, b.y + 6 - P.y, b.z - P.z) : 1e9, seen = !!b && !this.player.interior && far < this.cam.cam.far && (far < 16 || this.sight.sees(b.x, b.y, b.z, 5.5, 14)), R = b?.rig, t = R?.act === 'throw' ? R.at : 9; this.kapre.draw(R || null, seen, far, this.preset.fine >= 0.7, this.giant.rocks.filter((r) => !r.load), t > 0.45 && t < 1.15 && !load(b!.n) ? clamp01((t - 0.45) / 0.15) : 0); this.flying(b, t);
    if (b && seen && b.fallen < 0) for (const q of this.kapre.eyes()) if ((P.x - q.x) * Math.sin(b.h) + (P.z - q.z) * Math.cos(b.h) > 0) this.glow.add(q.x, q.y, q.z, 0.75, 1, 0.6, 0.14, 0.25);
    this.volcano();
  }
  /** Bulkan, the rocks it throws, its eyes and the fire in the mountain on its back. */
  private volcano() {
    const V = this.bulkan, b = V.body, P = this.cam.cam.position, k = b?.rig.size || 1, far = b ? Math.hypot(b.x - P.x, b.y + b.tall * 0.45 - P.y, b.z - P.z) : 1e9, seen = !!b && !this.player.interior && far < this.cam.cam.far && (far < 20 * k || this.sight.sees(b.x, b.y, b.z, 5.5 * k, 14 * k)), R = b?.rig, t = R?.act === 'throw' ? R.at : 9; this.stone.heat.value = V.heat; this.stone.draw(R || null, seen, far, this.preset.fine >= 0.7, this.player.interior ? [] : V.rocks, t > 0.45 && t < 1.15 ? clamp01((t - 0.45) / 0.15) : 0);
    for (const r of V.rocks) this.glow.add(r.at.x, r.at.y, r.at.z, 5, 1.4, 0.45, 0.1, 0.5); if (!b || !seen) return; if (b.fallen < 0 && !b.frozen) for (const q of this.stone.eyes()) if ((P.x - q.x) * Math.sin(b.h) + (P.z - q.z) * Math.cos(b.h) > 0) this.glow.add(q.x, q.y, q.z, 0.8 * k, 1.2, 0.7, 0.18, 0.3); const c = V.crater(b, new THREE.Vector3()), h = Math.min(1.6, V.heat); if (c.y > b.y) this.glow.add(c.x, c.y, c.z, 2.6 * k, 1.1 * h, 0.4 * h, 0.08 * h, 0.35);
  }
  /** What the person at the wheel looks like, so they stay the same person once they are out of it. */
  crew(v: Vehicle) { return this.rider(v).look; }
  /** The joints of whoever is driving, so they can be carried on by someone else. */
  poseIn(v: Vehicle) { return this.rider(v).rig.a; }
  setCrew(v: Vehicle, look: Look) { this.rider(v).look = look; }
  /** Whoever is along for the ride in jeepneys and tricycles. */ readonly riding = new Passengers((v) => this.crew(v).code || '');
  private riders = new WeakMap<Vehicle, Npc>(); private rider(v: Vehicle) { let r = this.riders.get(v); if (!r) { r = new Npc('ped', v.x, v.z); const role = v.spec.role; r.rig.snap = true; if (astride(v.spec)) wearCap(r.look); else if (role === 'police' || role === 'swat' || role === 'medic') r.look = mint(someone(role === 'police' ? 'cop' : role)); this.riders.set(v, r); } r.rig.undead = this.undead.on && v.driver === 'ai' ? 1 : 0; return r; }
  /** Whoever is at the wheel. */
  private driver(v: Vehicle, dt: number) { const p = this.player; if (v.driver === 'player') return this.chars.add(this.me()); const r = this.rider(v); r.x = v.pos.x; r.z = v.pos.z; r.rig.perch = perchIn(v, r.look.scale, r.rig.perch, !!v.remote); r.rig.stance = v.berth && v.remote ? 'board' : 'sit'; r.rig.update(dt); if (v.berth && v.remote && v.berth.act !== 'over' && v.berth.act !== 'back') v.doors[v.berth.side > 0 ? 0 : 1] = Math.max(0.002, r.rig.place.door); this.chars.add(seatedIn(v, r.rig, r.look)); }
  /** The player, wherever they are. */
  me(): CharView { const p = this.player, v = p.vehicle || p.aboard, c: CharView = p.guest ? p.guest.view(p.rig, p.look) : v ? seatedIn(v, p.rig, p.look) : { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading, rig: p.rig, look: p.look }; c.own = this.cam.first; return c; }
  private signals() { const g = this.props.signals, p = this.cam.pos; for (const s of g) { const dx = s.x - p.x, dz = s.z - p.z; if (dx * dx + dz * dz > 210 * 210) continue; const st = this.nav.signal(this.city.nodes[s.node], s.alongZ, this.drive.time), y = st === 'red' ? 5.92 : st === 'yellow' ? 5.58 : 5.24, c = st === 'red' ? [1, 0.08, 0.05] : st === 'yellow' ? [1, 0.62, 0.06] : [0.08, 1, 0.42]; const ix = s.dz, iz = -s.dx; for (const o of [2.2, 5]) this.glow.add(s.x + ix * o - s.dx * 0.24, y, s.z + iz * o - s.dz * 0.24, 0.36, c[0], c[1], c[2], 1); } }
  private lighting(dt: number) { const p = this.player, v = p.vehicle, telly = this.tv.glow > 0.02 && this.tv.set, beam = !!telly && !this.phone.torch; this.spot.angle = beam ? 1.25 : 0.52; this.spot.color.set(beam ? '#a9c4ff' : '#fff1d6'); if (v && v.head && !v.dead) { const a = v.point(0, 0.75, v.spec.len / 2), b = v.point(0, -0.6, v.spec.len / 2 + 16); this.spot.position.copy(a); this.spot.target.position.copy(b); this.spot.target.updateMatrixWorld(); this.spot.intensity = 90; } else if (this.mode === 'creator') this.mirror.lamp(this.spot); else if (this.phone.torch && !v && p.alive && this.mode !== 'title') { const s = Math.sin(p.heading), c = Math.cos(p.heading); this.spot.position.set(p.pos.x + s * 0.4, p.pos.y + 1.3, p.pos.z + c * 0.4); this.spot.target.position.set(p.pos.x + s * 12, p.pos.y + 0.4, p.pos.z + c * 12); this.spot.target.updateMatrixWorld(); this.spot.intensity = 90; } else if (beam && telly) { const f = face(telly); this.spot.position.set(telly.x + f.x * 0.1, telly.y + telly.h / 2, telly.z + f.z * 0.1); this.spot.target.position.set(telly.x + f.x * 3, telly.y, telly.z + f.z * 3); this.spot.target.updateMatrixWorld(); this.spot.intensity = this.tv.glow * telly.w * 2.4; } else this.spot.intensity = 0; if (p.interior) { const R = this.rooms[p.interior as RoomKind]; this.pop.position.set(R.lamp?.x ?? R.x, R.height ? R.height * 0.66 : 2.85, R.lamp?.z ?? R.z + 0.5); this.pop.color.set(R.light); this.pop.intensity = (R.power || 26) * (R.height ? 0.6 : 1); R.tick?.(); const I = this.pop.intensity * 0.026, W = R.wall ? U.roomUp.value.set(R.wall) : U.roomUp.value.set('#b8b0a4'); W.lerp(new THREE.Color('#e9e5dc'), 0.45).multiply(this.pop.color).multiplyScalar(I); U.roomDown.value.set(R.floor || '#7a6a58').multiply(this.pop.color).multiplyScalar(I); } else { this.pop.color.set('#ffc27a'); this.pop.intensity = damp(this.pop.intensity, 0, 16, dt); } this.cityGroup.visible = !p.interior; this.props.group.visible = !p.interior; this.renderer.toneMappingExposure = lerp(1, 1.18, U.night.value); }
  private calls = new Calls();
  private noise(dt: number) { const p = this.player, v = p.vehicle, a = this.audio; a.lx = this.cam.pos.x; a.lz = this.cam.pos.z; a.lh = this.cam.yaw; let siren = 0; for (const q of this.vehicles) if (q.siren) siren = Math.max(siren, clamp01(1 - Math.hypot(q.x - p.x, q.z - p.z) / 130)); let pass: Vehicle | null = null, pd = 45; if (!p.interior) for (const q of this.vehicles) if (q !== v && q.driver === 'ai' && !q.dead && voiceOf(q.spec) !== 'car') { const d = Math.hypot(q.x - a.lx, q.z - a.lz); if (d < pd) { pd = d; pass = q; } } const c = this.calls.update(dt, this.daytime, !!p.interior || this.sky.rain > 0.4); if (c) a.call(c.kind, c.x, c.z); a.loopsUpdate({ dt, pass: pass && { voice: voiceOf(pass.spec), x: pass.x, z: pass.z, speed: Math.abs(pass.speed) }, train: p.interior ? null : this.manila.near, engine: v && !v.dead ? 1 : 0, rpm: v ? (p.guest ? v.dials[1] : v.rpm) : 0, load: v ? Math.abs(v.throttle) : 0, voice: v ? voiceOf(v.spec) : 'car', skid: v && v.grounded ? clamp01((v.slip - 1.4) / 6) : 0, siren, horn: !!p.wheel && p.wheel.spec.role !== 'police' && this.input.down('horn'), rain: this.sky.rain, speed: v ? Math.abs(v.speed) : 0, sea: clamp01((p.z - 250) / 110), city: p.interior ? 0.2 : 0.55 + 0.45 * this.traffic.density(), rotor: this.police.rotorVolume, muffled: !!p.interior || !!this.rail.ride || (!!v && !astride(v.spec) && v.spec.id !== 'jeepney') }); }

  /** Scenery that is hidden while the player is indoors. */
  get outdoors() { return this.cityGroup; }
  /** Hold everything for an instant when a blow lands. Only this player's own view of the world is affected. */
  freeze(s: number) { if (this.mode === 'play') this.stopT = Math.max(this.stopT, s); }
  slow(k: number, s: number) { if (this.mode === 'play') { this.slowK = k; this.slowT = Math.max(this.slowT, s); } }
  private tempo(dt: number) { if (this.stopT > 0) { this.stopT -= dt; return 0.03; } if (this.slowT > 0) { this.slowT -= dt; return this.slowK; } return 1; }
  frame(raw: number) {
    const real = clamp(raw, 0.0005, 0.05), p = this.player; this.autoScale(raw * 1000, raw); this.ease(raw * 1000, raw); this.input.poll(real); this.touch.update(); this.menus.pad(real); this.rail.tick(real); this.net.update(real); this.company.update(real); this.slumber.update(real); this.phone.update(real); const dt = real * this.tempo(real), live = this.mode !== 'menu' || this.net.on || this.kitchen.open || this.salon.seated;
    if (this.mode === 'play') { if (this.input.hit('yes')) this.hud.social.reply(true); else if (this.input.hit('no')) this.hud.social.reply(false); if (this.input.hit('chat')) this.hud.social.open(); else if (this.input.hit('online')) this.menus.panel(this.life.online()); else if (this.hero.may.length && this.input.hit('heroes')) this.menus.heroes(); else if (this.input.hit('whistle')) this.pets.whistle(); else if (this.input.hit('pause')) this.pause(); else if (this.input.hit('map')) { this.menus.map(() => this.menus.close()); } if (p.vehicle && this.input.hit('radio')) { this.audio.station = this.audio.station >= STATIONS.length - 1 ? -1 : this.audio.station + 1; const s = STATIONS[this.audio.station]; this.hud.toast(s ? `${s.name}  ·  ${s.tag}` : 'Radio off'); } }
    if (live) {
 main
      else if (this.mode === 'menu') { this.advance(dt / 60); this.tasks.update(dt); this.salon.update(dt); this.hotel.update(dt); this.markers.begin(); this.markers.end(); } else { this.markers.begin(); this.markers.end(); }
    }
    if (this.mode === 'title' || this.mode === 'creator') this.cam.first = false; if (this.mode !== 'creator') this.mirror.end(); if (this.mode === 'title') { this.cam.title(dt); p.x = this.cam.pos.x * 0.35; p.z = this.cam.pos.z * 0.35; } else if (this.mode === 'creator') this.mirror.aim(real); else if (this.fitting.on) this.fitting.aim(real); else if (this.tv.watching) this.tv.aim(real); else if (this.kitchen.open) this.kitchen.aim(real); else if (this.decor.on) this.decor.aim(real); else if (live) { p.ride?.interpolate(this.acc / STEP); this.cam.update(real); }
    if (live) { this.giant.update(dt); this.bulkan.update(dt); this.undead.update(dt); this.gore.update(dt); this.pets.update(dt); this.fx.spots.sun = 1 - 0.82 * U.night.value; this.draw(this.acc / STEP, dt); this.pickups.update(dt); this.police.update(dt); this.signals(); this.glow.end(); const fy = this.mode === 'title' ? new THREE.Vector3(30, 0, 0) : new THREE.Vector3(p.pos.x + Math.sin(this.cam.yaw) * this.preset.radius * 0.45, p.pos.y, p.pos.z + Math.cos(this.cam.yaw) * this.preset.radius * 0.45); this.sky.update(dt, this.daytime, fy, this.cam.cam.position); this.lighting(dt); if (this.mode === 'play' || this.mode === 'over') { this.noise(dt); this.hud.update(dt); } else { this.audio.silence(); if (this.mode === 'menu') this.hud.update(dt); } }
    this.blackout = damp(this.blackout, this.blackTo, 9, dt); if (Math.abs(this.blackout - this.blackTo) < 0.01) this.blackout = this.blackTo; if ((this.mode === 'creator' || (this.fitting.on && this.menus.open === 'heroes')) && this.mirror.picture(() => { this.draw(this.acc / STEP, 0); this.post.fade = 0; this.post.render(this.scene, this.cam.cam, this.time); })) this.draw(this.acc / STEP, 0); this.post.fade = this.blackout; this.tv.update(real); this.renderer.info.reset(); this.post.render(this.scene, this.cam.cam, this.time); this.phone.afterRender(); if ((this.infoT += dt) > 0.5) { this.infoT = 0; const i = this.renderer.info.render; this.renderInfo = `${i.calls} draws  ${(i.triangles / 1000) | 0}k tris  x${this.pr.toFixed(2)}`; }
  }
  /** Test hook: advance the simulation without waiting for real time. */
  skip(seconds: number, each?: () => void) { for (let t = 0; t < seconds; t += 1 / 30) { each?.(); this.frame(1 / 30); } }
}
