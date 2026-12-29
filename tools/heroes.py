# Models what the heroes of Grand City wear over their suits: chrome armor, helmets, a halo, mechanical arms, a crown.
#   node tools/people.mjs --forms <folder>
#   blender --background --factory-startup --python tools/heroes.py -- <folder> [piece,piece] [--look picture.png]
#   MODELS=<folder> node tools/people.mjs armor casque ...
# Plates are cut out of the body itself, so they always fit. Everything here is an original design of this game.
import bpy, bmesh, json, math, sys
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]; DIR = A[0]; ONLY = A[1].split(',') if len(A) > 1 and not A[1].startswith('--') else None; LOOK = A[A.index('--look') + 1] if '--look' in A else None
# What a surface is made of. The numbers are the regions of tools/people.mjs and src/render/people.ts.
CLOTH, SECOND, STEEL, STEEL2, TRIM, PEARL, RUBBER, DRAPE, GLOW, FEATHER = 2, 3, 5, 6, 8, 9, 10, 11, 12, 13
ARM, LEG, SH, HP = 0.73, 0.1, (0.185, 1.43), (0.095, 0.93)
sin, cos, pi = math.sin, math.cos, math.pi
def G(x, y, z): return Vector((x, -z, y))  # the game has y up and z ahead
def unG(v): return (v[0], v[2], -v[1])
def onarm(a, u, z): return (SH[0] + sin(ARM) * a + cos(ARM) * u, SH[1] - cos(ARM) * a + sin(ARM) * u, z)  # a metres down the arm, u metres out from its middle
def onleg(a, u, z): return (HP[0] + sin(LEG) * a + cos(LEG) * u, HP[1] - cos(LEG) * a + sin(LEG) * u, z)
d = json.load(open(f'{DIR}/figure.json')); P = np.array(d['pos'], dtype=np.float64).reshape(-1, 3); N = np.array(d['nor'], dtype=np.float64).reshape(-1, 3); I = np.array(d['idx']).reshape(-1, 3)
al = (P[:, 0] - SH[0]) * sin(ARM) - (P[:, 1] - SH[1]) * cos(ARM); of = np.hypot((P[:, 0] - SH[0]) * cos(ARM) + (P[:, 1] - SH[1]) * sin(ARM), P[:, 2])
WHERE = {'arm': (al > -0.09) & (of < 0.125) & (P[:, 0] > 0.09), 'body': (P[:, 1] > 0.8) & (P[:, 1] < 1.52), 'leg': (P[:, 1] < 0.98) & (P[:, 0] > -0.004)}
# Muscles are ironed out first: a plate is smoother than what it covers.
def ironed(times):
    q = P.copy(); e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]]); n = np.zeros(len(P)); np.add.at(n, e[:, 0], 1); np.add.at(n, e[:, 1], 1)
    for _ in range(times): s = np.zeros_like(q); np.add.at(s, e[:, 0], q[e[:, 1]]); np.add.at(s, e[:, 1], q[e[:, 0]]); q = q * 0.4 + s / n[:, None] * 0.6
    return q
SMOOTH = ironed(14)
pieces = {}
def new(name, me): o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def baked(o):
    """The object with its modifiers applied, as a mesh of its own."""
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); was = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(was); return me
def give(piece, me, reg, mirror=False, smooth=40):
    """Add a finished shape to a piece, with its material number, and its mirror image too if it is one of a pair."""
    for s in (1, -1) if mirror else (1,): pieces.setdefault(piece, []).append((me, reg, s, smooth))
def plate(piece, where, planes, lift, thick, reg, bevel=0.0025, mirror=True, groove=None, keep=None):
    """A piece of armor: the part of the body between some planes, lifted off it, thickened and with its edges rounded."""
    on = WHERE[where]; faces = I[on[I].all(axis=1)]; use = np.unique(faces); at = np.full(len(P), -1); at[use] = np.arange(len(use)); q = SMOOTH[use] + N[use] * lift
    if keep is not None: ok = keep(q); faces = faces[(ok[at[faces]]).all(axis=1)]
    me = bpy.data.meshes.new(piece); me.from_pydata([G(*v) for v in q], [], at[faces].tolist()); bm = bmesh.new(); bm.from_mesh(me)
    for (px, py, pz), (nx, ny, nz) in planes: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=G(px, py, pz), plane_no=G(nx, ny, nz), clear_outer=True)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=0.5, angle_shape_threshold=0.7)
    if not bm.faces: raise SystemExit(f'{piece}: nothing left of a plate')
    bm.to_mesh(me); bm.free(); o = new(piece, me); m = o.modifiers.new('s', 'SMOOTH'); m.factor = 0.5; m.iterations = 4; m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = thick; m.offset = 1; m.use_even_offset = True
    if bevel: m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(50)
    give(piece, baked(o), reg, mirror)
def shape(piece, reg, make, at=(0, 0, 0), turn=(0, 0, 0), size=(1, 1, 1), bevel=0.0, mirror=False, cuts=(), shell=0.0, smooth=40):
    """A shape built from scratch, in the game's directions: moved, turned (degrees about x, y, z), stretched, cut and hollowed."""
    bm = bmesh.new(); make(bm); X = Matrix.Rotation(-pi / 2, 4, 'X'); T = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(turn[1]), 4, 'Y') @ Matrix.Rotation(math.radians(turn[0]), 4, 'X') @ Matrix.Rotation(math.radians(turn[2]), 4, 'Z') @ Matrix.Diagonal((*size, 1)); bm.transform(T)
    bm.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    for (px, py, pz), (nx, ny, nz) in cuts: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=G(px, py, pz), plane_no=G(nx, ny, nz), clear_outer=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]) if not shell else None; me = bpy.data.meshes.new(piece); bm.to_mesh(me); bm.free(); o = new(piece, me)
    if shell: m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = shell; m.offset = 1
    if bevel: m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(35)
    give(piece, baked(o), reg, mirror, smooth)
ball = lambda u=24, v=16: lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)  # its poles point along z
cube = lambda bm: bmesh.ops.create_cube(bm, size=2)
def rod(r0=1.0, r1=1.0, n=16): return lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r0, radius2=r1, depth=2)  # along z, from -1 to 1
def ring(R, r, n=32, k=8, a0=0.0, a1=360.0):
    def make(bm):
        whole = a1 - a0 >= 360; rows = []
        for i in range(n if whole else n + 1): t = math.radians(a0 + (a1 - a0) * i / n); rows.append([bm.verts.new(((R + r * cos(q)) * cos(t), (R + r * cos(q)) * sin(t), r * sin(q))) for q in (2 * pi * j / k for j in range(k))])
        for i in range(n): u, w = rows[i], rows[(i + 1) % len(rows)]; [bm.faces.new((u[j], w[j], w[(j + 1) % k], u[(j + 1) % k])) for j in range(k)]
        if not whole: bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1])
    return make
