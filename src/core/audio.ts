import { ArcadeSound } from './arcade-sound';
import { chirp, HORNS, type Call, type Voice } from './locals';
import { clamp, clamp01 } from './math';
import { settings } from './store';

interface Station { name: string; bpm: number; root: number; scale: number[]; chords: number[][]; kick: string; snare: string; hat: string; bass: string; lead: OscillatorType; swing: number; tag: string }
/** Every track is generated live from these patterns, so all music is original to the game. */
export const STATIONS: Station[] = [
  { name: 'Radio Static 98.6', tag: 'Night-drive synth', bpm: 104, root: 45, scale: [0, 3, 5, 7, 10], chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-5, -2, 2, 7]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.xxx.xxx.xxx.xx', lead: 'sawtooth', swing: 0 },
  { name: 'Block Party FM', tag: 'Dusty beats', bpm: 88, root: 41, scale: [0, 2, 3, 7, 9], chords: [[0, 3, 7, 14], [5, 8, 12, 15], [-2, 2, 5, 10], [3, 7, 10, 14]], kick: 'x..x..x...x.....', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.xx', bass: 'x..x....x.x...x.', lead: 'triangle', swing: 0.22 },
  { name: 'Pelican Lounge', tag: 'Beachside mellow', bpm: 74, root: 48, scale: [0, 2, 4, 7, 9, 11], chords: [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 5]], kick: 'x.......x.......', snare: '........x.......', hat: '..x.x.x...x.x.x.', bass: 'x.....x.x.......', lead: 'sine', swing: 0.12 },
];
/** Ringtones: which note, when, and for how long. Made for the game like all its music. */
export const RINGTONES: { name: string; wave: OscillatorType; notes: [number, number, number][] }[] = [
  { name: 'Morning Muster', wave: 'triangle', notes: [[67, 0, 0.16], [72, 0.14, 0.16], [76, 0.28, 0.16], [79, 0.42, 0.36], [76, 0.78, 0.16], [79, 0.92, 0.5]] }, { name: 'Takipsilim', wave: 'sine', notes: [[74, 0, 0.5], [81, 0.18, 0.5], [78, 0.36, 0.5], [86, 0.54, 0.8], [81, 1, 0.7]] },
  { name: 'Biyahe', wave: 'square', notes: [[64, 0, 0.08], [64, 0.12, 0.08], [71, 0.24, 0.08], [64, 0.48, 0.08], [64, 0.6, 0.08], [74, 0.72, 0.16]] }, { name: 'Pixel Tambayan', wave: 'square', notes: [[60, 0, 0.06], [64, 0.06, 0.06], [67, 0.12, 0.06], [72, 0.18, 0.06], [76, 0.24, 0.06], [79, 0.3, 0.2], [72, 0.56, 0.06], [76, 0.62, 0.06], [79, 0.68, 0.06], [84, 0.74, 0.24]] },
  { name: 'Old Brass Bell', wave: 'sine', notes: [[88, 0, 0.9], [100, 0, 0.5], [88, 0.5, 0.9], [100, 0.5, 0.5]] }, { name: 'Buzz', wave: 'sawtooth', notes: [[33, 0, 0.32], [33, 0.45, 0.32]] },
];
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class GameAudio {
  ctx: AudioContext | null = null; /** The arcade machines. */ readonly arcade = new ArcadeSound(() => (this.ctx ? { c: this.ctx, out: this.sfx, noise: this.noise } : null)); station = -1; lx = 0; lz = 0; lh = 0;
  private master!: GainNode; private sfx!: GainNode; private music!: GainNode; private noise!: AudioBuffer; private loops: Record<string, { g: GainNode; f?: BiquadFilterNode; o?: OscillatorNode[] }> = {}; private tick16 = 0; private nextT = 0; private lead: number[] = []; private last: Record<string, number> = {};
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; } const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC()), comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; this.master = c.createGain(); this.sfx = c.createGain(); this.music = c.createGain(); this.sfx.connect(this.master); this.music.connect(this.master); this.master.connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loopN = (id: string, type: BiquadFilterType, f: number, q = 0.7) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(this.sfx); s.start(); this.loops[id] = { g, f: fl }; };
    loopN('rain', 'highpass', 2200); loopN('city', 'lowpass', 260); loopN('wind', 'bandpass', 700, 0.5); loopN('skid', 'bandpass', 1500, 3.5); loopN('sea', 'lowpass', 520); loopN('rotor', 'lowpass', 180, 2); loopN('fry', 'bandpass', 5200, 0.6); loopN('train', 'lowpass', 210, 1.2);
    const osc = (id: string, types: OscillatorType[], f: number) => { const fl = c.createBiquadFilter(), g = c.createGain(); fl.type = 'lowpass'; fl.frequency.value = f; g.gain.value = 0; fl.connect(g).connect(this.sfx); const o = types.map((t) => { const x = c.createOscillator(); x.type = t; x.connect(fl); x.start(); return x; }); this.loops[id] = { g, f: fl, o }; };
    osc('engine', ['sawtooth', 'square', 'sawtooth'], 700); osc('siren', ['square', 'triangle'], 1900); osc('horn', ['sawtooth', 'sawtooth'], 1500); osc('pass', ['sawtooth', 'square', 'sawtooth'], 420); this.volumes();
  }
  volumes() { if (!this.ctx) return; const s = settings.getState(), t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.master, t, 0.05); this.sfx.gain.setTargetAtTime(s.sfx, t, 0.05); this.music.gain.setTargetAtTime(s.music * 0.5, t, 0.05); }
  private lv(id: string, v: number, k = 0.08) { this.loops[id].g.gain.setTargetAtTime(v, this.ctx!.currentTime, k); }
  /** How fast an engine turns over, in hertz: a diesel rumbles low, a tricycle putters. */
  private revs(v: Voice, rpm: number) { return v === 'diesel' ? 23 + rpm * 62 : v === 'putt' ? 74 + rpm * 150 : v === 'moto' ? 62 + rpm * 210 : 34 + rpm * 118; }
  private held = 0; private rail = 0;
  loopsUpdate(o: { dt: number; engine: number; rpm: number; load: number; voice: Voice; /** The closest jeepney, tricycle or motorbike going by. */ pass: { voice: Voice; x: number; z: number; speed: number } | null; /** The closest train. */ train: { x: number; y: number; z: number; v: number; d: number } | null; skid: number; siren: number; horn: boolean; rain: number; speed: number; sea: number; city: number; rotor: number; muffled: boolean }) {
    if (!this.ctx) return; const t = this.ctx.currentTime, e = this.loops.engine, f = this.revs(o.voice, o.rpm), low = o.voice === 'diesel' ? 0.55 : 1; e.o!.forEach((x, i) => x.frequency.setTargetAtTime(f * [1, 0.5, 1.012][i], t, 0.04)); e.f!.frequency.setTargetAtTime((260 + o.rpm * 1500 + o.load * 900) * low, t, 0.06); this.lv('engine', (o.engine * (0.045 + 0.06 * o.load + 0.03 * o.rpm)) / (0.65 + 0.35 * low));
    const P = o.pass, pv = P ? this.at(P.x, P.z, 7)[0] : 0; if (P) { const r = clamp01(0.12 + P.speed / 17), q = this.revs(P.voice, r); this.loops.pass.o!.forEach((x, i) => x.frequency.setTargetAtTime(q * [1, 0.5, 1.012][i], t, 0.08)); this.loops.pass.f!.frequency.setTargetAtTime((P.voice === 'diesel' ? 210 : 520) + r * 700, t, 0.1); } this.lv('pass', pv * (o.muffled ? 0.02 : 0.055), 0.15);
    const T = o.train, tv = T && T.v > 0.5 ? clamp01(1 - T.d / 95) ** 1.6 * (o.muffled ? 0.3 : 1) : 0; this.lv('train', tv * 0.42, 0.3); if (T && tv > 0.02 && (this.rail -= T.v * o.dt) < 0) { this.rail = 13; const p = this.at(T.x, T.z)[1]; for (const w of [0, 0.13]) { this.burst(0.2 * tv, 0.07, 'bandpass', 420, 190, p, 1.6, w); this.tone(0.05 * tv, 0.09, 'triangle', 310, 240, p, w); } } // wheels over the joints
    this.lv('skid', clamp01(o.skid) * 0.16, 0.04); const w = Math.floor(t * 0.32) % 2, sf = w ? 620 + 260 * Math.sin(t * 22) : 640 + 330 * Math.sin(t * 2.4); this.loops.siren.o!.forEach((x, i) => x.frequency.setTargetAtTime(sf * (i ? 1.5 : 1), t, 0.02)); this.lv('siren', o.siren * 0.05, 0.15); this.held = o.horn ? this.held || t : 0; const note = o.horn ? chirp(o.voice, t - this.held) : 0; if (note) this.loops.horn.o!.forEach((x, i) => (x.frequency.value = i ? note * 1.26 : note)); this.lv('horn', note ? 0.09 : 0, 0.015);
    const m = o.muffled ? 0.25 : 1; this.lv('rain', o.rain * 0.075 * m, 0.4); this.lv('city', o.city * 0.13 * m, 0.5); this.lv('wind', clamp01((o.speed - 9) / 45) * 0.1, 0.2); this.lv('sea', o.sea * 0.12, 0.5); this.lv('rotor', o.rotor * (0.3 + 0.3 * Math.sin(t * 70)), 0.02); this.radio();
  }
  silence() { if (this.ctx) for (const k in this.loops) this.lv(k, 0, 0.05); }
  private at(x?: number, z?: number, ref = 14): [number, number] { if (x === undefined || z === undefined) return [1, 0]; const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz), side = d > 1 ? (dx * Math.cos(this.lh) - dz * Math.sin(this.lh)) / d : 0; return [clamp(ref / (ref + d * 1.1) - 0.045, 0, 1), clamp(-side * 0.75, -1, 1)]; }
  private burst(v: number, dur: number, type: BiquadFilterType, f0: number, f1: number, pan = 0, q = 0.8, delay = 0) { const c = this.ctx; if (!c || v < 0.004) return; const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  private tone(v: number, dur: number, type: OscillatorType, f0: number, f1 = f0, pan = 0, delay = 0, out?: AudioNode, at?: number, att = 0.004) { const c = this.ctx; if (!c || v < 0.002) return; const t = at ?? c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.exponentialRampToValueAtTime(0.0004, t + dur); p.pan.value = pan; o.connect(g).connect(p).connect(out || this.sfx); o.start(t); o.stop(t + dur + 0.03); }
  private gate(id: string, ms: number) { const n = performance.now(); if (n - (this.last[id] || 0) < ms) return false; this.last[id] = n; return true; }
  shot(w: string, x?: number, z?: number) { const [v, p] = this.at(x, z, 40), k = { pistol: [0.5, 0.17, 2600], smg: [0.4, 0.12, 3200], shotgun: [0.8, 0.36, 1500], rifle: [0.62, 0.22, 2300] }[w] || [0.5, 0.16, 2500]; this.burst(k[0] * v, k[1], 'lowpass', k[2] * (0.4 + 0.6 * v), 240, p); this.tone(k[0] * v * 0.7, 0.1, 'sine', 170, 45, p); this.burst(k[0] * v * 0.16, 0.55, 'lowpass', 700, 120, p, 0.7, 0.05); }
  punch(x?: number, z?: number) { const [v, p] = this.at(x, z); this.burst(0.4 * v, 0.09, 'lowpass', 900, 160, p); this.tone(0.35 * v, 0.1, 'sine', 140, 55, p); }
  swing(k = 1) { this.burst(0.11, 0.15 / k, 'bandpass', 600 * k, 2300 * k, 0, 1.5); }
  /** A hand-to-hand blow landing: a dull hit, a ring of steel for weapons, and weight underneath the big ones. */
  strike(heavy: boolean, steel: boolean, x?: number, z?: number) { const [v, p] = this.at(x, z); this.burst(0.42 * v, 0.08, 'lowpass', 1300, 200, p); this.tone(0.3 * v, 0.1, 'sine', 150, 55, p); if (steel) { this.burst(0.2 * v, 0.06, 'highpass', 3200, 5200, p); this.tone(0.07 * v, 0.2, 'triangle', 2500 + Math.random() * 500, 1900, p); } if (heavy) { this.burst(0.5 * v, 0.22, 'lowpass', 520, 60, p); this.tone(0.5 * v, 0.28, 'sine', 92, 32, p); } }
  slam(x?: number, z?: number) { const [v, p] = this.at(x, z); this.burst(0.75 * v, 0.5, 'lowpass', 440, 40, p); this.tone(0.65 * v, 0.5, 'sine', 72, 26, p); }
  /** The giant: its voice, its feet, its fists and its fall. */
  giant(k: 'roar' | 'step' | 'blow' | 'fall', x: number, z: number, /** How much bigger than the Kapre: deeper, longer and heard from further away. */ big = 1) {
    const deep = 1 / Math.sqrt(big), slow = Math.sqrt(big), [v, p] = this.at(x, z, (k === 'step' ? 34 : 70) * big); if (k === 'roar') { for (const [f, d, w] of [[92, 0, 0.42], [61, 0.02, 0.5], [138, 0.05, 0.2]] as const) { this.tone(w * v, 2.1 * slow, 'sawtooth', f * deep * (0.95 + Math.random() * 0.1), f * deep * 0.52, p, d, undefined, undefined, 0.22); } this.burst(0.5 * v, 2 * slow, 'bandpass', 420, 150, p, 1.6); this.burst(0.28 * v, 1.7, 'bandpass', 1150, 420, p, 2.2, 0.08); return; }
    const w = k === 'step' ? 0.55 : k === 'blow' ? 0.95 : 1.15, l = (k === 'fall' ? 1.6 : k === 'blow' ? 0.9 : 0.5) * slow; this.burst(w * v, l, 'lowpass', k === 'step' ? 260 : 620, 36, p); this.tone(w * v, l * 0.9, 'sine', (k === 'step' ? 58 : 74) * deep, 22, p); if (k !== 'step') this.burst(0.3 * v, 0.7, 'highpass', 1600, 700, p, 0.6, 0.06);
  }
  /** Steam that shoots out of something hot. */
  hiss(x: number, z: number, secs: number, big = 0) { if (!big && !this.gate('hiss', 200)) return; const [v, p] = this.at(x, z, big ? 90 : 12); this.burst((big ? 0.6 : 0.2) * v, secs, 'highpass', 5200, 1500, p, 0.7); this.burst((big ? 0.4 : 0.1) * v, secs, 'bandpass', 1400, 420, p, 0.8, 0.03); if (big) this.tone(0.3 * v, secs, 'sine', 52, 34, p); }
  /** Lightning: a crack, a hum that dies away and a few sparks after it. */
  zap(k = 1, x?: number, z?: number) { if (!this.gate('zap', 70)) return; const [v, p] = this.at(x, z, 20), q = k * v; this.burst(0.34 * q, 0.07, 'highpass', 2600, 5200, p, 0.8); this.burst(0.3 * q, 0.3, 'bandpass', 2100, 260, p, 1.2, 0.01); this.tone(0.15 * q, 0.34, 'sawtooth', 190, 52, p); for (let i = 0; i < 4; i++) this.burst(0.12 * q, 0.025, 'highpass', 3600 + Math.random() * 2600, 2600, p, 0.9, 0.05 + Math.random() * 0.26); }
  /** Energy pours into somebody. It climbs the longer that lasts. */
  swell(k: number, x: number, z: number) { if (!this.gate('swell', 230)) return; const [v, p] = this.at(x, z, 30); if (v < 0.01) return; this.tone(0.1 * v, 0.44, 'sine', 104 + k * 150, 122 + k * 190, p); this.tone(0.035 * v, 0.4, 'triangle', 416 + k * 600, 440 + k * 700, p, 0.02); this.burst((0.05 + k * 0.05) * v, 0.42, 'bandpass', 500 + k * 1500, 900 + k * 2100, p, 1.6); }
  /** Somebody shoots past like a comet. */
  streak(x: number, z: number) { const [v, p] = this.at(x, z, 50); if (v < 0.01) return; this.tone(0.5 * v, 0.3, 'sine', 130, 40, p); this.burst(0.42 * v, 0.62, 'bandpass', 2600, 320, p, 0.8); this.burst(0.24 * v, 0.5, 'lowpass', 1200, 120, p, 0.7, 0.05); for (const [f, d] of [[1568, 0.02], [1175, 0.09], [784, 0.17]] as const) this.tone(0.04 * v, 0.34, 'triangle', f, f * 0.94, p, d); }
  /** Somebody is about to turn into a hero: it swells for as long as that takes. */
  gather(kind: string, s: number, x: number, z: number) { const [v, p] = this.at(x, z, 26), low = kind === 'smoke' || kind === 'feathers' ? 0.6 : kind === 'steel' ? 0.8 : 1; if (v < 0.01) return; this.burst(0.2 * v, s, 'bandpass', 260 * low, 2600 * low, p, 1.4); this.tone(0.1 * v, s, kind === 'spark' || kind === 'steel' ? 'sawtooth' : 'sine', 92 * low, 420 * low, p); if (kind === 'star') { this.tone(0.1 * v, s, 'sine', 2300, 520, p); for (let i = 0; i < 7; i++) this.tone(0.035 * v, 0.22, 'triangle', [2637, 2349, 1976, 1760, 1568, 1319, 1175][i], [2637, 2349, 1976, 1760, 1568, 1319, 1175][i], p, i * s * 0.13); } if (kind === 'water') for (let i = 0; i < 6; i++) this.tone(0.06 * v, 0.09, 'sine', 380 + i * 90, 760 + i * 120, p, i * s * 0.15); if (kind === 'feathers') for (let i = 0; i < 7; i++) this.burst((0.1 + i * 0.025) * v, 0.1, 'bandpass', 900, 260, p, 0.8, s * (1 - 0.86 ** (i + 1)) * 1.4); }
  /** And there they are. */
  appear(kind: string, x: number, z: number) {
    const [v, p] = this.at(x, z, 45); if (v < 0.01) return; this.tone(0.55 * v, 0.55, 'sine', 118, 38, p); this.burst(0.34 * v, 0.5, 'lowpass', 1500, 90, p);
    if (kind === 'spark') { this.zap(1.2, x, z); this.burst(0.5 * v, 1.6, 'lowpass', 900, 60, p, 0.7, 0.05); } else if (kind === 'sun') for (const [f, d] of [[392, 0], [523, 0.03], [659, 0.06], [784, 0.09]] as const) this.tone(0.075 * v, 1.3, 'triangle', f, f * 1.004, p, d); else if (kind === 'star') { this.tone(0.6 * v, 0.8, 'sine', 96, 30, p); this.burst(0.3 * v, 0.9, 'highpass', 5200, 2400, p, 0.7, 0.02); for (const [f, d] of [[587, 0], [880, 0.05], [1175, 0.1], [1760, 0.16], [2349, 0.23]] as const) this.tone(0.055 * v, 1.5, 'triangle', f, f * 0.998, p, d); } else if (kind === 'water') { this.burst(0.3 * v, 0.7, 'bandpass', 1900, 420, p, 0.8, 0.02); this.tone(0.08 * v, 0.9, 'sine', 988, 984, p, 0.05); } else if (kind === 'smoke') this.burst(0.34 * v, 1.1, 'lowpass', 620, 120, p, 0.9, 0.03); else if (kind === 'wind') this.burst(0.36 * v, 0.9, 'bandpass', 1500, 260, p, 0.9); else if (kind === 'feathers') { this.burst(0.4 * v, 0.55, 'bandpass', 700, 130, p, 0.7); this.caw(x, z); } else if (kind === 'rope') this.burst(0.4 * v, 0.09, 'highpass', 1800, 3600, p, 0.8); else this.clank(1, x, z);
  }
  /** A crow: two hoarse calls, each falling a little at the end. */
  caw(x: number, z: number) { if (!this.gate('caw', 900)) return; const [v, p] = this.at(x, z, 60); if (v < 0.01) return; for (const [d, l, k] of [[0.08, 0.3, 1], [0.5, 0.42, 0.94]] as const) { for (const [f, w] of [[610, 0.1], [1220, 0.06], [1790, 0.035]] as const) this.tone(w * v, l, 'sawtooth', f * k, f * k * 0.74, p, d); this.burst(0.2 * v, l, 'bandpass', 1650 * k, 1050 * k, p, 3.2, d); this.burst(0.09 * v, l * 0.8, 'bandpass', 2900, 2200, p, 2.4, d + 0.01); } }
  /** One beat of large wings: air that is pushed down, and feathers that rustle. */
  flap(k: number, x: number, z: number) { if (!this.gate('flap', 90)) return; const [v, p] = this.at(x, z, 24), q = Math.min(1.5, k) * v; if (q < 0.01) return; this.burst(0.34 * q, 0.3, 'lowpass', 420, 70, p, 0.9); this.burst(0.13 * q, 0.2, 'bandpass', 1100, 300, p, 0.7, 0.03); this.burst(0.05 * q, 0.12, 'highpass', 3400, 2400, p, 0.7, 0.09); }
  /** The wind of one mighty beat. */
  gust(x: number, z: number) { const [v, p] = this.at(x, z, 50); this.burst(0.8 * v, 0.9, 'lowpass', 900, 60, p, 0.8); this.burst(0.4 * v, 0.75, 'bandpass', 1300, 220, p, 0.9, 0.04); this.tone(0.4 * v, 0.4, 'sine', 90, 32, p); }
  /** A piece of armor locks into place, a little higher each time. */
  clank(k: number, x: number, z: number) { const [v, p] = this.at(x, z, 18); this.burst(0.24 * v, 0.05, 'bandpass', 2400 + k * 900, 900, p, 1.4); this.tone(0.12 * v, 0.28, 'triangle', 420 + k * 260, 410 + k * 255, p); this.tone(0.06 * v, 0.16, 'sine', 1240 + k * 500, 1210 + k * 490, p, 0.01); }
  /** A small spark that jumps off someone who is charged up. */
  crackle(x?: number, z?: number) { if (!this.gate('crackle', 60)) return; const [v, p] = this.at(x, z, 9); this.burst(0.05 * v, 0.02, 'highpass', 3200 + Math.random() * 3000, 2400, p, 0.9); }
  whoosh() { this.burst(0.09, 0.16, 'bandpass', 500, 1500, 0, 1.4); }
  crash(dv: number, x?: number, z?: number) { if (!this.gate('crash', 90)) return; const [v, p] = this.at(x, z, 22), k = clamp01(dv / 14) * v; this.burst(0.65 * k + 0.06 * v, 0.14 + k * 0.3, 'lowpass', 2400, 160, p); this.tone(0.35 * k, 0.2, 'triangle', 120, 40, p); if (dv > 7) for (let i = 0; i < 5; i++) this.tone(0.04 * k, 0.2, 'sine', 2300 + Math.random() * 3000, 1800, p, 0.03 + Math.random() * 0.25); }
  boom(x: number, z: number) { const [v, p] = this.at(x, z, 60); this.burst(1 * v, 1.5, 'lowpass', 1100, 50, p); this.tone(0.9 * v, 0.7, 'sine', 95, 26, p); }
  thunder() { this.burst(0.35, 2.8, 'lowpass', 420, 50, (Math.random() - 0.5) * 0.8, 0.7, 0.5 + Math.random() * 1.6); }
  /** The basketball: what it hit, how hard and where. */
  ball(k: 'floor' | 'rim' | 'board' | 'fence' | 'in' | 'hands' | 'dunk' | '', hard: number, x: number, z: number) {
    const [v, p] = this.at(x, z, 12), h = clamp(hard / 6, 0.08, 1) * v; if (!k || v < 0.01 || !this.gate('ball' + k, 50)) return;
    switch (k) { case 'floor': this.tone(0.42 * h, 0.13, 'sine', 128 + hard * 7, 66, p); this.burst(0.2 * h, 0.05, 'lowpass', 1500, 260, p); break; case 'dunk': this.tone(0.5 * v, 0.2, 'sine', 120, 48, p); this.burst(0.3 * v, 0.12, 'bandpass', 900, 260, p); // and the rim rings
      case 'rim': this.tone(0.17 * h, 0.55, 'triangle', 590, 583, p); this.tone(0.1 * h, 0.36, 'sine', 1420, 1404, p); this.tone(0.05 * h, 0.22, 'sine', 2630, 2610, p); this.burst(0.14 * h, 0.04, 'bandpass', 2600, 1100, p); break; case 'board': this.tone(0.3 * h, 0.12, 'sine', 215, 118, p); this.burst(0.24 * h, 0.08, 'bandpass', 950, 300, p); break;
      case 'fence': this.burst(0.24 * h, 0.3, 'bandpass', 3900, 2300, p, 3); this.burst(0.12 * h, 0.18, 'bandpass', 1500, 900, p, 4, 0.03); break; case 'in': this.burst(0.26 * v, 0.24, 'bandpass', 4600, 1500, p, 1.1); this.burst(0.12 * v, 0.14, 'highpass', 5200, 3000, p, 0.7, 0.05); break; case 'hands': this.burst(0.16 * v, 0.05, 'lowpass', 1300, 320, p); this.tone(0.12 * v, 0.06, 'sine', 170, 110, p); }
  }
  step(hard: boolean, run: boolean) { this.burst(run ? 0.055 : 0.03, 0.055, hard ? 'bandpass' : 'lowpass', hard ? 1500 : 600, hard ? 700 : 250); }
  splash() { this.burst(0.3, 0.6, 'bandpass', 1300, 400); }
  reload() { this.burst(0.12, 0.05, 'highpass', 2600, 2200); this.burst(0.15, 0.06, 'highpass', 2000, 1700, 0, 1, 0.42); }
  /** One close of a pair of scissors. */
  snip() { this.burst(0.05, 0.03, 'highpass', 5200, 3600, 0.1); this.burst(0.07, 0.025, 'bandpass', 3900, 5200, 0.1, 3, 0.05); }
  dry() { this.burst(0.09, 0.03, 'highpass', 3200, 3000); }
  honk(x: number, z: number, voice: Voice = 'car') { if (!this.gate('honk', 700)) return; const [v, p] = this.at(x, z, 18); if (voice === 'diesel' || voice === 'putt') { let s = 0; for (const [n, d] of HORNS[voice]) { if (n) for (const k of [1, 1.26]) this.tone(0.075 * v, d + 0.03, 'sawtooth', hz(n) * k, undefined, p, s); s += d; } return; } const f = 340 + Math.random() * 120; this.tone(0.1 * v, 0.34, 'sawtooth', f, f, p); this.tone(0.1 * v, 0.34, 'sawtooth', f * 1.26, f * 1.26, p); }
  /** A zombie: a long, wet groan from deep in the throat. */
  groan(x: number, z: number, high: boolean) { if (!this.gate('groan', 260)) return; const [v, p] = this.at(x, z, 13), f = (high ? 148 : 84) * (0.85 + Math.random() * 0.3), d = 0.9 + Math.random() * 0.9, up = Math.random() < 0.4 ? 1.35 : 0.72; this.tone(0.15 * v, d, 'sawtooth', f, f * up, p, 0, undefined, undefined, 0.2); this.tone(0.11 * v, d * 0.95, 'sawtooth', f * 1.03, f * up * 0.98, p, 0.03, undefined, undefined, 0.24); this.burst(0.13 * v, d, 'bandpass', high ? 760 : 520, high ? 430 : 300, p, 3.4, 0.04); }
  /** Teeth. */
  crunch(x: number, z: number) { const [v, p] = this.at(x, z, 10); for (let i = 0; i < 3; i++) this.burst(0.26 * v, 0.05, 'bandpass', 1500 - i * 260, 420, p, 1.4, i * 0.055); this.burst(0.2 * v, 0.16, 'lowpass', 700, 130, p, 0.8, 0.05); }
  /** Hands on the bonnet of a car. */
  thud(x: number, z: number) { const [v, p] = this.at(x, z, 12); this.burst(0.34 * v, 0.12, 'lowpass', 640, 90, p); this.tone(0.3 * v, 0.14, 'triangle', 132, 74, p); }
  yelp(x: number, z: number, high: boolean) { if (!this.gate('yelp', 160)) return; const [v, p] = this.at(x, z, 12), f = (high ? 560 : 300) * (0.9 + Math.random() * 0.25); this.tone(0.09 * v, 0.26, 'triangle', f, f * 1.5, p); this.tone(0.05 * v, 0.24, 'sawtooth', f * 1.02, f * 1.4, p); }
  /** The whole tune for a call, or just its opening notes for a message. */
  ring(i: number, long: boolean) { const r = RINGTONES[i] || RINGTONES[0], v = r.wave === 'square' ? 0.05 : r.wave === 'sawtooth' ? 0.11 : 0.15; for (const [n, at, d] of long ? r.notes : r.notes.slice(0, 3)) { this.tone(v, d + 0.12, r.wave, hz(n), undefined, 0, at); if (r.wave === 'triangle' || r.wave === 'sine') this.tone(v * 0.25, d, 'sine', hz(n + 12), undefined, 0, at); } }
  /** Something calling out in the neighbourhood, `x` and `z` metres away from the listener. */
  call(k: Call, dx: number, dz: number) {
    const [v, p] = this.at(this.lx + dx, this.lz + dz, 16), r = 0.94 + Math.random() * 0.12;
    if (k === 'rooster') { for (const [at, d, a, b] of [[0, 0.13, 560, 720], [0.17, 0.11, 700, 790], [0.31, 0.24, 740, 960], [0.57, 0.85, 980, 520]]) { this.tone(0.06 * v, d, 'sawtooth', a * r, b * r, p, at, undefined, undefined, 0.02); this.tone(0.075 * v, d, 'triangle', a * r * 1.005, b * r, p, at, undefined, undefined, 0.02); this.tone(0.022 * v, d, 'sine', a * r * 3, b * r * 3, p, at, undefined, undefined, 0.02); } }
    else if (k === 'bell') { for (let i = 0; i < 6; i++) { const at = i * 0.24 + (i > 2 ? 0.25 : 0) + Math.random() * 0.02; for (const [f, q, d] of [[1975, 1, 0.5], [4210, 0.45, 0.24], [6120, 0.2, 0.12]]) this.tone(0.055 * v * q, d, 'sine', f * r, f * r * 0.998, p, at); } }
    else for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) { const at = i * (0.27 + Math.random() * 0.08); this.tone(0.1 * v, 0.13, 'sawtooth', 390 * r, 210 * r, p, at, undefined, undefined, 0.012); this.burst(0.13 * v, 0.1, 'bandpass', 950, 480, p, 1.4, at); }
  }
  /** An animal says something. A higher pitch is a smaller one. */
  pet(voice: 'bark' | 'meow' | 'squeak' | 'crow' | 'moo', pitch: number, x: number, z: number) {
    if (voice === 'crow') return this.call('rooster', x - this.lx, z - this.lz); const [v, p] = this.at(x, z, 9), r = pitch * (0.95 + Math.random() * 0.1); if (v < 0.01) return;
    if (voice === 'bark') for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) { const at = i * (0.24 + Math.random() * 0.07); this.tone(0.1 * v, 0.12, 'sawtooth', 400 * r, 205 * r, p, at, undefined, undefined, 0.012); this.tone(0.05 * v, 0.1, 'triangle', 640 * r, 330 * r, p, at, undefined, undefined, 0.01); this.burst(0.12 * v, 0.09, 'bandpass', 980 * r, 480 * r, p, 1.3, at); }
    else if (voice === 'meow') { const long = 0.3 + Math.random() * 0.16; for (const [m, k] of [[1, 0.075], [2.01, 0.035], [3, 0.014]]) { this.tone(k * v, 0.17, 'triangle', 560 * r * m, 860 * r * m, p, 0, undefined, undefined, 0.04); this.tone(k * v, long, 'triangle', 860 * r * m, 500 * r * m, p, 0.14, undefined, undefined, 0.03); } }
    else if (voice === 'squeak') { for (let i = 0; i < 2; i++) this.tone(0.035 * v, 0.06, 'sine', 1700 * r, 2250 * r, p, i * 0.11, undefined, undefined, 0.01); for (let i = 0; i < 5; i++) this.burst(0.03 * v, 0.04, 'highpass', 2600, 3300, p, 0.8, 0.25 + i * 0.11); }
    else { this.tone(0.1 * v, 1.05, 'sawtooth', 138 * r, 104 * r, p, 0, undefined, undefined, 0.16); this.tone(0.09 * v, 1.05, 'triangle', 276 * r, 208 * r, p, 0, undefined, undefined, 0.16); this.burst(0.05 * v, 0.9, 'lowpass', 520, 300, p, 0.9, 0.05); }
  }
  /** A whistle with two fingers. */
  whistle() { this.tone(0.07, 0.17, 'sine', 1450, 2350, 0, 0, undefined, undefined, 0.03); this.tone(0.075, 0.26, 'sine', 1900, 2700, 0, 0.21, undefined, undefined, 0.03); this.burst(0.02, 0.4, 'highpass', 3000, 4200, 0, 0.7, 0.02); }
  shutter() { this.burst(0.2, 0.035, 'highpass', 2600, 3400); this.burst(0.16, 0.05, 'bandpass', 1500, 900, 0, 1.2, 0.07); }
  /** Sheets and blankets being moved. */
  rustle(k = 1) { for (let i = 0; i < 3; i++) this.burst(0.07 * k * (1 - i * 0.2), 0.16 + i * 0.07, 'bandpass', 900 + Math.random() * 500, 1900 + Math.random() * 900, (Math.random() - 0.5) * 0.3, 0.7, i * 0.13); }
  /** A fridge door: the seal lets go and the bottles rattle, or it thumps shut. */
  fridge(open: boolean) { if (open) { this.burst(0.1, 0.12, 'lowpass', 420, 180); this.burst(0.035, 0.2, 'bandpass', 900, 500); } else this.burst(0.22, 0.13, 'lowpass', 300, 90); for (let i = 0; i < 4; i++) this.tone(0.008 + Math.random() * 0.008, 0.1, 'sine', 2300 + Math.random() * 1500, 2200 + Math.random() * 1400, 0); }
  /** Something frying, from 0 to 1. */
  fry(v: number) { if (this.ctx) this.lv('fry', v * 0.05, 0.12); }
  spit() { this.burst(0.012 + Math.random() * 0.03, 0.025, 'highpass', 5200, 3200, (Math.random() - 0.5) * 0.3); }
  /** Wood on metal. */
  clack() { this.burst(0.07, 0.035, 'bandpass', 1900, 1300, 0, 2.5); this.tone(0.02, 0.09, 'triangle', 640, 560, 0); }
  toss() { this.burst(0.08, 0.16, 'bandpass', 2600, 4200, 0, 0.8); this.tone(0.02, 0.2, 'triangle', 720, 700, 0); this.burst(0.09, 0.2, 'highpass', 3800, 5200, 0, 0.7, 0.3); }
  munch() { for (let i = 0; i < 4; i++) this.burst(0.05 - i * 0.008, 0.07, 'bandpass', 700 + Math.random() * 500, 420, 0, 1.1, i * 0.17); }
  gulp() { for (let i = 0; i < 3; i++) this.tone(0.045, 0.1, 'sine', 190 + i * 25, 420 + i * 30, 0); this.burst(0.05, 0.12, 'highpass', 5200, 7600); }
  /** Knuckles on wood. */
  knock() { for (const d of [0, 0.2, 0.4]) { this.burst(0.22, 0.05, 'lowpass', 900, 220, 0, 0.9, d); this.tone(0.16, 0.07, 'sine', 210, 130, 0, d); } }
  /** A tap that runs. */
  water(secs: number) { this.burst(0.13, secs, 'highpass', 1500, 1900, 0, 0.6, 0.1); this.burst(0.1, secs, 'bandpass', 620, 540, 0, 0.8, 0.1); }
  /** The bell of a lift, its doors, and the lift on its way. */
  ding() { this.tone(0.07, 0.9, 'sine', 1174, 1172); this.tone(0.035, 0.6, 'sine', 2349, 2344); }
  slide() { this.burst(0.07, 0.55, 'bandpass', 700, 1500, 0, 1.2); }
  lift(secs: number) { this.tone(0.07, secs, 'triangle', 62, 74, 0, 0.25, undefined, undefined, 0.4); this.burst(0.05, secs, 'lowpass', 240, 300, 0, 0.7, 0.25); }
  door() { this.burst(0.2, 0.09, 'lowpass', 700, 160); }
  /** A car door: the click of the catch, or the thump of it falling shut. */
  carDoor(shut: boolean, x: number, z: number) { const d = Math.hypot(x - this.lx, z - this.lz), k = Math.max(0, 1 - d / 38); if (k < 0.03) return; if (shut) { this.burst(0.26 * k, 0.11, 'lowpass', 420, 90); this.burst(0.08 * k, 0.05, 'bandpass', 1500, 500); } else { this.burst(0.09 * k, 0.035, 'bandpass', 2300, 900); this.burst(0.05 * k, 0.16, 'lowpass', 500, 260); } }
  /** The doors of a train: two tones and a hiss of air. */
  doors(k: 'open' | 'shut', x: number, z: number) { const [v, p] = this.at(x, z, 30), f = k === 'open' ? [784, 988] : [880, 659]; for (const [i, q] of f.entries()) for (const r of k === 'open' ? [0] : [0, 0.62]) { this.tone(0.11 * v, 0.42, 'sine', q, q, p, r + i * 0.24); this.tone(0.035 * v, 0.3, 'triangle', q * 2, q * 2, p, r + i * 0.24); } this.burst(0.16 * v, 0.7, 'bandpass', 2600, 1500, p, 0.7, k === 'open' ? 0.05 : 1.25); this.burst(0.2 * v, 0.09, 'lowpass', 340, 120, p, 0.8, k === 'open' ? 0.75 : 2); }
  ui(k: 'move' | 'ok' | 'back' | 'buy' | 'bad' | 'pick' | 'star' | 'pass' | 'fail' | 'check') { const n: Record<string, [number, number, number][]> = { move: [[620, 0, 0.04]], ok: [[520, 0, 0.07], [780, 0.05, 0.1]], back: [[420, 0, 0.08]], buy: [[660, 0, 0.09], [880, 0.07, 0.09], [1320, 0.14, 0.2]], bad: [[200, 0, 0.12], [160, 0.1, 0.18]], pick: [[880, 0, 0.08], [1174, 0.06, 0.16]], star: [[300, 0, 0.12], [450, 0.1, 0.2]], check: [[784, 0, 0.09], [1046, 0.08, 0.18]], pass: [[392, 0, 0.5], [494, 0.14, 0.5], [587, 0.28, 0.5], [784, 0.42, 1.1], [988, 0.42, 1.1]], fail: [[294, 0, 0.5], [277, 0.22, 0.5], [220, 0.46, 1.1]] }; for (const [f, d, l] of n[k]) this.tone(k === 'move' ? 0.03 : 0.085, l, k === 'bad' || k === 'fail' ? 'sawtooth' : 'triangle', f, f, 0, d); }
  /** 16-step sequencer scheduled slightly ahead of time. */
  private radio() {
    const c = this.ctx!, S = STATIONS[this.station]; if (!S) { this.nextT = 0; return; } if (this.nextT < c.currentTime - 0.3) { this.nextT = c.currentTime + 0.05; }
    while (this.nextT < c.currentTime + 0.22) {
      const i = this.tick16 % 16, bar = Math.floor(this.tick16 / 16), ch = S.chords[bar % S.chords.length], sec = Math.floor(bar / 8) % 4, st = 60 / S.bpm / 4, t = this.nextT + (i % 2 ? st * S.swing : 0), M = this.music, on = (p: string) => p[i] === 'x'; if (i === 0 && bar % 8 === 0) this.lead = Array.from({ length: 32 }, () => (Math.random() < 0.36 ? S.scale[Math.floor(Math.random() * S.scale.length)] + 12 * Math.floor(Math.random() * 2) : -99));
      const nz = (v: number, d: number, f: number, type: BiquadFilterType = 'highpass') => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type; fl.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + d); s.connect(fl).connect(g).connect(M); s.start(t, Math.random()); s.stop(t + d + 0.02); };
      if (sec !== 0 || bar % 8 > 3) { if (on(S.kick)) this.tone(0.75, 0.24, 'sine', 125, 42, 0, 0, M, t); if (on(S.snare)) { nz(0.26, 0.16, 1500); this.tone(0.16, 0.1, 'triangle', 210, 150, 0, 0, M, t); } } if (on(S.hat)) nz(0.075, 0.045, 7500);
      if (on(S.bass)) this.tone(0.34, st * 1.7, 'triangle', hz(S.root + ch[0] - 12 + (i === 14 ? 12 : 0)), undefined, 0, 0, M, t); if (i === 0) ch.forEach((n, k) => this.tone(0.065, st * 15.5, S.lead === 'sine' ? 'triangle' : 'sawtooth', hz(S.root + 12 + n) * (1 + (k - 1.5) * 0.0016), undefined, (k - 1.5) * 0.3, 0, M, t, 0.12));
      const n = this.lead[(this.tick16 + (bar % 2) * 16) % 32]; if (sec > 0 && n > -50) this.tone(S.lead === 'sawtooth' ? 0.075 : 0.13, st * 2.4, S.lead, hz(S.root + 24 + n), undefined, Math.sin(this.tick16) * 0.35, 0, M, t); this.nextT += st; this.tick16++;
    }
  }
}
