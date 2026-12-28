"""First step of making heads and faces: takes shapes out of Google GNM. Then tools/heads.py, tools/people.mjs and tools/faces.mjs, in that order:
  <GrandCityStudio>/env/Scripts/python.exe tools/faces.py <folder>
  blender --background --factory-startup --python tools/heads.py -- <folder>
  HEADS=<folder> node tools/people.mjs head headf eyes brows browsf
  node tools/faces.mjs <folder>
GNM is set up by studio/setup.bat. Its code and models are Apache 2.0."""
import json, os, sys
from pathlib import Path

import numpy as np

HOME = Path(os.environ.get('GRAND_CITY_STUDIO', Path.home() / 'GrandCityStudio')); sys.path.insert(0, str(HOME / 'gnm'))
from gnm.shape import gnm_numpy, semantic_sampler  # noqa: E402

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
G = gnm_numpy.GNM.from_custom_file(str(HOME / 'models' / 'gnm_head.npz')); S = semantic_sampler.IdentitySampler()
MIRROR, FLIP = np.asarray(G.mirror_indices), np.array([-1, 1, 1])
B = np.asarray(G.vertex_identity_basis, np.float64); B = B.reshape(-1, G.num_vertices, 3) if B.shape[-1] == 3 and B.ndim == 3 else B.reshape(G.num_vertices, 3, -1).transpose(2, 0, 1)
T = np.asarray(G.template_vertex_positions, np.float64)
B = (B + B[:, MIRROR] * FLIP) / 2; T = (T + T[MIRROR] * FLIP) / 2  # both halves of every face are alike, like the game's own
mask = lambda n: np.asarray(G.vertex_group_mask(n)) > 0
right = lambda n: np.flatnonzero(mask(n) & (T[:, 0] > 0))
MIX = {'ASIAN': 0.62, 'MIDDLE_EASTERN': 0.14, 'WHITE': 0.12, 'BLACK': 0.12}  # who you would meet in Manila, and everyone else
PRESETS = 9


def draw(sex, n, rng): return np.concatenate([S.sample_identity(semantic_sampler.Gender[sex], semantic_sampler.Ethnicity[e], max(1, round(n * k)), rng=rng) for e, k in MIX.items()]).astype(np.float64)
shape = lambda z: T + np.tensordot(z, B, 1)

rng = np.random.default_rng(11); crowd = {s: draw(s, 700, rng) for s in ('MALE', 'FEMALE')}; mean = {s: crowd[s].mean(0) for s in crowd}
base = {s: shape(mean[s]) for s in crowd}; M = (base['MALE'] + base['FEMALE']) / 2

