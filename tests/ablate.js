// Development only: what each part of the picture costs on the GPU. Renders one frozen view with parts switched off.
export async function ablate(g, [x, z, yaw, hour] = [2, 60, 0, 11], frames = 14) {
  const gl = g.renderer.getContext(), px = new Uint8Array(4), breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  g.renderer.setAnimationLoop(null); if (g.mode === 'title') { g.menus.close(); g.play(true); } g.god = true; g.renderer.info.autoReset = false;
  g.player.place(x, z, yaw); g.cam.yaw = yaw; g.hour = hour; g.sky.setWeather('clear', 999); for (let i = 0; i < 60; i++) { g.cam.yaw = yaw; g.frame(1 / 60); if (i % 20 === 0) await breathe(); }
  const cam = g.cam.cam, sm = g.renderer.shadowMap, by = (f) => { const a = []; g.scene.traverse((o) => { if (o.isMesh && o.visible && f(o)) a.push(o); }); return a; };
  const time = async (n = frames) => { const all = []; for (let i = 0; i < n + 3; i++) { g.renderer.info.reset(); const t = performance.now(); g.post.render(g.scene, cam, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 2) all.push(performance.now() - t); } await breathe(); all.sort((a, b) => a - b); return [+all[n >> 1].toFixed(1), Math.round(g.renderer.info.render.triangles / 1000), g.renderer.info.render.calls]; };
  const hide = async (list) => { list.forEach((o) => (o.visible = false)); const r = await time(); list.forEach((o) => (o.visible = true)); return r; };
  const out = { all: await time() }, inside = (root) => { const s = new Set(); root.traverse((o) => s.add(o)); return (o) => s.has(o); };
  out.noBuildings = await hide(by((o) => o.name === 'buildings')); out.noGround = await hide(by((o) => o.name.startsWith('ground-'))); out.noProps = await hide(by(inside(g.props.group)));
  for (const k of ['cars', 'chars']) if (g[k].group) out['no-' + k] = await hide(by(inside(g[k].group)));
  const auto = sm.autoUpdate; sm.autoUpdate = false; out.frozenShadow = await time(); sm.autoUpdate = auto;
  const b = by((o) => o.name === 'buildings'); b.forEach((o) => (o.castShadow = false)); out.buildingsNoShadow = await time(); b.forEach((o) => (o.castShadow = true));
  const s = g.post.rt.samples; g.post.setSamples(0); out.noMsaa = await time(); g.post.setSamples(s); const bl = g.post.bloom; g.post.bloom = false; out.noBloom = await time(); g.post.bloom = bl;
  out.nothing = await hide(by(() => true)); out.again = await time(); const c = g.renderer.domElement; return { size: c.width + 'x' + c.height, samples: s, out };
}
