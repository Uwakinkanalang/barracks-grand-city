// The basketball court: how the ball flies, and who may do what with it. The server and every player's game run this same code, so a ball that is thrown takes the same path on every screen.

/** Where the court lies in the city, and its size in metres from the middle outwards. x runs from hoop to hoop. */
export const COURT = { x: 63.6, z: 163, half: 13, side: 7.25 }, FENCE = { x: 14, z: 8.2, h: 3.4 }, GATE = 1.7;
export const BALL = 0.12, RIM = { h: 3.05, r: 0.2286, off: 1.575, tube: 0.01 }, BOARD = { off: 1.2, w: 0.915, low: 2.9, high: 3.97, t: 0.025 }, ARC = 6.75, CORNER = 6.4, WIN = 21;
export const HOOPS = [1, -1].map((s) => ({ x: s * (COURT.half - RIM.off), z: 0, s }));
/** Where the balls wait: on the free-throw lines. */
export const SPOTS = HOOPS.map((h) => [h.x - h.s * 4.225, 0]);
const G = 9.81, DT = 1 / 120, POLE = COURT.half + 0.55, FAST = 15.5;

/** A ball in the air. Positions are measured from the middle of the court and up from its surface. */
export const free = (p, v) => ({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, rest: false, hard: 0 });
/** Push the ball out of something it touches, and bounce it off. */
const off = (b, nx, ny, nz, depth, keep) => { b.x += nx * depth; b.y += ny * depth; b.z += nz * depth; const n = b.vx * nx + b.vy * ny + b.vz * nz; if (n >= 0) return false; b.hard = -n; const k = (1 + keep) * n; b.vx -= k * nx; b.vy -= k * ny; b.vz -= k * nz; return true; };
/** One small step of flight. Says what the ball ran into, or 'in' as it drops through a hoop. */
export function step(b) {
  if (b.rest) return ''; let hit = ''; const y0 = b.y; b.x += b.vx * DT; b.y += b.vy * DT - 0.5 * G * DT * DT; b.z += b.vz * DT; b.vy -= G * DT;
  const h = HOOPS[b.x > 0 ? 0 : 1], dx = b.x - h.x, d = Math.sqrt(dx * dx + b.z * b.z);
  if (y0 >= RIM.h && b.y < RIM.h && d < RIM.r * 0.85) { b.vx *= 0.3; b.vz *= 0.3; b.vy *= 0.6; b.hard = 1; return 'in'; } // the net takes the speed out of it
  if (Math.abs(b.y - RIM.h) < 0.2 && d > 1e-4 && d < 0.5) { const k = RIM.r / d, nx = dx - dx * k, ny = b.y - RIM.h, nz = b.z - b.z * k, n = Math.sqrt(nx * nx + ny * ny + nz * nz), deep = BALL + RIM.tube - n; if (deep > 0 && n > 1e-5 && off(b, nx / n, ny / n, nz / n, deep, 0.52)) hit = 'rim'; }
  const face = h.s * (COURT.half - BOARD.off + BOARD.t), px = b.x - face, qx = Math.max(-BOARD.t, Math.min(BOARD.t, px)), qy = Math.max(BOARD.low, Math.min(BOARD.high, b.y)), qz = Math.max(-BOARD.w, Math.min(BOARD.w, b.z)), ex = px - qx, ey = b.y - qy, ez = b.z - qz, e = Math.sqrt(ex * ex + ey * ey + ez * ez); if (e < BALL && e > 1e-6 && off(b, ex / e, ey / e, ez / e, BALL - e, 0.62)) hit ||= 'board';
  if (b.y < 3.2) { const ax = b.x - h.s * POLE, a = Math.sqrt(ax * ax + b.z * b.z), r = BALL + 0.09; if (a < r && a > 1e-6 && off(b, ax / a, 0, b.z / a, r - a, 0.5)) hit ||= 'board'; }
  if (Math.abs(b.x) > FENCE.x - BALL) { const s = Math.sign(b.x); if (off(b, -s, 0, 0, Math.abs(b.x) - FENCE.x + BALL, 0.45)) hit ||= 'fence'; } if (Math.abs(b.z) > FENCE.z - BALL) { const s = Math.sign(b.z); if (off(b, 0, 0, -s, Math.abs(b.z) - FENCE.z + BALL, 0.45)) hit ||= 'fence'; }
  if (b.y < BALL) { b.y = BALL; if (b.vy < -0.55) { b.hard = -b.vy; b.vy *= -0.76; b.vx *= 0.94; b.vz *= 0.94; hit ||= 'floor'; } else { b.vy = 0; b.vx *= 1 - 0.55 * DT; b.vz *= 1 - 0.55 * DT; if (b.vx * b.vx + b.vz * b.vz < 0.012) { b.vx = b.vz = 0; b.rest = true; } } }
  return hit;
}
/** The throw that carries a ball from `p` into a hoop, or past it by `long` and `side` metres. */
export function aim(p, hoop, { long = 0, side = 0 } = {}) {
  let x = hoop.x - p.x, z = hoop.z - p.z; const l = Math.hypot(x, z) || 1, ux = x / l, uz = z / l; x += ux * long - uz * side; z += uz * long + ux * side; const d = Math.max(0.05, Math.hypot(x, z)), h = RIM.h - p.y, a = Math.min(1.5, 0.92 + Math.atan(h / d) / 2), c = Math.cos(a), v = Math.sqrt((G * d * d) / (2 * c * c * (d * Math.tan(a) - h))); return { x: (x / d) * v * c, y: v * Math.sin(a), z: (z / d) * v * c };
}
/** What a basket is worth from where the thrower stood. */
export const worth = (x, z, hoop) => (Math.hypot(x - hoop.x, z) > ARC || Math.abs(z) > CORNER ? 3 : 2);