# ---------------------------------------------------------------- landmarks, all on the +x side
skin, nose, tri = right('skin_exterior'), right('nose_region'), np.asarray(G.triangles)
eye = right('eye_interiors'); E = M[eye].mean(0)
edge = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])[np.tile(mask('skin_exterior')[tri].all(1), 3)], 1); pair, times = np.unique(edge, axis=0, return_counts=True); rim = np.unique(pair[times == 1])
lid = rim[(M[rim, 0] > 0) & (abs(M[rim, 1] - E[1]) < 0.012) & (M[rim, 2] > 0.09)]
pick = lambda ids, score: int(ids[np.argmax(score(M[ids]))])
near = lambda ids, *p: pick(ids, lambda v: -np.linalg.norm(v - np.array(p), axis=1))
mid = skin[M[skin, 0] < 0.0045]; front = mid[M[mid, 2] > 0.06]
L = dict(inner=pick(lid, lambda v: -v[:, 0]), outer=pick(lid, lambda v: v[:, 0]))
half = (M[L['inner']] + M[L['outer']]) / 2; centre = lid[abs(M[lid, 0] - half[0]) < 0.004]
L |= dict(lidup=pick(centre, lambda v: v[:, 1]), lidlow=pick(centre, lambda v: -v[:, 1]))
up, low = right('upper_lip'), right('lower_lip')
L |= dict(corner=pick(np.r_[up, low], lambda v: v[:, 0]), liptop=pick(up[M[up, 0] < 0.008], lambda v: v[:, 1]), lipbottom=pick(low[M[low, 0] < 0.006], lambda v: -v[:, 1]))
LIP = (M[up[M[up, 0] < 0.008], 1].min() + M[low[M[low, 0] < 0.006], 1].max()) / 2
L |= dict(tip=pick(front, lambda v: v[:, 2]), alar=pick(nose[M[nose, 1] < E[1] - 0.035], lambda v: v[:, 0]))
L |= dict(nasion=pick(front[abs(M[front, 1] - E[1] - 0.004) < 0.012], lambda v: -v[:, 2]))
between = front[(M[front, 1] < M[L['tip'], 1]) & (M[front, 1] > M[L['liptop'], 1])]; L |= dict(subnasal=pick(between, lambda v: -v[:, 2] + 0.3 * v[:, 1]))
L |= dict(bridge=near(front, 0.002, (M[L['nasion'], 1] + M[L['tip'], 1]) / 2, 0.14), forehead=near(front, 0.002, E[1] + 0.05, 0.13), glabella=near(front, 0.002, E[1] + 0.016, 0.13))
chin = front[M[front, 1] < M[L['lipbottom'], 1] - 0.008]; L |= dict(pogonion=pick(chin[M[chin, 1] > E[1] - 0.128], lambda v: v[:, 2]), menton=pick(chin[M[chin, 2] > 0.085], lambda v: -v[:, 1]))
at = lambda y, z: pick(skin[(abs(M[skin, 1] - y) < 0.004) & (abs(M[skin, 2] - z) < 0.006) & ~mask('ears')[skin]], lambda v: v[:, 0])
L |= dict(gonion=at(LIP + 0.002, 0.045), jaw=at(LIP - 0.02, 0.075), chinside=at(M[L['menton'], 1] + 0.012, 0.105), zygion=at(E[1] - 0.022, 0.06), temple=at(E[1] + 0.03, 0.06))
L |= dict(cheek=near(skin, 0.046, E[1] - 0.05, 0.1), apple=near(skin, 0.036, E[1] - 0.034, 0.11), brow=near(skin, 0.032, E[1] + 0.018, 0.118), browout=near(skin, 0.05, E[1] + 0.017, 0.1))
ear = right('ears'); L |= dict(helix=pick(ear, lambda v: v[:, 0]), eartop=pick(ear, lambda v: v[:, 1]), lobe=pick(ear, lambda v: -v[:, 1]))

# ---------------------------------------------------------------- sliders
P = B[:, :, :]; axis = dict(x=0, y=1, z=2)
def f(expr):
    """A measurement as numbers to multiply GNM's identity by. '+outer.y-inner.y' is the tilt of the eye."""
    row = np.zeros(len(B)); word = ''
    for c in expr + '+':
        if c in '+-' and word: n, a = word[1:].split('.'); row += (-1 if word[0] == '-' else 1) * (P[:, eye, axis[a]].mean(1) if n == 'eye' else P[:, L[n], axis[a]]); word = ''
        word += c
    return row
