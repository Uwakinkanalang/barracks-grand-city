# Models the jeepney and the tricycle, in Blender:
#   blender --background --factory-startup --python tools/jeeps.py -- <folder> [preview]
# Then `node tools/jeeps.mjs <folder>` packs the result into src/assets/jeeps.bin.
# Shapes are written the way the game sees a vehicle: x to its left, y up from the road, z ahead, in metres.
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; os.makedirs(OUT, exist_ok=True)
pi, sin, cos, rad, sqrt = math.pi, math.sin, math.cos, math.radians, math.sqrt
B = lambda x, y, z: Vector((x, -z, y))
# Finishes, numbered as in src/render/vehicles.ts.
PAINT, TRIM, GLOSS, CHROME, CABIN, SEAT, HEAD, TAIL = 0, 1, 2, 3, 4, 5, 6, 7
SIGN, AMBER, PLATE, RUBBER, ALLOY, DARK, WHITE, GOLD, ORANGE, WINDOW, SCARLET, DIAL = 10, 11, 12, 13, 14, 15, 18, 20, 21, 24, 25, 27
YELLOW, TEAL, ROYAL, GREEN, VINYL, STEEL, CREAM, WOOD = 28, 29, 30, 31, 32, 33, 34, 35
CHROME = 36  # polished by hand every morning: brighter than the chrome of ordinary cars
TINT, LENS = 0, 1
parts = []  # (object, group, how far away it still shows: 0 close up, 1 across the street, 2 always)
def add(bm, fin, keep=2, group='body', smooth=38, both=False):
    """Turn a mesh into a finished part; `both` adds its mirror image on the other side."""
    if both:
        o = bm.copy(); bmesh.ops.scale(o, vec=(-1, 1, 1), verts=o.verts[:]); bmesh.ops.reverse_faces(o, faces=o.faces[:]); add(o, fin, keep, group, smooth)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.set_sharp_from_angle(angle=rad(smooth)); o = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o)
    at = me.attributes.new('F', 'INT', 'POINT'); at.data.foreach_set('value', [fin] * len(me.vertices)); parts.append((o, group, keep)); return o
def turned(bm, rot=(0, 0, 0), at=(0, 0, 0)):
    m = Matrix.Rotation(rad(rot[1]), 4, 'Z') @ Matrix.Rotation(rad(rot[0]), 4, 'X') @ Matrix.Rotation(-rad(rot[2]), 4, 'Y'); bm.transform(Matrix.Translation(B(*at)) @ m); return bm
def rbox(cx, cy, cz, hx, hy, hz, r=0.01, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bm.transform(Matrix.Translation(B(cx, cy, cz)) @ Matrix.Diagonal((hx, hz, hy, 1)))
    if r: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r, hx * .98, hy * .98, hz * .98), segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    return bm
def tube(pts, r, sides=10, cap=True):
    bm = bmesh.new(); P = [Vector(p) for p in pts]; n = len(P); R = r if isinstance(r, (list, tuple)) else [r] * n; rings = []; up = Vector((0.13, 0.97, 0.21)).normalized()
    for i in range(n):
        t = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); s = t.cross(up); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = s.cross(t).normalized(); up = u; ring = []
        for k in range(sides): a = k / sides * 2 * pi; q = P[i] + (s * cos(a) + u * sin(a)) * R[i]; ring.append(bm.verts.new(B(*q)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides): bm.faces.new([a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]])
    if cap: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return bm