def tube(points, radii, k=8):
    """A bent tube through some points, thinner or thicker along the way."""
    def make(bm):
        q = [Vector(p) for p in points]; rows = []; up = Vector((0.13, 0.31, 0.94))
        for i, p in enumerate(q): t = (q[min(i + 1, len(q) - 1)] - q[max(i - 1, 0)]).normalized(); a = t.cross(up).normalized(); b = t.cross(a); rows.append([bm.verts.new(p + (a * cos(2 * pi * j / k) + b * sin(2 * pi * j / k)) * radii[i]) for j in range(k)])
        for u, w in zip(rows, rows[1:]): [bm.faces.new((u[j], u[(j + 1) % k], w[(j + 1) % k], w[j])) for j in range(k)]
        bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return make
def bend(keys, n):
    """A smooth curve through a few points."""
    q = [np.array(k, dtype=float) for k in keys]; q = [2 * q[0] - q[1]] + q + [2 * q[-1] - q[-2]]; out = []
    for i in range(1, len(q) - 2):
        for t in np.linspace(0, 1, n, endpoint=i == len(q) - 3): out.append(0.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3))
    return [tuple(v) for v in out]
def arm_cut(a, down): return (onarm(a, 0, 0), (sin(ARM) * (1 if down else -1), -cos(ARM) * (1 if down else -1), 0))
def leg_cut(a, down): return (onleg(a, 0, 0), (sin(LEG) * (1 if down else -1), -cos(LEG) * (1 if down else -1), 0))
arm_dir, leg_dir = math.degrees(ARM), math.degrees(LEG)

def armor():
    """Bakal: plates of jeepney chrome, with a radiator grille on the chest and round lamps."""
    p = 'armor'; ahead, behind = ((0, 0, 0.004), (0, 0, -1)), ((0, 0, -0.004), (0, 0, 1))
    plate(p, 'body', [((0, 1.437, 0), (0.18, 1, 0.1)), ((0, 1.236, 0), (0.1, -1, 0)), ((0.047, 1.3, 0), (-1, -0.12, 0)), ((0.158, 1.32, 0), (1, -0.18, 0)), ((0.13, 1.25, 0), (0.7, -0.72, 0)), ahead], 0.014, 0.011, STEEL, 0.004)
    plate(p, 'body', [((0, 1.226, 0), (0, 1, 0)), ((0, 1.156, 0), (0, -1, 0)), ((0.004, 1.2, 0), (-1, 0, 0)), ((0.118, 1.2, 0), (1, -0.25, 0)), ahead], 0.012, 0.009, STEEL2, 0.003)
    plate(p, 'body', [((0, 1.147, 0), (0, 1, 0)), ((0, 1.077, 0), (0, -1, 0)), ((0.004, 1.1, 0), (-1, 0, 0)), ((0.104, 1.1, 0), (1, -0.12, 0)), ahead], 0.012, 0.009, STEEL, 0.003)
    plate(p, 'body', [((0, 1.068, 0), (0, 1, 0)), ((0, 1.004, 0), (0, -1, 0)), ((0.004, 1.0, 0), (-1, 0, 0)), ((0.102, 1.0, 0), (1, 0.1, 0)), ahead], 0.012, 0.009, STEEL2, 0.003)
    plate(p, 'body', [((0, 1.436, 0), (0.15, 1, -0.1)), ((0, 1.18, 0), (0.12, -1, 0)), ((0.012, 1.3, 0), (-1, 0, 0)), ((0.152, 1.3, 0), (1, 0.05, 0)), ((0.13, 1.23, 0), (0.7, -0.72, 0)), behind], 0.014, 0.011, STEEL, 0.004)
    plate(p, 'body', [((0, 1.168, 0), (0.12, 1, 0)), ((0, 1.02, 0), (0, -1, 0)), ((0.012, 1.1, 0), (-1, 0, 0)), ((0.108, 1.1, 0), (1, 0, 0)), behind], 0.012, 0.009, STEEL2, 0.003)
    for y in np.linspace(1.05, 1.39, 8): shape(p, GLOW if int(round((y - 1.05) / 0.0486)) % 2 else TRIM, cube, (0, y, -0.128 - 0.02 * math.exp(-((y - 1.33) / 0.12) ** 2)), size=(0.009, 0.017, 0.008), bevel=0.003)
    plate(p, 'body', [((0, 1.0, 0), (0, 1, 0)), ((0, 0.955, 0), (0, -1, 0))], 0.013, 0.01, TRIM, 0.003, mirror=False, keep=lambda q: np.abs(q[:, 0]) < 0.25)
    plate(p, 'leg', [((0, 0.948, 0), (0, 1, 0)), ((0.125, 0.85, 0), (-1, 0.0, 0)), ((0, 0.845, 0.0), (0.35, -1, 0)), ((0, 0, 0.075), (0, 0, 1)), ((0, 0, -0.075), (0, 0, -1))], 0.017, 0.01, STEEL2, 0.004)
    # The grille: a frame, five upright bars with light behind them, and a lamp on each side of the chest.
    shape(p, TRIM, cube, (0, 1.335, 0.126), (-6, 0, 0), (0.044, 0.068, 0.012), 0.008); shape(p, GLOW, cube, (0, 1.335, 0.1375), (-6, 0, 0), (0.035, 0.057, 0.0025))
    for x in np.linspace(-0.028, 0.028, 5): shape(p, STEEL, rod(n=8), (x, 1.335, 0.1425), (84, 0, 0), (0.0035, 0.0035, 0.058))
    shape(p, TRIM, ring(0.0225, 0.0045, 24, 8), (0.1, 1.362, 0.1345), (-12, 16, 0), mirror=True); shape(p, GLOW, ball(18, 8), (0.1, 1.362, 0.1325), (-12, 16, 0), (0.021, 0.021, 0.007), mirror=True)
    # Arms: a round shoulder with a rolled edge, a plate above the elbow, and a flared gauntlet with stripes.
    s = onarm(0.022, 0.006, -0.002); cut = [arm_cut(0.1, True), (onarm(-0.01, -0.052, 0), (-cos(ARM), -sin(ARM), 0))]
    shape(p, STEEL, ball(32, 20), s, (0, 90, arm_dir), (0.088, 0.09, 0.083), 0.003, True, cut, 0.009)
    plate(p, 'arm', [arm_cut(0.126, False), arm_cut(0.232, True)], 0.011, 0.009, STEEL2, 0.003); plate(p, 'arm', [arm_cut(0.244, False), arm_cut(0.268, True)], 0.007, 0.008, RUBBER, 0.002)
    plate(p, 'arm', [arm_cut(0.316, False), arm_cut(0.352, True)], 0.014, 0.012, TRIM, 0.004); plate(p, 'arm', [arm_cut(0.354, False), arm_cut(0.482, True)], 0.012, 0.010, STEEL, 0.003); plate(p, 'arm', [arm_cut(0.484, False), arm_cut(0.506, True)], 0.013, 0.011, STEEL2, 0.003)
    shape(p, TRIM, rod(n=20), onarm(0.284, 0.048, 0), (0, 90, arm_dir), (0.021, 0.021, 0.0065), 0.002, True)
    shape(p, STEEL2, ball(16, 10), onarm(0.578, 0.016, 0.0), (0, 0, arm_dir), (0.014, 0.042, 0.036), 0, True); shape(p, GLOW, rod(n=16), onarm(0.576, 0.0295, 0.0), (0, 90, arm_dir), (0.012, 0.012, 0.0022), 0, True)
    # Legs: thighs in front, a round knee, shins all the way around, and boots.
    plate(p, 'leg', [leg_cut(0.1, False), leg_cut(0.36, True), ((0, 0, -0.022), (0, 0, -1)), ((0.034, 0.8, 0), (-1, -0.1, 0))], 0.013, 0.010, STEEL, 0.004); plate(p, 'leg', [leg_cut(0.13, False), leg_cut(0.345, True), ((0, 0, -0.03), (0, 0, 1)), ((0.03, 0.8, 0), (-1, -0.1, 0))], 0.010, 0.008, STEEL2, 0.003)
    k = onleg(0.432, 0.002, 0.044); shape(p, TRIM, ball(24, 14), k, (0, 0, 0), (0.047, 0.056, 0.032), 0, True); shape(p, STEEL2, ring(0.034, 0.005, 24, 8), (k[0], k[1], k[2] + 0.018), (0, 0, 0), (1, 1.2, 1), 0, True)
    plate(p, 'leg', [leg_cut(0.5, False), leg_cut(0.775, True), ((0, 0, -0.006), (0, 0, -1))], 0.013, 0.010, STEEL, 0.004); plate(p, 'leg', [leg_cut(0.49, False), leg_cut(0.775, True), ((0, 0, -0.014), (0, 0, 1))], 0.011, 0.009, STEEL2, 0.003)
    for a in (0.56, 0.6, 0.64): shape(p, GLOW, cube, onleg(a, 0.001, 0.0665 - (a - 0.56) * 0.12), (-6, 0, leg_dir), (0.017 - (a - 0.56) * 0.06, 0.0055, 0.004), 0.002, True)
    x = 0.186; shape(p, STEEL, ball(24, 14), (x, 0.052, 0.07), (4, 4, 0), (0.054, 0.05, 0.122), 0, True, [((0, 0.014, 0), (0, -1, 0)), ((0, 0, 0.0), (0, 0, -1))]); shape(p, STEEL2, ball(20, 12), (x, 0.062, -0.022), (0, 0, 0), (0.052, 0.082, 0.066), 0, True, [((0, 0.014, 0), (0, -1, 0)), ((0, 0.128, 0), (0, 1, 0))])
    shape(p, TRIM, cube, (x, 0.074, 0.142), (26, 4, 0), (0.03, 0.006, 0.026), 0.004, True); shape(p, RUBBER, cube, (x, 0.0125, 0.048), (0, 3, 0), (0.052, 0.0125, 0.135), 0.008, True)
