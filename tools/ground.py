# What people walk and drive on, made in Blender. Only a workshop: the game gets three pictures.
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P tools/ground.py -- <work folder> [kind,kind | all | none] [write]
# Each kind is one tile that repeats without a seam, in an atlas of 4 x 2 (GROUNDS in src/render/walls.ts).
# ground.webp: colour with the shade in every gap. ground-small.webp: the same for phones. ground-relief.webp: the slope of the surface.
import bpy, sys, time
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(ROOT / 'tools'))
from weather import Tile, clamp, half, lin, lum, passes, save, smooth, srgb
args = sys.argv[sys.argv.index('--') + 1:]; WORK = Path(args[0]); WORK.mkdir(parents=True, exist_ok=True); T0 = time.time(); R = 1024
NAMES = ['asphalt', 'walk', 'grass', 'tile', 'yard', 'sand', 'wood']; which = NAMES if len(args) < 2 or args[1] == 'all' else [] if args[1] == 'none' else args[1].split(',')
LUM = dict(asphalt=.095, walk=.37, grass=.12, tile=.42, yard=.27, sand=.55, wood=.25)  # how bright each one is on average; the shader in cityMesh.ts counts on it
T = Tile(R, R); noise, blur = T.noise, T.blur; Y, X = np.mgrid[0:R, 0:R]
def stones(n, small, big, seed, sink=0.0):
    """Gravel pressed into the surface: how high it stands, and a number for every stone."""
    d = np.random.default_rng(seed); H, W = np.zeros((R, R)), np.zeros((R, R)); r = small + (big - small) * d.random(n) ** 2.2; o = np.argsort(r)
    for i in o:
        a, e, x, y = d.random() * np.pi, 0.62 + 0.38 * d.random(), d.random() * R, d.random() * R; m = int(r[i]) + 2; ix, iy = int(x), int(y); gx, gy = np.arange(ix - m, ix + m + 1), np.arange(iy - m, iy + m + 1); dx, dy = np.meshgrid(gx - x, gy - y); u, v = dx * np.cos(a) + dy * np.sin(a), (dy * np.cos(a) - dx * np.sin(a)) / e; q = clamp(1 - (u * u + v * v) / r[i] ** 2); h = np.sqrt(q) * r[i] * .6 - sink * d.random(); at = np.ix_(gy % R, gx % R); up = h > H[at]; H[at] = np.where(up, h, H[at]); W[at] = np.where(up & (q > .05), d.random(), W[at])
    return H, W
def cracks(seed, w, patches=.9, slope=1.9): q = np.abs(noise(seed, slope, 2, 90)); return clamp(1 - q / np.maximum(w * (1 + .5 * noise(seed + 1, 1, 4, 60)), .003)) * smooth(patches, patches + .8, noise(seed + 2, 1.6, 1, 4))
def slabs(n, gap, seed):
    """n by n slabs: the joints between them, how close every point is to an edge, and a number for every slab."""
    s = R / n; u, v = X % s, Y % s; e = np.minimum(np.minimum(u, s - u), np.minimum(v, s - v)); d = np.random.default_rng(seed); return smooth(gap + 1.2, gap - .8, e), e, d.random((n, n))[(Y / s).astype(int), (X / s).astype(int)], d.standard_normal((n, n, 2))[(Y / s).astype(int), (X / s).astype(int)], u - s / 2, v - s / 2
spots = lambda n, small, big, seed: stones(n, small, big, seed)[0] > .2

def asphalt():
    H, W = stones(95000, .8, 2.1, 1); worn = clamp(.55 + .22 * noise(2, 1.8, 1, 12) + .10 * noise(3, 1.2, 8, 80)); top = smooth(.2, .9, H) * worn; c = lin('#46474a') * (1 + .05 * noise(4, 1.5, 2, 60) + .10 * noise(5, .2, 200, 512))[..., None]; st = np.stack([.86 + .5 * W, .86 + .5 * W, .86 + .5 * W + .05 * np.sin(W * 40)], -1) * lin('#68696b'); st = np.where((W > .965)[..., None], lin('#8f8a82'), st); c = c * (1 - .8 * top[..., None]) + st * .8 * top[..., None]
    cr = cracks(6, .010, 1.0); oil = smooth(1.35, 2.1, noise(9, 2.2, 3, 30)); c *= (1 - .6 * cr - .30 * oil)[..., None]; h = H * .55 - cr * 1.6 + .10 * noise(5, .2, 200, 512); return c, h, 1.0