def spin(prof, seg, at, axis='z', flip=1):
    """Spin a profile of (radius, distance along the axis) round an axis through `at`."""
    bm = bmesh.new(); rings = []; F = {'z': lambda c, s, h: (c, s, h), 'x': lambda c, s, h: (h, c, s), 'y': lambda c, s, h: (s, h, c)}[axis]; P = lambda c, s, h: B(*(a + b for a, b in zip(at, F(c, s, h * flip))))
    for r, h in prof: rings.append([bm.verts.new(P(0, 0, h))] if r < 1e-6 else [bm.verts.new(P(cos(k / seg * 2 * pi) * r, sin(k / seg * 2 * pi) * r, h)) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            u = []; [u.append(v) for v in (a[k % len(a)], a[(k + 1) % len(a)], b[(k + 1) % len(b)], b[k % len(b)]) if v not in u]
            if len(u) > 2: bm.faces.new(u)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return bm
def blob(cx, cy, cz, rx, ry, rz, sub=2):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); bm.transform(Matrix.Translation(B(cx, cy, cz)) @ Matrix.Diagonal((rx, rz, ry, 1))); return bm
def loft(rows, thick=0, close=False):
    """A sheet through rows of points. With `thick` it becomes a slab, `thick` deep on its inner side."""
    bm = bmesh.new(); V = [[bm.verts.new(B(*p)) for p in r] for r in rows]; n = len(rows[0])
    for a, b in zip(V, V[1:]):
        for k in range(n if close else n - 1): bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    bm.normal_update()
    if thick:
        g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm
def slab(profile, x0, x1, r=0.0, seg=2):
    """A flat outline of (z, y) points, as thick as from x0 to x1."""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new(B(x0, y, z)) for z, y in profile]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(x1 - x0, 0, 0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if r: bmesh.ops.bevel(bm, geom=[q for q in bm.edges if len(q.link_faces) == 2 and q.calc_face_angle(0) > 1.2], offset=r, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    return bm
FACE = {'front': (Vector((1, 0, 0)), Vector((0, 0, 1))), 'back': (Vector((-1, 0, 0)), Vector((0, 0, -1))), 'left': (Vector((0, 0, -1)), Vector((1, 0, 0))), 'right': (Vector((0, 0, 1)), Vector((-1, 0, 0)))}
def flat(shapes, face, at, lift=0.004):
    """Lay flat shapes of (across, up) points on one side of the vehicle, as someone standing there sees them."""
    R, N = FACE[face]; bm = bmesh.new()
    for s in shapes: bm.faces.new([bm.verts.new(B(*(Vector(at) + R * u + Vector((0, 1, 0)) * v + N * lift))) for u, v in s])
    bm.normal_update()
    want = B(*N)
    for f in bm.faces:
        if f.normal.dot(want) < 0: f.normal_flip()
    return bm
def text(s, size, fin, face, at, keep=1, group='body', wide=1.0, lift=0.005, lean=0.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 2; c.offset = size * 0.018; c.shear = lean; o = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(o); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    R, N = FACE[face]; bm = bmesh.new(); bm.from_mesh(me)
    for v in bm.verts: v.co = B(*(Vector(at) + R * v.co.x * wide + Vector((0, 1, 0)) * v.co.y + N * lift))
    bm.normal_update(); want = B(*N)
    for f in bm.faces:
        if f.normal.dot(want) < 0: f.normal_flip()
    return add(bm, fin, keep, group)
def star(u, v, r, k=0.45, n=5): return [(u + sin(i * pi / n) * (r if i % 2 == 0 else r * k), v + cos(i * pi / n) * (r if i % 2 == 0 else r * k)) for i in range(n * 2)]
def fan(shape): c = (sum(p[0] for p in shape) / len(shape), sum(p[1] for p in shape) / len(shape)); return [[c, shape[i], shape[(i + 1) % len(shape)]] for i in range(len(shape))]
def bolt(u0, u1, v, h, teeth, lean=0.12):
    """A zigzag stripe, as painted along every other jeepney."""
    n = teeth * 2; top = [(u0 + (u1 - u0) * i / n + (lean if i % 2 else 0), v + (h if i % 2 else h * .3)) for i in range(n + 1)]; return [[top[i], top[i + 1], (top[i + 1][0], top[i + 1][1] - h * .55), (top[i][0], top[i][1] - h * .55)] for i in range(n)]
def lamp(x, y, z, r, lens=HEAD, keep=2, face=1, both=True, seg=18, bezel=CHROME):
    add(spin([(0, -.05), (r * .9, -.05), (r * 1.18, -.012), (r * 1.18, .012), (r * 1.02, .02), (r, .008)], seg, (x, y, z), 'z', face), bezel, keep, both=both); add(spin([(r * 1.0, .006), (r * .7, .02), (0, .028)], seg, (x, y, z), 'z', face), lens, keep, both=both)
def sack(at, ry):
    """Rice on its way to market, tied at both ends."""
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1); q = lambda v, e: math.copysign(abs(v) ** e, v)
    for v in bm.verts: x, y, z = v.co.z, v.co.y, v.co.x; k = 1 + .05 * sin(x * 9 + y * 4) * cos(z * 7); v.co = B(q(x, .8) * .33, q(y, .6) * .115 * k, q(z, .6) * .19 * k * (1 - .35 * max(0, abs(x) - .7) / .3))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); add(turned(bm, (0, ry, 0), at), CREAM, 1)
def horse(x, y, z, s, keep=0):
    """The little chrome horse that rides on the bonnet."""
    T = lambda pts, r: add(tube([(x + a * s, y + b * s, z + c * s) for a, b, c in pts], [q * s for q in r], 7), CHROME, keep)
    T([(0, .095, -.075), (0, .108, -.03), (0, .12, .02), (0, .15, .055), (0, .195, .078), (0, .215, .082)], [.024, .031, .031, .026, .017, .014]); T([(0, .215, .068), (0, .205, .1), (0, .188, .13)], [.013, .016, .009])
    for m in (-1, 1): T([(.016 * m, .1, -.07), (.02 * m, .055, -.055), (.02 * m, .005, -.075)], [.017, .009, .008]); T([(.016 * m, .12, .04), (.02 * m, .1, .09), (.02 * m, .06, .1 if m > 0 else .075)], [.013, .008, .007]); T([(.007 * m, .216, .07), (.009 * m, .238, .068)], [.006, .002])
    T([(0, .115, -.09), (0, .11, -.13), (0, .06, -.15)], [.01, .013, .004]); T([(0, .16, .045), (0, .2, .058), (0, .222, .066)], [.007, .012, .006])
    add(rbox(x, y + .003, z, .03 * s, .005, .11 * s, .003, 1), CHROME, keep)
made = {}
def finish(name, extra):
    """Join parts by group and distance, work out how much light reaches every corner, and write it all down."""
    groups = {}
    for o, g, k in parts: groups.setdefault(f'{g}{k}', []).append(o)
    W.light_settings.distance = 0.55; tris = 0; lo, hi = [9] * 3, [-9] * 3; joined = []
    for key, L in groups.items():
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active = L[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = f'{name}-{key}'; me = o.data; me.materials.clear(); me.materials.append(mat); joined.append((key, o))
        bm = bmesh.new(); bm.from_mesh(me); long = lambda: [e for e in bm.edges if e.calc_length() > .34]
        for _ in range(4):
            e = long()
            if not e: break
            bmesh.ops.subdivide_edges(bm, edges=e, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
        c = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = c; me.attributes.active_color_name = 'AO'
    for key, o in joined:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); me = o.data; me.calc_loop_triangles(); nl = len(me.loops); nv = len(me.vertices)
        vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi); nor = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', nor); nor = nor.reshape(-1, 3); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); F = np.empty(nv, np.int32); me.attributes['F'].data.foreach_get('value', F); O = np.empty(nv * 4, np.float32); me.color_attributes['AO'].data.foreach_get('color', O); O = O.reshape(-1, 4)[:, 0]
        tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri); q = np.round(nor * 127).astype(np.int32); k = vi.astype(np.int64) * 16777216 + (q[:, 0] + 128) * 65536 + (q[:, 1] + 128) * 256 + (q[:, 2] + 128); _, first, inv = np.unique(k, return_index=True, return_inverse=True); v = vi[first]; n = nor[first]
        P = np.stack([co[v, 0], co[v, 2], -co[v, 1]], 1).astype(np.float32); Q = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1).astype(np.float32); R = np.stack([F[v].astype(np.float32), np.clip(O[v], 0, 1)], 1).astype(np.float32); T = inv[tri].astype(np.uint32)
        for e, a in (('p', P), ('n', Q), ('r', R), ('i', T)): a.tofile(os.path.join(OUT, f'{name}-{key}.{e}'))
        tris += len(T) // 3; lo = [min(a, float(b)) for a, b in zip(lo, P.min(0))]; hi = [max(a, float(b)) for a, b in zip(hi, P.max(0))]; print('MADE', name, key, len(T) // 3, 'ao', round(float(O.mean()), 2)); o.hide_render = True
    made[name] = {**extra, 'groups': [k for k, _ in joined], 'lo': lo, 'hi': hi}; print('BOUNDS', name, tris, [round(a, 2) for a in lo], [round(a, 2) for a in hi]); L = [o for _, o in joined]; parts.clear(); return L