def casque():
    """Bakal's helmet: a smooth shell with two headlamps for eyes, a grille for a mouth, a sun visor and a roof rack."""
    p = 'casque'; c = (0, 1.708, -0.008); R = (0.1, 0.122, 0.112)
    shape(p, STEEL, ball(40, 28), c, (90, 0, 0), (R[0], R[2], R[1]), 0.002, cuts=[((0, 1.572, 0), (0, -1, 0.25))]); shape(p, STEEL2, ball(36, 24), (0, 1.667, 0.018), (90, 0, 0), (0.081, 0.1, 0.093), 0.002, cuts=[((0, 1.71, 0), (0, 1, 0.1)), ((0, 1.578, 0), (0, -1, 0)), ((0, 0, 0.02), (0, 0, -1))])
    for y, w in ((1.602, 0.026), (1.617, 0.033), (1.632, 0.037), (1.647, 0.039)): shape(p, TRIM, tube([(w * sin(t), y, 0.118 - 0.02 * (1 - cos(t * 1.1)) - (1.65 - y) * 0.16) for t in np.linspace(-1.3, 1.3, 9)], [0.0044] * 9, 8))
    shape(p, RUBBER, cube, (0, 1.6245, 0.106), (-10, 0, 0), (0.03, 0.029, 0.008), 0.006)
    shape(p, TRIM, ring(0.0195, 0.0046, 28, 8), (0.0365, 1.688, 0.1035), (-4, 17, 0), mirror=True); shape(p, GLOW, ball(20, 10), (0.0365, 1.688, 0.1), (-4, 17, 0), (0.0185, 0.0185, 0.0075), mirror=True)
    shape(p, TRIM, tube([(0.092 * sin(t), 1.728 - 0.004 * t * t, -0.006 + 0.128 * cos(t)) for t in np.linspace(-1.25, 1.25, 15)], [0.004 + 0.004 * cos(t) for t in np.linspace(-1.25, 1.25, 15)], 8)); shape(p, STEEL2, ball(28, 10), (0, 1.7285, 0.03), (90, 0, 0), (0.0885, 0.106, 0.0065), 0, cuts=[((0, 0, 0.05), (0, 0, -1))])
    for x in (-0.034, 0, 0.034): shape(p, TRIM, tube([(x, 1.708 + (R[1] * (1 - (x / 0.1) ** 2) ** 0.5 + 0.007) * sin(t), -0.008 + (R[2] + 0.006) * cos(t)) for t in np.linspace(0.62, 2.35, 13)], [0.002] + [0.0044] * 11 + [0.002], 8))
    shape(p, STEEL2, rod(n=24), (0.1, 1.682, -0.01), (0, 90, 0), (0.027, 0.03, 0.0085), 0.003, True); shape(p, GLOW, ring(0.0165, 0.0026, 20, 6), (0.1088, 1.682, -0.01), (0, 90, 0), mirror=True); shape(p, TRIM, tube([(0.107, 1.7, -0.02), (0.122, 1.74, -0.032), (0.126, 1.785, -0.05)], [0.0042, 0.0032, 0.0022], 6), mirror=True)
def jets():
    """Thrusters on the back."""
    p = 'jets'; shape(p, STEEL2, cube, (0, 1.33, -0.158), (4, 0, 0), (0.05, 0.075, 0.024), 0.012)
    for s in (1,):
        shape(p, STEEL, rod(0.9, 0.62, 20), (0.078, 1.345, -0.186), (-82, 0, 10), (0.04, 0.04, 0.075), 0.006, True); shape(p, TRIM, ring(0.034, 0.0055, 24, 8), (0.0905, 1.272, -0.1965), (-82, 0, 10), mirror=True); shape(p, GLOW, rod(n=20), (0.0905, 1.274, -0.196), (-82, 0, 10), (0.0305, 0.0305, 0.003), 0, True); shape(p, RUBBER, ring(0.0355, 0.004, 24, 6), (0.076, 1.36, -0.184), (-82, 0, 10), mirror=True)
def racks():
    """Boxes of small rockets on the shoulders."""
    p = 'racks'; x, y, z = 0.182, 1.572, -0.062; shape(p, STEEL, cube, (x, y, z), (-6, 0, -8), (0.06, 0.046, 0.085), 0.009, True); shape(p, STEEL2, cube, (x, y + 0.05, z - 0.012), (-6, 0, -8), (0.046, 0.006, 0.06), 0.004, True); shape(p, RUBBER, cube, (x - 0.03, y - 0.075, z + 0.0), (0, 0, 18), (0.017, 0.04, 0.026), 0.006, True); shape(p, TRIM, cube, (x, y - 0.0085, z + 0.0845), (-6, 0, -8), (0.054, 0.039, 0.003), 0.002, True)
    for i in (-1, 0, 1):
        for j in (-1, 1): q = (x + i * 0.034 + j * 0.0025, y - 0.0085 + j * 0.0185 - i * 0.0045, z + 0.088 + j * 0.002); shape(p, RUBBER, rod(n=14), q, (-6, 0, 0), (0.0145, 0.0145, 0.0035), 0, True); shape(p, GLOW, rod(1, 0.12, 12), (q[0], q[1], q[2] + 0.008), (-6, 0, 0), (0.0092, 0.0092, 0.009), 0, True)
