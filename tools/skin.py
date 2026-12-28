# Bakes the skin of the face; tools/heads.py runs this at its end, with everything it has worked out.
# skin-relief.webp, grey: above, how high the skin stands (pores, creases of the lips, fine lines); below, how much light gets into its folds.
# skin-tone.webp: red is lip, green is how much blood shines through, blue is how dark the skin is there. A person's own colour comes on top.
t0 = time.time(); avg = (heads['M'] + heads['F']) / 2; o = body('bake', avg, 1000.0); me = o.data; f = me.uv_layers['skin']
sub = o.modifiers.new('fine', 'SUBSURF'); sub.levels = sub.render_levels = 1; sub.uv_smooth = 'NONE'
def paint(name, v): a = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[v, np.ones((N, 4 - v.shape[1]))].astype(np.float32).ravel())
def ease(v, n):
    for _ in range(n): m = np.zeros(N); np.add.at(m, edge[:, 0], v[edge[:, 1]]); np.add.at(m, edge[:, 1], v[edge[:, 0]]); v = v * 0.5 + m / deg * 0.5
    return v
X, Y, Z = abs(avg[:, 0]), avg[:, 1], avg[:, 2]; spot = lambda x, y, rx, ry, z0=0.03: np.exp(-((X - x) / rx) ** 2 - ((Y - y) / ry) ** 2) * smooth(z0, z0 + 0.03, Z)
lip = ease((np.maximum(GROUP['upper_lip'], GROUP['lower_lip']) > 0).astype(float), 1); nose = ease((GROUP['nose_region'] > 0).astype(float), 3); ear = ease((ears).astype(float), 2); MY = float(Y[lip > 0.9].mean())
lids = np.exp(-(np.hypot((X - EYE[0]) / 0.019, (Y - EYE[1]) / 0.0125) ** 4)) * smooth(0.05, 0.07, Z)
pore = clamp(0.35 + 0.75 * spot(0, 1.645, 0.016, 0.022) + 0.7 * spot(0.026, 1.645, 0.018, 0.022) + 0.4 * spot(0, 1.72, 0.03, 0.02) + 0.35 * spot(0, 1.585, 0.02, 0.014)) * (1 - lids) * (1 - lip) * (1 - ear * 0.8)
paint('a', np.stack([lip, pore, lids], 1))
brow_line = spot(0, 1.733, 0.05, 0.016); crow = spot(0.056, 1.679, 0.009, 0.014, 0.02); under = spot(0.032, 1.668, 0.015, 0.0055); smile = np.exp(-((X - (0.021 + (1.64 - Y) * 0.36)) / 0.0042) ** 2) * smooth(1.592, 1.606, Y) * smooth(1.642, 1.63, Y) * smooth(0.05, 0.08, Z)
paint('b', np.stack([brow_line, crow, under], 1)); paint('c', np.stack([smile, ear, nose], 1))
m = bpy.data.materials.new('skin'); m.use_nodes = True; T = m.node_tree; T.nodes.clear(); L = T.links
def node(kind, **kw):
    n = T.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(op, a, b=0.0, c=None):
    n = node('ShaderNodeMath', operation=op)
    for i, v in enumerate([a, b] + ([c] if c is not None else [])):
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: L.new(v, n.inputs[i])
    return n.outputs[0]
