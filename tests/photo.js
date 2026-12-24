// Development only: poses people or cars in front of a fixed camera so their models can be judged up close.
// const { Photo } = await import('/tests/photo.js'); const s = new Photo(window.game);
export class Photo {
  constructor(g) { this.g = g; g.renderer.setAnimationLoop(null); g.menus.close(); g.play(true); g.god = true; g.traffic.maxCars = 0; g.traffic.maxPeds = 0; for (const v of [...g.vehicles]) g.removeVehicle(v); g.npcs.length = 0; for (const e of document.body.children) if (e.id !== 'view') e.style.display = 'none'; }
  time(h, weather = 'clear') { this.g.hour = h; this.g.sky.setWeather(weather, 999); for (let i = 0; i < 30; i++) this.g.frame(1 / 60); return this; }
  /** Line people up; each entry is { look, stance, weapon, aim, speed, turn }. */
  async people(list, x = 2, z = 60, gap = 0.85) {
    const { Rig } = await import('/src/render/characters.ts'); this.cast = list.map((o, i) => { const rig = new Rig(); rig.time = i; rig.phase = i * 1.3; Object.assign(rig, { stance: o.stance || 'move', weapon: o.weapon || 'fists', aim: o.aim || 0, speed: o.speed || 0 }); rig.snap = true; rig.update(0.016); for (let k = 0; k < 40; k++) rig.update(0.016); return { x: x + (i - (list.length - 1) / 2) * gap, y: 0, z, heading: o.turn || 0, rig, look: o.look }; }); this.at = { x, z }; return this;
  }
  /** Park cars side by side; each entry is { id, color, turn, head }. */
  async cars(list, x = 2, z = 60, gap = 3.2) { const g = this.g; for (const v of [...g.vehicles]) g.removeVehicle(v); this.cast = []; this.at = { x, z }; this.auto = list.map((o, i) => { const v = g.spawnVehicle(o.id, o.color || '#888', x + (i - (list.length - 1) / 2) * gap, z, o.turn || 0); v.persistent = true; return v; }); for (let i = 0; i < 40; i++) { g.player.place(x, z + 40, 0); g.frame(1 / 60); } list.forEach((o, i) => { this.auto[i].head = o.head || 0; this.auto[i].driver = 'none'; }); return this; }
  /** Camera stands `d` metres in front (+z), `h` high, looking at height `t`. */
  shoot({ d = 3, h = 1.6, t = 1, side = 0, fov = 40, tx = 0, dx = 0 } = {}) {
    const g = this.g, c = g.cam.cam; c.fov = fov; c.updateProjectionMatrix(); c.position.set(this.at.x + side + dx, h, this.at.z + d); c.lookAt(this.at.x + tx + dx, t, this.at.z); c.updateMatrixWorld(); const A = g.chars.begin.bind(g.chars); A(c); for (const p of this.cast || []) g.chars.add(p); if (this.auto) { g.cars.begin(c); for (const v of this.auto) { g.cars.add(v); if (this.crew) { const o = v.driver; v.driver = 'ai'; if (g.cars.close(v)) g.driver(v, 0.02); v.driver = o; } } g.cars.end(); } g.chars.end(); g.renderer.info.reset(); g.sky.update?.length; g.post.render(g.scene, c, 1); const i = g.renderer.info.render; return { calls: i.calls, tris: i.triangles };
  }
}