def walk():
    j, e, k, tilt, u, v = slabs(4, 2.2, 11); broom = noise(12, .3, 30, 300, 14, 1); fine, mid = noise(13, .4, 80, 512), noise(14, 1.5, 3, 60); cr = cracks(15, .008, 1.0); pits = spots(900, .8, 2.0, 16); gum = stones(70, 3, 6, 17)[0] > .4
    c = lin('#b0aca3') * (1 + .16 * (k - .5) + .035 * mid + .045 * fine + .02 * broom)[..., None]; edge = np.exp(-e / 9.) * clamp(.6 + .4 * mid); c *= (1 - .55 * j - .20 * edge - .45 * cr - .25 * pits - .38 * blur(gum * 1., 1.))[..., None]; moss = j * clamp(noise(18, 1.4, 2, 30) - .2); c = c * (1 - .5 * moss[..., None]) + lin('#4e5a33') * .5 * moss[..., None]
    return c, -3.2 * blur(j, .9) + .16 * broom + .10 * fine - 1.2 * cr - .9 * pits + (tilt[..., 0] * u + tilt[..., 1] * v) * .0035, 1.0
def yard():
    j, e, k, tilt, u, v = slabs(2, 2.4, 21); H, W = stones(15000, 1.0, 2.6, 22); wear = clamp(.3 + .35 * noise(23, 1.7, 1, 14)); fine, mid = noise(24, .4, 80, 512), noise(25, 1.6, 2, 60); cr = clamp(cracks(26, .010, .5) + cracks(36, .007, .6)); oil = smooth(1.2, 2.2, noise(29, 2.0, 2, 26))
    c = lin('#949088') * (1 + .10 * (k - .5) + .06 * mid + .05 * fine)[..., None]; g = (smooth(.3, 1., H) * wear)[..., None]; c = c * (1 - .5 * g) + lin('#8d8a86') * (.7 + .7 * W)[..., None] * .5 * g; c *= (1 - .55 * j - .18 * np.exp(-e / 12.) - .5 * cr - .34 * oil)[..., None]; return c, H * .3 * wear - 3 * blur(j, .9) - 1.4 * cr + .10 * fine, 1.0
def tile():
    j, e, k, tilt, u, v = slabs(8, 1.9, 31); fine, mid = noise(32, .5, 60, 512), noise(33, 1.6, 2, 60); red = k > .8; chip = (blur(noise(34, 1.0, 20, 200), 1) > 2.0) * np.exp(-e / 5.); c = np.where(red[..., None], lin('#b9a48f'), lin('#c2b8a7')) * (1 + .13 * (k * 7 % 1 - .5) + .03 * mid + .035 * fine)[..., None]
    veins = clamp(1 - np.abs(noise(35, 1.7, 4, 70)) / .05) * .05; c *= (1 - .52 * j - .14 * np.exp(-e / 6.) - veins - .3 * chip)[..., None]; bev = np.exp(-e / 2.2); return c, -2.4 * blur(j, .8) - .8 * bev - 1.2 * chip + .04 * fine + (tilt[..., 0] * u + tilt[..., 1] * v) * .008, 1.0
