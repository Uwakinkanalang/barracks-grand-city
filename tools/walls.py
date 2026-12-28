# The walls of the city, modelled and weathered in Blender. Only a workshop: the game gets four pictures.
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P tools/walls.py -- <work folder> [layer,layer | all] [size]
# Every kind of wall (F in src/world/citymap.ts) is one tile of two windows by two floors, 512 units wide, in an atlas of 4 x 4 tiles.
# walls.webp: colour with the shade of every ledge and frame in it. walls-small.webp: the same for phones.
# After the layers are made: the same with 'none 1024 write' puts them together. 'paint' weathers again without rendering again.
# walls-relief.webp: red and green are the slope of the surface, blue is how matt it is. walls-glass.png: where there is glass.
# The windows stay exactly where src/render/textures.ts has them, because lamps, grilles and air conditioners are placed by them.
import bpy, os, sys, time
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(ROOT / 'tools'))
from weather import Tile, clamp, grow, half, lin, lum, passes, save, smooth, srgb
args = sys.argv[sys.argv.index('--') + 1:]; WORK = Path(args[0]); WORK.mkdir(parents=True, exist_ok=True); T0 = time.time()
GLASS, DARK, RIBBON, BLOCK, STUCCO, DECO, STONE, METAL, SIDING, SHOP, PLAIN, ROOF, GARAGE, BALCONY, YERO = range(15)
which = list(range(15)) if len(args) < 2 or args[1] == 'all' else [] if args[1] == 'none' else [int(q) for q in args[1].split(',')]; R = int(args[2]) if len(args) > 2 else 1024; S = 512
KINDS = ['paint', 'concrete', 'stone', 'alu', 'wood', 'sheet', 'glass', 'dark']

# ---------------------------------------------------------------- building blocks: x to the right, y DOWN, d toward the street, in tile units
class Shape:
    def __init__(s): s.v, s.f, s.c, s.k = [], [], [], []
    def quad(s, pts, col, kind):
        n = len(s.v); s.v += [(x * 0.01, -d * 0.01, (S - y) * 0.01) for x, y, d in pts]; s.f.append(tuple(range(n, n + len(pts)))); s.c.append(tuple(lin(col) if isinstance(col, str) else col)); s.k.append(KINDS.index(kind))
    def box(s, x, y, w, h, front, col, kind='paint', back=None, b=1.2, tilt=0.0):
        """A block with chamfered edges, seen from the street. tilt leans the lower edge out."""
        back = min(0, front) - 6 if back is None else back; b = min(b, w * 0.3, h * 0.3); X, Y = x + w, y + h; o = [(x, y), (x, Y), (X, Y), (X, y)]; i = [(x + b, y + b), (x + b, Y - b), (X - b, Y - b), (X - b, y + b)]; lean = lambda q: tilt * (q[1] - y) / h
        s.quad([(*q, front + lean(q)) for q in i], col, kind)
        for k in range(4): j = (k + 1) % 4; s.quad([(*o[k], front - b + lean(o[k])), (*o[j], front - b + lean(o[j])), (*i[j], front + lean(i[j])), (*i[k], front + lean(i[k]))], col, kind); s.quad([(*o[k], back), (*o[j], back), (*o[j], front - b + lean(o[j])), (*o[k], front - b + lean(o[k]))], col, kind)
    def wall(s, holes, col, kind='paint', d=0.0, deep=16):
        xs = sorted({0, S, *[q for h in holes for q in (h[0], h[0] + h[2])]}); ys = sorted({0, S, *[q for h in holes for q in (h[1], h[1] + h[3])]}); inside = lambda x, y: any(h[0] < x < h[0] + h[2] and h[1] < y < h[1] + h[3] for h in holes)
        for a, b in zip(xs, xs[1:]):
            for c, e in zip(ys, ys[1:]):
                if not inside((a + b) / 2, (c + e) / 2): s.quad([(a, c, d), (a, e, d), (b, e, d), (b, c, d)], col, kind)
        for x, y, w, h in holes: X, Y = x + w, y + h; [s.quad(q, col, kind) for q in ([(x, y, d), (x, y, d - deep), (x, Y, d - deep), (x, Y, d)], [(X, y, d - deep), (X, y, d), (X, Y, d), (X, Y, d - deep)], [(x, y, d - deep), (x, y, d), (X, y, d), (X, y, d - deep)], [(x, Y, d), (x, Y, d - deep), (X, Y, d - deep), (X, Y, d)])]
    def pane(s, x, y, w, h, d=-13, tilt=0.0): s.quad([(x, y, d), (x, y + h, d + tilt), (x + w, y + h, d + tilt), (x + w, y, d)], '#ffffff', 'glass')
    def frame(s, x, y, w, h, t, col, kind='alu', front=-7, bars=(), rails=()):
        """A window frame of thickness t just inside the opening, with the glass behind it. bars: (x, width), rails: (y, height)."""
        s.pane(x, y, w, h); s.box(x, y, t, h, front, col, kind, -16); s.box(x + w - t, y, t, h, front, col, kind, -16); s.box(x + t, y, w - t * 2, t, front - 0.5, col, kind, -16); s.box(x + t, y + h - t, w - t * 2, t, front - 0.5, col, kind, -16)
        for a, b in bars: s.box(a, y, b, h, front + 0.6, col, kind, -16)
        for a, b in rails: s.box(x + t, a, w - t * 2, b, front - 0.3, col, kind, -16)
    def rolled(s, x, y, w, h, fn, col, kind='sheet', nx=0, ny=0):
        """A sheet pressed into a shape: fn(x, y) says how far it stands out."""
        nx, ny = nx or 1, ny or 1; n = len(s.v); X = np.linspace(x, x + w, nx + 1); Y = np.linspace(y, y + h, ny + 1)
        for b in Y: s.v += [(a * 0.01, -fn(a, b) * 0.01, (S - b) * 0.01) for a in X]
        for j in range(ny):
            for i in range(nx): p = n + j * (nx + 1) + i; s.f.append((p, p + nx + 1, p + nx + 2, p + 1)); s.c.append(tuple(lin(col))); s.k.append(KINDS.index(kind))
