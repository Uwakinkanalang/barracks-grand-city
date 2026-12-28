# Second step of making heads: takes what tools/faces.py found in Google GNM, sets it on the game's own neck and beneath its hair, and bakes the skin.
#   blender --background --factory-startup --python tools/heads.py -- <folder> [size of the skin, 1024]
# Leaves <folder>/heads.f32 and heads.json for tools/people.mjs, and src/assets/skin-relief.webp and skin-tone.webp for the game.
import bpy, json, math, sys, time
from pathlib import Path
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]; DIR = Path(A[0]); SIZE = int(A[1]) if len(A) > 1 else 1024; ROOT = Path(__file__).resolve().parent.parent; D = np.load(DIR / 'heads.npz', allow_pickle=True); INFO = json.load(open(DIR / 'faces.json'))
Q, UV, GROUP = D['quads'], D['uv'].astype(np.float64), {str(n): g for n, g in zip(D['names'], D['groups'])}; EYE = np.array([0.0315, 1.681, 0.0735]); N = len(D['M'])
# The part of GNM's flat skin that the game uses: the face with its ears. Beyond it the neck and the scalp are plain.
WINDOW = [0.13, 0.36, 0.74, 0.44]  # left, bottom, width, height
clamp = lambda v, a=0.0, b=1.0: np.clip(v, a, b)
def smooth(a, b, v): t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t)
# ---------------------------------------------------------------- the old skull and neck, by the numbers in tools/people.mjs
def smin(a, b, k): h = np.maximum(k - abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * 0.25
def el(p, cx, cy, cz, rx, ry, rz): r = np.array([rx, ry, rz]); q = (p - [cx, cy, cz]) / r; k = np.linalg.norm(q, axis=1); return k * (k - 1) / np.maximum(np.linalg.norm(q / r, axis=1), 1e-9)
def rc(p, a, b, ra, rb): a, b = np.array(a), np.array(b); e = b - a; t = clamp((p - a) @ e / (e @ e)); return np.linalg.norm(p - a - t[:, None] * e, axis=1) - (ra + (rb - ra) * t)
half = lambda p: np.c_[abs(p[:, 0]), p[:, 1:]]
def crown(p): p = half(p); s = smin(el(p, 0, 1.719, -0.016, 0.0752, 0.0875, 0.097), el(p, 0, 1.668, 0.02, 0.0575, 0.086, 0.0705), 0.042); return smin(smin(s, el(p, 0, 1.737, 0.034, 0.05, 0.04, 0.052), 0.03), el(p, 0.0525, 1.708, 0.03, 0.0155, 0.03, 0.029), 0.03)
def neck(p, k): d = rc(p, (0, 1.45, -0.02), (0, 1.6, 0), 0.0605, 0.0525); d = smin(d, rc(half(p), (0.016, 1.462, 0.034), (0.052, 1.615, -0.016), 0.0125, 0.0135), 0.022); return d if k else smin(d, el(p, 0, 1.528, 0.042, 0.011, 0.015, 0.0125), 0.02)
def slim(p):
    """Hats, hair and collars are made for the masculine head and drawn a little smaller on the feminine one (`morph` in tools/people.mjs): where a spot of that smaller head was before."""
    y = p[:, 1]; t = smooth(1.522, 1.545, y); y0 = y + ((y - 0.0516) / 0.97 - y) * t; fx = 0.87 + (0.955 - 0.05 * smooth(1.575, 1.535, y0) - 0.87) * t; return np.c_[p[:, 0] / fx, y0, p[:, 2] / (0.94 + 0.03 * t)]
def onto(f, p, way=None, deep=0.0):
    """The nearest spot on a shape, or the one straight outward or inward along `way`."""
    p = p.copy()
    for _ in range(40):
        d = f(p) + deep; g = np.stack([(f(p + e) - f(p - e)) / 2e-4 for e in np.eye(3) * 1e-4], 1)
        if way is None: p -= (d / np.maximum((g * g).sum(1), 0.2))[:, None] * g * 0.9
        else: s = (g * way).sum(1); p -= clamp(d / np.where(abs(s) < 0.3, 0.3, s), -0.02, 0.02)[:, None] * way
    return p
# ---------------------------------------------------------------- fit
edge = np.unique(np.sort(np.concatenate([Q[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0); deg = np.bincount(edge.ravel(), minlength=N)
def spread(D0, held, rounds=1500):
    """Fill in what is not held so that it runs evenly from one side to the other."""
    d = D0.copy()
    for r in range(rounds): s = np.zeros_like(d); np.add.at(s, edge[:, 0], d[edge[:, 1]]); np.add.at(s, edge[:, 1], d[edge[:, 0]]); d = np.where(held[:, None], D0, s / deg[:, None])
    return d
ears, heads = GROUP['ears'] > 0, {}
for k, s in enumerate('MF'):
    was = slim if k else (lambda q: q)
    p = D[s] + (EYE - INFO['eye'][k]); y, z = p[:, 1], p[:, 2]; move, held = np.zeros_like(p), np.zeros(N, bool)
    face = (z > 0.035) & (y > 1.578) & (y < 1.708) & ~ears; held |= face | (D['inner'] > 0)
    top = ~ears & ((y > 1.742) | ((z < -0.04) & (y > 1.63))); move[top] = (onto(lambda q: crown(was(q)), p[top], deep=0.0004) - p[top]); held |= top
    low = (y < 1.535) | ((z < -0.02) & (y < 1.60)); out = np.c_[p[:, 0], 0 * y, z + 0.012]; out /= np.maximum(np.linalg.norm(out, axis=1), 1e-9)[:, None]; up = lambda q: np.c_[q[:, 0], np.maximum(q[:, 1], 1.465), q[:, 2]]; move[low] = onto(lambda q: neck(was(up(q)), k), p[low], out[low]) - p[low]; held |= low
    held |= ears; move[ears] = [0, 0.0125, -0.001]; move = spread(move, held)
    # The rims between what was held and what was not are eased, all but the features themselves.
    soft = ~(face & (y < 1.69) & (z > 0.05)) & ~ears & ~(D['inner'] > 0)
    for _ in range(24): m = np.zeros_like(move); np.add.at(m, edge[:, 0], move[edge[:, 1]]); np.add.at(m, edge[:, 1], move[edge[:, 0]]); move = np.where(soft[:, None], move * 0.5 + m / deg[:, None] * 0.5, move)
    heads[s] = p + move; print(s, 'moved up to', round(float(np.linalg.norm(move, axis=1).max() * 1000), 1), 'mm; the face itself', round(float(np.linalg.norm(move[face & (y < 1.69)], axis=1).max() * 1000), 2), 'mm; above the scalp by', round(float((-crown(was(heads[s][y > 1.75]))).min() * -1000), 2), 'mm')
# ---------------------------------------------------------------- into Blender
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
flat = np.stack([(UV[..., 0] - WINDOW[0]) / WINDOW[2], (UV[..., 1] - WINDOW[1]) / WINDOW[3]], -1)
def body(name, p, mm=1.0):
    me = bpy.data.meshes.new(name); me.from_pydata((np.c_[p[:, 0], -p[:, 2], p[:, 1]] * mm).tolist(), [], Q.tolist()); me.shade_smooth(); l = me.uv_layers.new(name='skin'); l.data.foreach_set('uv', flat.astype(np.float32).ravel()); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def rays(n): i = np.arange(n) + 0.5; f = math.pi * (1 + 5 ** 0.5) * i; r = np.sqrt(i / n); return np.stack([r * np.cos(f), r * np.sin(f), np.sqrt(1 - i / n)], 1)
def shade(o, reach):
    """How much of the sky every point sees, eyeballs included."""
    me = o.data; v = np.empty(N * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); n = np.empty(N * 3, np.float32); me.vertex_normals.foreach_get('vector', n); n = n.reshape(-1, 3); tree = BVHTree.FromPolygons([Vector(a) for a in v.tolist()], Q.tolist()); w = rays(40); a = np.zeros(N)
    balls = [Vector((sd * EYE[0], -EYE[2], EYE[1])) for sd in (-1, 1)]
    for i in range(N):
        nn = Vector(n[i]); t = nn.orthogonal().normalized(); b = nn.cross(t); p0 = Vector(v[i]) + nn * 0.0004; hit = 0.0
        for x, y, z in w.tolist():
            d = t * x + b * y + nn * z; h = tree.ray_cast(p0, d, reach)
            if h[0] is not None: hit += (1 - h[3] / reach) ** 0.5
        a[i] = 1 - hit / len(w)
    return a, n
save = []
for s in 'MF':
    p = heads[s]; e = p * [1, 1, 1] - np.c_[np.sign(p[:, 0]) * EYE[0], np.full(N, EYE[1]), np.full(N, EYE[2])]; r = np.linalg.norm(e, axis=1); low = (D['inner'] == 0) & (r < 0.0146); p[low] += e[low] * (0.0146 / r[low] - 1)[:, None]  # no lid lies inside the eyeball
    o = body(s, heads[s]); o.data.update(); ao, nor = shade(o, 0.05); save.append((heads[s], np.c_[nor[:, 0], nor[:, 2], -nor[:, 1]], ao)); print(s, 'shade', np.round(np.quantile(ao, [0, 0.05, 0.5, 1]), 2))
np.concatenate([np.concatenate([p.ravel(), n.ravel(), a.ravel()]) for p, n, a in save]).astype('<f4').tofile(DIR / 'heads.f32')
rims = []  # the edge of each upper lid, from the nose outwards, where the lashes grow
isin = D['inner'] > 0; both = np.zeros(N, bool); both[edge[isin[edge[:, 0]] != isin[edge[:, 1]]].ravel()] = True
for s in 'MF': p = heads[s]; r = p[both & ~isin & (p[:, 0] > 0.012) & (abs(p[:, 1] - EYE[1]) < 0.012) & (p[:, 2] > 0.07)]; a, b = r[r[:, 0].argmin()], r[r[:, 0].argmax()]; t = (r[:, 0] - a[0]) / (b[0] - a[0]); up = r[:, 1] >= a[1] + (b[1] - a[1]) * t - 1e-6; rims.append([np.round(q[q[:, 0].argsort()], 5).tolist() for q in (r[up], r[~up])]); print(s, 'the eye opens from', np.round((r.min(0) - EYE) * 1000, 1), 'to', np.round((r.max(0) - EYE) * 1000, 1))
json.dump(dict(n=N, rims=rims, quads=Q.ravel().tolist(), uv=np.round(flat, 5).ravel().tolist(), inner=np.flatnonzero(D['inner']).tolist(), brow=np.flatnonzero(D['brow']).tolist(), lips=np.flatnonzero((GROUP['upper_lip'] + GROUP['lower_lip']) > 0).tolist(), ears=np.flatnonzero(ears).tolist(), number=D['number'].tolist()), open(DIR / 'heads.json', 'w'))
if SIZE < 8: sys.exit()
exec(open(ROOT / 'tools' / 'skin.py', encoding='utf8').read())