def limbs():
    """Lambat's brass rig: four jointed arms on a drum, each ending in three hooks."""
    p = 'limbs'; shape(p, STEEL2, rod(n=24), (0, 1.3, -0.158), (0, 0, 0), (0.066, 0.066, 0.026), 0.008); shape(p, TRIM, ring(0.053, 0.007, 28, 8), (0, 1.3, -0.186)); shape(p, GLOW, ball(18, 10), (0, 1.3, -0.182), (0, 0, 0), (0.03, 0.03, 0.012)); [shape(p, TRIM, cube, (0.1 * 0.5, 1.4, -0.14), (-20, 0, 24), (0.012, 0.06, 0.006), 0.003, True)]
    for path in ([(0.045, 1.345, -0.175), (0.17, 1.52, -0.32), (0.36, 1.83, -0.3), (0.47, 1.93, -0.02), (0.44, 1.8, 0.27)], [(0.05, 1.255, -0.175), (0.24, 1.2, -0.33), (0.5, 1.24, -0.31), (0.68, 1.12, -0.06), (0.66, 0.93, 0.2)]):
        q = bend(path, 5); n = len(q); shape(p, STEEL2, tube(q, [0.0095] * n, 8), mirror=True)
        for i, v in enumerate(q[:-1]):
            t = np.array(q[i + 1]) - np.array(v); l = np.linalg.norm(t); yaw, pitch = math.degrees(math.atan2(t[0], t[2])), -math.degrees(math.asin(t[1] / l)); m = tuple((np.array(v) + np.array(q[i + 1])) / 2)
            shape(p, STEEL, rod(1, 0.82, 12), m, (pitch, yaw, 0), (0.0185 - i * 0.0004, 0.0185 - i * 0.0004, l * 0.36), 0.003, True)
            if i % 5 == 4: shape(p, TRIM, ball(14, 10), v, (0, 0, 0), (0.0245,) * 3, 0, True)
        e, b = np.array(q[-1]), np.array(q[-1]) - np.array(q[-2]); b /= np.linalg.norm(b); u = np.cross(b, (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(b, u); shape(p, TRIM, ball(14, 10), tuple(e), (0, 0, 0), (0.0235,) * 3, 0, True)
        for a in (0.5, 2.6, 4.7): o = u * cos(a) + w * sin(a); shape(p, TRIM, tube(bend([tuple(e), tuple(e + o * 0.036 + b * 0.028), tuple(e + o * 0.034 + b * 0.075), tuple(e + o * 0.007 + b * 0.112)], 4), np.linspace(0.0085, 0.002, 13).tolist(), 6), mirror=True)
def halo():
    """Sinag's sun: a ring of light behind the shoulders with sixteen rays, long and short."""
    p = 'halo'; c = Vector((0, 1.47, -0.215)); shape(p, TRIM, ring(0.205, 0.0075, 64, 8), c); shape(p, GLOW, ring(0.187, 0.0045, 64, 6), c); shape(p, GLOW, ring(0.223, 0.003, 64, 6), c)
    for i in range(16):
        a = 2 * pi * i / 16; long = i % 2 == 0; r0, r1, w = 0.233, 0.372 if long else 0.302, 0.02 if long else 0.011
        def ray(bm, a=a, r0=r0, r1=r1, w=w):
            t, n = Vector((sin(a), cos(a), 0)), Vector((cos(a), -sin(a), 0)); q = [t * r0 - n * w * 0.55, t * r0 + n * w * 0.55, t * (r0 + (r1 - r0) * 0.3) + n * w, t * r1, t * (r0 + (r1 - r0) * 0.3) - n * w]; m = t * (r0 + (r1 - r0) * 0.3)
            f, b, e = bm.verts.new(m + Vector((0, 0, 0.0085))), bm.verts.new(m - Vector((0, 0, 0.0085))), [bm.verts.new(v) for v in q]
            for j in range(5): bm.faces.new((e[j], e[(j + 1) % 5], f)); bm.faces.new((e[(j + 1) % 5], e[j], b))
        shape(p, TRIM if long else GLOW, ray, c, smooth=5)
def crest():
    """Perlas's crown: branches of coral around the back of the head, a band, and a pearl above the brow."""
    p = 'crest'; band = lambda t, r=0.0: ((0.0875 + r) * sin(t), 1.768 - 0.013 * cos(t), -0.018 + (0.1 + r) * cos(t)); shape(p, TRIM, tube([band(t) for t in np.linspace(-2.35, 2.35, 33)], [0.0048] * 33, 8))
    shape(p, PEARL, ball(20, 14), (0, 1.767, 0.0905), (0, 0, 0), (0.0125,) * 3); [shape(p, PEARL, ball(12, 8), band(t, 0.005), (0, 0, 0), (0.0062,) * 3, 0, True) for t in (0.34, 0.62, 0.9)]
    for t, h, k in ((0.95, 0.07, 0.4), (1.35, 0.105, 0.55), (1.75, 0.135, 0.7), (2.15, 0.15, 0.8)):
        b = np.array(band(t)); o = np.array((sin(t), 0, cos(t))); up = np.array((0, 1, 0)); tip = b + up * h + o * h * k * 0.55 + np.array((0, 0, -h * 0.35)); mid = b + up * h * 0.5 + o * h * k * 0.45
        shape(p, SECOND, tube(bend([tuple(b), tuple(mid), tuple(tip)], 6), np.linspace(0.0072, 0.0026, 12).tolist(), 7), mirror=True); shape(p, PEARL, ball(10, 8), tuple(tip), (0, 0, 0), (0.0048,) * 3, 0, True)
        for g, s in ((0.42, 1), (0.68, -1)): q = b + (tip - b) * g + o * h * k * 0.1; e = q + up * h * 0.24 + np.array((cos(t), 0.0, -sin(t))) * s * h * 0.26; shape(p, SECOND, tube(bend([tuple(q), tuple((q + e) / 2 + o * 0.004), tuple(e)], 4), np.linspace(0.005, 0.002, 8).tolist(), 6), mirror=True)
def mantle():
    """Bantay's shoulders: three overlapping scales on each side, a collar and a round clasp."""
    p = 'mantle'
    for i, (a0, a1, l) in enumerate(((0.075, 0.13, 0.013), (0.03, 0.092, 0.02), (-0.03, 0.048, 0.027))): c = onarm(0.0 + i * 0.002, 0.0, -0.002); r = 0.077 + l * 0.75; shape(p, STEEL2 if i == 1 else STEEL, ball(32, 20), c, (0, 90, arm_dir), (r, r * 0.97, r * (1.75 - i * 0.28)), 0.0022, True, [arm_cut(a1, True), arm_cut(a0, False), (onarm(0, -0.03, 0), (-cos(ARM), -sin(ARM), 0))], 0.0065)
    plate(p, 'body', [((0, 1.452, 0), (0, 1, -0.25)), ((0, 1.408, 0), (0, -1, 0.3))], 0.012, 0.008, TRIM, 0.003, mirror=False, keep=lambda q: np.abs(q[:, 0]) < 0.16)
    shape(p, TRIM, rod(n=28), (0, 1.415, 0.108), (-22, 0, 0), (0.03, 0.03, 0.0065), 0.003); shape(p, GLOW, ball(20, 10), (0, 1.4175, 0.1145), (-22, 0, 0), (0.017, 0.017, 0.007)); [shape(p, PEARL, ball(8, 6), (0.0235 * sin(a), 1.4165 + 0.0225 * cos(a), 0.1145 - 0.009 * cos(a)), (0, 0, 0), (0.0032,) * 3) for a in np.linspace(0, 2 * pi, 9)[:-1]]
def visor():
    """A band of dark glass around the eyes, set in a frame."""
    p = 'visor'; at = lambda t, y, r: ((0.0785 + r) * sin(t), y - 0.004 * (1 - cos(t)), -0.004 + (0.1105 + r) * cos(t)); T = np.linspace(-1.62, 1.62, 33)
    def glass(bm):
        rows = [[bm.verts.new(at(t, y, 0.0025 * (1 - ((y - 1.682) / 0.017) ** 2))) for y in np.linspace(1.665 + 0.012 * abs(sin(t)) ** 2, 1.699, 6)] for t in T]
        for u, w in zip(rows, rows[1:]): [bm.faces.new((u[j], w[j], w[j + 1], u[j + 1])) for j in range(5)]
    shape(p, GLOW, glass, shell=0.0016, smooth=60)
    for y, r in ((1.7005, 0.0036), (1.6635, 0.0032)): shape(p, TRIM, tube([at(t, y + (0.012 * abs(sin(t)) ** 2 if y < 1.68 else 0), 0.001) for t in T], [r] * 33, 8))
    shape(p, STEEL2, rod(n=20), (0.0835, 1.686, -0.006), (0, 86, 0), (0.0165, 0.019, 0.006), 0.002, True)
def fins():
    """Swept blades on the forearms and the calves."""
    p = 'fins'
    def blade(points, base, t):
        def make(bm):
            q = [Vector(v) for v in points]; b = [Vector(v) for v in base]; n = (q[1] - q[0]).cross(q[2] - q[0]).normalized() * t; m = sum(b, Vector()) / len(b)
            f, k, e = bm.verts.new(m + n), bm.verts.new(m - n), [bm.verts.new(v) for v in q]
            for j in range(len(e)): bm.faces.new((e[j], e[(j + 1) % len(e)], f)); bm.faces.new((e[(j + 1) % len(e)], e[j], k))
        return make
    for a, h, l, r in ((0.485, 0.036, 0.15, TRIM), (0.445, 0.04, 0.12, GLOW), (0.405, 0.044, 0.095, TRIM)):
        o = lambda da, u, z: onarm(a - da, u, z); shape(p, r, blade([o(0, h - 0.008, -0.004), o(0.028, h + 0.03, -0.034), o(l, h + 0.05, -0.075), o(0.05, h - 0.006, -0.02)], [o(0.012, h + 0.004, -0.012), o(0.05, h + 0.014, -0.032)], 0.0055), mirror=True, smooth=5)
    for a, l, r in ((0.7, 0.16, TRIM), (0.655, 0.125, GLOW)):
        o = lambda da, u, z: onleg(a - da, u, z); shape(p, r, blade([o(0, 0.03, -0.03), o(0.03, 0.056, -0.066), o(l, 0.07, -0.115), o(0.06, 0.03, -0.045)], [o(0.015, 0.038, -0.042), o(0.055, 0.046, -0.06)], 0.006), mirror=True, smooth=5)
BODY = BVHTree.FromPolygons([G(*v) for v in P], I.tolist())
def lifted(v, gap):
    """A point on or under the skin is moved out until it lies this far from it."""
    q, n, _, far = BODY.find_nearest(G(*v)); return Vector(G(*v)) if (G(*v) - q).dot(n) > gap else q + n * gap
def cape():
    """Hangs from both shoulders. Pinned along the top and dropped as real cloth over the body."""
    p = 'cape'; nu, nv = 45, 52; s = bpy.context.scene; pos, hem, faces = [], [], []
    for j in range(nv):
        v = j / (nv - 1); k = min(1, v * 5)
        for i in range(nu):
            u = i / (nu - 1) * 2 - 1; fold = cos(u * pi * 6) * 0.024 * min(1, v * 2.2 + 0.12); x = u * (0.146 + 0.27 * v ** 0.75); y = 1.462 - 0.022 * u * u - 1.04 * v - 0.03 * v * (1 - abs(u)); z0 = -0.088 + 0.088 * abs(u) ** 2.4; z = z0 * (1 - k) + (-0.135 - 0.085 * v - 0.02 * (1 - u * u)) * k + fold
            q = lifted((x, y, z), 0.014 if v < 0.2 else 0.02); pos.append(tuple(q)); hem.append(min((1 - abs(u)) * (0.146 + 0.27 * v ** 0.75), 1.04 * (1 - v)))
    for j in range(nv - 1):
        for i in range(nu - 1): a = j * nu + i; faces.append((a, a + nu, a + nu + 1, a + 1))
    me = bpy.data.meshes.new(p); me.from_pydata(pos, [], faces); o = new(p, me); g = o.vertex_groups.new(name='held'); g.add(list(range(nu)), 1.0, 'REPLACE'); g.add(list(range(nu, nu * 2)), 0.6, 'REPLACE')
    b = bpy.data.meshes.new('b'); b.from_pydata([G(*v) for v in P], [], I.tolist()); bo = new('b', b); bo.modifiers.new('c', 'COLLISION'); bo.collision.thickness_outer = 0.006; bo.collision.cloth_friction = 8; END = 46; s.frame_start = 1; s.frame_end = END
    m = o.modifiers.new('cloth', 'CLOTH'); c = m.settings; c.quality = 6; c.mass = 0.3; c.air_damping = 1.2; c.tension_stiffness = c.compression_stiffness = 15; c.shear_stiffness = 6; c.bending_stiffness = 0.7; c.tension_damping = c.compression_damping = 8; c.bending_damping = 0.8; c.vertex_group_mass = 'held'; c.pin_stiffness = 1; m.collision_settings.distance_min = 0.006; m.collision_settings.collision_quality = 3; m.point_cache.frame_start = 1; m.point_cache.frame_end = END
    for f in range(1, END + 1): s.frame_set(f)
    out = baked(o); bpy.data.objects.remove(bo); s.frame_set(1); out['hem'] = hem; give(p, out, DRAPE, smooth=180)
def tabard():
    """Two panels of cloth, one in front and one behind, that hang from the belt and fall straight down from wherever the body reaches furthest."""
    p = 'tabard'; nu, nv = 15, 26
    for side in (1, -1):
        pos, hem, faces, out = [], [], [], [0.0] * nu
        for j in range(nv):
            v = j / (nv - 1)
            for i in range(nu):
                u = i / (nu - 1) * 2 - 1; w = 0.082 + 0.03 * v; x = u * w; y = 1.012 - v * (0.52 + 0.055 * (1 - abs(u))); hit = BODY.ray_cast(G(x, y, side * 0.5), G(0, 0, -side)); z = abs(unG(hit[0])[2]) + 0.013 if hit[0] is not None and unG(hit[0])[2] * side > 0 else 0.0
                out[i] = max(out[i] + 0.0012, z); pos.append(tuple(G(x, y, side * (out[i] + 0.006 * cos(u * pi * 2.5 + 0.6) * min(1, v * 2))))); hem.append(min((1 - abs(u)) * w, (1 - v) * 0.5))
        for j in range(nv - 1):
            for i in range(nu - 1): a = j * nu + i; q = (a, a + nu, a + nu + 1, a + 1); faces.append(q if side > 0 else q[::-1])
        me = bpy.data.meshes.new(p); me.from_pydata(pos, [], faces); o = new(p, me); m = o.modifiers.new('s', 'SMOOTH'); m.factor = 0.5; m.iterations = 3; r = baked(o); r['hem'] = hem; give(p, r, SECOND, smooth=180)
# ---- Uwak: a hood with a beak, a ruff over the shoulders and the place where his wings leave the back, all covered in feathers.
# Feathers can not be simplified afterwards, so these pieces are built once for every level of detail: fewer, larger and plainer ones each time.
LEVELS, CUTS, SPREAD = ('', '@1', '@2', '@3'), (((0, 0.28, 0.58, 0.8, 0.93, 1), (-1, 0, 1)), ((0, 0.5, 0.88, 1), (-1, 0, 1)), ((0, 0.6, 1), (-1, 1)), ((0, 0.6, 1), (-1, 1))), (1, 1.18, 1.9, 3.4)
def smin(a, b, k): h = max(0.0, k - abs(a - b)) / k; return min(a, b) - h * h * k / 4
def egg(p, c, r): q = [(p[i] - c[i]) / r[i] for i in range(3)]; return (math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - 1) * min(r)
def surface(v, f): return BVHTree.FromPolygons([Vector(p) for p in v], [tuple(q) for q in f])
def scatter(v, f, ok, space, grow, seed):
    """Spots spread evenly over a surface, about `space` apart, never in rows."""
    rng = np.random.default_rng(seed); T = np.array(v)[np.array(f)]; T = T[[bool(ok(t.mean(axis=0))) for t in T]]; w = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); n = int(26000 / grow); k = rng.choice(len(T), n, p=w / w.sum()); a, b = rng.random(n), rng.random(n); m = a + b > 1; a[m], b[m] = 1 - a[m], 1 - b[m]
    q = T[k, 0] + (T[k, 1] - T[k, 0]) * a[:, None] + (T[k, 2] - T[k, 0]) * b[:, None]; kept = np.zeros((0, 3))
    for p in q:
        if ok(p) and (not len(kept) or np.min(np.sum((kept - p) ** 2, axis=1)) > (space(p) * grow) ** 2): kept = np.vstack([kept, p])
    return kept, rng
def plumage(piece, tree, v, f, ok, space, size, flow, lift, seed, hug=0.8, levels=range(4)):
    """Cover part of a surface with feathers that all lie the way `flow` says, each one's tip over the roots of the next. Past the hem they hang free."""
    for lv in levels:
        rows, across = CUTS[lv]; spots, rng = scatter(v, f, ok, space, SPREAD[lv], seed); pos, hem, tone, faces = [], [], [], []
        for p in spots:
            _, n, _, _ = tree.find_nearest(Vector(p)); d = Vector(flow(p)); d = (d - n * d.dot(n)).normalized(); d = (Matrix.Rotation(rng.uniform(-0.17, 0.17), 3, n) @ d).normalized(); L, W = size(p); grow = SPREAD[lv] ** 0.9; L *= rng.uniform(0.88, 1.12) * (1 + (grow - 1) * 0.6); W *= grow * rng.uniform(0.9, 1.1); g0, g1 = lift(p); g1 *= rng.uniform(0.7, 1.3); base = len(pos); t = rng.uniform(0.74, 1.0); c = Vector(p)
            for y in rows:
                q = c + d * L * y; at, m, _, _ = tree.find_nearest(q); up = g0 + g1 * y ** 1.4; off = q - at; k = hug * max(0.0, 1 - (off - m * off.dot(m)).length / 0.012); q = (q + n * up) * (1 - k) + (at + m * up) * k; m = (m * k + n * (1 - k)).normalized(); e = (q - c).normalized() if y > 0 else d; s = d.cross(m).normalized(); w = W / 2 * min(1, 0.45 + 1.6 * y) * math.sqrt(max(0.0, 1 - max(0.0, (y - 0.55) / 0.45) ** 2.2))
                for u in across: pos.append(tuple(G(*(q + s * (u * w) - m * (abs(u) * w * 0.3 if lv < 2 else 0))))); hem.append(0.05 * abs(u) if lv < 2 else 0.03); tone.append(t * (0.62 + 0.38 * min(1, y * 1.7)))
            k = len(across)
            for i in range(len(rows) - 1):
                for j in range(k - 1): a = base + i * k + j; faces.append((a, a + 1, a + k + 1, a + k))
        me = bpy.data.meshes.new(piece); me.from_pydata(pos, [], faces); me['hem'] = hem; me['tone'] = tone; give(piece + LEVELS[lv], me, FEATHER, smooth=180); print(f'{piece}{LEVELS[lv]}: {len(spots)} feathers', flush=True)
def hooded(p): return smin(egg((abs(p[0]), p[1], p[2]), (0.083, 1.668, -0.012), (0.026, 0.048, 0.043)), smin(egg(p, (0, 1.667, 0), (0.106, 0.109, 0.1275)), smin(egg(p, (0, 1.605, 0), (0.084, 0.062, 0.105)), skull(p), 0.03), 0.02), 0.03) # room for the ears, cheeks and jaw
def skull(p): return smin(egg(p, (0, 1.71, -0.016), (0.109, 0.131, 0.134)), egg(p, (0, 1.585, -0.022), (0.089, 0.078, 0.097)), 0.05)
MOUTH = (0.061, 1.6, 0.041)
def mouth(p): return math.hypot(p[0] / MOUTH[0], (p[1] - MOUTH[1]) / MOUTH[2]) if p[2] > 0 else 9
def hood(nu, nv):
    """The mask under the feathers: found by looking in from all around, open only at the mouth and jaw."""
    C = np.array((0, 1.69, -0.012)); v, f = [], []
    def out(d):
        r = 0.32
        for _ in range(60): r -= max(0.0004, hooded(C + d * r) * 0.8)
        return C + d * r
    for j in range(nv + 1):
        for i in range(nu): t, a = 2 * pi * i / nu, math.radians(0.5 + 151 * j / nv); v.append(out(np.array((sin(a) * sin(t), cos(a), sin(a) * cos(t)))))
    rim = mouth
    for j in range(nv):
        for i in range(nu):
            q = (j * nu + i, (j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu, j * nu + (i + 1) % nu)
            if rim(sum(v[k] for k in q) / 4) > 1: f.append(q)
    n = {}
    for q in f:
        for a, b in zip(q, q[1:] + q[:1]): e = (min(a, b), max(a, b)); n[e] = n.get(e, 0) + 1
    for k in {k for e, c in n.items() if c == 1 for k in e}:
        p = v[k]
        if rim(p) < 1.35: r = rim(p); d = np.array((p[0] / r, MOUTH[1] + (p[1] - MOUTH[1]) / r, p[2])) - C; v[k] = out(d / np.linalg.norm(d))
    return v, f
def bill(points, wide, high, low, k):
    """Half of a beak: a ridge on top, full cheeks and a flat side, along a curve."""
    def make(bm):
        rows = []
        for (y, z), w, h, l in zip(points, wide, high, low): rows.append([bm.verts.new((w * (abs(cos(q)) ** 0.8) * (1 if cos(q) >= 0 else -1), y + (h * sin(q) ** 1.35 if sin(q) > 0 else -l * abs(sin(q)) ** 0.6), z)) for q in (2 * pi * j / k for j in range(k))])
        for a, b in zip(rows, rows[1:]): [bm.faces.new((a[j], b[j], b[(j + 1) % k], a[(j + 1) % k])) for j in range(k)]
        bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return make
def crow():
    """The head of a crow, worn as a mask: its beak over his nose, its eyes over his, and only his mouth and jaw his own."""
    p = 'crow'; v, f = hood(72, 46); tri = [(q[0], q[a], q[b]) for q in f for a, b in ((1, 2), (2, 3))]; tree = surface(v, tri); brow = np.array((0, 1.69, 0.105))
    for lv, (nu, nv) in enumerate(((44, 28), (28, 18), (16, 11), (10, 7))):
        a, b = hood(nu, nv); me = bpy.data.meshes.new(p); me.from_pydata([G(*q) for q in a], [], b); o = new(p, me); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = 0.005; m.offset = -1; m = baked(o); m['hem'] = [0.05] * len(m.vertices); m['tone'] = [0.5] * len(m.vertices); give(p + LEVELS[lv], m, FEATHER, smooth=70)
        k = (18, 12, 7, 5)[lv]; at = range(9) if lv < 1 else (0, 2, 4, 6, 8) if lv < 2 else (0, 4, 8)
        for y, z, w, h, l in (((1.684, 1.6865, 1.687, 1.6845, 1.679, 1.67, 1.658, 1.6445, 1.631), (0.085, 0.105, 0.125, 0.146, 0.167, 0.187, 0.204, 0.217, 0.225), (0.0365, 0.0348, 0.0312, 0.0268, 0.0222, 0.0172, 0.0118, 0.0066, 0.001), (0.0405, 0.038, 0.0342, 0.0298, 0.025, 0.0193, 0.013, 0.007, 0.001), (0.0085, 0.0085, 0.0081, 0.0076, 0.0069, 0.006, 0.005, 0.0036, 0.001)), ((1.6685, 1.6705, 1.671, 1.6695, 1.6655, 1.6595, 1.6515, 1.6425, 1.634), (0.085, 0.104, 0.123, 0.141, 0.158, 0.174, 0.188, 0.199, 0.207), (0.0345, 0.0328, 0.029, 0.0245, 0.0197, 0.0148, 0.01, 0.0053, 0.001), (0.004, 0.004, 0.0038, 0.0035, 0.0031, 0.0026, 0.002, 0.0012, 0.0005), (0.0405, 0.0395, 0.036, 0.0295, 0.0225, 0.0155, 0.0096, 0.0045, 0.0005))): pick = lambda s: [s[i] for i in at]; shape(p + LEVELS[lv], RUBBER, bill(list(zip(pick(y), pick(z))), pick(w), pick(h), pick(l), k), smooth=62)
        if lv < 3:
            for s in (1, -1): q, n, _, _ = tree.find_nearest(Vector((s * 0.05, 1.701, 0.1))); q = q + n * 0.006; ball_ = ball(*((24, 15), (14, 9), (7, 5))[lv]); shape(p + LEVELS[lv], RUBBER, ball_, tuple(q - n * 0.0075), (0, 0, 0), (0.0172,) * 3); shape(p + LEVELS[lv], GLOW, ball_, tuple(q + n * 0.0005), (0, 0, 0), (0.0128,) * 3)
    clip = lambda t: min(1, max(0, t))
    def flow(q): away = np.array(q) - brow; away = away / (np.linalg.norm(away) + 1e-6); front = clip((1.716 - q[1]) / 0.03) * clip((q[2] - 0.02) / 0.03); k = clip((1.76 - q[1]) / 0.1) * (1 - front); return tuple(away * (1 - k - front) + np.array((q[0] * 1.2, -1, -0.12)) * k + np.array((1 if q[0] > 0 else -1, -0.3, -0.55)) * front) # over the crown, down the neck, and back along the cheeks
    face = lambda q: mouth(q) < 1.02; big = lambda q: min(1, max(0, np.linalg.norm(np.array(q) - brow) / 0.24)); eye = lambda q: math.hypot(abs(q[0]) - 0.05, q[1] - 1.701) < 0.0165 and q[2] > 0.05
    plumage(p, tree, v, tri, lambda q: not face(q) and not eye(q), lambda q: 0.0088 + 0.0085 * big(q), lambda q: (0.03 + 0.047 * big(q), 0.0175 + 0.0185 * big(q)), flow, lambda q: (0.0015, 0.007 + 0.013 * big(q) ** 2), 11)
    # Bristles that lie forward over the root of the beak.
    top = lambda q: q[2] > 0.05 and 1.718 < q[1] < 1.752 and abs(q[0]) < 0.034; plumage(p, tree, v, tri, top, lambda q: 0.0062, lambda q: (0.04, 0.0088), lambda q: (q[0] * 2, -0.9, 0.6), lambda q: (0.007, 0.012), 5, hug=0.0, levels=range(2))
    # A brow that shades the eyes, and gives them their stare.
    plumage(p, tree, v, tri, lambda q: q[2] > 0.03 and 0.026 < abs(q[0]) < 0.078 and abs(q[1] - (1.7115 + (abs(q[0]) - 0.03) * 0.4)) < 0.0055, lambda q: 0.0062, lambda q: (0.034, 0.0135), lambda q: (0.8 if q[0] > 0 else -0.8, 0.2, -0.75), lambda q: (0.0135, 0.0175 - 0.011 * min(1, max(0, (abs(q[0]) - 0.045) / 0.03))), 9, hug=0.5, levels=range(3))
BODYG = BVHTree.FromPolygons([Vector(v) for v in P], I.tolist())
def plumes():
    """A ruff of feathers from the neck over the shoulders, longest at its edge."""
    far = lambda q: math.sqrt((q[0] / 0.242) ** 2 + ((q[1] - 1.475) / (0.128 if q[2] > 0 else 0.2)) ** 2 + ((q[2] + 0.01) / 0.24) ** 2); k = lambda q: min(1, max(0, (far(q) - 0.3) / 0.6)); plumage('plumes', BODYG, P, I, lambda q: q[1] < 1.548 and far(q) < 0.93, lambda q: 0.0135 + 0.0125 * k(q), lambda q: (0.058 + 0.088 * k(q), 0.029 + 0.021 * k(q)), lambda q: (q[0] * 1.5, -0.06 - 0.12 * k(q), (q[2] + 0.012) * 1.4), lambda q: (0.007, 0.018 + 0.012 * k(q)), 7, hug=0.72)
def wings():
    """Where the wings leave the back: feathers that hide the joint. The wings themselves move, and are drawn by src/render/wings.ts."""
    plumage('wings', BODYG, P, I, lambda q: q[2] < -0.03 and math.hypot(abs(q[0]) - 0.078, (q[1] - 1.35) * 0.8) < 0.052, lambda q: 0.0125, lambda q: (0.085, 0.034), lambda q: ((1 if q[0] > 0 else -1) * 0.75, -0.8, -0.2), lambda q: (0.01, 0.03), 3, hug=0.5)
MAKE = {f.__name__: f for f in (armor, casque, jets, racks, limbs, halo, crest, mantle, visor, fins, cape, tabard, crow, plumes, wings)}
def shaded(pos, nor, idx):
    """How much light reaches every corner: the share of a fan of rays that gets away from the body and from the piece itself."""
    n = len(pos) // 3; p = np.array(pos).reshape(-1, 3); m = np.array(nor).reshape(-1, 3); own = BVHTree.FromPolygons([Vector(v) for v in p], np.array(idx).reshape(-1, 3).tolist()); skin = BVHTree.FromPolygons([Vector(unG(G(*v))) for v in P], I.tolist()); fan = []
    for i in range(12): z = 1 - (i + 0.5) / 12 * 0.93; r = (1 - z * z) ** 0.5; fan.append((r * cos(i * 2.4), r * sin(i * 2.4), z))
    seen, out = {}, []
    for v in range(n):
        key = (round(p[v][0], 3), round(p[v][1], 3), round(p[v][2], 3), round(m[v][0], 1), round(m[v][1], 1), round(m[v][2], 1)); w = seen.get(key)
        if w is None:
            c = Vector(m[v]); a = c.orthogonal().normalized(); b = c.cross(a); o = Vector(p[v]) + c * 0.0025; w = 0.0
            for x, y, z in fan:
                d = a * x + b * y + c * z; h = own.ray_cast(o, d, 0.09)[3]; k = skin.ray_cast(o, d, 0.09)[3]; h = min(h if h is not None else 0.09, k if k is not None else 0.09); w += h / 0.09
            w = seen[key] = 0.25 + 0.75 * w / 12
        out.append(round(w, 3))
    return out
def collect(parts):
    """One list of corners per piece. Corners are shared where the surface is smooth and doubled where it has an edge."""
    pos, nor, reg, idx, far, tone, seen = [], [], [], [], [], [], {}
    for k, (me, r, s, smooth) in enumerate(parts):
        if not me.get('ready'): me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth)); me.calc_loop_triangles(); me['ready'] = 1
        L = me.loops; V = me.vertices; CN = me.corner_normals; H = me.get('hem'); Q = me.get('tone')
        for t in me.loop_triangles:
            c = []
            for l in t.loops:
                x, y, z = unG(V[L[l].vertex_index].co); a, b, e = unG(CN[l].vector); key = (k, round(x * s, 5), round(y, 5), round(z, 5), round(a * s, 2), round(b, 2), round(e, 2)); i = seen.get(key)
                if i is None: i = seen[key] = len(reg); pos.extend((round(x * s, 5), round(y, 5), round(z, 5))); nor.extend((round(a * s, 4), round(b, 4), round(e, 4))); reg.append(r); far.append(round(H[L[l].vertex_index], 4) if H else 0.05); tone.append(Q[L[l].vertex_index] if Q else 1.0)
                c.append(i)
            if len(set(c)) == 3: idx.extend(c if s > 0 else c[::-1])
    return {'pos': pos, 'nor': nor, 'reg': reg, 'idx': idx, 'hem': far, 'ao': [round(a * t, 3) for a, t in zip(shaded(pos, nor, idx), tone)]}