cells = [(i * 256, j * 256, i * 2 + j) for i in range(2) for j in range(2)]; dice = np.random.default_rng(7)
wave = lambda x: 2.6 * np.sin(x / 16 * 2 * np.pi)

def model(l):
    s = Shape(); B = s.box
    if l == GLASS:
        s.wall([(x + 3, y + 3, 250, 204) for x, y, _ in cells], '#aab4bc', 'alu', -2, 12)
        for x, y, _ in cells: s.pane(x + 3, y + 3, 250, 204, -10); B(x + 4, y + 211, 248, 42, 1.5, '#5d6972', 'dark', b=2.5); B(x + 124, y, 8, 208, 5, '#dfe5ea', 'alu'); B(x - 4, y, 8, 256, 7, '#dfe5ea', 'alu'); B(x + 252, y, 8, 256, 7, '#dfe5ea', 'alu'); B(x, y + 205, 256, 5, 5, '#e8edf0', 'alu'); B(x, y - 1, 256, 5, 5, '#e8edf0', 'alu'); B(x, y + 254, 256, 5, 5, '#e8edf0', 'alu')
    elif l == DARK:
        s.wall([(x + 3, y + 26, 250, 226) for x, y, _ in cells], '#4d545c', 'dark', 0, 9)
        for x, y, _ in cells: s.pane(x + 3, y + 26, 250, 226, -5); [B(x + q, y + 26, 3, 226, -1, '#20262c', 'alu', b=0.6) for q in (62, 190)]; B(x + 2, y + 3, 252, 20, 2, '#565e67', 'dark', b=1.5); B(x + 1, y + 24, 254, 3, 4, '#8a949c', 'alu', b=0.8)
    elif l == RIBBON:
        s.wall([(0, y + 56, S, 122) for y in (0, 256)], '#e4e2dc', 'concrete', 0, 18)
        for y in (0, 256): s.pane(0, y + 56, S, 122); B(0, y + 56, S, 4, -6, '#8f979c', 'alu', b=0.8); B(0, y + 174, S, 4, -6, '#8f979c', 'alu', b=0.8); B(0, y + 178, S, 7, 9, '#efede7', 'concrete', b=2); B(0, y + 50, S, 5, 6, '#efede7', 'concrete', b=2)
        for x, y, _ in cells: [B(x + q, y + 56, 6, 122, -5, '#8f979c', 'alu', b=1) for q in (60, 188)]; B(x + 1.2, y + 187, 253.6, 61, 2.5, '#e8e6e0', 'concrete', b=2.4); B(x + 1.2, y - 6, 253.6, 54, 2.5, '#e8e6e0', 'concrete', b=2.4)
    elif l == BLOCK:
        s.wall([(x + 74, y + 62, 108, 138) for x, y, _ in cells], '#ddd8cb', 'paint', -1.6)
        for j in range(32):
            for i in range(-1, 16):
                x, y = i * 32 + (0 if j % 2 else 16), j * 16; X = x + 32
                for a, c, _ in cells: # cut back at the windows
                    if c + 58 < y + 8 < c + 202:
                        if a + 74 < X <= a + 74 + 32 and x < a + 74: X = a + 74
                        elif a + 182 - 32 <= x < a + 182 and X > a + 182: x = a + 182
                if any(a + 73 < (x + X) / 2 < a + 183 and c + 60 < y + 8 < c + 201 for a, c, _ in cells) or X - x < 3: continue
                g = 1 + 0.05 * (dice.random() - 0.5); B(x + 0.5, y + 0.5, X - x - 1, 15, 0.1 + dice.random() * 0.5, lin('#efebe0') * g, 'paint', -3, b=1.1)
        for x, y, _ in cells: B(x + 66, y + 46, 124, 13, 13, '#f3efe4', 'concrete', b=2); B(x + 60, y + 200, 136, 11, 9, '#f3efe4', 'concrete', b=2); s.frame(x + 74, y + 62, 108, 138, 6, '#cfd3d1', bars=[(x + 125, 6)], rails=[(y + 104, 5)])
    elif l == STUCCO:
        s.wall([(x + 58, y + 62, 140, 130) for x, y, _ in cells], '#f2efe8')
        for x, y, _ in cells: B(x + 48, y + 52, 10, 150, 4, '#fbfaf5', b=1.6); B(x + 198, y + 52, 10, 150, 4, '#fbfaf5', b=1.6); B(x + 48, y + 52, 160, 10, 4.4, '#fbfaf5', b=1.6); B(x + 44, y + 193, 168, 9, 9, '#fbfaf5', 'concrete', b=2); s.frame(x + 58, y + 62, 140, 131, 6, '#f1f1ee', bars=[(x + 125, 6)])
    elif l == DECO:
        s.wall([(x + 54, y + 48, 148, 140) for x, y, _ in cells], '#f7f4ec')
        for x, y, _ in cells:
            B(x, y + 28, 256, 6, 12, '#fcfaf3', b=2); B(x, y + 34, 256, 7, 16, '#fcfaf3', b=2.5); B(x, y + 206, 256, 9, 4, '#a5cdd0', b=2); B(x, y + 217, 256, 3, 2.5, '#fcfaf3', b=1); s.frame(x + 54, y + 48, 148, 140, 5, '#f0ece2', bars=[(x + 126, 4)], rails=[(y + 76 + k * 28, 3) for k in range(4)]); B(x + 48, y + 188, 160, 8, 8, '#fcfaf3', 'concrete', b=2)
            for q in (14, 232): [B(x + q + k * 4, y + 45, 3, 158, 4, '#ece8dd', b=1.3) for k in range(3)]
    elif l == STONE:
        s.wall([(x + 84, y + 42, 88, 164) for x, y, _ in cells], '#a59c88', 'stone', -3)
        for j in range(12):
            h = S / 12; y = j * h; x = -32 if j % 2 else 0; row = []
            while x < S: w = 64; row.append((x, w)); x += w
            for x, w in row:
                a, b = x, x + w
                for c, e, _ in cells:
                    if e + 22 < y + h / 2 < e + 220: a = c + 184 if c + 72 <= a < c + 184 else a; b = c + 72 if c + 72 < b <= c + 184 else b
                if b - a > 4: g = 1 + 0.16 * (dice.random() - 0.5); k = 0.5 + dice.random() * 2.2; B(a + 0.8, y + 0.8, b - a - 1.6, h - 1.6, k, lin('#e2dccd') * g * np.array([1, 1 - 0.02 * dice.random(), 1 - 0.07 * dice.random()]), 'stone', -6, b=2.6)
        for x, y, _ in cells: B(x + 72, y + 36, 12, 172, 6, '#d6cebb', 'stone', b=2); B(x + 172, y + 36, 12, 172, 6, '#d6cebb', 'stone', b=2); B(x + 66, y + 23, 124, 15, 10, '#efe9da', 'stone', b=3); B(x + 118, y + 17, 20, 24, 13, '#efe9da', 'stone', b=3); B(x + 64, y + 206, 128, 12, 11, '#e6dfcd', 'stone', b=3); s.frame(x + 84, y + 42, 88, 164, 6, '#6a604f', 'wood', bars=[(x + 125, 5)], rails=[(y + 100, 5)])
    elif l in (METAL, YERO):
        col = '#dadfe1' if l == METAL else '#f1efea'; hole = (70, 40, 120, 66); lap = lambda x, y: wave(x) + 1.6 * (1 - (y % 256) / 256)
        if l == YERO: s.rolled(0, 0, S, 256, lap, col, nx=192, ny=2); s.rolled(0, 256, S, 255.99, lap, col, nx=192, ny=2)
        else:
            x, y, w, h = hole
            for a, b, c, e in [(0, 0, S, y), (0, y, x, h), (x + w, y, S - x - w, h), (0, y + h, S, 255.99 - y - h), (0, 256, S, 255.99)]: s.rolled(a, b, c, e, lap, col, nx=max(6, int(c * 0.375)), ny=2)
            s.frame(*hole, 5, '#7d8589', front=2, bars=[(128, 5)]); B(64, 33, 132, 7, 9, '#c3c9cb', 'alu', b=1.5); B(64, 106, 132, 5, 7, '#c3c9cb', 'alu', b=1.5)
        for y in (10, 128, 266, 384): [B(x + 2.4, y, 3.2, 3.2, 4.6 + 1.6, '#9a9a94', 'alu', 0, b=1) for x in range(0, S, 32)]
    elif l == SIDING:
        s.wall([(x + 70, y + 66, 116, 112) for x, y, _ in cells], '#f3f0e6')
        for x, y, _ in cells:
            for a, b, w, h in [(62, 58, 132, 8), (62, 66, 8, 112), (186, 66, 8, 112)]: B(x + a, y + b, w, h, 4, '#e9e4d6', b=1.6)
            B(x + 58, y + 178, 140, 9, 8, '#e9e4d6', 'concrete', b=2); s.quad([(x + 70, y + 66, -15), (x + 70, y + 178, -15), (x + 186, y + 178, -15), (x + 186, y + 66, -15)], '#1c2224', 'dark')
            for a in (70, 124, 182): B(x + a, y + 66, 4 if a != 124 else 8, 112, -3, '#6b5a48', 'wood', -16, b=1)
            B(x + 70, y + 66, 116, 4, -2.4, '#6b5a48', 'wood', -16, b=1); B(x + 70, y + 174, 116, 4, -2.4, '#6b5a48', 'wood', -16, b=1)
            for k in range(9): [(s.pane(x + q, y + 70 + k * 11.6, 50, 9.2, -11, 6), B(x + q, y + 78.8 + k * 11.6, 50, 1.6, -4.6, '#9fb2b2', 'alu', -7, b=0.5)) for q in (74, 132)]
    elif l == SHOP:
        s.wall([(x + 9, y + 74, 238, 152) for x, y, _ in cells], '#3a3733', 'dark')
        for x, y, _ in cells: B(x, y, 256, 60, 5, '#2b2925', 'dark', b=2); B(x, y + 58, 256, 6, 9, '#8d877c', 'alu', b=1.5); B(x + 6, y + 6, 244, 46, 6.2, '#312e2a', 'dark', b=1.5); s.frame(x + 9, y + 74, 238, 152, 5, '#33302d', bars=[(x + 125, 6)]); B(x, y + 229, 256, 27, 3, '#5b534a', 'stone', b=1.5); B(x + 4, y + 226, 248, 5, 7, '#8d877c', 'alu', b=1.5); B(x + 119, y + 140, 3, 34, -1, '#c9ccce', 'alu', -6, b=1); B(x + 134, y + 140, 3, 34, -1, '#c9ccce', 'alu', -6, b=1); [B(x + q, y + 64, 9, 166, 4, '#45413c', 'dark', b=1.5) for q in (0, 247)]
    elif l == PLAIN: s.wall([], '#ecebe6')
    elif l == ROOF:
        s.wall([], '#8b8a86', 'concrete'); [s.rolled(0, y, S, 63.9, lambda a, b, y=y: 1.2 * (1 - (b - y) / 64), '#8b8a86', 'concrete', 1, 2) for y in range(0, S, 64)]
    elif l == GARAGE:
        s.wall([(x + 14, y + 44, 228, 212) for x, y, _ in cells], '#b9b4aa', 'concrete')
        for x, y, _ in cells:
            s.rolled(x + 14, y + 44, 228, 204, lambda a, b, y=y: -9 + 2.4 * np.abs(np.sin((b - y - 44) / 17 * np.pi)) ** 0.7, '#7a7f81', nx=1, ny=96); B(x + 14, y + 246, 228, 10, -4, '#8f9496', 'alu', -14, b=1.5); [B(x + q, y + 44, 8, 212, -2, '#6a6e70', 'alu', -14, b=1.5) for q in (14, 234)]; B(x + 8, y + 30, 240, 15, 7, '#c6c1b7', 'concrete', b=2.5); B(x + 118, y + 224, 20, 12, -4, '#55585a', 'alu', -10, b=1.5)
    elif l == BALCONY:
        s.wall([(x + 40, y + 34, 176, 190) for x, y, _ in cells], '#ece4d6')
        for x, y, _ in cells: s.frame(x + 40, y + 34, 176, 190, 6, '#f1ede4', bars=[(x + 125, 7)], rails=[(y + 128, 3)]); B(x, y + 246, 256, 10, 11, '#f0eadf', 'concrete', b=2.5); B(x + 34, y + 26, 188, 8, 6, '#f4eee3', 'concrete', b=2); B(x + 210, y + 118, 3, 26, -2, '#b9bcbc', 'alu', -8, b=1)
    return s