# ------------------------------------------------------------------ the jeepney
def jeepney():
    HW, Y0, SILL, HEADER, EAVE, FLOOR = .97, .52, 1.28, 1.9, 2.05, .56; AX, AR, AY = 1.95, .47, .37; Z1, Z0 = .1, -3.05  # half width, heights, axles and the length of the passenger part
    arch = lambda z, c: AY + sqrt(max(0, AR * AR - (z - c) ** 2)) if abs(z - c) < AR else 0
    zs = [Z0 + (Z1 - Z0) * i / 42 for i in range(43)]
    # Sides: a steel skirt, the painted middle, a yellow band and a chrome sill, one above the other.
    def band(y0, y1, fin, out=0.0, thick=.02): add(loft([[(HW + out - .035 * max(0, .75 - y) ** 1.0, max(y, min(y1, arch(z, -AX))), z) for z in zs] for y in (y1, (y0 + y1) / 2, y0)], thick), fin, 2, both=True)
    band(Y0, .66, STEEL, .004); band(.66, 1.15, PAINT); band(1.15, 1.225, YELLOW, .004); band(1.225, SILL, CHROME, .012, .03)
    add(tube([(HW + .002, max(Y0, arch(z, -AX)) + .004, z) for z in [Z0 + (Z1 - Z0) * i / 60 for i in range(61)]], .012, 6), CHROME, 1, both=True)
    for y in (.565, .61): add(tube([(HW + .004, y, Z0 + .05), (HW + .004, y, -AX - AR - .03)], .008, 5), CHROME, 0, both=True); add(tube([(HW + .004, y, -AX + AR + .03), (HW + .004, y, Z1 - .04)], .008, 5), CHROME, 0, both=True)
    for i in range(6): z = Z0 + .02 + (Z1 - Z0 - .04) * i / 5; add(rbox(HW - .012, (SILL + HEADER) / 2, z, .014, (HEADER - SILL) / 2 + .02, .026 if 0 < i < 5 else .035, .006, 1), CHROME, 2, both=True)
    add(tube([(HW - .02, 1.42, Z0 + .03), (HW - .02, 1.42, Z1 - .03)], .011, 7), CHROME, 1, both=True)  # guard rail
    add(tube([(HW - .055, 1.86, Z0 + .06), (HW - .055, 1.85, (Z0 + Z1) / 2), (HW - .055, 1.86, Z1 - .06)], .036, 9), ORANGE, 1, both=True)  # rolled-up rain cover
    for i in range(5): z = Z0 + .35 + i * .6; add(tube([(HW - .055, 1.9, z), (HW - .012, 1.86, z), (HW - .05, 1.815, z)], .006, 5), TRIM, 0, both=True)
    add(rbox(HW - .012, (HEADER + EAVE) / 2, (Z0 + 1.5) / 2, .02, (EAVE - HEADER) / 2, (1.5 - Z0) / 2, .008, 1), PAINT, 2, both=True); add(rbox(HW + .006, HEADER + .012, (Z0 + 1.5) / 2, .012, .014, (1.5 - Z0) / 2, .004, 1), CHROME, 1, both=True)
    # Painted decoration on both flanks.
    for face, m in (('left', 1), ('right', -1)):
        x = HW * m; at = (x, .905, (Z0 + Z1) / 2); L = (Z1 - Z0) / 2 - .04
        add(flat(bolt(-L, L - .12, -.11, .17, 9), face, at, .010), YELLOW, 2); add(flat(bolt(-L, L - .12, -.045, .12, 9), face, at, .014), SCARLET, 1); add(flat(bolt(-L, L - .12, .0, .06, 9), face, at, .018), WHITE, 1)
        keep = [s for u in (-1.28, 1.28) for s in fan(star(u, .06, .15))]; add(flat(keep, face, at, .022), WHITE, 1); add(flat([s for u in (-1.28, 1.28) for s in fan(star(u, .06, .105))], face, at, .025), ROYAL, 1)
        add(flat([[(-.66, -.085), (.66, -.085), (.74, .06), (.66, .205), (-.66, .205), (-.74, .06)]], face, at, .022), ROYAL, 1); add(flat([[(-.63, -.065), (.63, -.065), (.70, .06), (.63, .185), (-.63, .185), (-.70, .06)]], face, at, .025), GOLD, 1); add(flat([[(-.61, -.05), (.61, -.05), (.675, .06), (.61, .17), (-.61, .17), (-.675, .06)]], face, at, .028), ROYAL, 1)
        text('BITUIN NG EDSA', .17, WHITE, face, (x, .962, at[2]), 1, lift=.032, wide=.86, lean=.12); text('CUBAO  *  ESPAÑA  *  QUIAPO', .115, YELLOW, face, (x + .008 * m, 1.975, -1.45), 1, lift=.004); text('BAWAL SUMABIT', .075, YELLOW, face, (x + .008 * m, 1.975, .6), 0, lift=.004)
        for i in range(9): z = Z0 + .2 + i * .34; add(spin([(0, 0), (.017, 0), (.017, .008), (.012, .016), (0, .018)], 8, (x + .016 * m, 1.187, z), 'x', m), [AMBER, SCARLET, WHITE][i % 3], 0)
    # Inside: floor, two long benches, lining, grab rails.
    add(rbox(0, FLOOR - .02, (Z0 + 1.35) / 2, HW - .03, .02, (1.35 - Z0) / 2, .004, 1), STEEL, 2); add(rbox(0, FLOOR - .1, -.8, .42, .07, 2.2, .01, 1), TRIM, 2)
    add(rbox(.73, .905, (Z0 - .1) / 2 + .02, .2, .045, (-.1 - Z0) / 2 - .02, .03, 3), VINYL, 2, both=True); add(rbox(.72, .72, (Z0 - .1) / 2 + .02, .175, .14, (-.1 - Z0) / 2 - .02, .006, 1), CREAM, 1, both=True)
    add(rbox(HW - .045, 1.12, (Z0 - .1) / 2 + .02, .02, .15, (-.1 - Z0) / 2 - .05, .014, 2), VINYL, 1, both=True)
    for i in range(7): z = -.32 - i * .4; add(rbox(.73, .92, z, .202, .034, .004, .002, 1), CABIN, 0, both=True)
    for m in (-1, 1): add(tube([(.34 * m, 1.98, .05), (.34 * m, 1.9, .0), (.34 * m, 1.9, Z0 + .12), (.34 * m, 1.98, Z0 + .06)], .014, 7), CHROME, 1)
    # Roof: a shallow vault of ribbed steel with a lining, a painted edge, a rack and what people send along.
    ys = lambda u: EAVE + .14 * (1 - u * u); us = [-1, -.8, -.6, -.4, -.2, 0, .2, .4, .6, .8, 1]; ZR = [1.62, 1.55, 1.0, .5, 0, -.5, -1, -1.5, -2, -2.5, -3.05, -3.12]
    add(loft([[(u * 1.0, ys(u) - (.03 if z in (1.62, -3.12) else 0), z) for u in us] for z in ZR], -.02), WHITE, 2, smooth=60); add(loft([[(u * .95, ys(u) - .045, z) for u in us][::-1] for z in ZR[1:-1]]), CREAM, 1, smooth=60)
    for i in range(11): z = 1.3 - i * .42; add(tube([(u * .985, ys(u) + .003, z) for u in us], .011, 5), STEEL, 1)
    for m in (-1, 1): add(tube([(1.0 * m, EAVE + .005, z) for z in (1.62, -3.12)], .02, 7), CHROME, 2)
    for y, r in ((.13, .013), (.21, .016)): add(tube([(.8 * m * 1.0, EAVE + y + .02, z) for m, z in ((1, .62), (1, -2.95), (-1, -2.95), (-1, .62), (1, .62))], r, 7), CHROME, 1)
    for m in (-1, 1):
        for i in range(8): z = .62 - i * .51; add(tube([(.8 * m, ys(.8) - .01, z), (.8 * m, EAVE + .23, z)], .01, 6), CHROME, 1)
    for x in (-.4, 0, .4): add(tube([(x, ys(x) + .012, .6), (x, ys(x) + .012, -2.93)], .012, 5), CHROME, 0)
    add(spin([(.16, -.075), (.2, -.09), (.32, -.085), (.365, -.05), (.375, 0), (.365, .05), (.32, .085), (.2, .09), (.16, .075), (.16, -.075)], 26, (.3, EAVE + .25, -2.42), 'y'), RUBBER, 1); add(spin([(0, -.03), (.17, -.03), (.17, .05), (.1, .055), (.05, .085), (0, .09)], 20, (.3, EAVE + .25, -2.42), 'y'), ALLOY, 1)
    for x, z, w, d, h, c, ry in ((-.38, -2.5, .24, .3, .15, WOOD, 6), (-.34, -1.72, .3, .24, .13, CREAM, -10), (.28, -1.6, .26, .3, .11, GREEN, 14)): add(turned(rbox(0, 0, 0, w, h, d, .03 if c != WOOD else .008, 2), (0, ry, 0), (x, EAVE + .155 + h, z)), c, 1)
    sack((-.3, EAVE + .28, -.95), 20); sack((.26, EAVE + .27, -.8), -15); sack((-.02, EAVE + .5, -.88), 50)
    # The back: an open doorway with a step, handles, lamps and good wishes.
    add(rbox(.7, .915, Z0 - .012, .27, .37, .018, .006, 1), PAINT, 2, both=True); add(rbox(.7, .58, Z0 - .018, .275, .06, .018, .004, 1), STEEL, 2, both=True); add(rbox(.43, 1.24, Z0 - .012, .018, .68, .024, .008, 2), CHROME, 2, both=True); add(rbox(0, 1.975, Z0 - .012, HW, .075, .022, .008, 1), PAINT, 2); add(rbox(.7, 1.255, Z0 - .02, .27, .02, .02, .006, 1), CHROME, 1, both=True)
    text('GOD BLESS OUR TRIP', .115, YELLOW, 'back', (0, 1.975, Z0 - .034), 1, lift=.004); text('KEEP', .1, WHITE, 'back', (.7, 1.13, Z0 - .03), 1, lift=.004); text('DISTANCE', .1, WHITE, 'back', (-.7, 1.13, Z0 - .03), 1, lift=.004, wide=.86)
    for m in (-1, 1): add(flat(fan(star(0, 0, .09)), 'back', (.7 * m, .97, Z0 - .03), .006), YELLOW, 1)
    lamp(.8, .8, Z0 - .035, .052, TAIL, 2, -1); lamp(.64, .8, Z0 - .035, .04, AMBER, 1, -1); lamp(.8, .67, Z0 - .035, .03, TAIL, 0, -1); lamp(.56, 1.975, Z0 - .036, .022, TAIL, 0, -1); lamp(.8, 1.975, Z0 - .036, .022, AMBER, 0, -1)
    add(rbox(0, .43, Z0 - .13, .55, .018, .12, .008, 1), STEEL, 2); add(tube([(.5, .43, Z0 - .2), (.5, .52, Z0 - .02)], .015, 6), TRIM, 1, both=True); add(rbox(.76, .5, Z0 - .09, .2, .045, .05, .02, 2), CHROME, 2, both=True)
    add(tube([(.37, .75, Z0 - .02), (.36, .8, Z0 - .09), (.36, 1.7, Z0 - .09), (.37, 1.75, Z0 - .02)], .014, 8), CHROME, 1, both=True)
    add(rbox(-.68, .5, Z0 - .145, .16, .052, .005, .004, 1), PLATE, 1); text('NCR 408', .075, ROYAL, 'back', (-.68, .5, Z0 - .15), 0, lift=.004)
    for m in (-1, 1): add(rbox(.8 * m, .36, -AX - .56, .15, .15, .006, .003, 1), RUBBER, 1); add(flat(fan(star(0, 0, .06)), 'back', (.8 * m, .37, -AX - .568), .004), WHITE, 0)
    # Under the floor: frame, axles, springs, exhaust, wheel housings.
    for m in (-1, 1): add(rbox(.4 * m, .42, -.1, .035, .055, 2.85, .006, 1), TRIM, 2); add(tube([(.55 * m, .36, -AX - .5), (.55 * m, .29, -AX), (.55 * m, .36, -AX + .5)], .022, 6), DARK, 0); add(rbox(.58 * m, .74, -AX, .015, .2, .5, .004, 1), TRIM, 1)
    for z in (AX, -AX): add(tube([(-.8, .37, z), (.8, .37, z)], .045, 8), TRIM, 1)
    add(blob(0, .37, -AX, .15, .15, .16, 2), TRIM, 1); add(tube([(.2, .33, 1.2), (.22, .3, 0), (.24, .3, -2.4), (.3, .33, -3.0)], .03, 8), STEEL, 1)
    # Nose: narrow bonnet between flat wings, slatted chrome grille, big round lamps.
    zc, zf = 1.6, 2.7; hw = lambda t: .6 - .1 * t; top = lambda t: 1.3 - .13 * t ** 1.4; cuts = [0, .2, .4, .6, .8, 1]
    def rib(t): z = zc + (zf - zc) * t; w = hw(t); h = top(t); return [(w, .6, z), (w, .8, z), (w, h - .1, z), (w - .015, h - .045, z), (w - .06, h - .008, z), (w * .5, h + .018, z), (0, h + .028, z), (-w * .5, h + .018, z), (-w + .06, h - .008, z), (-w + .015, h - .045, z), (-w, h - .1, z), (-w, .8, z), (-w, .6, z)]
    add(loft([rib(t) for t in cuts], -.015), PAINT, 2, smooth=45); add(tube([(0, top(t) + .032, zc + (zf - zc) * t) for t in cuts], .011, 7), CHROME, 1)
    for m in (-1, 1):
        for i in range(7): t = .24 + i * .085; add(turned(rbox(0, 0, 0, .006, .085, .016, .004, 1), (0, 0, 0), ((hw(t) + .004) * m, .98, zc + (zf - zc) * t)), CHROME, 1)
        add(flat([[(-.3, -.05), (.32, -.05), (.4, .0), (.32, .05), (-.3, .05)]], 'left' if m > 0 else 'right', (.565 * m, 1.13 if 0 else .83, 2.12), .02), YELLOW, 1)
    wing = [(1.42, .55)] + [(AX - AR * cos(a), AY + AR * sin(a)) for a in [rad(28 + 124 * i / 14) for i in range(15)]] + [(2.52, .56), (2.76, .56), (2.79, .9), (2.74, .985), (2.62, 1.015), (1.42, 1.06)]
    add(slab(wing, .5, HW + .005, .02, 2), PAINT, 2, both=True); add(tube([(HW + .008, y, z) for z, y in wing[1:16]], .013, 6), CHROME, 1, both=True); add(tube([(HW + .004, 1.045, 1.44), (HW + .004, 1.0, 2.62), (HW + .004, .97, 2.745), (HW + .004, .9, 2.785), (HW + .004, .6, 2.77)], .012, 6), CHROME, 1, both=True)
    add(rbox(.53, .75, 1.95, .02, .2, .55, .004, 1), TRIM, 1, both=True)
    add(rbox(0, .885, 2.715, .53, .29, .02, .01, 1), TRIM, 2); add(rbox(0, 1.165, 2.735, .55, .032, .045, .016, 2), CHROME, 2); add(rbox(0, .615, 2.735, .55, .026, .04, .012, 2), CHROME, 2); add(rbox(.53, .89, 2.735, .026, .28, .042, .012, 2), CHROME, 2, both=True)
    for i in range(11): x = -.44 + i * .088; add(rbox(x, .89, 2.745, .017, .255, .02, .008, 1), CHROME, 1)
    add(flat(fan(star(0, 0, .13)), 'front', (0, .9, 2.77), .012), SCARLET, 1); add(flat(fan(star(0, 0, .09)), 'front', (0, .9, 2.77), .018), YELLOW, 1)
    lamp(.755, .84, 2.80, .098, HEAD, 2, 1, seg=22); lamp(.755, .655, 2.79, .04, AMBER, 1, 1); add(rbox(.755, .955, 2.83, .115, .008, .055, .004, 1), CHROME, 0, both=True)
    add(rbox(0, .47, 2.9, .96, .062, .035, .03, 3), CHROME, 2); add(rbox(.42, .47, 2.8, .035, .04, .09, .006, 1), TRIM, 1, both=True)
    for h in (.62, .74): add(tube([(x * .88, .47 if abs(x) == 1 else h, 2.945 - (.05 if abs(x) == 1 else 0)) for x in (-1, -.93, -.5, 0, .5, .93, 1)], .019, 8), CHROME, 1)
    for x in (-.45, -.15, .15, .45): lamp(x, .665, 2.985, .058, HEAD if abs(x) > .3 else AMBER, 1, 1, False, 14)
    add(rbox(0, .47, 2.94, .16, .05, .004, .003, 1), PLATE, 1); text('NCR 408', .075, ROYAL, 'front', (0, .47, 2.945), 0, lift=.004)
    horse(0, 1.2, 2.45, 1.25, 1); horse(.36, 1.2, 2.32, .85); horse(-.36, 1.2, 2.32, .85)
    for m in (-1, 1):
        add(tube([(.8 * m, 1.02, 2.3), (.86 * m, 1.3, 2.28), (.9 * m, 1.36, 2.26)], .009, 6), CHROME, 1); add(spin([(0, .0), (.075, 0), (.085, .012), (.07, .035), (0, .045)], 16, (.9 * m, 1.4, 2.25), 'z'), CHROME, 1); add(spin([(.074, 0), (0, -.004)], 16, (.9 * m, 1.4, 2.249), 'z'), GLOSS, 0)
        add(tube([(.3 * m, 1.33, 1.62), (.3 * m, 1.34, 1.75), (.3 * m, 1.345, 1.98), (.3 * m, 1.35, 2.06)], [.014, .016, .02, .05], 12), CHROME, 0)  # horns
        add(tube([(.93 * m, 1.05, 2.68), (.95 * m, 1.6, 2.66), (.97 * m, 1.95, 2.6)], .004, 4), CHROME, 0); add(flat([[(0, 0), (.16, -.03), (0, -.07)]], 'left', (.97 * m, 1.94, 2.6), 0), SCARLET, 0); add(flat([[(0, 0), (.16, -.03), (0, -.07)]], 'right', (.97 * m, 1.94, 2.44), 0), SCARLET, 0)
    # Cab: scuttle, windscreen, dashboard, front seats.
    add(slab([(1.2, .55), (1.44, .55), (1.44, 1.06), (1.62, 1.07), (1.62, 1.31), (1.2, 1.31)], HW - .05, HW, .008, 1), PAINT, 2, both=True); add(rbox(0, 1.19, 1.6, HW - .02, .125, .025, .01, 1), PAINT, 2); add(rbox(0, .8, 1.5, HW - .06, .28, .02, .004, 1), CABIN, 2); add(rbox(0, 1.31, 1.58, HW - .01, .016, .045, .01, 2), CHROME, 1)
    lean = lambda y: 1.6 - (y - 1.31) * .17
    add(tube([(HW - .03, 1.3, lean(1.3)), (HW - .03, 2.02, lean(2.02))], .03, 8), PAINT, 2, both=True); add(tube([(0, 1.3, lean(1.3)), (0, 2.02, lean(2.02))], .016, 7), CHROME, 2)
    for y in (1.33, 1.93): add(tube([(-HW + .04, y, lean(y)), (HW - .04, y, lean(y))], .016, 7), CHROME, 1)
    pane = lambda s, g, f, k: add(loft([[(.02 * s, 1.93, lean(1.93)), (.5 * s, 1.93, lean(1.93)), ((HW - .05) * s, 1.93, lean(1.93))], [(.02 * s, 1.33, lean(1.33)), (.5 * s, 1.33, lean(1.33)), ((HW - .05) * s, 1.33, lean(1.33))]][::s]), f, k, g)
    for s in (-1, 1): pane(s, 'glass', TINT, 0); pane(s, 'far', WINDOW, 2); add(tube([(.5 * s, 1.34, lean(1.34) + .02), (.32 * s, 1.62, lean(1.62) + .024)], .006, 5), TRIM, 0)
    add(rbox(-.42, 1.44, 1.545, .4, .075, .004, .002, 1), WHITE, 1); text('CUBAO', .1, SCARLET, 'front', (-.42, 1.462, 1.55), 1, lift=.004); text('via España', .05, ROYAL, 'front', (-.42, 1.4, 1.55), 0, lift=.004)
    # The signboard over the windscreen.
    add(slab([(1.45, 1.94), (1.62, 1.95), (1.7, 2.16), (1.62, 2.2), (1.45, 2.16)], -.93, .93, .012, 2), PAINT, 2); add(rbox(0, 2.075, 1.702, .6, .058, .012, .004, 1), SIGN, 1); add(rbox(0, 2.075, 1.69, .625, .076, .014, .008, 1), CHROME, 1); text('QUIAPO - CUBAO', .1, SCARLET, 'front', (0, 2.075, 1.714), 1, lift=.004)
    for m in (-1, 1): lamp(.78 * m, 2.07, 1.7, .045, AMBER, 1, 1, False, 12)
    for i in range(7): add(spin([(0, 0), (.018, 0), (.016, .02), (0, .028)], 8, (-.48 + i * .16, 1.985, 1.64), 'z'), [AMBER, SCARLET, HEAD][i % 3], 0)
    add(rbox(0, 1.22, 1.44, HW - .06, .06, .09, .03, 2), VINYL, 1); add(rbox(.42, 1.32, 1.42, .15, .045, .05, .02, 2), CABIN, 0)
    for k in (0, 1): add(spin([(.044, 0), (.044, .008), (.037, .01), (.036, .002), (0, .002)], 18, (.488 - .136 * k, 1.32, 1.372), 'z', -1), CHROME, 0); add(spin([(.035, .0), (0, .001)], 18, (.488 - .136 * k, 1.32, 1.369), 'z', -1), DIAL, 0)
    for i in range(8): add(blob(-.62 + i * .13, 1.92 - .018 * (i % 2), 1.44, .014, .02, .014, 1), [WHITE, YELLOW][i % 2], 0)  # sampaguita garland
    add(tube([(-.75, 1.93, 1.45), (-.2, 1.905, 1.44), (.35, 1.93, 1.45)], .005, 4), GREEN, 0)
    for x, w in ((.42, .25), (-.42, .25)): add(rbox(x, .76, .72, w, .05, .23, .035, 3), VINYL, 2); add(turned(rbox(0, 0, 0, w, .27, .045, .035, 3), (-9, 0, 0), (x, 1.06, .46)), VINYL, 2); add(rbox(x, .64, .72, w - .03, .08, .2, .01, 1), CABIN, 1)
    add(tube([(.12, .56, 1.12), (.1, .95, 1.02), (.1, 1.0, 1.0)], [.012, .012, .02], 7), TRIM, 0); add(tube([(.42, .72, 1.5), (.42, 1.16, 1.33)], .022, 7), TRIM, 0)
    # Doors, hung from the scuttle, open above the sill.
    for y0, y1, f, o in ((.56, .66, STEEL, .004), (.66, 1.15, PAINT, 0), (1.15, 1.225, YELLOW, .004), (1.225, SILL, CHROME, .012)): add(rbox(HW - .018 + o, (y0 + y1) / 2, .65, .018, (y1 - y0) / 2, .543, .004, 1), f, 2, 'door')
    add(rbox(HW - .045, .92, .65, .012, .33, .5, .006, 1), CABIN, 0, 'door'); add(tube([(HW + .012, 1.05, .2), (HW + .035, 1.05, .22), (HW + .035, 1.05, .34), (HW + .012, 1.05, .36)], .01, 7), CHROME, 0, 'door'); add(tube([(HW - .06, 1.12, .62), (HW - .1, 1.12, .66), (HW - .1, 1.12, .86), (HW - .06, 1.12, .9)], .011, 7), CHROME, 0, 'door'); add(flat(fan(star(0, 0, .16)), 'left', (HW, .9, .68), .006), YELLOW, 1, 'door'); add(flat(fan(star(0, 0, .11)), 'left', (HW, .9, .68), .010), SCARLET, 1, 'door')
    add(rbox(HW - .018, 1.6, .12, .02, .34, .026, .006, 1), CHROME, 2, both=True); add(rbox(HW - .03, .56, .65, .03, .03, .56, .008, 1), STEEL, 1, both=True)
    # Steering wheel and needles, modelled where they are fitted.
    hx, hy, hz, tilt = .42, 1.2, 1.31, .55; up = Vector((0, cos(tilt), -sin(tilt))) if 0 else Vector((0, cos(tilt), sin(tilt) * -1)); side = Vector((1, 0, 0)); c = Vector((hx, hy, hz)); R = .185
    add(tube([tuple(c + side * cos(a) * R + up * sin(a) * R) for a in [i / 28 * 2 * pi for i in range(29)]], .013, 8, False), GLOSS, 0, 'helm')
    for a in (90, 210, 330): add(tube([tuple(c), tuple(c + side * cos(rad(a)) * R + up * sin(rad(a)) * R)], .008, 6), CHROME, 0, 'helm')
    add(blob(hx, hy, hz, .035, .035, .035, 2), CHROME, 0, 'helm'); add(rbox(.488, 1.336, 1.365, .0022, .018, .001, 0), SCARLET, 0, 'needle')
    rig = {'hinge': [HW - .02, 1.19], 'open': 1.1, 'handle': [HW + .035, 1.05, .28], 'pull': [HW - .1, 1.12, .76], 'helm': [hx, hy, hz, -tilt, R], 'dial': [.488, 1.32, 1.365, 0, .136, 2.27], 'floor': FLOOR, 'sill': .59, 'gap': [.1, 1.2], 'side': HW, 'roof': 2.0}
    return {'seat': [.42, .86, .77, 1.95], 'rig': rig, 'bench': [[m * .7, .95, -.42 - i * .52, -m * pi / 2, FLOOR] for i in range(5) for m in (1, -1)]}