const three = (a) => Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === 'number' && Number.isFinite(n)), round = (n) => Math.round(n * 1e4) / 1e4;
/** Two balls, one score table. `where` tells where on the court someone stands, or null if they are not on foot in the city. First to 21 wins, everyone for themselves. */
export function createCourt({ now = Date.now, rnd = Math.random, where }) {
  const fresh = ([x, z], i) => ({ i, who: '', got: 0, by: '', from: null, at: now(), n: 0, p: [x, BALL, z], v: [0, 0, 0], sim: { ...free({ x, y: BALL, z }, { x: 0, y: 0, z: 0 }), rest: true }, steps: 0, alone: 0 });
  const balls = SPOTS.map(fresh), score = new Map(), left = new Map(), tried = new Map(); let events = [], changed = new Set(), points = false, last = now();
  const home = (b) => { Object.assign(b, fresh(SPOTS[b.i], b.i), { n: b.n + 1 }); changed.add(b.i); };
  const fly = (b, p, v) => { b.who = ''; b.p = p.map(round); b.v = v.map(round); b.at = now(); b.n++; b.steps = 0; b.alone = 0; b.sim = free({ x: b.p[0], y: b.p[1], z: b.p[2] }, { x: b.v[0], y: b.v[1], z: b.v[2] }); changed.add(b.i); };
  const scored = (b) => { const pts = b.from ? worth(b.from.x, b.from.z, HOOPS[b.sim.x > 0 ? 0 : 1]) : 0, by = b.by; b.by = ''; if (!by || !pts) return; const sum = (score.get(by) || 0) + pts; score.set(by, sum); points = true; events.push({ k: 'in', by, pts, sum }); if (sum >= WIN) { events.push({ k: 'win', by, sum }); score.clear(); left.clear(); } };
  const run = (b) => { if (b.who) return; const to = Math.min(b.steps + 2400, Math.floor((now() - b.at) / 1000 / DT)); for (; b.steps < to && !b.sim.rest; b.steps++) if (step(b.sim) === 'in') scored(b); };
  const near = (b, q, r) => Math.hypot(b.sim.x - q.x, b.sim.z - q.z) < r && b.sim.y - q.y < 3.4;
  const does = {
    take(id, q, b) { if (b.who || balls.some((o) => o.who === id)) return false; run(b); if (!near(b, q, 2.1) || (b.by === id && now() - b.at < 350)) return false; b.who = id; b.got = now(); b.by = ''; b.n++; changed.add(b.i); return true; },
    /** Up close it works two times in five, and whoever loses the ball gets a moment before it can be tried back. */
    steal(id, q, b) { const o = b.who && b.who !== id && where(b.who), t = now(); if (!o || balls.some((k) => k.who === id) || Math.hypot(o.x - q.x, o.z - q.z) > 2.4 || t - (tried.get(id) ?? -1e9) < 1200) return false; tried.set(id, t); if (t - b.got < 1500 || rnd() >= 0.4) { events.push({ k: 'miss', by: id }); return false; } events.push({ k: 'steal', by: id, of: b.who }); b.who = id; b.got = t; b.n++; changed.add(b.i); return true; },
    throw(id, q, b, m) { if (b.who !== id || !three(m.p) || !three(m.v)) return false; const [x, y, z] = m.p; if (Math.hypot(...m.v) > FAST || Math.hypot(x - q.x, z - q.z) > 2.8 || y - q.y > 3.9 || y < 0 || y > 5 || Math.abs(x) > FENCE.x - BALL || Math.abs(z) > FENCE.z - BALL) return false; fly(b, m.p, m.v); b.by = id; b.from = { x: q.x, z: q.z }; return true; },
  };
  return {
    /** Something a player wants to do with a ball. Says whether it was allowed. */
    ask(id, m) { const q = where(id), b = m && Number.isInteger(m.i) && balls[m.i]; if (!q || !b || typeof m.k !== 'string' || !Object.hasOwn(does, m.k)) return false; return does[m.k](id, q, b, m); },
    tick() {
      const t = now(), dt = (t - last) / 1000; last = t;
      for (const b of balls) { run(b); if (b.who) { const q = where(b.who); if (!q || Math.abs(q.x) > FENCE.x + 9 || Math.abs(q.z) > FENCE.z + 9) home(b); continue; } if (!b.sim.rest || Math.hypot(b.sim.x - SPOTS[b.i][0], b.sim.z - SPOTS[b.i][1]) < 0.5) continue; if ((b.alone += dt) > 25) home(b); }
      for (const id of score.keys()) { const q = where(id), gone = !q || Math.hypot(q.x, q.z) > 40; if (!gone) left.delete(id); else if (left.set(id, (left.get(id) || 0) + dt).get(id) > 90) { score.delete(id); left.delete(id); points = true; } }
      if (tried.size > 200) tried.clear();
    },
    /** Everything, for someone who just arrived: ball, holder, where it was thrown from and how, how many milliseconds ago, by whom, and how often it changed hands. */
    view() { return { b: balls.map(tell), s: [...score] }; },
    /** What changed since the last time this was asked, or null. */
    news() { if (!changed.size && !events.length && !points) return null; const r = { b: [...changed].map((i) => tell(balls[i])), s: [...score], e: events }; changed = new Set(); events = []; points = false; return r; },
  };
  function tell(b) { return [b.i, b.who, b.p, b.v, now() - b.at, b.by, b.n]; }
}
