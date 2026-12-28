/** Where the sounds go: any audio context, a place to plug them in, and two seconds of noise. */
export interface Desk { c: BaseAudioContext; out: AudioNode; noise: AudioBuffer }
type Voice = 'Meron' | 'Wala';
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** The sounds of the arcade machines, made live like every other sound in the game. */
export class ArcadeSound {
  private on = new Map<string, { g: GainNode; stop: AudioScheduledSourceNode[] }>(); private clicks: AudioBuffer | null = null;
  constructor(private desk: () => Desk | null) {}

  // ---------------------------------------------------------------- building blocks
  private tone(v: number, at: number, dur: number, type: OscillatorType, f: number, to = f, attack = 0.004, pan = 0) { const d = this.desk(); if (!d) return; const { c } = d, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + dur); p.pan.value = pan; o.connect(g).connect(p).connect(d.out); o.start(t); o.stop(t + dur + 0.03); }
  private hiss(v: number, at: number, dur: number, type: BiquadFilterType, f: number, to = f, q = 0.8, pan = 0) { const d = this.desk(); if (!d) return; const { c } = d, t = c.currentTime + at, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = d.noise; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(f, t); l.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); p.pan.value = pan; s.connect(l).connect(g).connect(p).connect(d.out); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  /** Start something that goes on until it is stopped. `build` plugs its sources into the given volume knob. */
  private hold(id: string, v: number, fade: number, build: (d: Desk, g: GainNode) => AudioScheduledSourceNode[]) { const d = this.desk(); if (!d) return; this.end(id, 0.05); const g = d.c.createGain(), t = d.c.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + fade); g.connect(d.out); const stop = build(d, g); stop.forEach((s) => s.start(t)); this.on.set(id, { g, stop }); }
  private level(id: string, v: number, time: number) { const d = this.desk(), h = this.on.get(id); if (d && h) h.g.gain.setTargetAtTime(v, d.c.currentTime, time / 3); }
  private end(id: string, fade = 0.12) { const d = this.desk(), h = this.on.get(id); if (!d || !h) return; this.on.delete(id); const t = d.c.currentTime; h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0.0001, t, fade / 3); h.stop.forEach((s) => s.stop(t + fade * 1.5 + 0.02)); }
  /** Whether anything that goes on by itself is still playing. */
  get busy() { return this.on.size > 0; }
  /** Stop everything that goes on by itself. */
  quiet() { for (const id of [...this.on.keys()]) this.end(id); }
  /** Coins falling into the tray. */
  private coins(n: number, at: number, over: number) { for (let i = 0; i < n; i++) { const t = at + (over * i) / n + Math.random() * 0.03, f = 2300 + Math.random() * 1500, p = Math.random() * 0.8 - 0.4; this.tone(0.055, t, 0.16, 'sine', f, f, 0.002, p); this.tone(0.026, t, 0.09, 'square', f * 1.52, f * 1.52, 0.002, p); } }

  // ---------------------------------------------------------------- for every machine
  chip() { this.tone(0.07, 0, 0.05, 'triangle', 1250); this.hiss(0.05, 0, 0.03, 'highpass', 3200); }
  /** A prize, bigger for a higher multiple of the bet. */
  win(times: number) { const big = times >= 5, tune = big ? [60, 64, 67, 72, 76, 79, 84, 79, 84, 88] : times > 2.5 ? [67, 71, 74, 79, 83, 86] : [72, 76, 79, 84], step = big ? 0.095 : 0.075; tune.forEach((n, i) => { const last = i === tune.length - 1, d = last ? 0.7 : 0.16; this.tone(0.105, i * step, d, 'square', hz(n), hz(n), 0.004, -0.15); this.tone(0.13, i * step, d, 'triangle', hz(n - 12), hz(n - 12), 0.004, 0.15); }); if (big) [72, 76, 79].forEach((n) => this.tone(0.075, tune.length * step, 1.1, 'triangle', hz(n), hz(n), 0.02)); this.coins(big ? 26 : times > 2.5 ? 12 : 6, tune.length * step * 0.6, big ? 1.7 : 0.6); }
  /** The bet comes back, no more and no less. */
  even() { this.tone(0.11, 0, 0.12, 'triangle', hz(76)); this.tone(0.11, 0.1, 0.22, 'triangle', hz(76)); this.coins(2, 0.14, 0.14); }
  lose() { this.tone(0.1, 0, 0.2, 'triangle', hz(63), hz(62)); this.tone(0.1, 0.17, 0.2, 'triangle', hz(60), hz(59)); this.tone(0.11, 0.34, 0.5, 'triangle', hz(56), hz(53)); }

  // ---------------------------------------------------------------- the games without a bet
  start() { [60, 67, 72, 79].forEach((n, i) => this.tone(0.09, i * 0.07, i > 2 ? 0.3 : 0.1, 'square', hz(n))); }
  /** What a game says has just happened. */
  play(what: string) {
    if (what === 'wing') { this.hiss(0.16, 0, 0.09, 'bandpass', 620, 1300, 0.9); this.tone(0.05, 0, 0.09, 'triangle', 330, 520); } else if (what === 'hop') this.tone(0.1, 0, 0.17, 'square', 210, 560); else if (what === 'duck') this.hiss(0.12, 0, 0.12, 'lowpass', 900, 300); else if (what === 'turn') this.tone(0.035, 0, 0.03, 'square', 520);
    else if (what === 'point') { this.tone(0.09, 0, 0.07, 'square', hz(79)); this.tone(0.09, 0.07, 0.16, 'square', hz(84)); } else if (what === 'tag') [84, 88, 91].forEach((n, i) => this.tone(0.075, i * 0.045, 0.12, 'square', hz(n))); else if (what === 'eat') { this.hiss(0.14, 0, 0.05, 'bandpass', 900, 500, 1.5); this.tone(0.11, 0.02, 0.1, 'triangle', 300, 620); } else if (what === 'gem') [76, 83, 88].forEach((n, i) => this.tone(0.07, i * 0.09, 0.22, 'triangle', hz(n)));
    else if (what === 'gift') [67, 72, 76, 79].forEach((n, i) => this.tone(0.075, i * 0.05, 0.11, 'square', hz(n))); else if (what === 'level') [72, 76, 79, 84, 88].forEach((n, i) => this.tone(0.085, i * 0.08, i > 3 ? 0.4 : 0.12, 'square', hz(n))); else if (what === 'set') { this.tone(0.14, 0, 0.08, 'sine', 240, 130); this.hiss(0.05, 0.04, 0.25, 'highpass', 4200); } else if (what === 'boom') { this.hiss(0.34, 0, 0.42, 'lowpass', 1500, 90); this.tone(0.3, 0, 0.32, 'sine', 120, 34); } else if (what === 'out') this.tone(0.1, 0, 0.35, 'square', 700, 110); else if (what === 'crash') { this.hiss(0.26, 0, 0.18, 'lowpass', 2200, 220); this.tone(0.14, 0, 0.4, 'sawtooth', 320, 60); }
  }

  // ---------------------------------------------------------------- B-Slot
  /** The reels: a motor with a ratchet clicking past the symbols. */
  reels() {
    this.hold('reels', 1, 0.12, (d, g) => { const { c } = d; if (!this.clicks || this.clicks.sampleRate !== c.sampleRate) { const r = c.sampleRate, b = (this.clicks = c.createBuffer(1, Math.round(r * 0.6), r)), a = b.getChannelData(0); for (let k = 0; k < 13; k++) { const at = Math.floor((k / 13) * a.length), loud = 0.55 + ((k * 7) % 5) * 0.1, f = 1500 + ((k * 5) % 4) * 240; for (let i = 0; i < r * 0.022 && at + i < a.length; i++) a[at + i] += loud * Math.exp(-i / (r * 0.0035)) * (0.55 * Math.sin((2 * Math.PI * f * i) / r) + 0.45 * (Math.random() * 2 - 1)); } }
      const s = c.createBufferSource(), k = c.createGain(), l = c.createBiquadFilter(), m = c.createGain(), o = [58, 87.4].map((f) => { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.connect(l); return x; }), n = c.createBufferSource(), b = c.createBiquadFilter(), w = c.createGain(); s.buffer = this.clicks; s.loop = true; k.gain.value = 0.17; s.connect(k).connect(g); l.type = 'lowpass'; l.frequency.value = 320; m.gain.value = 0.036; l.connect(m).connect(g); n.buffer = d.noise; n.loop = true; b.type = 'bandpass'; b.frequency.value = 1150; b.Q.value = 1.2; w.gain.value = 0.028; n.connect(b).connect(w).connect(g); return [s, n, ...o]; });
  }
  /** Reel `i` drops into place. The others go on until the last one stops. */
  reel(i: number) { this.hiss(0.24, 0, 0.07, 'lowpass', 1500, 260, 0.8, (i - 1) * 0.35); this.tone(0.26, 0, 0.12, 'sine', 170 + i * 22, 68, 0.002, (i - 1) * 0.35); this.tone(0.05, 0.005, 0.09, 'triangle', hz(67 + i * 4), hz(67 + i * 4), 0.002, (i - 1) * 0.35); if (i >= 2) this.end('reels', 0.08); else this.level('reels', 0.72 - i * 0.24, 0.1); }

  // ---------------------------------------------------------------- B-Roulette
  /** The ball running round the rim: a rumble that comes by twice a second. */
  roll() { this.hold('roll', 1.7, 0.25, (d, g) => { const { c } = d, make = (type: BiquadFilterType, f: number, q: number, v: number) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), k = c.createGain(); s.buffer = d.noise; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; k.gain.value = v; s.connect(l).connect(k).connect(g); return { s, k, l }; }, low = make('bandpass', 420, 1.6, 0.11), high = make('bandpass', 2400, 4, 0.035), turn = c.createOscillator(), a = c.createGain(), b = c.createGain(); turn.frequency.value = 2.1; a.gain.value = 0.05; b.gain.value = 0.02; turn.connect(a).connect(low.k.gain); turn.connect(b).connect(high.k.gain); return [low.s, high.s, turn]; }); }
  /** The ball slows down over this many seconds. */
  slow(s: number) { this.level('roll', 0.45, s); }
  /** The ball jumps over the edge of a pocket. */
  bounce() { this.end('roll', 0.3); const f = 1900 + Math.random() * 900; this.tone(0.075, 0, 0.045, 'sine', f, f * 0.8, 0.001, Math.random() * 0.6 - 0.3); this.hiss(0.09, 0, 0.022, 'highpass', 2600); }
  drop() { this.end('roll', 0.1); this.tone(0.13, 0, 0.09, 'sine', 900, 420, 0.001); this.hiss(0.12, 0, 0.05, 'bandpass', 1500, 700); this.tone(0.07, 0.09, 0.06, 'sine', 1250, 900, 0.001); this.tone(0.04, 0.15, 0.05, 'sine', 1300, 1000, 0.001); }

  // ---------------------------------------------------------------- B-Talpak
  /** People round the pit, talking all at once. */
  crowd() { this.hold('crowd', 1, 0.4, (d, g) => { const { c } = d, l: AudioScheduledSourceNode[] = []; for (const [f, q, v, r] of [[430, 1.4, 0.075, 1.7], [820, 2.2, 0.045, 2.6], [1500, 3, 0.02, 3.4]]) { const s = c.createBufferSource(), b = c.createBiquadFilter(), k = c.createGain(), o = c.createOscillator(), m = c.createGain(); s.buffer = d.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; k.gain.value = v; o.frequency.value = r; m.gain.value = v * 0.45; o.connect(m).connect(k.gain); s.connect(b).connect(k).connect(g); l.push(s, o); } return l; }); }
  /** One rooster calling, the way they do: three short notes and a long one that falls. */
  crow(who: Voice, at = 0) {
    const d = this.desk(); if (!d) return; const { c } = d, k = who === 'Meron' ? 1 : 1.17, t = c.currentTime + at, o = c.createOscillator(), o2 = c.createOscillator(), vib = c.createOscillator(), dep = c.createGain(), g = c.createGain(), mix = c.createGain(), pan = c.createStereoPanner(); o.type = 'sawtooth'; o2.type = 'square'; vib.frequency.value = 27; dep.gain.value = 16 * k; pan.pan.value = who === 'Meron' ? -0.35 : 0.35;
    for (const x of [o, o2]) { x.frequency.setValueAtTime(430 * k, t); for (const [s, f] of [[0.07, 560], [0.13, 520], [0.15, 610], [0.25, 690], [0.29, 600], [0.35, 640], [0.41, 760], [0.55, 890], [0.72, 860], [1.02, 520]]) x.frequency.linearRampToValueAtTime(f * k, t + s); dep.connect(x.frequency); }
    g.gain.setValueAtTime(0.0001, t); for (const [s, v] of [[0.02, 0.8], [0.11, 0.7], [0.135, 0.05], [0.16, 0.9], [0.25, 0.8], [0.28, 0.05], [0.3, 0.7], [0.36, 0.6], [0.385, 0.1], [0.42, 1], [0.75, 0.9], [1.05, 0.0001]]) g.gain.linearRampToValueAtTime(v, t + s); mix.gain.value = 0.16; vib.connect(dep);
    for (const [f, q, v] of [[1250, 5, 1], [2700, 7, 0.55], [700, 3, 0.4]]) { const b = c.createBiquadFilter(), e = c.createGain(); b.type = 'bandpass'; b.frequency.value = f * (k * 0.5 + 0.5); b.Q.value = q; e.gain.value = v; o.connect(b); o2.connect(b); b.connect(e).connect(g); } g.connect(mix).connect(pan).connect(d.out); for (const x of [o, o2, vib]) { x.start(t); x.stop(t + 1.1); }
  }
  /** Wings beating as they jump. */
  flap() { for (let i = 0; i < 4; i++) this.hiss(0.15 - i * 0.02, i * 0.075, 0.07, 'bandpass', 520 + i * 60, 1100, 0.9, i % 2 ? 0.3 : -0.3); }
  /** They meet in the air. */
  clash(hard: number) { this.hiss(0.22 + hard * 0.07, 0, 0.09, 'lowpass', 1500, 220); this.tone(0.2 + hard * 0.05, 0, 0.1, 'sine', 160, 60); for (const p of [-0.3, 0.3]) this.tone(0.028, 0.02 + Math.abs(p) * 0.1, 0.13, 'sawtooth', 1500 + p * 900, 950, 0.004, p); this.level('crowd', 1.2 + hard * 0.35, 0.2); }
  /** It is over: the winner calls and the crowd shouts. */
  fall(winner: Voice) { this.tone(0.24, 0.12, 0.16, 'sine', 120, 45); this.hiss(0.14, 0.12, 0.14, 'lowpass', 700, 160); this.hiss(0.13, 0.1, 1.3, 'bandpass', 900, 600, 0.7); this.level('crowd', 1.9, 0.15); this.crow(winner, 0.25); }
  /** The crowd calms down and goes. */
  leave() { this.end('crowd', 1.1); }

  // ---------------------------------------------------------------- B-Coinflip
  /** Off the thumb, spinning. */
  flick() { this.tone(0.12, 0, 0.5, 'sine', 2640); this.tone(0.06, 0, 0.32, 'sine', 5290); this.hiss(0.1, 0, 0.02, 'highpass', 3000); this.hold('whirl', 1, 0.05, (d, g) => { const { c } = d, o = c.createOscillator(), k = c.createGain(), m = c.createOscillator(), e = c.createGain(), s = c.createBufferSource(), b = c.createBiquadFilter(), n = c.createGain(), en = c.createGain(); o.type = 'sine'; o.frequency.value = 2640; k.gain.value = 0.022; m.frequency.value = 15; e.gain.value = 0.022; m.connect(e).connect(k.gain); o.connect(k).connect(g); s.buffer = d.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = 1700; b.Q.value = 1.4; n.gain.value = 0.026; en.gain.value = 0.026; m.connect(en).connect(n.gain); s.connect(b).connect(n).connect(g); return [o, m, s]; }); }
  /** Down on the table: it rings, rattles faster and faster, and lies still. */
  land() { this.end('whirl', 0.06); let t = 0, gap = 0.13; for (let i = 0; i < 10; i++) { const v = 0.12 * 0.8 ** i, f = 2350 + (i % 2) * 260; this.tone(v, t, 0.22, 'sine', f, f, 0.001); this.tone(v * 0.5, t, 0.1, 'sine', f * 2.02, f * 2.02, 0.001); this.hiss(v * 0.9, t, 0.02, 'highpass', 2600); t += gap; gap *= 0.76; } }

  // ---------------------------------------------------------------- B-Mine
  /** A plate is lifted. */
  tile() { this.hiss(0.16, 0, 0.05, 'bandpass', 1300, 500); this.tone(0.13, 0, 0.07, 'sine', 260, 130, 0.002); }
  /** Safe. Every further one sounds higher. */
  gem(n: number) { const base = 72 + [0, 2, 4, 7, 9, 12, 14][Math.min(6, Math.max(0, n - 1))]; [0, 7, 12].forEach((s, i) => { this.tone(0.075, i * 0.055, 0.42, 'sine', hz(base + s)); this.tone(0.028, i * 0.055, 0.2, 'triangle', hz(base + s + 12)); }); }
  blast() { this.hiss(0.62, 0, 1.15, 'lowpass', 2200, 60, 0.7); this.tone(0.55, 0, 0.65, 'sine', 105, 28, 0.003); this.hiss(0.16, 0.03, 0.25, 'highpass', 1800, 900); for (let i = 0; i < 6; i++) this.hiss(0.07, 0.25 + i * 0.09 + Math.random() * 0.05, 0.05, 'bandpass', 1200 + Math.random() * 1400, 700, 1, Math.random() - 0.5); }
  /** The last seconds of a round. */
  second() { this.tone(0.06, 0, 0.05, 'square', 980); }
}