def sand():
    warp = noise(41, 2.2, 1, 9) * .5 + noise(42, 1.8, 4, 30) * .16; p = (Y / R * 17 + warp) * 2 * np.pi; r = (np.sin(p) * .5 + .5) ** 1.5 * clamp(.6 + .5 * noise(43, 1.8, 1, 5)); fine = noise(44, .1, 120, 512); lump = noise(45, 1.5, 8, 120); feet = np.zeros((R, R)); d = np.random.default_rng(46)
    for _ in range(16): a, x, y = d.random() * 6.283, d.random() * R, d.random() * R; dx, dy = (X - x + R / 2) % R - R / 2, (Y - y + R / 2) % R - R / 2; q, w = dx * np.cos(a) + dy * np.sin(a), dy * np.cos(a) - dx * np.sin(a); f = (q / 22) ** 2 + (w / (9 + 1.5 * np.sin(q / 12))) ** 2; feet = np.maximum(feet, smooth(1.25, .5, f)); feet = np.where((f > 1.2) & (f < 1.9), feet - .22, feet)
    shell = spots(120, 1., 2.6, 47); c = lin('#dcc79c') * (1 + .05 * (r - .5) + .035 * lump + .07 * fine - .06 * clamp(feet))[..., None]; c = np.where(shell[..., None], lin('#efe6d6'), c); return c, r * 5 * (1 - clamp(feet)) - 2.4 * blur(feet, 4) + .9 * lump + .28 * fine, 1.0
def wood():
    n = 8; s = R / n; row = (Y / s).astype(int); d = np.random.default_rng(51); off = d.random(n)[row] * R; plank = ((X + off) % R > R * .5) * 1; tone = d.random((n, 2))[row, plank]; v = Y % s; e = np.minimum(v, s - v); bx = (X + off) % (R / 2); ex = np.minimum(bx, R / 2 - bx); e = np.minimum(e, ex)
    g = np.zeros((R, R)); f1, f2 = noise(52, 1.3, 2, 200, 9, 1), noise(53, .7, 20, 512, 22, 1)
    for i in range(n): a = slice(int(i * s), int((i + 1) * s)); g[a] = np.roll(f1, i * 173, 1)[a]
    ring = np.sin(g * 7 + tone * 30) * .5 + .5; gap = smooth(2.6, 1.0, e); c = lin('#a07a52') * (1 + .34 * (tone - .5) - .20 * ring ** 2 + .07 * f2)[..., None] * np.stack([np.ones((R, R)), 1 - .04 * ring, 1 - .12 * ring], -1); pore = clamp(f2 - 1.4) * .2; c *= (1 - .75 * gap - .16 * np.exp(-e / 5.) - pore)[..., None]; return c, -3.4 * blur(gap, .8) - 1.1 * np.exp(-e / 2.6) - .25 * ring - .7 * pore + .06 * f2, .9