# name, what it measures, how many millimetres a full slider is, and where on the face it may act: centre (x, y from the eyes, z) and reach in metres
e0, m0 = M[L['subnasal']], M[L['corner']]
Y = lambda n: M[L[n], 1] - E[1]
SLIDERS = [
    ('eyeSize', '+lidup.y-lidlow.y', 3.0, (0.031, 0, 0.11), 0.026), ('eyeWidth', '+outer.x-inner.x', 3.2, (0.031, 0, 0.11), 0.028), ('eyeSpace', '+eye.x', 3.4, (0.031, 0, 0.11), 0.032), ('eyeHeight', '+eye.y', 3.6, (0.031, 0, 0.11), 0.034), ('eyeTilt', '+outer.y-inner.y', 3.4, (0.031, 0, 0.11), 0.028), ('eyeDepth', '+eye.z', 3.0, (0.031, 0, 0.11), 0.03),
    ('browHeight', '+brow.y+browout.y', 8.0, (0.03, 0.018, 0.115), 0.028), ('browRidge', '+brow.z+glabella.z', 7.0, (0.018, 0.018, 0.12), 0.036),
    ('noseWidth', '+alar.x', 4.2, (0, Y('alar'), 0.125), 0.032), ('noseLength', '-subnasal.y-tip.y', 9.0, (0, Y('tip'), 0.13), 0.036), ('noseBridge', '+bridge.z+nasion.z', 7.0, (0, Y('bridge') + 0.006, 0.13), 0.03), ('noseTip', '+tip.z', 5.5, (0, Y('tip'), 0.14), 0.03), ('noseTurn', '+tip.y-subnasal.y', 4.5, (0, Y('tip'), 0.14), 0.03),
    ('mouthWidth', '+corner.x', 5.0, (0, LIP - E[1], 0.125), 0.042), ('upperLip', '+liptop.y', 2.6, (0, Y('liptop'), 0.13), 0.026), ('lowerLip', '-lipbottom.y', 3.0, (0, Y('lipbottom'), 0.13), 0.028), ('mouthHeight', '+liptop.y+lipbottom.y+corner.y', 11.0, (0, LIP - E[1], 0.125), 0.036), ('mouthCorners', '+corner.y', 2.8, (0.02, LIP - E[1], 0.12), 0.028),
    ('jawWidth', '+gonion.x+jaw.x', 17.0, (0.055, LIP - E[1], 0.055), 0.066), ('chinWidth', '+chinside.x', 6.5, (0, Y('menton') + 0.012, 0.105), 0.042), ('chinLength', '-menton.y', 7.5, (0, Y('menton'), 0.1), 0.05), ('chinForward', '+pogonion.z', 7.0, (0, Y('pogonion'), 0.115), 0.044), ('cheekbones', '+zygion.x+apple.z', 9.0, (0.06, -0.026, 0.08), 0.044), ('cheeks', '+cheek.x+cheek.z', 11.0, (0.046, -0.05, 0.09), 0.044),
    ('forehead', '+forehead.z', 6.0, (0, 0.05, 0.11), 0.05), ('earSize', '+eartop.y-lobe.y', 11.0, (0.08, -0.03, 0.02), 0.05), ('earsOut', '+helix.x', 8.0, (0.08, -0.03, 0.02), 0.046)]
R = np.stack([f(e) for _, e, *_ in SLIDERS]); size = np.linalg.norm(R, axis=1)
moves = []
for k, (name, _, mm, (cx, cy, cz), reach) in enumerate(SLIDERS):
    A = R / size[:, None]; z = np.linalg.solve(A.T @ A * 60 + np.eye(len(B)), A[k] * 60)  # change this one, leave the others, and stay a likely face
    z *= mm / 1000 / (R[k] @ z); d = np.tensordot(z, B, 1); c = np.array([cx, E[1] + cy, cz]); far = np.minimum(np.linalg.norm(M - c, axis=1), np.linalg.norm(M - c * FLIP, axis=1)) / reach
    w = np.clip(1.75 - far, 0, 1); w = w * w * (3 - 2 * w); d *= w[:, None]; other = R @ z; moves.append(d)
    print(f'{name:13s} size {np.linalg.norm(z):5.1f}  moves up to {np.linalg.norm(d[skin], axis=1).max() * 1000:4.1f} mm, kept {np.linalg.norm(d[skin], axis=1).max() / np.linalg.norm(np.tensordot(z, B, 1)[skin], axis=1).max():.2f}')

# ---------------------------------------------------------------- ready-made faces
def settle(v, b, w):
    """Lay a face over the average one, so that what is left is its shape and not where it is or how large."""
    w = w / w.sum(); a, c = w @ v, w @ b; k = (w @ ((v - a) * (b - c)).sum(1)) / (w @ ((v - a) ** 2).sum(1)); k = 1 + (k - 1) * 0.7; return (v - a) * k + c