# ------------------------------------------------------------------ the tricycle
def tricycle():
    X, WR, AZ = .5, .3, .7; IN, OUTX = .15, -.76; RY = lambda x: 1.79 + .09 * (1 - (x / .88) ** 2)
    P = lambda x, y, z: (X + x, y, z)
    # The bike: frame, engine, tank, saddle, fork, bars.
    for m in (-1, 1): add(tube([P(.03 * m, .86, .36), P(.05 * m, .7, .22), P(.09 * m, .38, .12), P(.1 * m, .34, -.2), P(.08 * m, .5, -.42), P(.08 * m, .72, -.62), P(.07 * m, .76, -.8)], .016, 7), TRIM, 1)
    add(tube([P(0, .88, .38), P(0, .78, .1), P(0, .72, -.3)], .024, 8), TRIM, 2); add(rbox(X, .47, .03, .1, .085, .15, .03, 3), ALLOY, 2); add(rbox(X, .4, -.12, .12, .07, .12, .03, 3), DARK, 1)
    for i in range(6): add(rbox(X, .54 + i * .022, .13 + i * .008, .075, .006, .075, .003, 1), ALLOY, 1 if i % 2 == 0 else 0)
    add(rbox(X, .6, .15, .055, .085, .055, .01, 1), DARK, 2); add(spin([(0, 0), (.08, 0), (.085, .012), (.06, .03), (0, .034)], 16, P(.1, .45, .02), 'x'), ALLOY, 0)
    tank = blob(X, .83, .15, .125, .1, .25, 3); add(tank, PAINT, 2); add(spin([(0, 0), (.028, 0), (.026, .012), (0, .014)], 12, P(0, .925, .2), 'y'), CHROME, 0)
    for f, m in (('left', 1), ('right', -1)): add(flat([[(-.13, -.02), (.12, -.035), (.14, .0), (-.1, .02)]], f, P(.12 * m, .83, .15), .006), YELLOW, 0)
    add(rbox(X, .785, -.27, .12, .035, .3, .034, 3), SEAT, 2); add(rbox(X, .69, -.5, .085, .06, .18, .03, 2), PAINT, 2); add(tube([P(.09, .8, -.6), P(.09, .84, -.76), P(-.09, .84, -.76), P(-.09, .8, -.6)], .012, 7), CHROME, 1)
    for m in (-1, 1): add(tube([P(.075 * m, .98, .42), P(.075 * m, .3, AZ)], [.02, .024], 9), CHROME, 2); add(tube([P(.09 * m, .36, -.35), P(.09 * m, .3, -AZ)], .016, 7), TRIM, 1); add(tube([P(.1 * m, .68, -.55), P(.1 * m, .33, -AZ + .02)], [.026, .02], 9), CHROME, 1); add(tube([P(.05 * m, .42, -.27), P(.2 * m, .4, -.27)], .014, 7), RUBBER, 1)
    add(tube([P(-.33, .965, .37), P(-.25, .965, .4), P(-.12, .985, .44), P(0, .97, .45), P(.12, .985, .44), P(.25, .965, .4), P(.33, .965, .37)], .012, 8), CHROME, 2)
    for m in (-1, 1): add(tube([P(.23 * m, .965, .41), P(.345 * m, .965, .364)], .018, 8), RUBBER, 1); add(tube([P(.14 * m, .99, .44), P(.22 * m, 1.13, .4), P(.26 * m, 1.16, .4)], .006, 5), CHROME, 1); add(spin([(0, 0), (.048, 0), (.05, .012), (0, .03)], 14, P(.28 * m, 1.18, .39), 'z'), CHROME, 1); lamp(X + .12 * m, .86, .5, .024, AMBER, 1, 1, False, 10)
    lamp(X, .87, .555, .08, HEAD, 2, 1, False, 20); add(spin([(0, 0), (.04, 0), (.04, .02), (0, .022)], 14, P(0, .985, .46), 'y'), DIAL, 0)
    arc = lambda c, r, a0, a1, w, n=10: [[(X + u * w, WR + r * sin(a) - abs(u) ** 3 * .02, c + r * cos(a)) for u in (-1, -.6, 0, .6, 1)] for a in [rad(a0 + (a1 - a0) * i / n) for i in range(n + 1)]]
    add(loft(arc(AZ, .335, 25, 165, .07), .008), CHROME, 2, smooth=60); add(loft(arc(-AZ, .34, 20, 160, .075), .008), PAINT, 2, smooth=60); lamp(X, .73, -.87, .04, TAIL, 2, -1, False, 14); add(rbox(X, .58, -.99, .09, .045, .004, .003, 1), PLATE, 1); text('NCR 72', .05, ROYAL, 'back', (X, .58, -.995), 0, lift=.004)
    add(tube([P(.07, .52, .2), P(.12, .36, .2), P(.13, .27, .05), P(.14, .28, -.3), P(.15, .33, -.92)], [.018, .018, .018, .035, .04], 9), CHROME, 1); add(tube([P(-.1, .42, -.1), P(-.1, .32, -AZ)], .02, 7), CHROME, 0)
    # The sidecar: a small painted cabin with a bench, a rounded nose and a clear screen.
    W0, W1, XM = OUTX, IN, (OUTX + IN) / 2; hw = (IN - OUTX) / 2
    prof = [(-.86, .34), (.55, .34), (.8, .42), (.92, .58), (.94, .76), (.86, .92), (.8, .95), (.34, .95), (.27, .62), (-.12, .6), (-.2, .92), (-.86, .98)]
    add(slab(prof, W0, W0 + .025, .006, 1), PAINT, 2); add(slab([(-.86, .34), (.55, .34), (.8, .42), (.92, .58), (.94, .76), (.86, .92), (.8, .95), (-.2, .95), (-.86, .98)], W1 - .025, W1, .006, 1), PAINT, 2)
    nose = [(.5, .335), (.62, .345), (.8, .42), (.92, .58), (.945, .76), (.87, .92), (.8, .955)]; xs = [W0 + (W1 - W0) * i / 6 for i in range(7)]; bulge = lambda x: .05 * (1 - ((x - XM) / hw) ** 2)
    add(loft([[(x, y, z + bulge(x) * min(1, max(0, (z - .5) * 3))) for x in xs] for z, y in nose], .015), PAINT, 2, smooth=60); add(rbox(XM, .35, -.15, hw, .015, .7, .004, 1), STEEL, 2); add(rbox(XM, .66, -.86, hw, .32, .015, .006, 1), PAINT, 2)
    add(rbox(XM, .64, -.42, hw - .03, .05, .22, .035, 3), VINYL, 2); add(rbox(XM, .48, -.42, hw - .03, .11, .2, .006, 1), CREAM, 1); add(turned(rbox(0, 0, 0, hw - .03, .24, .04, .035, 3), (-10, 0, 0), (XM, .92, -.68)), VINYL, 2)
    add(tube([(W0 + .012, y, z) for z, y in prof[6:11]], .013, 7), CHROME, 1); add(tube([(W0, .985, -.86), (W1, .985, -.86)], .013, 7), CHROME, 1); add(tube([(x, .96, .8 + bulge(x)) for x in xs], .013, 7), CHROME, 1)
    # Decoration: stripes, the operators' association and the body number.
    add(flat([[(-.42, -.05), (.42, -.05), (.42, .0), (-.42, .0)]], 'back', (XM, .52, -.876), .006), YELLOW, 1); add(flat([[(-.42, .0), (.42, .0), (.42, .035), (-.42, .035)]], 'back', (XM, .52, -.876), .006), WHITE, 1); text('TODA', .17, WHITE, 'back', (XM, .8, -.876), 1, lift=.006, lean=.1); text('0127', .12, YELLOW, 'back', (XM, .655, -.876), 1, lift=.006)
    text('0127', .15, WHITE, 'front', (XM, .73, 1.0), 1, lift=.004); add(flat([[(-.4, -.03), (.4, -.03), (.4, .02), (-.4, .02)]], 'front', (XM, .59, .968), .008), YELLOW, 0)
    for z0, z1 in ((-.84, -.24),): add(flat([[(-.3, -.03), (.3, -.03), (.3, .03), (-.3, .03)]], 'right', (W0, .82, -.54), .006), YELLOW, 1)
    text('SAN ISIDRO', .085, WHITE, 'right', (W0, .72, -.54), 1, lift=.006); add(flat([[(-.62, -.02), (.66, -.02), (.66, .03), (-.62, .03)]], 'right', (W0, .46, .0), .006), YELLOW, 1); add(flat([s for z in (.62,) for s in fan(star(0, 0, .11))], 'right', (W0, .72, .62), .006), WHITE, 1); add(flat([s for s in fan(star(0, 0, .07))], 'right', (W0, .72, .62), .009), SCARLET, 1)
    lamp(XM, .5, .925, .045, HEAD, 1, 1, False, 14); lamp(W0 + .1, .42, -.88, .03, TAIL, 1, -1, False, 12)
    # Posts, screen and one roof over passenger and driver.
    posts = [((W0 + .02, .95, .8), (W0 + .02, RY(W0), .56)), ((W1 - .02, .95, .8), (W1 - .02, RY(W1), .56)), ((W0 + .02, .97, -.85), (W0 + .02, RY(W0), -.85)), ((W1 - .02, .97, -.85), (W1 - .02, RY(W1), -.85))]
    for a, b in posts: add(tube([a, b], .016, 8), CHROME, 2)
    zz = lambda y: .8 - (y - .95) / (RY(0) - .95) * .24
    for f, g, k in ((LENS, 'glass', 0),): add(loft([[(x, y, zz(y) + bulge(x) * (1 - (y - .95) / .9)) for x in xs] for y in (1.66, 1.3, .98)]), f, k, g)
    add(tube([(x, 1.67, zz(1.67)) for x in (W0 + .02, W1 - .02)], .01, 6), CHROME, 0); add(tube([(X + .02, .84, -.72), (.8, RY(.8) - .01, -.84)], .013, 7), CHROME, 1); add(tube([(W1 - .02, 1.5, .62), (.62, RY(.62) - .01, .6)], .012, 7), CHROME, 1)
    us = [-.88, -.7, -.5, -.25, 0, .25, .5, .7, .88]; ZR = [.78, .72, .3, -.1, -.5, -.92, -.98]
    add(loft([[(x, RY(x) - (.02 if z in (.78, -.98) else 0), z) for x in us] for z in ZR], -.018), PAINT, 2, smooth=60); add(loft([[(x * .97, RY(x) - .024, z) for x in us][::-1] for z in ZR[1:-1]]), CREAM, 1, smooth=60)
    for z in (.78, -.98): add(tube([(x, RY(x) - .02, z) for x in us], .014, 7), CHROME, 1)
    for x in (-.88, .88): add(tube([(x, RY(x), .78), (x, RY(x), -.98)], .014, 7), CHROME, 1)
    for x in (-.45, 0, .45): add(loft([[(x - .03, RY(x) + .006, z), (x + .03, RY(x) + .006, z)] for z in ZR[1:-1]]), WHITE if x == 0 else YELLOW, 1)
    for i in range(10): u = -.8 + i * .178; add(flat([[(-.08, 0), (.08, 0), (0, -.1)]], 'front', (u, RY(u) - .03, .785), .004), [SCARLET, YELLOW, ROYAL, WHITE, GREEN][i % 5], 1); add(flat([[(-.08, 0), (.08, 0), (0, -.1)]], 'back', (u, RY(u) - .03, .785), 0), [SCARLET, YELLOW, ROYAL, WHITE, GREEN][i % 5], 0)
    add(rbox(-.3, 1.72, .76, .3, .05, .006, .004, 1), WHITE, 1); text('ARKILA', .08, SCARLET, 'front', (-.3, 1.72, .768), 1, lift=.003)
    # The third wheel hangs from the sidecar, with a mudguard of its own.
    add(tube([(W0, .3, -.35), (-.88, .3, -.35)], .02, 7), TRIM, 1); add(loft([[(-.82 + u * .065, .3 + .345 * sin(a), -.35 + .345 * cos(a)) for u in (-1, 0, 1)] for a in [rad(12 + 156 * i / 10) for i in range(11)]], .008), CHROME, 2, smooth=60)
    for z in (.3, -.1, -.5): add(tube([(W1, .37, z), P(-.08, .4, z)], .018, 7), TRIM, 1)
    for z in (-.7, .4): add(tube([(W0 + .05, .32, z), (W1 - .05, .32, z)], .018, 6), TRIM, 1)
    return {'bench': [[XM, .69, -.42, 0, .365]]}