add = lambda *v: v[0] if len(v) == 1 else math_('ADD', v[0], add(*v[1:])); mul = lambda *v: v[0] if len(v) == 1 else math_('MULTIPLY', v[0], mul(*v[1:]))
def step_(a, b, v): n = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); L.new(v, n.inputs[0]); n.inputs[1].default_value, n.inputs[2].default_value = a, b; return n.outputs[0]
def split(name): a = node('ShaderNodeVertexColor', layer_name=name); s = node('ShaderNodeSeparateColor'); L.new(a.outputs[0], s.inputs[0]); return list(s.outputs)[:3]
where = node('ShaderNodeTexCoord').outputs['Object']
def at(scale): n = node('ShaderNodeVectorMath', operation='MULTIPLY'); L.new(where, n.inputs[0]); n.inputs[1].default_value = scale; return n.outputs[0]
def noise(scale, detail=2.0): n = node('ShaderNodeTexNoise'); L.new(at(scale), n.inputs['Vector']); n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = detail; return n.outputs[0]
def cells(scale, feature='F1'): n = node('ShaderNodeTexVoronoi', feature=feature); L.new(at(scale), n.inputs['Vector']); n.inputs['Scale'].default_value = 1.0; return n.outputs['Distance']
lipN, poreN, lidN = split('a'); lineN, crowN, underN = split('b'); smileN, earN, noseN = split('c')
# Heights in hundredths of a millimetre. Object space here is in millimetres: x across, y towards the back, z up.
pores = mul(math_('SUBTRACT', step_(0.0, 0.42, cells((0.78, 0.78, 0.78))), 1.0), poreN, step_(0.25, 0.6, noise((0.11, 0.11, 0.11))), 10.0)
grain = mul(math_('SUBTRACT', cells((1.5, 1.5, 1.5), 'DISTANCE_TO_EDGE'), 0.2), 3.4, math_('SUBTRACT', 1.0, mul(lipN, 0.9)))
uneven = mul(math_('SUBTRACT', noise((0.32, 0.32, 0.32), 3.0), 0.5), 7.0)
lips = mul(math_('SUBTRACT', noise((1.05, 0.2, 0.10), 2.5), 0.5), lipN, 26.0)
line = lambda n, a, b: math_('SUBTRACT', step_(a, b, math_('ABSOLUTE', math_('SUBTRACT', n, 0.5))), 1.0)
forehead = mul(line(noise((0.018, 0.018, 0.17), 1.5), 0.0, 0.055), lineN, 3.2); feet = mul(line(noise((0.05, 0.06, 0.42), 1.5), 0.0, 0.07), crowN, 2.6); eyes = mul(line(noise((0.10, 0.1, 0.62), 1.5), 0.0, 0.08), underN, 2.6); fold = mul(smileN, -4.0); lidline = mul(line(noise((0.08, 0.08, 0.8), 1.0), 0.0, 0.09), lidN, 2.0)
height = add(pores, grain, uneven, lips, forehead, feet, eyes, fold, lidline)
relief = add(mul(height, 0.03), 0.5)
# Colour: how much blood, and how dark. Both lie around one half, where the skin has just the colour someone chose.
blotch = math_('SUBTRACT', noise((0.055, 0.055, 0.055), 3.0), 0.5); mottle = math_('SUBTRACT', noise((0.42, 0.42, 0.42), 3.0), 0.5)
freckle = mul(math_('SUBTRACT', 1.0, step_(0.10, 0.20, cells((0.16, 0.16, 0.16)))), step_(0.52, 0.68, noise((0.05, 0.05, 0.05), 1.0)))
def bake(size, kind, samples, colour=None):
    im = bpy.data.images.new('t', size, size, alpha=False, float_buffer=True, is_data=True); tex = node('ShaderNodeTexImage'); tex.image = im; T.nodes.active = tex; end = node('ShaderNodeOutputMaterial'); e = node('ShaderNodeEmission')
    if colour: c = node('ShaderNodeCombineColor'); [L.new(v, c.inputs[i]) for i, v in enumerate(colour)]; L.new(c.outputs[0], e.inputs[0])
    L.new(e.outputs[0], end.inputs[0]); T.nodes.active = tex; sc.cycles.samples = samples; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type=kind, margin=12, use_clear=True); a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); [T.nodes.remove(n) for n in (tex, end, e)]; # or the next bake would still use this one's ending
    return a.reshape(size, size, 4)[::-1, :, :3].copy()
me.materials.append(m); a = bake(SIZE, 'EMIT', 4, [relief, add(blotch, 0.5), add(mottle, 0.5)]); fr = bake(SIZE, 'EMIT', 4, [freckle, lipN, lidN]); print('patterns', round(time.time() - t0, 1), 's')
places = np.stack([avg[:, 0] * 5 + 0.5, (Y - 1.5) * 3, Z * 5 + 0.3], 1); paint('d', places); px, py, pz = split('d'); w = bake(SIZE, 'EMIT', 1, [px, py, pz]); x, y, z = abs(w[..., 0] - 0.5) / 5, w[..., 1] / 3 + 1.5, (w[..., 2] - 0.3) / 5; side = np.sign(w[..., 0] - 0.5)
paint('e', np.stack([nose, ear, clamp((save[0][2] + save[1][2]) / 2)], 1)); n_, e_, s_ = split('e'); reg = bake(SIZE, 'EMIT', 1, [n_, e_, s_])
if not sc.world: sc.world = bpy.data.worlds.new('w')
sc.world.light_settings.distance = 6.0; ao = bake(SIZE, 'AO', 40)[..., 0]; print('light in the folds', round(time.time() - t0, 1), 's')
def blur(v, r):
    k = np.exp(-(np.arange(-3 * r, 3 * r + 1) / r) ** 2 / 2); k /= k.sum(); g = np.pad(v, 3 * r, mode='edge'); g = np.apply_along_axis(lambda c: np.convolve(c, k, 'valid'), 0, g); return np.apply_along_axis(lambda c: np.convolve(c, k, 'valid'), 1, g)
G = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2)
lipmap = fr[..., 1]; front = smooth(0.03, 0.06, z)
blood = 0.5 + 0.15 * (a[..., 1] - 0.5) + front * (0.10 * G(0.044, 1.646, 0.021, 0.015) + 0.13 * G(0, 1.641, 0.013, 0.010) + 0.10 * G(0.017, 1.637, 0.007, 0.009) + 0.07 * G(0, 1.578, 0.016, 0.010) - 0.10 * G(0, 1.728, 0.05, 0.02) + 0.02 * G(0.030, 1.667, 0.015, 0.006)) + 0.16 * reg[..., 1]
dark = 0.5 + 0.10 * (a[..., 2] - 0.5) + 0.035 * (a[..., 1] - 0.5) + front * (0.13 * np.exp(-(np.hypot((x - EYE[0]) / 0.0185, (y - EYE[1]) / 0.0115) ** 4)) + 0.08 * G(0.027, 1.6685, 0.011, 0.005) + 0.05 * G(0, 1.622, 0.02, 0.006) + 0.05 * G(0.025, 1.606, 0.006, 0.008)) + 0.10 * fr[..., 0] * front * smooth(0.075, 0.05, x) * (1 - lipmap)
rng = np.random.default_rng(5)
for mx, my, r, k in [(0.031, 1.6315, 0.0011, 0.30), (-0.0435, 1.6555, 0.0009, 0.22), (-0.019, 1.5905, 0.0008, 0.20), (0.052, 1.7, 0.0009, 0.18), (-0.024, 1.722, 0.0007, 0.15)]: dark += k * np.exp(-(((x - abs(mx)) ** 2 + (y - my) ** 2) / r ** 2)) * (side == np.sign(mx)) * front  # a few moles, none in the same place on both sides
bh, bw = SIZE, SIZE; rim = np.minimum(np.minimum(np.arange(bw)[None, :], np.arange(bw)[::-1][None, :]), np.minimum(np.arange(bh)[:, None], np.arange(bh)[::-1][:, None])) / SIZE; fade = smooth(0.0, 0.06, rim)
even = lambda v, to: to + (v - to) * fade
folds = clamp(ao); relief_ = even(a[..., 0], 0.5); folds = even(folds, 1.0); tone = np.stack([even(lipmap, 0.0), even(blood, 0.5), even(dark, 0.5)], -1)
print('relief', np.round(np.quantile(relief_, [0, 0.01, 0.5, 0.99, 1]), 2), 'folds', np.round(np.quantile(folds, [0, 0.01, 0.5, 1]), 2), 'blood', np.round(np.quantile(blood, [0, 0.5, 1]), 2), 'dark', np.round(np.quantile(dark, [0, 0.5, 1]), 2))
def write(name, v, q):
    v = np.repeat(v[..., None], 3, 2) if v.ndim == 2 else v; h, wd = v.shape[:2]; im = bpy.data.images.new(name, wd, h, alpha=False); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.concatenate([clamp(v[::-1]), np.ones((h, wd, 1))], 2).astype(np.float32).ravel()); im.update(); r = sc.render.image_settings; r.file_format = 'WEBP'; r.color_mode = 'BW' if name.endswith('relief') else 'RGB'; r.quality = q; sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'; path = ROOT / 'src' / 'assets' / f'{name}.webp'; im.filepath_raw = str(path); im.file_format = 'WEBP'; im.save(filepath=str(path), quality=q); print(path.name, path.stat().st_size // 1024, 'KB')
write('skin-relief', np.concatenate([relief_, folds], 0), 88); write('skin-tone', (tone[::2, ::2] + tone[1::2, ::2] + tone[::2, 1::2] + tone[1::2, 1::2]) / 4, 90); print('done in', round(time.time() - t0, 1), 's')