def grass():
    d = np.random.default_rng(61); n = 52000; U = 5.12; thin = noise(62, 1.8, 1, 10); x, z = d.random(n) * U, d.random(n) * U; keep = thin[(z / U * R).astype(int) % R, (x / U * R).astype(int) % R] + d.standard_normal(n) * .9 > -2.3; x, z = x[keep], z[keep]; n = len(x); L = .07 + .13 * d.random(n) ** 1.5; w = .0045 + .004 * d.random(n); a = d.random(n) * 6.283; lean = .35 + .75 * d.random(n); k = d.random(n); dry = d.random(n) < .10
    P, F, C = [], [], []; A, B, D = np.stack([lin('#55753a'), lin('#7d9a4c'), lin('#b3a566')]); col = np.where(dry[:, None], D, A * (1 - k[:, None]) + B * k[:, None])
    for t in (0, .4, .75, 1): r = L * np.sin(lean * t) / np.maximum(lean, .1) * lean; h = L * t * np.cos(lean * t * .8); wd = w * (1 - t ** 2 * .85); [P.append(np.stack([x + np.cos(a) * r - np.sin(a) * wd * q, z + np.sin(a) * r + np.cos(a) * wd * q, h], -1)) for q in (-1, 1)]
    V = np.stack(P, 1).reshape(-1, 3); q = np.array([[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6]]); F = (np.arange(n)[:, None, None] * 8 + q).reshape(-1, 4); sc = bpy.context.scene; [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]
    def mat(name, fixed=None):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; [t.nodes.remove(i) for i in list(t.nodes)]; o, b = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse'); t.links.new(b.outputs[0], o.inputs[0])
        if fixed is None: v = t.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'tint'; t.links.new(v.outputs[0], b.inputs[0])
        else: b.inputs[0].default_value = (*lin(fixed), 1)
        return m
    me = bpy.data.meshes.new('blades'); me.from_pydata(V.tolist(), [], F.tolist()); me.materials.append(mat('blade')); at = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([np.repeat(col, 8, 0) * np.tile(np.array([.55, .55, .85, .85, 1.05, 1.05, 1.1, 1.1]), n)[:, None], np.ones((n * 8, 1))], 1).astype(np.float32).ravel()); me.update()
    for i in (-1, 0, 1):
        for j in (-1, 0, 1): o = bpy.data.objects.new('b', me); o.location = (i * U, j * U, 0); sc.collection.objects.link(o)
    g = bpy.data.meshes.new('soil'); g.from_pydata([(-U, -U, 0), (U * 2, -U, 0), (U * 2, U * 2, 0), (-U, U * 2, 0)], [], [(0, 1, 2, 3)]); g.materials.append(mat('soil', '#5a4a34')); sc.collection.objects.link(bpy.data.objects.new('soil', g))
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 9; sc.cycles.samples = 48; sc.cycles.max_bounces = 2; sc.cycles.use_adaptive_sampling = False; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = U; cam.location = (U / 2, U / 2, 4); sc.collection.objects.link(cam); sc.camera = cam; w_ = bpy.data.worlds.new('sky'); sc.world = w_; w_.use_nodes = True; next(i for i in w_.node_tree.nodes if i.type == 'BACKGROUND').inputs[0].default_value = (1, 1, 1, 1)
    vl = bpy.context.view_layer; vl.use_pass_normal = vl.use_pass_diffuse_color = True; sc.cycles.use_denoising = False; sc.render.resolution_x = sc.render.resolution_y = R; sc.render.resolution_percentage = 100; f = sc.render.image_settings; f.media_type = 'MULTI_LAYER_IMAGE'; f.file_format = 'OPEN_EXR_MULTILAYER'; f.color_depth = '16'; sc.render.filepath = str(WORK / 'grass.exr'); bpy.ops.render.render(write_still=True); p = passes(WORK / 'grass.exr'); g = lambda s, c: next(p[k] for k in p if k.endswith(f'{s}.{c}')); c = np.stack([g('Combined', q) for q in 'RGB'], -1).astype(np.float64); nr = np.stack([g('Normal', 'X'), g('Normal', 'Y')], -1).astype(np.float64)
    c = lum(c)[..., None] * .26 + c * .74; c *= (1 + .10 * noise(63, 1.8, 1, 10) + .04 * noise(64, 1.4, 6, 50))[..., None]; return c, nr * .55, None
store = WORK / 'ground'; store.mkdir(exist_ok=True); MAKE = dict(asphalt=asphalt, walk=walk, grass=grass, tile=tile, yard=yard, sand=sand, wood=wood)
for k in which:
    t = time.time(); c, h, up = MAKE[k](); nx, ny = (h[..., 0], h[..., 1]) if up is None else T.slope(h, .55 * up); c = c if up is None else c * clamp(1 - (blur(h, 3.) - h) * .10, .55, 1.12)[..., None]; c = clamp(c) * (LUM[k] / float(lum(clamp(c)).mean())); m = np.sqrt(nx ** 2 + ny ** 2 + 1); n = np.stack([nx / m, ny / m, 1 / m], -1) * .5 + .5; np.savez(store / f'{k}.npz', c=srgb(clamp(c)).astype(np.float32), n=n.astype(np.float32)); save(WORK / f'see-{k}.png', srgb(clamp(c)), 'zip'); print('made', k, round(time.time() - t, 1), 's', flush=True)
if 'write' in args:
    C, N = np.full((R * 2, R * 4, 3), .5, np.float32), np.full((R, R * 2, 3), .5, np.float32)
    for i, k in enumerate(NAMES): q = np.load(store / f'{k}.npz'); x, y = i % 4 * R, i // 4 * R; C[y:y + R, x:x + R] = q['c']; N[y // 2:y // 2 + R // 2, x // 2:x // 2 + R // 2] = half(q['n'])
    A = ROOT / 'src' / 'assets'; save(A / 'ground.webp', C, 'webp:84'); save(A / 'ground-small.webp', half(C), 'webp:80'); save(A / 'ground-relief.webp', N, 'webp:84')
print('done in', round(time.time() - T0, 1), 's')