# ------------------------------------------------------------------ finishing
S = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 40; W = bpy.data.worlds.new('w'); S.world = W
COL = ['#c8261d', '#141517', '#08090a', '#c6cbcf', '#1a1b1d', '#3a332c', '#f4f7ff', '#a3110d', '#d32020', '#2048e0', '#ffe9a8', '#e0801a', '#ece8da', '#131415', '#b4b9be', '#34373b', '#8b8f93', '#c2281d', '#eceae4', '#1b2742', '#c9972c', '#d8622a', '#9aa0a6', '#030304', '#0b1014', '#c8372c', '#10151f', '#120d08', '#f0c020', '#16838a', '#1c46a6', '#2f8a4c', '#8e2426', '#a7adb2', '#e9e2cd', '#9a6b3c', '#dfe3e6']
mat = bpy.data.materials.new('m'); mat.use_nodes = True; N = mat.node_tree; bs = N.nodes['Principled BSDF']; at = N.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'K'; bs.inputs['Roughness'].default_value = .35; N.links.new(at.outputs['Color'], bs.inputs['Base Color'])
ready = {}
for name, build in (('jeepney', jeepney), ('tricycle', tricycle)):
    for L in ready.values():
        for o in L: o.location = (0, 0, -500)
    ready[name] = finish(name, build())
