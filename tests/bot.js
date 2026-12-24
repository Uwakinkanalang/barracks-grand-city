// Browser playtest bot. With the dev server running, open the game and run in the console:
//   const { Bot } = await import('/tests/bot.js'); const b = new Bot(window.game); await b.mission('boots')
// It plays through real key and mouse events and steps frames itself, so it also works in a hidden tab.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DT = 1 / 60;
/** Let the page breathe without setTimeout, which hidden tabs slow to once a second. */
export const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
export const pause = async (s) => { const t = performance.now(); while (performance.now() - t < s * 1000) await breathe(); };

export class Bot {
  constructor(game) {
    this.g = game; this.held = new Set(); this.errors = []; this.log = []; this.stuck = 0; this.back = 0; this.routeT = 0; this.path = []; this.lowest = 100;
    addEventListener('error', (e) => this.errors.push(e.message)); addEventListener('unhandledrejection', (e) => this.errors.push(String(e.reason)));
    game.renderer.setAnimationLoop(null); game.input.lock = () => {}; this.render = game.post.render.bind(game.post);
  }
  /** Skip drawing while simulating; turn it on for screenshots. */
  draw(on) { this.g.post.render = on ? this.render : () => {}; }
  key(code, on) { if (on === this.held.has(code)) return; on ? this.held.add(code) : this.held.delete(code); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); }
  mouse(button, on) { const k = 'm' + button; if (on === this.held.has(k)) return; on ? this.held.add(k) : this.held.delete(k); (on ? this.g.canvas : window).dispatchEvent(new MouseEvent(on ? 'mousedown' : 'mouseup', { button, bubbles: true })); }
  release() { for (const k of [...this.held]) k[0] === 'm' ? this.mouse(+k[1], false) : this.key(k, false); }
  step(n = 1) { for (let i = 0; i < n; i++) { this.g.scaleT = 9; this.g.frame(DT); } }
  tap(code) { this.key(code, true); this.step(); this.key(code, false); this.step(); }
  run(s, each) { for (let t = 0; t < s; t += DT) { each?.(); this.step(); } }

  walk(x, z, near = 0.8) {
    const p = this.g.player, d = Math.hypot(x - p.x, z - p.z); this.key('KeyS', false); this.key('KeyA', false); this.key('KeyD', false); this.key('Space', false);
    if (d < near) { this.key('KeyW', false); this.key('ShiftLeft', false); return true; }
    // Blocked: slide along the obstacle for a while, trying each side for longer and longer. Give up and step across after 20 s.
    if (Math.hypot(p.x - (this.wx ?? 1e9), p.z - (this.wz ?? 1e9)) > 1.2) { this.wx = p.x; this.wz = p.z; this.wt = 0; } else this.wt = (this.wt || 0) + DT;
    if (this.wt > 0.7 && !(this.slide > 0)) { this.dir = -(this.dir || 1); this.tries = (this.tries || 0) + 1; this.slide = 0.8 + this.tries * 0.6; this.wt = 0; } if (this.slide > 0) this.slide -= DT; else if (this.wt === 0) this.tries = Math.max(0, (this.tries || 0) - DT);
    if (this.tries > 9) { p.place(x, z, p.heading); this.tries = 0; this.slide = 0; this.nudges = (this.nudges || 0) + 1; }
    this.g.cam.yaw = Math.atan2(x - p.x, z - p.z) + (this.slide > 0 ? this.dir * 1.45 : 0); this.key('KeyW', true); this.key('ShiftLeft', d > 6); return false;
  }
  drive(x, z, stop) {
    const g = this.g, v = g.player.vehicle, d = Math.hypot(x - v.x, z - v.z); if ((this.routeT -= DT) <= 0) { this.routeT = 0.8; this.path = d > 30 ? g.nav.route(v.x, v.z, x, z) : []; }
    const pts = [...this.path, { x, z }], look = 7 + Math.abs(v.speed) * 0.45; while (pts.length > 1 && (Math.hypot(pts[0].x - v.x, pts[0].z - v.z) < look || (pts[0].x - v.x) * Math.sin(v.heading) + (pts[0].z - v.z) * Math.cos(v.heading) < 0 && Math.hypot(pts[0].x - v.x, pts[0].z - v.z) < 40)) { pts.shift(); this.path.shift(); }
    const q = pts[0], e = wrap(Math.atan2(q.x - v.x, q.z - v.z) - v.heading); let turn = 0; if (pts[1]) turn = Math.abs(wrap(Math.atan2(pts[1].x - q.x, pts[1].z - q.z) - Math.atan2(q.x - v.x, q.z - v.z))) * (Math.hypot(q.x - v.x, q.z - v.z) < 50 ? 1 : 0);
    let want = Math.abs(e) > 0.9 ? 6 : Math.max(9, (this.pace || 27) - turn * 14 - Math.abs(e) * 18); if (this.corner) want = Math.min(want, this.corner + d * 0.42); if (stop && d < 45) want = Math.min(want, d < 4 ? 0 : 2 + d * 0.32);
    this.stuck = Math.abs(v.speed) < 1 && want > 2 ? this.stuck + DT : 0; if (this.stuck > 1.6) { this.back = 1.3; this.stuck = 0; this.jams = (this.jams || 0) + 1; (this.jamAt ||= []).push([Math.round(v.x), Math.round(v.z), g.objective?.text?.slice(-12)]); }
    if ((this.back -= DT) > 0) { this.key('KeyW', false); this.key('KeyS', true); this.key('KeyA', e < 0); this.key('KeyD', e >= 0); return; }
    this.key('KeyA', e > 0.045); this.key('KeyD', e < -0.045); this.key('KeyW', v.speed < want); this.key('KeyS', v.speed > want + 2.5);
  }
  fight(list) {
    const g = this.g, p = g.player, c = g.cam; if (p.vehicle) { this.release(); if (p.speed < 5) this.tap('KeyF'); else this.key('Space', true); return; } const num = (q) => +(document.querySelector(q)?.textContent.replace(/\D/g, '') || 0), reloading = /Reload/.test(document.querySelector('.gun b')?.textContent || ''), empty = !reloading && !num('.gun b') && !num('.gun span');
    if (empty) { // out of rounds: fetch a dropped box, otherwise try the next gun, otherwise use fists
      const box = g.pickups.list.filter((k) => k.type === 'ammo' && k.cool <= 0).sort((k, l) => Math.hypot(k.x - p.x, k.z - p.z) - Math.hypot(l.x - p.x, l.z - p.z))[0]; if (box) { this.mouse(0, false); this.mouse(2, false); return this.walk(box.x, box.z, 0.2); }
      if ((this.swaps = (this.swaps || 0) + 1) <= 6) { this.mouse(0, false); this.tap('KeyQ'); return; } const f = list.filter((n) => n.state !== 'dead').sort((n, m) => Math.hypot(n.x - p.x, n.z - p.z) - Math.hypot(m.x - p.x, m.z - p.z))[0]; if (!f) return; this.mouse(2, false); if (p.weapon !== 'fists') { this.mouse(0, false); this.tap('Digit1'); return; } if (this.walk(f.x, f.z, 1.3)) { this.shot = (this.shot || 0) + 1; this.mouse(0, this.shot % 30 > 15); } else this.mouse(0, false); return;
    } this.swaps = 0;
    const a = list.filter((n) => n.state !== 'dead').sort((n, m) => Math.hypot(n.x - p.x, n.z - p.z) - Math.hypot(m.x - p.x, m.z - p.z))[0]; if (!a) return;
    const d = Math.hypot(a.x - p.x, a.z - p.z), clear = d < 45 && g.nav.clear(p.x, p.z, a.x, a.z); if (!clear) { this.mouse(0, false); this.mouse(2, false); return this.walk(a.x, a.z, 2); }
    this.key('KeyW', false); this.key('ShiftLeft', false); this.mouse(2, true); const C = c.cam.position, dx = a.x - C.x, dz = a.z - C.z, D = c.cam.getWorldDirection(C.clone()); c.yaw += wrap(Math.atan2(dx, dz) - Math.atan2(D.x, D.z)); c.pitch += Math.atan2(a.y + 1.05 - C.y, Math.hypot(dx, dz)) - Math.asin(D.y); this.shot = (this.shot || 0) + 1; this.mouse(0, this.shot % 16 > 3);
  }
  enter(v) { const p = this.g.player; if (p.vehicle === v) return true; if (p.vehicle) { this.release(); this.tap('KeyF'); this.run(1.5); return false; } if (p.busy) return false; const n = p.nearestCar(); if (n === v && Math.hypot(v.x - p.x, v.z - p.z) < 4) { this.release(); this.tap('KeyF'); this.run(1.6); return p.vehicle === v; } this.walk(v.x + Math.cos(v.heading) * (v.spec.wid / 2 + 0.7), v.z - Math.sin(v.heading) * (v.spec.wid / 2 + 0.7), 0.6); return false; }

  /** Play one mission from its marker. Resolves with what happened. */
  async mission(id, { limit = 420, god = true } = {}) {
    const g = this.g, p = g.player, M = g.missions, def = M.available().find((m) => m.id === id); if (!def) return { id, ok: false, why: 'not available' };
    this.release(); if (p.vehicle) { p.exit(true); } g.wanted.clear(); g.police.reset(true); g.god = god; p.heal(100); p.place(def.x, def.z + 1.2, Math.PI); g.cam.snap(); this.run(0.6);
    const cash0 = this.cash(); this.tap('KeyE'); this.step(3); const start = [...document.querySelectorAll('#ui button')].find((b) => /start|let's|accept|go/i.test(b.textContent)); const intro = document.querySelector('#ui')?.innerText?.slice(0, 160); if (start) start.click(); this.step(3); if (!M.active) return { id, ok: false, why: 'did not start', intro };
    this.jamAt = []; this.corner = { lap: 13, dash: 11 }[id] || 0; const trail = []; let last = -1, t = 0, assist = 0, exited = 0, wall = performance.now(); this.jams = 0; this.nudges = 0;
    while (M.active && t < limit) {
      if (performance.now() - wall > 200) { await breathe(); wall = performance.now(); }
      const a = M.active, o = g.objective, i = a.i; if (i !== last) { last = i; trail.push(`${t.toFixed(0)}s ${o?.text || ''}`); this.release(); this.routeT = 0; exited = 0; this.loseT = 0; } t += DT;
      const txt = o?.text || '', v = p.vehicle; if (v && god && v.hp < v.maxHp * 0.6) { v.hp = v.maxHp; v.fire = 0; assist++; }
      const foes = a.run.people.filter((n) => (n.kind === 'gang' || n.kind === 'boss') && n.state !== 'dead');
      if (/^Defeat|^Clear out/.test(txt)) this.fight(foes);
      else if (/^(Get in|Take the orange|Take your place|Get back)/.test(txt)) { const c = a.run.cars.find((q) => Math.hypot(q.x - o.at.x, q.z - o.at.z) < 0.6) || a.run.key; if (c) this.enter(c); }
      else if (/^(Lose|Escape)/.test(txt)) { this.loseT += DT; if (v) { const far = g.city.pois.find((q) => q.id === 'police'), tx = far.x > 0 ? -330 : 330; this.drive(tx, p.z > 0 ? -200 : 200, false); } if (this.loseT > 60) { g.wanted.clear(); g.police.reset(true); trail.push(`${t.toFixed(0)}s (bot helped: cleared heat)`); } }
      else if (/canister/.test(txt)) { const it = (a.run.items || []).find((q) => !q.done); if (it) this.walk(it.x, it.z, 0.3); }
      else if (o?.at) {
        const d = Math.hypot(o.at.x - p.x, o.at.z - p.z), foot = /ledger$|crate$|deed|Return the film/.test(txt) && !/Bring/.test(txt);
        if (foot) { if (v && d < 16) { if (Math.abs(v.speed) < 3) { this.release(); if (!exited) { this.tap('KeyF'); exited = 1; this.run(1.6); } } else { this.key('KeyW', false); this.key('KeyS', true); } } else if (v) this.drive(o.at.x, o.at.z, true); else this.walk(o.at.x, o.at.z, 0.3); }
        else if (v) this.drive(o.at.x, o.at.z, !/Gate/.test(txt)); else if (d < 30) this.walk(o.at.x, o.at.z, 0.6);
        else { let c = a.run.key && !a.run.key.dead ? a.run.key : a.run.cars.find((q) => !q.dead) || g.vehicles.find((q) => q.tag === 'bot'); if (!c || Math.hypot(c.x - p.x, c.z - p.z) > 60) { const e = g.nav.nearestEdge(p.x, p.z, (q) => q.traffic), h = Math.atan2(e.edge.dx, e.edge.dz), x = e.x - Math.cos(h) * 3, z = e.z + Math.sin(h) * 3; c = g.spawnVehicle('brawler', '#444444', x, z, h); c.persistent = true; c.tag = 'bot'; p.place(x - Math.cos(h) * 2.2, z + Math.sin(h) * 2.2, h); } this.enter(c); }
      } else this.release();
      this.lowest = Math.min(this.lowest, p.hp); this.step();
    }
    this.release(); const finished = !M.active; this.run(1.5); const res = document.querySelector('#ui')?.innerText?.replace(/\s+/g, ' ').slice(0, 170); if (!finished) M.abandon(), this.run(1.2); const done = [...document.querySelectorAll('#ui button')].find((b) => /continue|close|done|back to/i.test(b.textContent)); done?.click(); this.step(2); if (g.mode === 'menu') { g.menus.close(); g.resume(); }
    return { id, ok: finished && /job done/i.test(res || ''), time: +t.toFixed(0), pay: this.cash() - cash0, jams: this.jams, jamAt: this.jamAt, nudges: this.nudges, repairs: assist, trail, res, errors: this.errors.splice(0) };
  }
  cash() { return JSON.parse(JSON.stringify(+(document.querySelector('.cash')?.textContent || '0').replace(/[^0-9.-]/g, ''))); }
}