bpy.ops.wm.read_factory_settings(use_empty=True)
for name, make in MAKE.items():
    if ONLY and name not in ONLY: continue
    make(); out = [collect(pieces[name + e]) for e in LEVELS if name + e in pieces]; json.dump(out[0] if len(out) == 1 else {'levels': out}, open(f'{DIR}/{name}.json', 'w')); print(f'{name}: {len(out[0]["reg"])} corners,', ' '.join(str(len(o['idx']) // 3) for o in out), 'triangles', flush=True)
if LOOK:
    s = bpy.context.scene; tint = {11: (0.5, 0.42, 0.3), 2: (0.05, 0.3, 0.3), 3: (0.8, 0.3, 0.25), 5: (0.55, 0.58, 0.62), 6: (0.05, 0.28, 0.34), 8: (0.75, 0.45, 0.12), 9: (0.9, 0.86, 0.82), 10: (0.02, 0.02, 0.025), 12: (0.3, 0.95, 1.0), 13: (0.018, 0.018, 0.03)}; mats = {}
    for r, c in tint.items(): m = mats[r] = bpy.data.materials.new(str(r)); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = 0.9 if r in (5, 6, 8) else 0; b.inputs['Roughness'].default_value = 0.28; b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = 2.5 if r == 12 else 0
    body = bpy.data.meshes.new('body'); body.from_pydata([G(*v) for v in P], [], I.tolist()); body.shade_smooth(); skin = bpy.data.materials.new('b'); skin.use_nodes = True; skin.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.13, 0.15, 1); body.materials.append(skin); names = [n for n in MAKE if n in pieces]
    head = bpy.data.meshes.new('h'); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1, matrix=Matrix.Translation(G(0, 1.7, 0)) @ Matrix.Diagonal((0.076, 0.095, 0.112, 1))); bm.to_mesh(head); bm.free(); head.shade_smooth(); head.materials.append(skin)
    for i, n in enumerate(names):
        for j, back in enumerate((0, 1)):
            M = Matrix.Translation((i * 1.45, 0, -j * 2.15)) @ Matrix.Rotation(math.radians(-28 + back * 185), 4, 'Z')
            for q in (body, head) if not (n == 'casque') else (body,): o = new('x', q); o.matrix_world = M
            for me, r, sx, _ in pieces[n]: o = new('x', me); o.matrix_world = M @ Matrix.Diagonal((sx, 1, 1, 1)); (me.materials.append(mats[r]) if not me.materials else None)
    w = s.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.7, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7; sun = new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4; sun.rotation_euler = (0.8, 0.2, 0.5)
    W = max(1, len(names)) * 1.45; cam = new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W, 4.4); cam.location = (W / 2 - 0.72, -9, -0.15); cam.rotation_euler = (pi / 2, 0, 0); s.camera = cam; s.render.engine = 'CYCLES'; s.cycles.samples = 10; s.cycles.use_denoising = True; k = 1500 / max(W, 4.4); s.render.resolution_x = 1500; s.render.resolution_y = int(4.4 * k) if W >= 4.4 else 1500; s.render.filepath = LOOK; bpy.ops.render.render(write_still=True)
