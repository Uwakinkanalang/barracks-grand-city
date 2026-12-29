# Models the feathers that Uwak's wings are made of, and those that drift through the air when he takes off.
#   blender --background --factory-startup --python tools/feathers.py -- src/assets/feathers.json [picture.png]
# Three kinds: long pointed flight feathers, broad ones for the inner wing, and small rounded ones that cover the arm. Each in three finenesses.
# A feather lies along y, one long, with its leading edge towards +x and its upper side towards +z. Everything is written in thousandths.
import bpy, bmesh, json, math, sys
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]
ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (v - a) / (b - a))))
def edge(kind, y):
    """How far the vane reaches at this height: towards the leading edge, and away from it. The widest feather is one wide."""
    tip = math.sqrt(max(0.0, 1 - max(0.0, (y - TIP[kind]) / (1 - TIP[kind])) ** 2.2))
    if kind == 'flight': return (0.03 + 0.33 * ease(0.05, 0.2, y) * (1 - 0.42 * ease(0.5, 0.72, y))) * tip, (0.03 + 0.62 * ease(0.06, 0.34, y) * (1 - 0.3 * ease(0.62, 0.95, y))) * tip
    if kind == 'wide': return (0.04 + 0.42 * ease(0.04, 0.24, y)) * tip, (0.04 + 0.52 * ease(0.04, 0.28, y)) * tip
    return (0.16 + 0.34 * ease(0.0, 0.3, y)) * tip, (0.16 + 0.34 * ease(0.0, 0.3, y)) * tip
TIP = {'flight': 0.6, 'wide': 0.74, 'covert': 0.55}; THICK = {'flight': 0.022, 'wide': 0.026, 'covert': 0.075}
# Where a feather is cut into rows: close together at the rounded tip, far apart along the middle.
ROWS = {'flight': ((0, 0.07, 0.16, 0.3, 0.58, 0.72, 0.82, 0.9, 0.955, 0.987, 1), (0, 0.18, 0.4, 0.72, 0.88, 0.97, 1), (0, 0.3, 0.85, 1)), 'wide': ((0, 0.07, 0.17, 0.3, 0.55, 0.76, 0.86, 0.935, 0.98, 1), (0, 0.2, 0.55, 0.84, 0.955, 1), (0, 0.3, 0.88, 1)), 'covert': ((0, 0.3, 0.6, 0.8, 0.92, 0.98, 1), (0, 0.5, 0.86, 1), (0, 0.65, 1))}
# Where the barbs have come apart a little: how high, on which side, how deep.
SPLIT = {'flight': ((0.47, -1, 0.3), (0.71, -1, 0.42), (0.83, 1, 0.3)), 'wide': ((0.58, -1, 0.26), (0.8, 1, 0.3)), 'covert': ((0.72, -1, 0.24),)}
def feather(kind, fine):
    across = {'flight': (-1, -0.5, 0, 0.55, 1), 'wide': (-1, -0.5, 0, 0.5, 1), 'covert': (-1, 0, 1)}[kind] if fine == 0 else (-1, 0, 1) if fine == 1 or kind != 'covert' else (-1, 1)
    ys = list(ROWS[kind][fine]); cut = {}
    if fine == 0:
        for y, s, d in SPLIT[kind]: ys += [y - 0.022, y, y + 0.004]; cut[y] = (s, d)
    ys = sorted(set(round(y, 4) for y in ys)); bm = bmesh.new(); uv = {}; grid = []
    for y in ys:
        lead, trail = edge(kind, y); row = []
        for u in across:
            s = 1 if u > 0 else -1; w = lead if u > 0 else trail
            if y in cut and cut[y][0] == s and abs(u) == 1: w *= 1 - cut[y][1]
            arch = THICK[kind] * (1 - abs(u) ** 1.6) * (0.35 + 0.65 * math.sin(min(1, y * 1.6) * math.pi / 2)); v = bm.verts.new((u * w, min(1, y + (0.012 if abs(u) == 1 and 0 < y < 1 else 0)), arch)); uv[v] = (u, y); row.append(v)
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for j in range(len(across) - 1): bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.verts.index_update()
    # The tip and the quill come to a point: corners that ended up in one place become one.
    seen, keep, at = {}, [], {}
    for v in bm.verts:
        k = tuple(round(c, 4) for c in v.co); i = seen.get(k)
        if i is None: i = seen[k] = len(keep); keep.append(v)
        at[v] = i
    tri = [[at[v] for v in f.verts] for f in bm.faces]; tri = [t for t in tri if len(set(t)) == 3]
    r = lambda x: int(round(x * 1000)); return {'pos': [r(c) for v in keep for c in v.co], 'uv': [r(c) for v in keep for c in uv[v]], 'idx': [i for t in tri for i in t]}
out = {k: [feather(k, f) for f in range(3)] for k in ('flight', 'wide', 'covert')}
json.dump(out, open(A[0], 'w'), separators=(',', ':'))
for k, l in out.items(): print(k, [len(f['idx']) // 3 for f in l], 'triangles', flush=True)
if len(A) > 1:
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; put = lambda o: (s.collection.objects.link(o), o)[1]; m = bpy.data.materials.new('f'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.02, 0.02, 0.035, 1); b.inputs['Roughness'].default_value = 0.35
    for i, (k, l) in enumerate(out.items()):
        for j, f in enumerate(l): me = bpy.data.meshes.new(k); p = f['pos']; me.from_pydata([Vector(p[n:n + 3]) / 1000 for n in range(0, len(p), 3)], [], [f['idx'][n:n + 3] for n in range(0, len(f['idx']), 3)]); me.materials.append(m); o = put(bpy.data.objects.new(k, me)); w = {'flight': 0.14, 'wide': 0.22, 'covert': 0.5}[k]; o.matrix_world = Matrix.Translation((i * 1.0 + j * 0.3, 0, 0)) @ Matrix.Diagonal((w, 1, 1, 1))
    w = s.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.7, 0.75, 0.8, 1); sun = put(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))); sun.data.energy = 5; sun.rotation_euler = (0.6, 0.5, 0)
    cam = put(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 3.1; cam.location = (1.35, 0.5, 5); s.camera = cam; s.render.engine = 'CYCLES'; s.cycles.samples = 16; s.render.resolution_x = 1200; s.render.resolution_y = 460; s.render.filepath = A[1]; bpy.ops.render.render(write_still=True)