json.dump(made, open(os.path.join(OUT, 'jeeps.json'), 'w'))
if len(A) > 1 and A[1] == 'preview':
    lin = lambda h: [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)] + [1]
    for L in ready.values():
        for o in L:
            me = o.data; F = np.empty(len(me.vertices), np.int32); me.attributes['F'].data.foreach_get('value', F); c = me.attributes.new('K', 'FLOAT_COLOR', 'POINT'); T = np.array([lin(h) for h in COL], np.float32); c.data.foreach_set('color', T[F].ravel()); o.hide_render = '-far' in o.name or '-glass' in o.name
    fl = bmesh.new(); bmesh.ops.create_grid(fl, x_segments=1, y_segments=1, size=40); me = bpy.data.meshes.new('f'); fl.to_mesh(me); f = bpy.data.objects.new('f', me); S.collection.objects.link(f); fm = bpy.data.materials.new('fm'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.2, .2, .21, 1); me.materials.append(fm)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.4; sun.data.angle = .1; sun.rotation_euler = (rad(40), rad(20), rad(30)); S.collection.objects.link(sun); W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.7, .8, .95, 1); W.node_tree.nodes['Background'].inputs[1].default_value = .8
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.lens = 40; S.render.resolution_x = 1000; S.render.resolution_y = 640; S.cycles.samples = 14; S.cycles.use_denoising = False; S.view_settings.view_transform = 'Standard'
    for name, L in ready.items():
        for k, o in ready.items():
            for q in o: q.location = (0, 0, 0 if k == name else -500)
        far = 8.2 if name == 'jeepney' else 4.2; c = Vector((0, 0, 1.05 if name == 'jeepney' else .95))
        for i, (x, y, z) in enumerate(((.72, .36, .8), (-.75, .3, -.72))):
            cam.location = c + B(x, y, z).normalized() * far; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = os.path.join(OUT, f'{name}{i}.png'); bpy.ops.render.render(write_still=True)
print('DONE')
