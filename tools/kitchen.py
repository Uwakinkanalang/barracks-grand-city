# Models everything that belongs in a kitchen, in Blender:
#   blender --background --factory-startup --python tools/kitchen.py -- <folder> [preview]
# Then `node tools/kitchen.mjs <folder>` packs the result into src/assets/kitchen.bin.
# Shapes are written the way the game sees them: x to the right, y up, z towards the viewer, in metres.
import bpy, bmesh, json, math, os, random, sys
import numpy as np
from mathutils import Matrix, Vector, noise
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; ONLY = A[2].split(',') if len(A) > 2 else None; os.makedirs(OUT, exist_ok=True)
pi, sin, cos, rad = math.pi, math.sin, math.cos, math.radians
B = lambda x, y, z: Vector((x, -z, y))
def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mixc(a, b, t): t = max(0.0, min(1.0, t)); return tuple(p + (q - p) * t for p, q in zip(a, b))
def sm(a, b, v): t = max(0.0, min(1.0, (v - a) / (b - a))); return t * t * (3 - 2 * t)
def nz(p, s, k=0): return noise.noise(Vector((p[0] * s + k * 7.3, p[1] * s + k * 3.1, p[2] * s - k * 5.7)))
parts = []; FLOOR = [None]  # food on a plate has nothing below this height
def add(bm, color, rough=0.6, metal=0.0, tint=None, smooth=38, rot=None, at=None):
    """Turn a mesh into a finished part. `tint(p, n, c)` may shade every corner; `rot` (x, y, z degrees) and `at` place the whole part."""
    if rot or at:
        m = Matrix.Identity(4)
        if rot: m = Matrix.Rotation(rad(rot[1]), 4, 'Z') @ Matrix.Rotation(rad(rot[0]), 4, 'X') @ Matrix.Rotation(-rad(rot[2]), 4, 'Y')
        bm.transform(Matrix.Translation(B(*(at or (0, 0, 0)))) @ m)
    if FLOOR[0] is not None: bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < FLOOR[0] for v in f.verts)], context='FACES')
    bm.normal_update(); me = bpy.data.meshes.new('part'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.set_sharp_from_angle(angle=rad(smooth)); o = bpy.data.objects.new('part', me); bpy.context.collection.objects.link(o); paint(o, color, rough, metal, tint); parts.append(o); return o
def paint(o, color, rough=0.6, metal=0.0, tint=None):
    me = o.data; c0 = hexc(color); at = me.color_attributes.get('C') or me.color_attributes.new('C', 'FLOAT_COLOR', 'POINT'); r = 0.785 + 0.215 * rough if metal else 0.78 * rough
    for i, v in enumerate(me.vertices): p = (v.co.x, v.co.z, -v.co.y); n = (v.normal.x, v.normal.z, -v.normal.y); at.data[i].color = (*(tint(p, n, c0) if tint else c0), r)
def rbox(cx, cy, cz, hx, hy, hz, r=0.004, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bm.transform(Matrix.Translation(B(cx, cy, cz)) @ Matrix.Diagonal((hx, hz, hy, 1)))
    if r: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r, hx * .98, hy * .98, hz * .98), segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    return bm
def lathe(prof, seg=32, cx=0, cy=0, cz=0, wob=None):
    """Spin a profile of (radius, height) round the upright axis."""
    bm = bmesh.new(); rings = []
    for r, y in prof:
        if r < 1e-6: rings.append([bm.verts.new(B(cx, cy + y, cz))]); continue
        ring = []
        for k in range(seg): a = k / seg * 2 * pi; q = r * (wob(a, r, y) if wob else 1); ring.append(bm.verts.new(B(cx + cos(a) * q, cy + y, cz + sin(a) * q)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            q = [a[k % len(a)], a[(k + 1) % len(a)], b[(k + 1) % len(b)], b[k % len(b)]]; u = []; [u.append(v) for v in q if v not in u]
            if len(u) > 2: bm.faces.new(u)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return bm
def tube(pts, r, sides=8, cap=True):
    bm = bmesh.new(); P = [Vector(p) for p in pts]; n = len(P); R = r if isinstance(r, (list, tuple)) else [r] * n; rings = []; up = Vector((0.13, 0.97, 0.21)).normalized()
    for i in range(n):
        t = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); s = t.cross(up); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = s.cross(t).normalized(); up = u; ring = []
        for k in range(sides): a = k / sides * 2 * pi; q = P[i] + (s * cos(a) + u * sin(a)) * R[i]; ring.append(bm.verts.new(B(*q)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides): bm.faces.new([a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]])
    if cap: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return bm
def blob(cx, cy, cz, rx, ry, rz, sub=3, f=None):
    """A round lump; `f(d)` stretches it in each direction d."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for v in bm.verts: d = (v.co.x, v.co.z, -v.co.y); k = f(d) if f else 1; k = k if isinstance(k, tuple) else (k, k, k); v.co = B(cx + d[0] * rx * k[0], cy + d[1] * ry * k[1], cz + d[2] * rz * k[2])
    return bm
def cut(o, bm):
    """Take the shape `bm` out of the part `o`."""
    me = bpy.data.meshes.new('cut'); bm.normal_update(); bm.to_mesh(me); bm.free(); c = bpy.data.objects.new('cut', me); bpy.context.collection.objects.link(c); m = o.modifiers.new('cut', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; apply(o); bpy.data.objects.remove(c)
def apply(o): dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); o.modifiers.clear(); o.data = me; me.shade_smooth(); me.set_sharp_from_angle(angle=rad(38))
def fuse(objs, cell, faces, color, rough=0.5, tint=None, rounds=6):
    """Melt several lumps into one skin."""
    for o in objs: parts.remove(o)
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object
    m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = cell; m = o.modifiers.new('s', 'SMOOTH'); m.factor = 0.6; m.iterations = rounds; apply(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, faces / max(1, sum(len(p.vertices) - 2 for p in o.data.polygons))); apply(o); o.data.set_sharp_from_angle(angle=rad(80))
    for a in list(o.data.color_attributes): o.data.color_attributes.remove(a)
    paint(o, color, rough, 0, tint); parts.append(o); return o
def leafy(cx, cy, cz, w, l, curl, color, rot, tint=None, thick=0.0016):
    bm = bmesh.new(); U, W = 9, 6; g = []
    for i in range(U + 1):
        t = i / U; row = []
        for j in range(W + 1): s = j / W * 2 - 1; half = w * (0.16 + 0.84 * sin(pi * min(1, t * 0.86 + 0.1)) ** 0.8) * (0.25 if t < 0.25 else 1); x = s * half; row.append(bm.verts.new(B(x, l * t, curl * t * t + abs(s) ** 1.6 * 0.012 + 0.006 * sin(t * 17 + s * 5) * abs(s))))
        g.append(row)
    for a, b in zip(g, g[1:]):
        for j in range(W): bm.faces.new([a[j], a[j + 1], b[j + 1], b[j]])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return add(bm, color, 0.55, 0, tint, 60, rot, (cx, cy, cz))

# ------------------------------------------------------------------ what food is made of
PLATE, PLATE_RIM = '#f3f1ea', '#2f6f78'
def plate(r=0.128, y=0): add(lathe([(0, 0.004), (r * .56, 0.004), (r * .6, 0), (r * .66, 0.003), (r * .97, 0.019), (r, 0.0225), (r * .985, 0.0245), (r * .7, 0.0125), (r * .6, 0.0095), (0, 0.0095)], 40, 0, y), PLATE, 0.22, 0, lambda p, n, c: hexc(PLATE_RIM) if r * .925 < math.hypot(p[0], p[2]) < r * .975 and n[1] > 0.2 else c, 50)
def bowl(r=0.088): add(lathe([(0, 0.006), (r * .5, 0.006), (r * .5, 0), (r * .56, 0), (r * .58, 0.007), (r * .84, 0.028), (r, 0.066), (r * .985, 0.069), (r * .955, 0.066), (r * .8, 0.031), (r * .5, 0.0125), (0, 0.0115)], 40), '#f3f1ea', 0.22, 0, lambda p, n, c: hexc('#2f6f78') if p[1] > 0.056 and math.hypot(p[0], p[2]) > r * .93 else c, 50)
def rice(cx, cy, cz, rx, ry, rz, grains=130, color='#f6f2e4', seed=1, dark=None, bits=None):
    R = random.Random(seed); lump = lambda d: 1 + 0.07 * noise.noise(Vector(d) * 3.1 + Vector((seed, 0, 0))) + 0.035 * noise.noise(Vector(d) * 9)
    add(blob(cx, cy, cz, rx, ry, rz, 3, lump), color, 0.62, 0, lambda p, n, c: mixc(c, hexc(dark or '#cfc6ac'), 0.55 * sm(-0.1, 0.55, nz(p, 170, seed))), 80)
    bm = bmesh.new()
    for k in range(grains):
        a = R.random() * 2 * pi; u = R.random() ** 0.7; d = Vector((cos(a) * math.sqrt(1 - u * u), u, sin(a) * math.sqrt(1 - u * u))); q = lump(tuple(d)) * 1.005; t = Matrix.Translation(B(cx + d.x * rx * q, cy + d.y * ry * q, cz + d.z * rz * q)) @ Matrix.Rotation(R.random() * 6.3, 4, Vector((R.random() - .5, R.random() - .5, R.random() - .5)).normalized()); bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.0011, radius2=0.0008, depth=0.0062, matrix=t)
    add(bm, color, 0.5, 0, lambda p, n, c: mixc(c, hexc(dark or '#d9d0b6'), 0.6 * (nz(p, 60, 3) + .3)), 80)
    for n, col, s in bits or []:
        bm = bmesh.new()
        for k in range(n): a = R.random() * 2 * pi; u = 0.25 + 0.75 * R.random(); d = Vector((cos(a) * math.sqrt(1 - u * u), u, sin(a) * math.sqrt(1 - u * u))); t = Matrix.Translation(B(cx + d.x * rx * 1.03, cy + d.y * ry * 1.05, cz + d.z * rz * 1.03)) @ Matrix.Rotation(R.random() * 6.3, 4, Vector((R.random(), R.random(), R.random())).normalized()); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=s, radius2=s, depth=s * 0.9, matrix=t)
        add(bm, col, 0.5, smooth=30)
def egg_fried(cx, cy, cz, r=0.05, seed=0):
    edge = lambda a: r * (1 + 0.13 * sin(a * 3 + seed) + 0.07 * sin(a * 5 + 1.7 * seed) + 0.03 * sin(a * 11)); add(lathe([(0, 0.0015), (0.7, 0.0008), (0.97, 0), (1.0, 0.0025), (0.93, 0.0052), (0.72, 0.0052), (0.5, 0.0075), (0.3, 0.009), (0, 0.009)], 44, cx, cy, cz, lambda a, q, y: edge(a)), '#fbf8ee', 0.32, 0, lambda p, n, c: mixc(c, hexc('#b9762f'), 0.75 * sm(0.9, 1.06, math.hypot(p[0] - cx, p[2] - cz) / edge(math.atan2(p[2] - cz, p[0] - cx))) * (0.6 + nz(p, 90))), 80)
    add(blob(cx + r * .1, cy + 0.009, cz - r * .05, r * .39, 0.0125, r * .39, 3), '#f6a417', 0.2, 0, lambda p, n, c: mixc(c, hexc('#ffc53d'), max(0, n[1]) * .5), 80)
def garnish(cx, cy, cz, n, seed, color='#4c8f3c', spread=0.05, s=0.0034):
    R = random.Random(seed); bm = bmesh.new()
    for k in range(n): a = R.random() * 6.3; d = spread * math.sqrt(R.random()); bmesh.ops.create_cone(bm, cap_ends=False, segments=8, radius1=s, radius2=s, depth=0.003, matrix=Matrix.Translation(B(cx + cos(a) * d, cy + R.random() * 0.004, cz + sin(a) * d)) @ Matrix.Rotation(R.random() * 2.4, 4, 'X') @ Matrix.Rotation(R.random() * 2.4, 4, 'Y'))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0009); add(bm, color, 0.5, smooth=30)
def tray(w, d, color='#f0f0ec'): o = add(rbox(0, 0.011, 0, w, 0.011, d, 0.009, 3), color, 0.45); cut(o, rbox(0, 0.021, 0, w - 0.011, 0.014, d - 0.011, 0.008, 3)); paint(o, color, 0.45)
def fish_body(cx, cy, cz, L, tint, rough=0.3, puff=1):
    """A whole fish lying on its side, head to the left."""
    def f(d): u = d[0]; w = (1 - 0.62 * sm(0.0, 1.0, u)) * (1 - 0.1 * sm(-0.6, -1, u)); return (1, w * (0.95 + 0.05 * u) * puff, w)
    body = add(blob(cx, cy, cz, L * .42, L * .078, L * .17, 4, f), '#ffffff', rough, 0, tint, 80); tail = bmesh.new(); pts = [(0.36, 0.022), (0.44, 0.05), (0.535, 0.135), (0.5, 0.05), (0.485, 0), (0.5, -0.05), (0.535, -0.135), (0.44, -0.05), (0.36, -0.022)]; tail.faces.new([tail.verts.new(B(cx + x * L, cy, cz + z * L)) for x, z in pts]); bmesh.ops.triangulate(tail, faces=tail.faces[:]); bmesh.ops.solidify(tail, geom=tail.faces[:], thickness=0.004); bmesh.ops.recalc_face_normals(tail, faces=tail.faces[:]); tail.transform(Matrix.Translation((0, 0, 0.002))); add(tail, '#ffffff', rough, 0, tint, 30)
    for s, a, b, h in [(-1, -0.12, 0.14, 0.06), (1, 0.05, 0.2, 0.04)]: fin = bmesh.new(); fin.faces.new([fin.verts.new(B(cx + x * L, cy, cz + z * L)) for x, z in [(a, s * 0.13), (a + 0.05, s * (0.16 + h)), (b, s * (0.12 + h * .5)), (b + 0.02, s * 0.1)]]); bmesh.ops.triangulate(fin, faces=fin.faces[:]); bmesh.ops.solidify(fin, geom=fin.faces[:], thickness=0.003); bmesh.ops.recalc_face_normals(fin, faces=fin.faces[:]); add(fin, '#ffffff', rough, 0, tint, 30)
    add(blob(cx - L * .32, cy + L * .058 * puff, cz - L * .03, L * .02, L * .012, L * .02, 2), '#e9e4d0', 0.15); add(blob(cx - L * .32, cy + L * .0665 * puff, cz - L * .03, L * .011, L * .006, L * .011, 2), '#0c0c0e', 0.08); return body
def noodles(cx, cy, cz, r, h, n, color, seed=4, thick=0.0027, pts=30):
    R = random.Random(seed)
    for k in range(n):
        a = R.random() * 6.3; q = [];  da = (0.34 + R.random() * .3) * R.choice([1, -1]); d = r * (0.15 + 0.8 * R.random()); up = R.random()
        for i in range(pts): a += da * (0.8 + 0.5 * R.random()); d += (R.random() - .5) * r * .24; d = max(r * .06, min(r, d)); top = h * (1 - (d / r) ** 2.2); q.append((cx + cos(a) * d, cy + 0.003 + top * (0.55 + 0.45 * up) + R.random() * 0.005, cz + sin(a) * d))
        for _ in range(2): q = [q[0]] + [tuple((q[i - 1][e] + 2 * q[i][e] + q[i + 1][e]) / 4 for e in range(3)) for i in range(1, len(q) - 1)] + [q[-1]]
        add(tube(q, thick, 5), color, 0.36, 0, lambda p, nn, c: mixc(c, hexc('#a8712c'), 0.5 * (nz(p, 40, seed) + .25)), 80)
crust = lambda p, n, c: mixc(c, hexc('#8a4c1c'), 0.6 * (nz(p, 45) + 0.35))
def toast(cx, cy, cz, rot, tilt=0, s=1):
    bm = bmesh.new(); prof = [(-.052, -.05), (.052, -.05), (.056, -.042), (.053, .018), (.06, .034), (.05, .052), (.03, .06), (0, .058), (-.03, .06), (-.05, .052), (-.06, .034), (-.053, .018), (-.056, -.042)]; f = bm.faces.new([bm.verts.new(B(x * s, 0, z * s)) for x, z in prof]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, 0.0125)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.bevel(bm, geom=[q for q in bm.edges if abs((q.verts[0].co - q.verts[1].co).z) < 1e-5], offset=0.003, segments=2, profile=.5, affect='EDGES'); bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4]); bmesh.ops.subdivide_edges(bm, edges=[q for q in bm.edges if q.calc_length() > 0.02], cuts=2, use_grid_fill=True)
    add(bm, '#dfa65c', 0.8, 0, lambda p, n, c: mixc(hexc('#e2b26c') if abs(n[1]) > .8 else hexc('#9a5a24'), hexc('#a9682c'), 0.8 * sm(-.05, .45, nz(p, 38))), 40, (tilt, rot, 0), (cx, cy, cz))

# ------------------------------------------------------------------ the kitchen itself
I = {}
def item(f): I[f.__name__] = f; return f
STEEL = '#c4c8ca'
brushed = lambda p, n, c: tuple(v * (1 + 0.035 * nz((p[0] * 26, p[1] * 0.4, p[2] * 26), 9)) for v in c)
@item
def fridge():
    o = add(rbox(0, 0.94, -0.03, 0.36, 0.91, 0.3, 0.018, 3), '#8e9499', 0.45, 1); cut(o, rbox(0, 1.255, 0.04, 0.318, 0.535, 0.32, 0.012, 2)); cavity = lambda p: abs(p[0]) < 0.3185 and 0.719 < p[1] < 1.7905 and p[2] > -0.281; paint(o, '#8e9499', 0.45, 1); at = o.data.color_attributes['C']
    for i, v in enumerate(o.data.vertices):
        if cavity((v.co.x, v.co.z, -v.co.y)): at.data[i].color = (*hexc('#f1f4f5'), 0.78 * 0.35)
    for k, y in enumerate([0.955, 1.215, 1.475]): add(rbox(0, y, 0.0, 0.314, 0.004, 0.262, 0.002, 1), '#cfe3e6', 0.12); add(rbox(0, y, 0.262, 0.314, 0.008, 0.006, 0.003, 1), '#f7fafb', 0.3)
    for s in (-1, 1): add(rbox(s * 0.158, 0.83, 0.0, 0.15, 0.092, 0.255, 0.012, 2), '#dbe7ea', 0.2); add(rbox(s * 0.158, 0.905, 0.257, 0.085, 0.009, 0.005, 0.003, 1), '#aebbc0', 0.3)
    add(rbox(0, 1.775, 0.1, 0.13, 0.008, 0.05, 0.004, 1), '#ffffff', 0.2)
    add(rbox(0, 0.36, 0.3, 0.356, 0.325, 0.03, 0.012, 3), STEEL, 0.34, 1, brushed); add(tube([(-0.25, 0.6, 0.325), (-0.25, 0.6, 0.362), (-0.235, 0.6, 0.372), (0.235, 0.6, 0.372), (0.25, 0.6, 0.362), (0.25, 0.6, 0.325)], 0.0095, 10), '#d5d8da', 0.25, 1)
    for x in (-0.3, 0.3): add(rbox(x, 0.015, 0.1, 0.03, 0.015, 0.03, 0.004, 1), '#1c1d1f', 0.7); add(rbox(x, 0.015, -0.24, 0.03, 0.015, 0.03, 0.004, 1), '#1c1d1f', 0.7)
@item
def fridgedoor():  # hinged at x 0, closed towards -x, its outside towards +z
    X = -0.36; add(rbox(X, 1.27, 0.03, 0.356, 0.57, 0.03, 0.012, 3), STEEL, 0.34, 1, brushed); add(rbox(X, 1.255, 0.0, 0.312, 0.528, 0.012, 0.008, 2), '#f1f4f5', 0.4); add(rbox(X, 1.255, 0.0035, 0.335, 0.548, 0.006, 0.003, 1), '#7d8488', 0.7)
    add(tube([(X - 0.3, 0.86, 0.057), (X - 0.3, 0.86, 0.094), (X - 0.3, 0.876, 0.104), (X - 0.3, 1.424, 0.104), (X - 0.3, 1.44, 0.094), (X - 0.3, 1.44, 0.057)], 0.0095, 10), '#d5d8da', 0.25, 1); add(rbox(X + 0.24, 1.76, 0.061, 0.045, 0.012, 0.0015, 0.001, 1), '#5a6166', 0.4)
    for y in (0.79, 1.12, 1.45): add(rbox(X, y, -0.05, 0.3, 0.006, 0.045, 0.003, 1), '#e3ecee', 0.25); add(rbox(X, y + 0.035, -0.092, 0.3, 0.032, 0.004, 0.003, 1), '#d4e4e8', 0.15); [add(rbox(X + s * 0.297, y + 0.03, -0.05, 0.004, 0.03, 0.044, 0.002, 1), '#d4e4e8', 0.15) for s in (-1, 1)]
    def bottle(x, y, r, h, body, cap, label): add(lathe([(0, 0), (r * .92, 0), (r, 0.006), (r, h * .58), (r * .9, h * .68), (r * .38, h * .84), (r * .34, h * .93), (0, h * .93)], 18, X + x, y, -0.05), body, 0.16); add(lathe([(0, h * .9), (r * .42, h * .9), (r * .42, h), (0, h)], 14, X + x, y, -0.05), cap, 0.4); add(lathe([(r * 1.02, h * .16), (r * 1.02, h * .48)], 18, X + x, y, -0.05), label, 0.6)
    bottle(-0.2, 0.797, 0.034, 0.25, '#2a1510', '#c23a2a', '#e8c23a'); bottle(-0.11, 0.797, 0.031, 0.2, '#b5261a', '#f2f0ea', '#f4efe2'); bottle(0.02, 0.797, 0.033, 0.24, '#d9e6da', '#3a7a4a', '#5f9e58'); bottle(0.2, 0.797, 0.04, 0.27, '#e9e2c4', '#2f5f8f', '#2f5f8f'); bottle(0.16, 1.127, 0.028, 0.15, '#d99a22', '#1f1f1f', '#fff3c4'); bottle(0.08, 1.127, 0.028, 0.14, '#5a7a2f', '#e7e2d2', '#e7e2d2')
    for x in (-0.22, -0.13): add(lathe([(0, 0), (0.03, 0), (0.034, 0.004), (0.034, 0.055), (0.03, 0.062), (0, 0.062)], 18, X + x, 1.127, -0.05), '#b0462a' if x < -0.2 else '#e0b252', 0.2); add(lathe([(0, 0.06), (0.035, 0.06), (0.035, 0.078), (0, 0.078)], 18, X + x, 1.127, -0.05), '#d8b23a', 0.35, 1)
@item
def pan():  # on its base, handle towards the cook
    add(lathe([(0, 0), (0.1, 0), (0.108, 0.004), (0.138, 0.04), (0.14, 0.044), (0.137, 0.0455), (0.132, 0.042), (0.104, 0.0085), (0.098, 0.006), (0, 0.0055)], 44), '#232427', 0.42, 0, lambda p, n, c: mixc(hexc('#3b3d41'), c, 1) if math.hypot(p[0], p[2]) > .1 else tuple(v * (0.86 + 0.1 * sin(math.hypot(p[0], p[2]) * 900)) for v in c), 40)
    add(tube([(0, 0.036, 0.13), (0, 0.044, 0.165), (0, 0.054, 0.2)], [0.009, 0.0075, 0.0085], 10), '#a9adb0', 0.3, 1); add(tube([(0, 0.053, 0.193), (0, 0.058, 0.22), (0, 0.067, 0.28), (0, 0.073, 0.335), (0, 0.0745, 0.35)], [0.011, 0.0135, 0.0125, 0.014, 0.009], 12), '#1a1a1c', 0.55)
@item
def pot():
    add(lathe([(0, 0), (0.1, 0), (0.107, 0.005), (0.11, 0.012), (0.11, 0.115), (0.1125, 0.118), (0.1125, 0.121), (0.1075, 0.121), (0.106, 0.014), (0.1, 0.008), (0, 0.008)], 40), '#b9bec1', 0.24, 1); add(lathe([(0.1125, 0.121), (0.1115, 0.1255), (0.085, 0.138), (0.03, 0.147), (0, 0.148)], 40), '#c5cacd', 0.2, 1); add(lathe([(0, 0.145), (0.008, 0.148), (0.007, 0.158), (0.017, 0.166), (0.017, 0.173), (0, 0.176)], 18), '#17181a', 0.5)
    for s in (-1, 1): add(tube([(s * 0.108, 0.092, -0.03), (s * 0.135, 0.095, -0.028), (s * 0.142, 0.096, 0), (s * 0.135, 0.095, 0.028), (s * 0.108, 0.092, 0.03)], 0.006, 8), '#17181a', 0.5)
@item
def spatula():  # held at the origin, blade away along +z
    add(tube([(0, 0, -0.1), (0, 0.001, -0.05), (0, 0, 0.04), (0, -0.004, 0.13)], [0.0075, 0.009, 0.008, 0.0062], 10), '#9c6a3c', 0.6, 0, lambda p, n, c: mixc(c, hexc('#6f4522'), .5 * (nz((p[0], p[1], p[2] * .1), 300) + .3))); b = add(rbox(0, -0.008, 0.18, 0.032, 0.0028, 0.055, 0.0025, 2), '#9c6a3c', 0.6)
    for x in (-0.013, 0, 0.013): cut(b, rbox(x, -0.008, 0.185, 0.0024, 0.02, 0.03, 0))
    paint(b, '#a8743f', 0.6)
@item
def hob():  # laid on the counter
    add(rbox(0, 0.006, 0, 0.29, 0.006, 0.235, 0.004, 2), '#101113', 0.12); add(rbox(0, 0.004, 0, 0.294, 0.004, 0.239, 0.003, 1), '#9ea3a6', 0.3, 1)
    for x in (-0.14, 0.14):
        for z in (-0.095, 0.075):
            r = 0.043 if (x < 0) == (z < 0) else 0.033; add(lathe([(0, 0.012), (r + .012, 0.012), (r + .012, 0.015), (r, 0.018), (r, 0.025), (r * .9, 0.028), (0, 0.029)], 24, x, 0, z), '#2b2d30', 0.5, 1); add(lathe([(0, 0.0275), (r * .74, 0.0275), (r * .72, 0.0325), (0, 0.034)], 20, x, 0, z), '#17181a', 0.6)
        for q in (0, 1): z0 = -0.095 if q else 0.075; [add(rbox(x + cos(a) * 0.062, 0.041, z0 + sin(a) * 0.062, 0.028, 0.0045, 0.0045, 0.002, 1), '#1d1e20', 0.7, rot=None) if abs(sin(a)) < .5 else add(rbox(x + cos(a) * 0.062, 0.041, z0 + sin(a) * 0.05, 0.0045, 0.0045, 0.028, 0.002, 1), '#1d1e20', 0.7) for a in (0, pi / 2, pi, 1.5 * pi)]
        for s in (-1, 1): add(rbox(x + s * 0.094, 0.036, -0.01, 0.0045, 0.006, 0.17, 0.002, 1), '#1d1e20', 0.7)
        for z in (-0.178, -0.01, 0.158): add(rbox(x, 0.036, z, 0.094, 0.006, 0.0045, 0.002, 1), '#1d1e20', 0.7)
        for s in (-1, 1): [add(rbox(x + s * 0.094, 0.021, z, 0.006, 0.01, 0.006, 0.002, 1), '#1d1e20', 0.7) for z in (-0.17, 0.15)]
    for x in (-0.17, -0.06, 0.06, 0.17): add(lathe([(0, 0.012), (0.0165, 0.012), (0.0155, 0.028), (0.013, 0.031), (0, 0.031)], 20, x, 0, 0.2), '#c9cdd0', 0.3, 1); add(rbox(x, 0.0325, 0.2, 0.0025, 0.004, 0.013, 0.001, 1), '#8a8f92', 0.35, 1)
@item
def ricecooker():
    add(lathe([(0, 0), (0.1, 0), (0.112, 0.008), (0.122, 0.05), (0.122, 0.13), (0.115, 0.152), (0.112, 0.155)], 40), '#eeece6', 0.3); add(lathe([(0.1125, 0.155), (0.114, 0.16), (0.108, 0.178), (0.07, 0.196), (0, 0.202)], 40), '#e4e2dc', 0.28); add(lathe([(0.1135, 0.152), (0.1155, 0.1555), (0.1135, 0.159)], 40), '#a9aeb1', 0.25, 1); add(rbox(0, 0.207, 0, 0.032, 0.01, 0.014, 0.006, 2), '#2a2b2d', 0.4); add(rbox(0, 0.07, 0.117, 0.036, 0.034, 0.012, 0.006, 2), '#2a2b2d', 0.35); add(rbox(0, 0.058, 0.13, 0.009, 0.008, 0.005, 0.002, 1), '#d9dcde', 0.3); add(blob(-0.016, 0.086, 0.129, 0.0035, 0.0035, 0.002, 2), '#ff8a2a', 0.2); add(blob(0.016, 0.086, 0.129, 0.0035, 0.0035, 0.002, 2), '#5a2a1a', 0.3)
@item
def board():
    grain = lambda p, n, c: mixc(c, hexc('#8a5a30'), .55 * (nz((p[0] * .12, p[1], p[2]), 120) + .35)); o = add(rbox(0, 0.009, 0, 0.18, 0.009, 0.12, 0.006, 2), '#c08c55', 0.55); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.011, radius2=0.011, depth=0.06, matrix=Matrix.Translation(B(0.155, 0.009, 0))); cut(o, bm); paint(o, '#c08c55', 0.55, 0, grain)
    k = bmesh.new(); pts = [(-0.02, 0), (0.15, 0.0), (0.142, -0.012), (0.115, -0.026), (0.06, -0.032), (-0.02, -0.032)]; k.faces.new([k.verts.new(B(x, 0, z)) for x, z in pts]); bmesh.ops.triangulate(k, faces=k.faces[:]); bmesh.ops.solidify(k, geom=k.faces[:], thickness=0.0016); bmesh.ops.recalc_face_normals(k, faces=k.faces[:]); add(k, '#d6dadc', 0.18, 1, smooth=20, rot=(0, 18, 0), at=(-0.06, 0.0205, 0.045)); add(rbox(-0.075, 0.004, -0.015, 0.055, 0.0075, 0.0105, 0.005, 2), '#1b1b1d', 0.45, rot=(0, 18, 0), at=(-0.06, 0.0205, 0.045))

# ------------------------------------------------------------------ groceries
@item
def eggs():
    add(rbox(0, 0.014, 0, 0.125, 0.014, 0.053, 0.008, 3), '#b9b2a4', 0.95, 0, lambda p, n, c: tuple(v * (1 + .12 * nz(p, 240)) for v in c)); [add(lathe([(0.0235, 0.0), (0.0275, 0.012), (0.0255, 0.013), (0.021, 0.002)], 14, x, 0.026, z), '#aea798', 0.95) for x in (-.1, -.05, 0, .05, .1) for z in (-.025, .025)]
    for i, x in enumerate((-.1, -.05, 0, .05, .1)):
        for z in (-.025, .025): add(blob(x, 0.04, z, 0.0205, 0.027, 0.0205, 3, lambda d: (1 - .1 * d[1], 1, 1 - .1 * d[1])), '#d9a878' if (i + (z > 0)) % 3 else '#e6bd92', 0.5, 0, lambda p, n, c: mixc(c, hexc('#b98352'), .35 * sm(.1, .5, nz(p, 400))), 80)
@item
def bread():
    prof = [(-.055, 0), (.055, 0), (.058, .01), (.055, .065), (.064, .084), (.052, .106), (.03, .114), (0, .116), (-.03, .114), (-.052, .106), (-.064, .084), (-.055, .065), (-.058, .01)]
    def slab(z0, z1, dz=0): bm = bmesh.new(); f = bm.faces.new([bm.verts.new(B(x, y, z0)) for x, y in prof]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, -(z1 - z0), 0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.bevel(bm, geom=[q for q in bm.edges if abs(q.verts[0].co.y - q.verts[1].co.y) < 1e-5], offset=.0025, segments=2, profile=.5, affect='EDGES'); bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4]); return bm
    col = lambda p, n, c: mixc(hexc('#f0dcae'), hexc('#dcbf85'), .8 * (nz(p, 130) + .4)) if abs(n[2]) > .8 else mixc(hexc('#b8702e'), hexc('#7d4318'), .7 * sm(.03, .12, p[1]) + .3 * nz(p, 40)); add(slab(-0.12, 0.05), '#c98a48', 0.85, 0, col, 35); [add(slab(z, z + .012), '#c98a48', 0.85, 0, col, 35, (t, 0, 0), (0, .001 + (z + .012) * sin(rad(t)), 0)) for z, t in ((.056, 1), (.074, 5), (.094, 11))]
@item
def ricebag():
    def f(d): k = max(abs(d[0]), abs(d[1]), abs(d[2])); q = 1 / k ** .72; e = 1 - .22 * sm(.7, 1, abs(d[1]) * q); return (q * .86 * e, q * .9, q * .8 * (1 - .75 * sm(.62, 1.05, abs(d[1]) * q)))
    seam = lambda p, n, c: hexc('#b8322a') if .075 < p[1] < .165 and abs(p[0]) < .062 and p[2] > 0 else (hexc('#e9b93a') if .165 <= p[1] < .178 or .062 < p[1] <= .075 else mixc(c, hexc('#cfcabb'), .6 * (nz(p, 60) + .3))); add(blob(0, 0.108, 0, 0.082, 0.116, 0.052, 6, lambda d: tuple(q * (1 + .035 * noise.noise(Vector(d) * 4)) for q in f(d))), '#f1ede1', 0.5, 0, seam, 70); add(rbox(0, 0.216, 0, 0.066, 0.011, 0.004, 0.002, 1), '#ddd7c8', 0.5); m = parts[0].modifiers.new('d', 'DECIMATE'); m.ratio = .16; apply(parts[0])
@item
def chicken():
    tray(0.115, 0.085); L = [add(blob(0, .06, 0, .068, .042, .055, 3), '#ffffff'), add(blob(-.045, .062, 0, .04, .034, .044, 3), '#ffffff')]
    for s in (-1, 1): L += [add(blob(.045, .054, s * .042, .036, .026, .022, 3), '#ffffff'), add(tube([(.06, .055, s * .042), (.088, .06, s * .026), (.1, .064, s * .018)], [.016, .009, .0085], 10), '#ffffff'), add(tube([(-.05, .06, s * .046), (-.02, .05, s * .062), (.0, .047, s * .054)], [.012, .011, .008], 10), '#ffffff')]
    fuse(L, .0042, 1500, '#f0c9a4', .38, lambda p, n, c: mixc(mixc(c, hexc('#e79a86'), .7 * sm(-.05, .45, nz(p, 22))), hexc('#f7e2b8'), .6 * sm(0, .5, nz(p, 30, 5))))
@item
def beef():
    tray(0.105, 0.075, '#26282a'); fat = lambda p, n, c: mixc(mixc(c, hexc('#6f1712'), .6 * (nz(p, 30) + .3)), hexc('#f0ddd0'), sm(.34, .5, abs(noise.noise(Vector((p[0] * 55, p[1] * 20, p[2] * 26))) + .25 * nz(p, 120))))
    for x, y, z, r, s in ((-.018, .024, -.006, 12, 1), (.02, .037, .01, -20, .86)): add(blob(0, 0, 0, .066 * s, .0125, .047 * s, 4, lambda d: (1 + .14 * noise.noise(Vector((d[0] * 1.4, 0, d[2] * 1.4))), 1 / max(.45, abs(d[1])) ** .6, 1 + .16 * noise.noise(Vector((d[0] * 1.6, 3, d[2] * 1.6))))), '#a8261d', 0.3, 0, fat, 80, (3 * s, r, 0), (x, y, z))
silver = lambda p, n, c: mixc(mixc(hexc('#cfd6d6'), hexc('#4a6472'), sm(.0, -.045, p[2])), hexc('#f1f2ec'), .7 * sm(.012, .04, p[2]) + .16 * (sin(p[0] * 420) * sin(p[2] * 420 + p[0] * 200)))
@item
def fish(): tray(0.165, 0.07, '#dfe6ea'); fish_body(0, .036, 0, .3, silver, .22)
@item
def noodlepack():
    wave = lambda p, n, c: tuple(v * (.86 + .16 * sin(p[0] * 330 + 2.2 * sin(p[2] * 95))) for v in c); add(rbox(0, .024, 0, .085, .02, .058, .012, 4), '#ecc65e', .5, 0, wave)
    R = random.Random(8)
    for k in range(20): z = -.05 + .1 * k / 19; add(tube([(-.082 + .164 * i / 20, .0445 + .0022 * sin(i * 1.3 + k), z + .003 * sin(i * 1.15 + k * 2.1)) for i in range(21)], .002, 4), '#f0cf6e', .45)
    add(rbox(0, .024, 0, .026, .0245, .0615, .01, 3), '#c23a2c', .4, 0, lambda p, n, c: hexc('#f6efdc') if abs(p[0]) < .015 and abs(p[2]) < .03 and n[1] > .5 else c)
@item
def greens():  # a cabbage and three carrots
    CX, CY, CZ, R0 = -.058, .072, -.004, .07; rib = lambda p, n, c: mixc(mixc(c, hexc('#5f9a3e'), .7 * (nz(p, 26) + .4)), hexc('#e6efc4'), .85 * sm(.82, .98, abs(cos(4.5 * math.atan2(p[2] - CZ, p[0] - CX) + 1.6 * nz(p, 18)))) * sm(.02, .055, math.hypot(p[0] - CX, p[2] - CZ))); add(blob(CX, CY, CZ, R0, R0 * .94, R0, 4, lambda d: 1 + .025 * noise.noise(Vector(d) * 3)), '#a9cc72', .5, 0, rib, 80)
    for k in range(6):
        a0 = k / 6 * 2 * pi + .3; bm = bmesh.new(); g = []
        for i in range(8):
            t = i / 7; el_ = -1.25 + t * 1.95; row = []
            for j in range(9): s = j / 8 * 2 - 1; az = a0 + s * .82 * sin(pi * min(1, .22 + t * .72)) / max(.42, cos(el_ * .8)); q = R0 * (1.05 + .05 * (k % 2) + .1 * t ** 3 + .045 * abs(s) ** 3 * (1 + sin(t * 19 + k)) + .02 * noise.noise(Vector((s * 2, t * 4, k)))); row.append(bm.verts.new(B(CX + cos(az) * cos(el_) * q, max(.002, CY + sin(el_) * q * .96), CZ + sin(az) * cos(el_) * q)))
            g.append(row)
        for u, v in zip(g, g[1:]): [bm.faces.new([u[j], u[j + 1], v[j + 1], v[j]]) for j in range(8)]
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.0018); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); add(bm, '#7fb254', .5, 0, lambda p, n, c, a0=a0: mixc(mixc(c, hexc('#3f7a2c'), .8 * sm(.05, .13, p[1])), hexc('#e6efc4'), .8 * sm(.0085, .003, abs((p[0] - CX) * -sin(a0) + (p[2] - CZ) * cos(a0)))), 80)
    for i, (x, z, t, s) in enumerate(((.052, .062, -8, 1), (.084, .055, 5, .92), (.068, .058, -2, .96))):
        y = .015 if i < 2 else .037; turn = lambda f, x=x, y=y, z=z, t=t, s=s: (x + sin(rad(t)) * f * s, y, z - cos(rad(t)) * f * s); add(tube([turn(-.002), turn(.004), turn(.035), turn(.075), turn(.11), turn(.12), turn(.123)], [.001, .004, .0085, .012, .0145, .0115, .005], 12), '#ee7d1f', .5, 0, lambda p, n, c: tuple(v * (1 + .1 * sin(p[2] * 520 + 2 * nz(p, 60))) for v in c), 70)
        for j in (-2, -1, 0, 1, 2): e = turn(.12); add(tube([e, (e[0] + .005 * j, e[1] + .012, e[2] - .024), (e[0] + .011 * j, e[1] + .02 + .003 * j * j, e[2] - .055)], [.0024, .0019, .0008], 5), '#4c8f3c', .5)
@item
def cola():
    add(lathe([(0, .004), (.022, .004), (.0245, 0), (.0275, .003), (.033, .012), *[(.033, .012 + .091 * i / 26) for i in range(1, 27)], (.0275, .114), (.0268, .1175), (.0255, .118), (.0245, .1145), (0, .1145)], 32), '#d8431c', .24, 1, lambda p, n, c: hexc('#cfd3d5') if p[1] > .1055 or p[1] < .008 else (hexc('#ffb020') if abs(p[1] - .056 - .02 * sin(math.atan2(p[2], p[0]) * 2)) < .0085 else (hexc('#f6f2e6') if abs(p[1] - .056 - .02 * sin(math.atan2(p[2], p[0]) * 2)) < .0125 else c)), 40); add(rbox(.004, .1158, 0, .009, .0008, .006, .0006, 1), '#b8bcbf', .3, 1)
@item
def milk():
    add(rbox(0, .073, 0, .037, .073, .037, .0025, 2), '#f6f7f5', .4, smooth=30); add(rbox(0, .024, 0, .0373, .024, .0373, .0025, 2), '#2d6cae', .4, smooth=30); [add(rbox(s * .0372 * (1 - q), .098, s * .0372 * q, .0004 if q == 0 else .02, .017, .0004 if q else .02, 0), '#2d6cae', .4) for s in (-1, 1) for q in (0, 1)]; bm = bmesh.new(); q = [bm.verts.new(B(*p)) for p in ((-.037, .146, .037), (.037, .146, .037), (.037, .146, -.037), (-.037, .146, -.037), (-.037, .182, 0), (.037, .182, 0))]; [bm.faces.new([q[i] for i in f]) for f in ((0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4))]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); add(bm, '#2d6cae', .4, smooth=20); add(rbox(0, .19, 0, .037, .01, .0018, .001, 1), '#f6f7f5', .4)
@item
def apples():
    for x, y, z, r, a in ((-.036, .034, .012, .036, 0), (.036, .034, .02, .035, 2), (.004, .033, -.038, .034, 4), (.0, .087, .0, .035, 1)):
        add(lathe([(0, r * -.72), (r * .22, r * -.86), (r * .6, r * -.8), (r * .93, r * -.35), (r, r * .1), (r * .86, r * .58), (r * .5, r * .84), (r * .2, r * .78), (0, r * .6)], 26, x, y, z), '#b3201c', .22, 0, lambda p, n, c, a=a, x=x, z=z: mixc(c, hexc('#e8b03a'), .8 * sm(.05, .6, noise.noise(Vector((cos(math.atan2(p[2] - z, p[0] - x) + a), p[1] * 9, 2 + a))) + .1 * nz(p, 200))), 70); add(tube([(x, y + r * .58, z), (x + .002, y + r * .95, z + .001), (x + .005, y + r * 1.15, z + .002)], .0014, 5), '#4a3018', .7)

# ------------------------------------------------------------------ dishes
@item
def eggtoast(): plate(); FLOOR[0] = .0085; toast(-.024, .0105, .012, 14); toast(.03, .0225, -.024, -24, 4); egg_fried(-.03, .0245, .02, .04, 1); garnish(-.01, .025, .03, 12, 3, spread=.036)
@item
def sinangag(): bowl(); FLOOR[0] = .014; rice(0, .046, 0, .078, .04, .078, 190, '#efdfae', 3, '#b9883c', [(46, '#b9742a', .0026), (34, '#4c8f3c', .0028)])
def adobo_piece(x, y, z, rot, s):
    low = FLOOR[0]; FLOOR[0] = None
    L = [add(blob(0, 0, 0, .034 * s, .02 * s, .024 * s, 3), '#ffffff'), add(tube([(.02 * s, 0, 0), (.05 * s, .003, .004), (.064 * s, .004, .004)], [.015 * s, .008 * s, .0065 * s], 10), '#ffffff')]; o = fuse(L, .0032, 700, '#7b3a14', .16, lambda p, n, c: mixc(mixc(c, hexc('#3a1708'), .75 * (nz(p, 48) + .35)), hexc('#b8661f'), .55 * sm(.12, .5, nz(p, 30, 6))), 4); o.data.transform(Matrix.Translation(B(x, y, z)) @ Matrix.Rotation(rad(rot), 4, 'Z')); FLOOR[0] = low
@item
def adobo():
    plate(); FLOOR[0] = .0085; add(lathe([(0, .0125), (.06, .0125), (.066, .0105), (.06, .0095)], 34, .022, 0, .018, lambda a, r, y: 1 + .16 * sin(a * 3 + 1) + .07 * sin(a * 7)), '#4a1f0b', .08); rice(-.05, .013, -.028, .046, .036, .043, 90, seed=5); adobo_piece(.03, .03, .028, -20, 1); adobo_piece(.045, .029, -.03, 35, .92); adobo_piece(-.012, .031, .058, 150, .86); garnish(.03, .046, .02, 16, 7, spread=.036); add(rbox(-.004, .048, .012, .017, .0008, .006, .0006, 1), '#4d6a35', .5, rot=(0, 30, 0), at=(.02, 0, 0))
@item
def tapsilog():
    plate(.134); FLOOR[0] = .0085; rice(-.05, .013, -.03, .044, .036, .042, 90, '#f0e2b8', 6, '#b98d48', [(14, '#b9742a', .0024)]); egg_fried(.044, .0115, -.036, .043, 3); R = random.Random(5)
    for k in range(9): a = R.random() * 3; x, z = -.028 + .009 * k + R.random() * .01, .036 + R.random() * .022; add(blob(0, 0, 0, .029, .0052, .0115, 3, lambda d, k=k: (1, 1.2 / max(.4, abs(d[1])) ** .5, 1 + .3 * noise.noise(Vector((d[0] * 3, k, 0))))), '#5b2413', .3, 0, lambda p, n, c: mixc(mixc(c, hexc('#2c100a'), .7 * (nz(p, 70) + .35)), hexc('#8f4524'), .5 * sm(.1, .5, nz(p, 90, 3))), 80, (R.random() * 24 - 12, 60 + a * 25, R.random() * 24 - 12), (x, .018 + .0065 * (k % 3), z))
    for x, z in ((.066, .034), (.074, .012), (.052, .056)): add(lathe([(0, 0), (.0165, 0), (.0175, .002), (.0165, .004), (0, .004)], 20, x, .0172, z), '#d8402a', .22, 0, lambda p, n, c, x=x, z=z: mixc(c, hexc('#f0a070'), .8 if .005 < math.hypot(p[0] - x, p[2] - z) < .012 and sin(6 * math.atan2(p[2] - z, p[0] - x)) > .2 else 0))
@item
def pancit():
    plate(.134); FLOOR[0] = .0085; add(blob(0, .012, 0, .088, .026, .084, 3, lambda d: 1 + .08 * noise.noise(Vector(d) * 3)), '#c98f3c', .5, 0, lambda p, n, c: mixc(c, hexc('#9a6420'), .8 * (nz(p, 60) + .3)), 80); noodles(0, .014, 0, .094, .034, 17, '#e0a850', 4); R = random.Random(2)
    for k in range(26): a = R.random() * 6.3; d = .078 * math.sqrt(R.random()); y = .02 + .032 * (1 - (d / .09) ** 2); col = ['#ee7d1f', '#4c8f3c', '#7a3a1c', '#6fae4c'][k % 4]; add(rbox(0, 0, 0, .0125 if k % 4 != 2 else .011, .0018 if k % 4 != 2 else .0045, .0028 if k % 4 != 2 else .0065, .0012, 1), col, .4, rot=(R.random() * 50 - 25, R.random() * 360, R.random() * 40 - 20), at=(cos(a) * d, y, sin(a) * d))
    for s in (-1, 1): add(blob(s * .07 + .012, .03, .048 - .03 * s, .0105, .009, .0105, 3), '#5a9a2e', .3); 
@item
def bangus():
    plate(.142); FLOOR[0] = .0085; fry = lambda p, n, c: mixc(mixc(hexc('#d18f34'), hexc('#6b3710'), .8 * (nz(p, 42) + .35)), hexc('#3c1b08'), .85 if abs((p[0] * .9 + p[2] * .45 + .5) % .034 - .017) < .0022 and n[1] > .4 and abs(p[0]) < .08 else 0); o = fish_body(-.004, .0275, .026, .232, fry, .4, 1.05); rice(.012, .013, -.058, .05, .032, .036, 90, seed=9); [add(lathe([(0, 0), (.0125, 0), (.0135, .006), (.008, .011), (0, .012)], 18, x, .012, z), '#6fa33a', .3, 0, lambda p, n, c: hexc('#f0b23c') if n[1] < -.5 else c, 40) for x, z in ((-.074, -.05), (-.05, -.068))]; garnish(.01, .052, .026, 8, 5, spread=.05)
# The same food while it is still in the pan, on a floor of 5.5 mm.
@item
def panegg(): FLOOR[0] = .0055; egg_fried(-.042, .0062, .012, .044, 1); egg_fried(.046, .0062, -.024, .04, 3)
@item
def panrice(): FLOOR[0] = .0055; rice(0, .006, 0, .088, .03, .085, 170, '#efdfae', 3, '#b9883c', [(46, '#b9742a', .0026), (34, '#4c8f3c', .0028)])
@item
def panchicken():
    FLOOR[0] = .0055; add(lathe([(0, .0105), (.092, .0105), (.098, .008), (.096, .0055)], 36), '#4a1f0b', .08)
    for x, z, r, s in ((.045, .035, -20, 1), (.04, -.045, 35, .92), (-.03, .052, 150, .86), (-.05, -.025, 80, 1)): adobo_piece(x, .022, z, r, s)
@item
def panbeef():
    FLOOR[0] = .0055; R = random.Random(8)
    for k in range(13): a = k * 2.4; d = .018 + .058 * math.sqrt(k / 13); add(blob(0, 0, 0, .029, .0052, .0115, 3, lambda d, k=k: (1, 1.2 / max(.4, abs(d[1])) ** .5, 1 + .3 * noise.noise(Vector((d[0] * 3, k, 0))))), '#5b2413', .3, 0, lambda p, n, c: mixc(mixc(c, hexc('#2c100a'), .7 * (nz(p, 70) + .35)), hexc('#8f4524'), .5 * sm(.1, .5, nz(p, 90, 3))), 80, (R.random() * 16 - 8, R.random() * 180, R.random() * 16 - 8), (cos(a) * d, .012 + .005 * (k % 3), sin(a) * d))
@item
def pannoodles():
    FLOOR[0] = .0055; add(blob(0, .008, 0, .086, .022, .084, 3, lambda d: 1 + .08 * noise.noise(Vector(d) * 3)), '#c98f3c', .5, 0, lambda p, n, c: mixc(c, hexc('#9a6420'), .8 * (nz(p, 60) + .3)), 80); noodles(0, .009, 0, .09, .03, 13, '#e0a850', 4, .0027, 24); R = random.Random(2)
    for k in range(18): a = R.random() * 6.3; d = .072 * math.sqrt(R.random()); add(rbox(0, 0, 0, .0125, .0018, .0028, .0012, 1), ['#ee7d1f', '#4c8f3c', '#6fae4c'][k % 3], .4, rot=(R.random() * 50 - 25, R.random() * 360, R.random() * 40 - 20), at=(cos(a) * d, .014 + .028 * (1 - (d / .09) ** 2), sin(a) * d))
@item
def panfish(): FLOOR[0] = .0055; fry = lambda p, n, c: mixc(mixc(hexc('#d18f34'), hexc('#6b3710'), .8 * (nz(p, 42) + .35)), hexc('#3c1b08'), .85 if abs((p[0] * .9 + p[2] * .45 + .5) % .034 - .017) < .0022 and n[1] > .4 and abs(p[0]) < .08 else 0); fish_body(-.008, .022, 0, .19, fry, .4, 1.05)

# ------------------------------------------------------------------ finishing
def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    parts.clear()
S = bpy.context.scene; clear(); S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 48; W = bpy.data.worlds.new('w'); S.world = W; W.light_settings.distance = 0.1
mat = bpy.data.materials.new('m'); mat.use_nodes = True; N = mat.node_tree; bs = N.nodes['Principled BSDF']; at = N.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'C'; ga = N.nodes.new('ShaderNodeGamma'); ga.inputs[1].default_value = 2.2; ao = N.nodes.new('ShaderNodeVertexColor'); ao.layer_name = 'AO'; mu = N.nodes.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 0.7; N.links.new(at.outputs[0], ga.inputs[0]); N.links.new(ga.outputs[0], mu.inputs[6]); N.links.new(ao.outputs[0], mu.inputs[7]); N.links.new(mu.outputs[2], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 0.4
done, head = [], {}
for name, build in I.items():
    if ONLY and name not in ONLY: continue
    FLOOR[0] = None; build(); bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in parts]; bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; parts.clear(); me = o.data; me.materials.clear(); me.materials.append(mat); W.light_settings.distance = 0.3 if name.startswith('fridge') else 0.05
    col = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = col; me.attributes.active_color_name = 'AO'; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); me = o.data; me.calc_loop_triangles(); nl = len(me.loops); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi); nor = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', nor); nor = nor.reshape(-1, 3)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); C = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['C'].data.foreach_get('color', C); C = C.reshape(-1, 4); O = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['AO'].data.foreach_get('color', O); O = O.reshape(-1, 4)[:, 0]
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri); q = np.round(nor * 127).astype(np.int32); key = vi.astype(np.int64) * 16777216 + (q[:, 0] + 128) * 65536 + (q[:, 1] + 128) * 256 + (q[:, 2] + 128); _, first, inv = np.unique(key, return_index=True, return_inverse=True); v = vi[first]; n = q[first]
    P = np.stack([co[v, 0], co[v, 2], -co[v, 1]], 1).astype(np.float32); Q = np.stack([n[:, 0], n[:, 2], -n[:, 1], np.clip(np.round(O[v] * 127), 0, 127)], 1).astype(np.int8); K = np.clip(np.round(C[v] * 255), 0, 255).astype(np.uint8); T = inv[tri].astype(np.uint32)
    for k, a in (('p', P), ('q', Q), ('c', K), ('i', T)): a.tofile(os.path.join(OUT, f'{name}.{k}'))
    head[name] = {'n': len(P), 'i': len(T), 'lo': P.min(0).tolist(), 'hi': P.max(0).tolist()}; print('MADE', name, len(T) // 3, 'tris', len(P), 'verts', [round(float(x), 3) for x in P.min(0)], [round(float(x), 3) for x in P.max(0)], 'ao', round(float(O.mean()), 2)); o.hide_render = True; done.append(o)
json.dump(head, open(os.path.join(OUT, 'kitchen.json' if not ONLY else 'some.json'), 'w'))
if len(A) > 1 and A[1] == 'preview':
    big = {'fridge', 'fridgedoor'}; n = len(done); cols = min(6, n); rows = math.ceil(n / cols)
    for i, o in enumerate(done): o.hide_render = False; lo, hi = head[o.name]['lo'], head[o.name]['hi']; k = 0.9 / max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); o.scale = (k, k, k); o.location = (i % cols * 1.15 - k * (lo[0] + hi[0]) / 2, -(i // cols) * 1.15 + k * (lo[2] + hi[2]) / 2, -k * lo[1])
    fl = bmesh.new(); bmesh.ops.create_grid(fl, x_segments=1, y_segments=1, size=30); me = bpy.data.meshes.new('f'); fl.to_mesh(me); f = bpy.data.objects.new('f', me); S.collection.objects.link(f); fm = bpy.data.materials.new('fm'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.32, .34, .36, 1); me.materials.append(fm)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .3; sun.rotation_euler = (rad(38), rad(18), rad(20)); S.collection.objects.link(sun); W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.75, .82, .95, 1); W.node_tree.nodes['Background'].inputs[1].default_value = .7
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(cols * 1.15, rows * 1.15 * 1.33) + .1; cam.rotation_euler = (rad(42), 0, 0); mx, my = (cols - 1) * .575, -(rows - 1) * .575; cam.location = (mx, my - 12 * sin(rad(42)), 12 * cos(rad(42)) + .25); S.render.resolution_x = 1500; S.render.resolution_y = int(1500 * .75); S.cycles.samples = 24; S.cycles.use_denoising = False; S.render.filepath = os.path.join(OUT, 'preview.png'); S.view_settings.view_transform = 'Standard'; bpy.ops.render.render(write_still=True)
print('DONE', sum(h['i'] for h in head.values()) // 3, 'triangles')