# ---------------------------------------------------------------- two renders of each: what it is, and how the open sky lights it
sc = bpy.context.scene; [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('THREADS', 9)); sc.render.film_transparent = False; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.2; sc.cycles.use_adaptive_sampling = False
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 5.12; cam.location = (2.56, -5, 2.56); cam.rotation_euler = (np.pi / 2, 0, 0); sc.collection.objects.link(cam); sc.camera = cam
world = bpy.data.worlds.new('sky'); sc.world = world; world.use_nodes = True; W = world.node_tree; bg = next(n for n in W.nodes if n.type == 'BACKGROUND'); geo, sep, ramp = W.nodes.new('ShaderNodeNewGeometry'), W.nodes.new('ShaderNodeSeparateXYZ'), W.nodes.new('ShaderNodeMapRange'); W.links.new(geo.outputs['Incoming'], sep.inputs[0]); W.links.new(sep.outputs['Z'], ramp.inputs[0]); ramp.inputs[1].default_value = 0.8; ramp.inputs[2].default_value = -0.9; ramp.inputs[3].default_value = 0.45; ramp.inputs[4].default_value = 1.35; W.links.new(ramp.outputs[0], bg.inputs[0]) # brighter from above
def material(name, glass=False, white=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; [t.nodes.remove(n) for n in list(t.nodes)]; out, dif = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse'); dif.inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    if not white: a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'tint'; t.links.new(a.outputs[0], dif.inputs[0])
    if glass: e, add = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeAddShader'); t.links.new(dif.outputs[0], add.inputs[0]); t.links.new(e.outputs[0], add.inputs[1]); t.links.new(add.outputs[0], out.inputs[0])
    else: t.links.new(dif.outputs[0], out.inputs[0])
    return m
MATS = [material(k, k == 'glass') for k in KINDS]; CLAY = material('clay', white=True)
for i, m in enumerate(MATS): m.pass_index = i + 1
vl = bpy.context.view_layer
def render(name, size, samples, bounces, clay):
    vl.material_override = CLAY if clay else None; sc.cycles.samples = samples; sc.cycles.max_bounces = bounces; sc.cycles.diffuse_bounces = bounces; sc.render.resolution_x = sc.render.resolution_y = size; sc.render.resolution_percentage = 100; sc.cycles.use_denoising = clay
    vl.use_pass_diffuse_color = vl.use_pass_normal = vl.use_pass_emit = vl.use_pass_material_index = vl.use_pass_position = not clay; f = sc.render.image_settings; f.media_type = 'IMAGE' if clay else 'MULTI_LAYER_IMAGE'; f.file_format = 'OPEN_EXR' if clay else 'OPEN_EXR_MULTILAYER'; f.color_depth = '32'; p = str(WORK / f'{name}.exr'); sc.render.filepath = p; bpy.ops.render.render(write_still=True); return passes(p)
def shoot(l):
    s = model(l); me = bpy.data.meshes.new('wall'); me.from_pydata(s.v, [], s.f); [me.materials.append(m) for m in MATS]; me.polygons.foreach_set('material_index', s.k); sheets = [KINDS[k] == 'sheet' for k in s.k]; me.polygons.foreach_set('use_smooth', sheets); a = me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', np.concatenate([np.tile([*c, 1.0], len(f)) for c, f in zip(s.c, s.f)]).astype(np.float32)); me.update(); obs = []
    for i in (-1, 0, 1):
        for j in (-1, 0, 1): o = bpy.data.objects.new('wall', me); o.location = (i * 5.12, 0, j * 5.12); sc.collection.objects.link(o); obs.append(o)
    a, b = render(f'a{l}', R, 20, 0, False), render(f'b{l}', 512, 40, 2, True); [bpy.data.objects.remove(o) for o in obs]; bpy.data.meshes.remove(me)
    find = lambda d, *ends: next(d[k] for k in d if any(k.endswith(e) for e in ends)); P = lambda d, n, q='XYZ': np.stack([find(d, f'{n}.{c}') for c in q], -1)
    nr = P(a, 'Normal'); out = dict(col=np.stack([find(a, f'{n}.{c}') for n, c in [(next(k.rsplit('.', 1)[0] for k in a if 'iff' in k and k.lower().rsplit('.', 1)[0].replace(' ', '').endswith(('diffcol', 'diffusecolor'))), c) for c in 'RGB']], -1), n=np.stack([nr[..., 0], nr[..., 2], -nr[..., 1]], -1), glass=clamp(find(a, 'Emit.R', 'Emission.R')), kind=np.rint(find(a, 'IndexMA.X', 'Material Index.X', 'Material Index.V', 'IndexMA.V')).astype(int) - 1, d=-find(a, 'Position.Y') * 100, light=b[next(k for k in b if k.endswith('R'))]); return out

# ---------------------------------------------------------------- weather: everything below repeats without a seam
T = Tile(R, S); noise, blur, drip, slope = T.noise, T.blur, T.drip, T.slope
# How old each wall looks: dirt, drips under ledges, bare patches, cracks, grain of the surface.
AGE = {GLASS: (.25, .25, 0, 0), DARK: (.25, .3, 0, 0), RIBBON: (.8, .9, 0, .35), BLOCK: (1, 1, .7, .4), STUCCO: (.75, .8, .35, .5), DECO: (.6, .75, .25, .3), STONE: (1.1, .8, 0, .2), METAL: (.8, .5, 0, 0), SIDING: (.85, .95, .5, .5), SHOP: (.5, .4, 0, 0), PLAIN: (.8, 0, 0, .35), ROOF: (1.3, 0, 0, .8), GARAGE: (1, .6, 0, .3), BALCONY: (.8, .9, .35, .4), YERO: (.9, .4, 0, 0)}
PANE = {GLASS: ('#9db6c6', '#6c8698'), DARK: ('#5c7183', '#33424f'), DECO: ('#8fb0ba', '#557783'), STONE: ('#7f95a2', '#435865'), SIDING: ('#a5bcc0', '#6d868c'), SHOP: ('#6d8290', '#33434d'), BALCONY: ('#86a0ae', '#465b68')}
HOLES = {GLASS: (5, 200), DARK: (26, 226), RIBBON: (56, 122), BLOCK: (68, 128), STUCCO: (62, 130), DECO: (48, 140), STONE: (42, 164), METAL: (40, 66), SIDING: (70, 104), SHOP: (74, 152), BALCONY: (34, 190)}
MEAN = {}  # brightness of the bare wall before and after, to keep every street as light as it was
def finish(l, p):
    dirt, runs, chips, cracks = AGE[l]; kind, d, g = p['kind'], p['d'], p['glass']; up = np.repeat(np.repeat(p['light'], R // 512, 0), R // 512, 1) if R > 512 else p['light']; up = blur(up, .5) if R > 512 else up
    col = p['col'].copy(); wall = g < .5; flat = np.median(up[wall & (np.abs(d) < 3)]) if (wall & (np.abs(d) < 3)).any() else np.median(up); shade = clamp(up / flat, .12, 1.25)
    is_ = lambda *k: np.isin(kind, [KINDS.index(q) for q in k]).astype(float); mineral, metal, sheet = is_('paint', 'concrete', 'stone'), is_('alu', 'dark'), is_('sheet'); s = l * 100
    big, mid, fine, grain = noise(s + 1, 1.8, 1, 24), noise(s + 2, 1.5, 6, 90), noise(s + 3, .9, 40, 380), noise(s + 4, .2, 150, R / 2)
    # paint: never one even colour
    v = 1 + mineral * (.030 * big + .022 * mid + .016 * fine + .018 * grain) + sheet * (.03 * big + .02 * fine) + metal * (.015 * fine); warm = .014 * noise(s + 5, 2, 1, 12) * mineral
    col *= v[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - 1.3 * warm], -1)
    # bare patches where the paint has come off, with the grey underneath, and hairline cracks
    h = mineral * (.10 * mid + .10 * fine + .06 * grain); ch = np.zeros((R, R)); cr = np.zeros((R, R))
    if chips: q = .55 * noise(s + 6, 1.7, 3, 160) + .5 * noise(s + 7, 1.2, 1, 5); ch = smooth(2.02 - .3 * chips, 2.10 - .3 * chips, q) * is_('paint'); col = col * (1 - ch[..., None]) + lin('#a9a497') * (1 + .08 * fine + .06 * grain)[..., None] * ch[..., None]; rim = clamp(blur(ch, 1.2) * (1 - ch) * 2); col *= (1 - .22 * rim)[..., None]; h -= ch * .8
    if cracks: q = np.abs(noise(s + 8, 1.9, 2, 60)); here = smooth(.9, 1.7, noise(s + 9, 1.6, 1, 4)); w = .016 * (1 + .5 * noise(s + 10, 1, 4, 40)); cr = clamp(1 - q / np.maximum(w, .004)) * here * is_('paint', 'concrete') * min(1, cracks * 1.6); col *= (1 - .5 * cr)[..., None]; h -= cr * .8
    # rain: dirt under every ledge, more in some columns than in others
    lip = clamp((np.roll(d, 2 * R // S, 0) - d - 2) / 6) * (1 - g); c1, c2 = noise(s + 11, .9, 4, 90, 1, 60), noise(s + 12, .5, 30, 160, 1, 60); src = lip * clamp(.35 + .5 * c1 + .28 * c2); long_, short = drip(src, 46), drip(lip * clamp(.5 + .5 * c2), 9); run = clamp(long_ * .75 + short * .4) * (1 - g) * runs
    col *= (1 - run * .34)[..., None] * np.stack([np.ones((R, R)), 1 - .03 * run, 1 - .10 * run], -1)
    fold = clamp((.97 - shade) * 1.9); film = clamp(fold * (.75 + .35 * mid) + .10 * clamp(big + .4 * mid - .8)) * dirt; col *= (1 - .34 * film * (1 - g))[..., None] * np.stack([np.ones((R, R)), 1 - .04 * film, 1 - .12 * film], -1)
    if l in (METAL, YERO): # rust runs from the nails and the laps, and eats the ridges here and there
        lap = np.zeros((R, R)); [lap.__setitem__(slice(int(y * R / S), int(y * R / S) + 5), 1.) for y in (0, 256)]; nail = grow((metal > .5) * 1., 1); q = noise(s + 13, 1.5, 3, 120, 1, 2.4); a = 1.0 if l == YERO else .55; ru = clamp(drip(clamp(nail * (noise(s + 14, 1, 2, 30) > .1) + lap * clamp(.2 + c1)), 60) * a * .8 + smooth(1.5 - .6 * a, 2.6 - .6 * a, q + .5 * big) * a) * sheet; ru *= .75 + .25 * clamp(1 + fine * .6); k = ru[..., None]; col = col * (1 - .85 * k) + lin('#8a4a24') * (1 + .25 * mid + .12 * grain)[..., None] * .85 * k; h += ru * (.2 * fine + .15 * grain)
    if l in (METAL, YERO, GARAGE): dip = np.where(sheet > .5, d - np.median(d[sheet > .5]), 0); col *= (1 + clamp(dip * .055, -.2, .12) + sheet * p['n'][..., 0] * .22)[..., None] # ridges catch the light and valleys do not, from any distance
    if l == ROOF: seam = np.zeros((R, R)); [seam.__setitem__(slice(int(y * R / S) - 1, int(y * R / S) + 3), 1.) for y in range(8, S, 64)]; q = noise(s + 15, 2.1, 1, 14); wetold = smooth(.5, .7, q); ring = clamp(1 - np.abs(q - .6) / .12); col *= (1 - .12 * wetold - .10 * ring + .09 * grain * .6 + .05 * fine)[..., None]; h += .3 * grain
    if l == GARAGE: scuff = sheet * clamp(noise(s + 16, 1.0, 6, 200, .25, 6) - 1.2) * .5; col = col * (1 - .3 * scuff[..., None]) + .3 * scuff[..., None] * lin('#c9ccc9')
    out = col * (shade ** .85)[..., None]
    # glass: sky above, street below; the frame throws a little shade on it
    if l in HOLES: top, bottom = (lin(q) for q in PANE.get(l, ('#7e97a8', '#4c6373'))); y0, hh = HOLES[l]; t = clamp((((np.arange(R) + .5) * S / R) % 256 - y0) / hh)[:, None, None]; gl = (top * (1 - t) + bottom * t) * (.55 + .45 * clamp(shade * 1.25))[..., None] * (1 + .03 * big)[..., None]; out = out * (1 - g[..., None]) + gl * g[..., None]
    bare = (g < .5) & (ch < .5); had = {GLASS: '#8d99a3', DARK: '#4d545c', RIBBON: '#dddbd5', BLOCK: '#e6e2d7', STUCCO: '#efece5', DECO: '#f3f0e8', STONE: '#dad4c5', METAL: '#bcc0c1', SIDING: '#eeebe1', SHOP: '#3d3a35', PLAIN: '#ecebe6', ROOF: '#85847f', GARAGE: '#908f8a', BALCONY: '#e7dfd1', YERO: '#cdc9c1'}[l]; k = float(lum(lin(had)) / np.median(lum(out)[bare])); k = min(max(k, .8), 1.35); out = np.where(g[..., None] > .5, out, out * k); MEAN[l] = k
    n = p['n'] / np.maximum(np.linalg.norm(p['n'], axis=-1, keepdims=True), 1e-6); n[g > .5] = (0, 0, 1); a, b = slope(h * (1 - g), 1.1); nx, ny = n[..., 0] + a, n[..., 1] + b; m = np.sqrt(nx ** 2 + ny ** 2 + np.maximum(n[..., 2], .05) ** 2); matt = clamp(.9 * mineral + .42 * metal + .5 * sheet + .7 * is_('wood') + .12 * film + .35 * ch * 0 - .10 * run * mineral + .02 * fine, .2, 1)
    return clamp(srgb(clamp(out))), np.stack([nx / m * .5 + .5, ny / m * .5 + .5, matt], -1), (g > .5) * 1.
store = WORK / 'tiles'; store.mkdir(exist_ok=True)
for l in which:
    t = time.time(); f = WORK / f'raw{l}.npz'
    if f.exists() and 'again' not in args and f.stat().st_mtime > Path(__file__).stat().st_mtime - 1e9 and 'paint' in args: p = dict(np.load(f))
    else: p = shoot(l); np.savez(f, **{k: v.astype(np.int8 if k == 'kind' else np.float16) for k, v in p.items()}); p = dict(np.load(f))
    p = {k: v.astype(np.float64 if k != 'kind' else int) for k, v in p.items()}; c, r, g = finish(l, p); np.savez(store / f'{l}.npz', c=c.astype(np.float32), r=r.astype(np.float32), g=g.astype(np.float32)); save(WORK / f'see{l}.png', np.concatenate([c, r], 1), 'zip'); print('layer', l, 'glass', round(float(g.mean()), 3), 'lift', round(MEAN[l], 2), round(time.time() - t, 1), 's', flush=True)
if all((store / f'{l}.npz').exists() for l in range(15)) and R == 1024 and 'write' in args:
    C, N, G = np.ones((R * 4, R * 4, 3), np.float32) * .9, np.ones((R * 2, R * 2, 3), np.float32) * .5, np.zeros((R * 2, R * 2), np.float32)
    for l in range(15): q = np.load(store / f'{l}.npz'); x, y = (l % 4) * R, (l // 4) * R; C[y:y + R, x:x + R] = q['c']; w = R // 2; N[y // 2:y // 2 + w, x // 2:x // 2 + w] = half(q['r']); G[y // 2:y // 2 + w, x // 2:x // 2 + w] = half(q['g']) > .5
    A = ROOT / 'src' / 'assets'; save(A / 'walls.webp', C, 'webp:90'); save(A / 'walls-small.webp', half(C), 'webp:86'); save(A / 'walls-relief.webp', N, 'webp:86'); save(A / 'walls-glass.png', G, 'zip')
print('done in', round(time.time() - T0, 1), 's')
