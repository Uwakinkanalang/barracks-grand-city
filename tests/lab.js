// Development only: keeps the game running in a hidden tab and takes contact sheets of close-up shots.
// const { Lab } = await import('/tests/lab.js?a=1'); const L = new Lab(window.game);
export class Lab {
  constructor(g, start = true) { this.g = g; g.renderer.setAnimationLoop(null); g.input.onUnlock = () => {}; if (start) { g.menus.close(); g.play(true); } g.god = true; this.real = g.cam.update; this.poll = g.input.poll; this.move = [0, 0]; this.run(5); }
  /** The same copy of a module that the running game uses. */
  mod(path) { const e = performance.getEntriesByType("resource").filter((q) => q.name.includes(path)).at(-1); return import(e ? e.name : path); }
  empty() { const g = this.g; g.traffic.maxCars = g.traffic.maxPeds = 0; for (const v of [...g.vehicles]) if (v !== g.player.vehicle) g.removeVehicle(v); g.npcs.length = 0; return this; }
  noon(h = 12) { this.g.hour = h; this.g.sky.setWeather('clear', 999); return this; }
  /** Advance `n` frames, holding the stick at [x, y]. */
  run(n, move = [0, 0], each) { const g = this.g; if (g.menus.open === 'pause') g.menus.close(); for (let i = 0; i < n; i++) { if (g.mode === 'menu' && !g.menus.open) g.mode = 'play'; if (move[0] || move[1]) g.input.poll = () => { g.input.edge?.clear?.(); g.input.moveX = move[0]; g.input.moveY = move[1]; g.input.lookX = g.input.lookY = 0; }; else g.input.poll = this.poll; g.frame(1 / 60); if (each?.(i)) break; } g.input.poll = this.poll; }
  /** Keep the game running in real time, even in a hidden tab, until live(false). */
  live(on = true) { this.clock?.terminate(); this.clock = null; if (!on) return; const w = this.clock = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)']))); let last = performance.now(); w.onmessage = () => { const g = this.g, now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); if (dt < 0.02) return; last = now; if (g.menus.open === 'pause') g.menus.close(); if (g.mode === 'menu' && !g.menus.open) g.mode = 'play'; g.frame(dt); this.each?.(dt); }; }
  press(a, n = 2) { this.g.input.enabled = true; this.g.input.tap(a); this.run(n); }
  /** Play whatever timed action is running, hitting the band each time. `each` can take pictures along the way. */
  drill(each, max = 1500) { const T = this.g.tasks, d = T.now; let i = 0; for (; T.now === d && d && i < max; i++) { if (d.taps ? Math.abs(d.at - d.zone) < 0.05 && d.flash < 0.2 : !d.secs && d.t > 1) T.tap(); each?.(i, d); this.run(1); } return i; }
  /** Go to where the current job wants the player and do it, `n` times over. */
  shift(n, each) { const g = this.g, J = g.jobs, log = []; for (let k = 0; k < n && J.now; k++) { this.run(2); const o = g.objective; if (!o?.at) { log.push('no objective'); break; } g.player.place(o.at.x, o.at.z); this.run(2); const q = g.interact.prompts.find((p) => p.key === 'interact'); log.push(q ? q.text : 'NO PROMPT: ' + o.text); if (!q) break; q.act(); this.drill(each); } return log; }
  view(fn, fov = 40) { const g = this.g; if (!fn) { g.cam.update = this.real; return; } g.cam.update = () => { const c = g.cam.cam, [x, y, z, a, b, d] = fn(); c.position.set(x, y, z); g.cam.pos.copy(c.position); c.lookAt(a, b, d); c.fov = fov; c.updateProjectionMatrix(); }; }
  /** Dress the player in a look and frame their face, turned by `yaw`, from `d` metres. */
  async face(look = {}, yaw = 0, d = 0.62, up = 0, fov = 26) { const { profile } = await this.mod('/src/core/store.ts'), p = this.g.player; profile.setState((s) => ({ look: { ...s.look, face: undefined, body: undefined, ...look } })); p.refreshLook(); this.view(() => { const a = p.heading + yaw, y = p.y + 1.67 * p.look.scale + up; return [p.x + Math.sin(a) * d, y + 0.02, p.z + Math.cos(a) * d, p.x, y - 0.012, p.z]; }, fov); this.run(2); }
  /** Start a contact sheet, add shots, then show it over the page. */
  sheet(cols, rows, w = 1200) { const c = document.createElement('canvas'); this.c = c; this.cols = cols; this.cw = w / cols; this.ch = Math.round(this.cw * 0.75); c.width = w; c.height = this.ch * rows; this.k = 0; this.x = c.getContext('2d'); return this; }
  snap(label = '') { const s = this.g.canvas, { x, cw, ch, k, cols } = this, a = s.width / s.height, sw = a > 4 / 3 ? s.height * 4 / 3 : s.width, sh = sw * 0.75; this.g.frame(0.0005); x.drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, (k % cols) * cw, Math.floor(k / cols) * ch, cw, ch); x.font = '20px sans-serif'; x.lineWidth = 4; x.strokeStyle = '#000'; x.fillStyle = '#fff'; x.strokeText(label, (k % cols) * cw + 8, Math.floor(k / cols) * ch + 24); x.fillText(label, (k % cols) * cw + 8, Math.floor(k / cols) * ch + 24); this.k++; }
  show() { document.getElementById('sheet')?.remove(); this.c.id = 'sheet'; this.c.style.cssText = 'position:fixed;left:0;top:0;width:100%;z-index:99'; document.body.append(this.c); }
  hide() { document.getElementById('sheet')?.remove(); }
}