face = np.where(mask('skin_exterior') & (M[:, 2] > 0.045) & (M[:, 1] > E[1] - 0.13) & (M[:, 1] < E[1] + 0.05), 1.0, 0.0); looks = {}
for s in crowd:
    many = draw(s, 260, rng); d = np.stack([settle(shape(z), base[s], face) - base[s] for z in many]); mark = d[:, list(L.values())].reshape(len(d), -1); far = np.linalg.norm(mark, axis=1); ok = np.flatnonzero((far > np.quantile(far, 0.35)) & (far < np.quantile(far, 0.93)))
    chosen = [ok[np.argmin(abs(far[ok] - np.median(far[ok])))]]
    while len(chosen) < PRESETS: gap = np.min([np.linalg.norm(mark[ok] - mark[c], axis=1) for c in chosen], 0); chosen.append(ok[np.argmax(gap)])
    looks[s] = d[chosen] * 1.42; print(s, 'faces move up to', np.round(np.linalg.norm(looks[s][:, skin], axis=2).max(1) * 1000, 1), 'mm')

# ---------------------------------------------------------------- the two heads themselves
# An average is milder than anyone you meet: set the two further apart, and lift the corners of the mouth a little.
lift = moves[[s[0] for s in SLIDERS].index('mouthCorners')]; head = {s: base[s] + (base[s] - M) * 0.7 + lift * 0.45 for s in base}
whole = (mask('skin') & ~mask('mouth_sock')); num = np.cumsum(whole) - 1; quads = np.asarray(G.quads); keep = whole[quads].all(1); GROUPS = ['upper_lip', 'lower_lip', 'nose_region', 'ears', 'hockey_mask', 'eye_sockets', 'forehead_region']
np.savez(OUT / 'heads.npz', M=head['MALE'][whole], F=head['FEMALE'][whole], quads=num[quads[keep]], uv=np.asarray(G.quad_uvs)[keep], groups=np.stack([np.asarray(G.vertex_group_mask(g)) for g in GROUPS]).astype(np.float32)[:, whole], names=GROUPS, inner=(whole & ~mask('skin_exterior'))[whole], brow=(mask('left_brow_region') | mask('right_brow_region'))[whole], number=np.flatnonzero(whole))

# ---------------------------------------------------------------- write
use = mask('skin_exterior'); new = np.cumsum(use) - 1; faces = new[tri[use[tri].all(1)]]
white = right('scleras')
def centre_of(d):
    """The middle of the eyeball itself: the sphere its white lies on."""
    p = d[white]; s = np.linalg.lstsq(np.c_[2 * p, np.ones(len(p))], (p ** 2).sum(1), rcond=None)[0]; return s[:3]


ball = lambda d: d[eye].mean(0); lips = (mask('upper_lip') | mask('lower_lip'))[use]
deltas = [*looks['MALE'], *looks['FEMALE'], *moves]
np.concatenate([a.ravel() for a in [base['MALE'][use], base['FEMALE'][use], *[d[use] for d in deltas], *[ball(d) for d in deltas]]]).astype('<f4').tofile(OUT / 'shapes.f32'); faces.astype('<u4').tofile(OUT / 'faces.u32')
json.dump(dict(n=int(use.sum()), tris=len(faces), presets=PRESETS, sliders=[s[0] for s in SLIDERS], blend=1, eye=[centre_of(head[s]).tolist() for s in ('MALE', 'FEMALE')], lips=np.flatnonzero(lips).tolist(), ears=np.flatnonzero(mask('ears')[use]).tolist(), lid=new[lid].tolist(), marks={k: int(new[v]) for k, v in L.items()}), open(OUT / 'faces.json', 'w'))
for k in ('inner', 'outer', 'lidup', 'lidlow', 'corner', 'liptop', 'lipbottom', 'tip', 'alar', 'nasion', 'subnasal', 'menton', 'pogonion', 'gonion', 'jaw', 'chinside', 'zygion'): print(k.ljust(10), np.round((M[L[k]] - E) * 1000, 1))
