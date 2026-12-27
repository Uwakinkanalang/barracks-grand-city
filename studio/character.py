"""Makes a person with Google GNM and saves it as a GLB file: a body with a skeleton, skin and eye colours, a painted
T-shirt and shorts (GNM has no clothes, hair or skin colours of its own), and a few facial expressions."""
import argparse, json, os, struct, sys
from pathlib import Path

import numpy as np

HOME = Path(os.environ.get('GRAND_CITY_STUDIO', Path.home() / 'GrandCityStudio'))
sys.path.insert(0, str(HOME / 'gnm'))
from gnm.shape import gnm_numpy, gnm_utils, semantic_sampler  # noqa: E402

HERE = Path(__file__).resolve().parent
FACES = {'smile': 'HAPPY', 'surprise': 'SURPRISE', 'sad': 'CORNERS_DOWN', 'talk': 'FUNNELER'}


def load():
    return gnm_numpy.GNM.from_custom_file(str(HOME / 'models' / 'gnm_body.npz')).without_helper_joints()


def person(gnm, seed, variety=0.8):
    """The numbers that make someone who they are. The same seed always gives the same person."""
    rng, who = np.random.default_rng(seed), np.zeros(gnm.identity_dim, np.float32)
    part = gnm_utils.region_to_component_indices_map(gnm_utils.BasisType.IDENTITY, gnm)
    who[part['skel']] = (np.clip(rng.standard_normal(len(part['skel'])), -2, 2) * variety) @ gnm.skeletal_pca_mapping
    for name in ('body', 'face', 'hand'):
        who[part[name]] = np.clip(rng.standard_normal(len(part[name])), -2, 2) * variety
    return who


def expressions(gnm):
    """Face shapes by name, as GNM expression numbers."""
    sampler = semantic_sampler.ExpressionSampler()
    def look(label):
        return np.asarray(sampler.sample_expression(semantic_sampler.Expression[label], num_samples=16, rng=np.random.default_rng(1))).mean(0).astype(np.float32)
    out = {name: look(label) for name, label in FACES.items()}
    blink = np.zeros(gnm.expression_dim, np.float32)
    for side, label in (('left_eye', 'WINK_LEFT'), ('right_eye', 'WINK_RIGHT')):
        at = [i for i, n in enumerate(gnm.expression_names) if n.startswith(side)]
        blink[at] = look(label)[at]
    return {'blink': blink, **out}


def rgb(code):
    """A web colour as the linear light values that GLB files expect."""
    c = np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def mask(gnm, name):
    return np.asarray(gnm.vertex_group_mask(name)) > 0


def clothed(gnm):
    """How far each point is inside the clothes (below 0 is bare skin), and how far above the waist where the T-shirt
    meets the shorts. Measured on GNM's standard body, so they fit everyone."""
    v, w, names = np.asarray(gnm.template_vertex_positions, np.float64), np.asarray(gnm.skinning_weights), list(gnm.joint_names)
    j, (x, y, z) = np.asarray(gnm.template_joint_positions, np.float64), v.T
    arm, sleeve = sum(w[i] for i, n in enumerate(names) if any(k in n for k in ('_arm', '_elbow', '_hand'))) > 0.5, np.ones(len(v))
    for side in ('left', 'right'):
        a, b = j[names.index(side + '_arm')], j[names.index(side + '_elbow')]; long = np.linalg.norm(b - a); mine = arm & (np.sign(x) == np.sign(a[0]))
        sleeve[mine] = (0.62 * long - (v - a) @ (b - a) / long)[mine]
    neck = j[names.index('neck')]; collar = np.minimum(np.sqrt(x ** 2 + (y - neck[1] - 0.065) ** 2 + (z - neck[2] - 0.02) ** 2) - 0.105, 1.47 - 0.9 * np.maximum(z, 0) - y)
    inside = np.minimum(np.minimum(collar, sleeve), y - 0.56); inside[~mask(gnm, 'skin')] = -1
    return inside, y - 0.93


def slit(tri, field, points, only=None):
    """Cuts triangles along the line where `field` is 0, so a hem is a clean line and not a saw-tooth. Returns the new
    triangles and, for every point added, the two points it lies between, how far along, and the one it is coloured like."""
    side = field > 0; cross = side[tri].any(1) & ~side[tri].all(1) & (True if only is None else only[tri].all(1)); out, added, seen = [], [], {}
    def between(a, b, like):
        key = (min(a, b), max(a, b), like == max(a, b))
        if key not in seen: seen[key] = points + len(added); added.append((a, b, field[a] / (field[a] - field[b]), like))
        return seen[key]
    for t in tri[cross]:
        while side[t[0]] == side[t[1]] or side[t[0]] == side[t[2]]: t = np.roll(t, 1)
        a, b, c = map(int, t); out += [(a, between(a, b, a), between(a, c, a)), (between(a, b, b), b, c), (between(a, b, b), c, between(a, c, c))]
    return np.concatenate([tri[~cross], np.array(out, tri.dtype).reshape(-1, 3)]), added


def drape(gnm, v, cover, loose=0.008, rounds=70):
    """Turns the covered part of the body into cloth: even it out, then lift it off the skin."""
    e = np.asarray(gnm.edge_list); a, b = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]
    count = np.maximum(np.bincount(a, minlength=len(v)), 1)[:, None]; out = v.copy()
    for _ in range(rounds):
        near = np.stack([np.bincount(a, out[b, k], len(v)) for k in range(3)], 1) / count
        out[cover] += 0.6 * (near[cover] - out[cover])
    n = np.asarray(gnm.compute_vertex_normals(v)); lift = cover.astype(float)
    for _ in range(3): lift = np.where(cover, (np.bincount(a, lift[b], len(v)) / count[:, 0] + lift) / 2, 0)
    # Cloth never sinks into the skin it covers.
    sunk = np.minimum(((out - v) * n).sum(1), 0)
    return np.where(cover[:, None], out + n * (loose * lift - sunk)[:, None], v)


def paint(gnm, cover, above, colours):
    c = np.tile(rgb(colours['skin']), (gnm.num_vertices, 1))
    def on(m, code): c[m] = rgb(code)
    lips = mask(gnm, 'upper_lip') | mask(gnm, 'lower_lip')
    c[lips] = c[lips] * [0.86, 0.62, 0.6]
    for name, code in (('mouth_sock', '#5a2a2a'), ('gums', '#b5696a'), ('teeth', '#e9e3d6'), ('tongue', '#a85a5c'), ('eye_interiors', '#eeeae4'), ('irises', colours['eyes']), ('pupils', '#0b0a0a')):
        on(mask(gnm, name), code)
    on(cover & (above > 0), colours['shirt']); on(cover & (above <= 0), colours['shorts'])
    return c


def build(gnm, who, colours):
    """Everything the GLB needs, with the points nobody can see (the clear front of the eyes) left out."""
    inside, above = clothed(gnm); cover = inside > 0
    bare = np.asarray(gnm(identity=who), np.float64); body = drape(gnm, bare, cover)
    faces = {n: (np.asarray(gnm(identity=who, expression=x), np.float64) - bare) * ~cover[:, None] for n, x in expressions(gnm).items()}
    keep, eyes = ~mask(gnm, 'eye_exteriors'), mask(gnm, 'eye_interiors'); tri = np.asarray(gnm.triangles); tri = tri[keep[tri].all(1)]
    every = {'points': body, 'normals': np.asarray(gnm.compute_vertex_normals(body), np.float64), 'w': np.asarray(gnm.skinning_weights, np.float64).T, 'field': np.stack([inside, above], 1), **{'face ' + n: d for n, d in faces.items()}}
    colour = paint(gnm, cover, above, colours)
    for k in (0, 1):  # first around the clothes, then along the waist
        tri, added = slit(tri, every['field'][:, k], len(cover), cover if k else None); a, b, t, like = (np.array(q) for q in zip(*added)); t = t[:, None]
        every = {n: np.concatenate([q, q[a] * (1 - t) + q[b] * t]) for n, q in every.items()}
        colour, cover, eyes, keep = (np.concatenate([q, q[like]]) for q in (colour, cover, eyes, keep))
    new = np.cumsum(keep) - 1; w = np.maximum(every['w'][keep], 0); top = np.argsort(-w, 1)[:, :4]; share = np.take_along_axis(w, top, 1); share /= share.sum(1, keepdims=True)
    normal = every['normals'][keep]
    return dict(points=every['points'][keep], normals=normal / np.linalg.norm(normal, axis=1, keepdims=True), colours=colour[keep], bones=np.where(share > 0, top, 0), share=share, faces={n: every['face ' + n][keep] for n in faces},
                joints=np.asarray(gnm.joint_positions_bind_pose(identity=who), np.float64), names=list(gnm.joint_names), parents=[int(p) for p in gnm.joint_parent_indices],
                parts={'skin and clothes': new[tri[~eyes[tri].any(1)]], 'eyes': new[tri[eyes[tri].any(1)]]}, keep=keep[:gnm.num_vertices])


def glb(m, title):
    """Writes the standard GLB format by hand, so nothing else has to be installed."""
    blob, views, acc = bytearray(), [], []
    def put(a, kind, dtype, target=None, span=False):
        a = np.ascontiguousarray(a, dtype=dtype); views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})})
        blob.extend(a.tobytes()); blob.extend(b'\0' * (-len(blob) % 4))
        one = {'bufferView': len(views) - 1, 'componentType': {'<f4': 5126, '<u2': 5123, '<u4': 5125, 'u1': 5121}[dtype], 'count': a.size if kind == 'SCALAR' else len(a), 'type': kind}
        if span: one.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(one); return len(acc) - 1
    v = {'POSITION': put(m['points'], 'VEC3', '<f4', 34962, True), 'NORMAL': put(m['normals'], 'VEC3', '<f4', 34962), 'COLOR_0': put(m['colours'], 'VEC3', '<f4', 34962),
         'JOINTS_0': put(m['bones'], 'VEC4', '<u2', 34962), 'WEIGHTS_0': put(m['share'], 'VEC4', '<f4', 34962)}
    targets = [{'POSITION': put(d, 'VEC3', '<f4', 34962, True)} for d in m['faces'].values()]
    prims = [{'attributes': v, 'indices': put(t.ravel(), 'SCALAR', '<u4', 34963), 'material': i, 'targets': targets} for i, t in enumerate(m['parts'].values())]
    j, parents = m['joints'], m['parents']; inverse = np.tile(np.eye(4), (len(j), 1, 1)); inverse[:, 3, :3] = -j
    nodes = [{'name': n, 'translation': (j[i] - (j[parents[i]] if parents[i] >= 0 else 0)).tolist(), **({'children': kids} if (kids := [k for k, p in enumerate(parents) if p == i]) else {})} for i, n in enumerate(m['names'])]
    n = len(nodes); nodes += [{'name': 'body', 'mesh': 0, 'skin': 0}, {'name': title, 'children': [0, n]}]
    doc = {'asset': {'version': '2.0', 'generator': 'Grand City character studio, shape by Google GNM Body v4 (Apache 2.0)'}, 'scene': 0, 'scenes': [{'nodes': [n + 1]}], 'nodes': nodes,
           'meshes': [{'name': title, 'primitives': prims, 'weights': [0] * len(targets), 'extras': {'targetNames': list(m['faces'])}}],
           'materials': [{'name': k, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': r}} for k, r in zip(m['parts'], (0.72, 0.12))],
           'skins': [{'joints': list(range(n)), 'skeleton': 0, 'inverseBindMatrices': put(inverse.reshape(-1, 16), 'MAT4', '<f4')}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    return struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)


def main():
    p = argparse.ArgumentParser(description='Make a character with Google GNM.')
    p.add_argument('--seed', type=int, default=1, help='another number gives another person'); p.add_argument('--name', default='')
    p.add_argument('--variety', type=float, default=0.8, help='0 is the average person, 1 is the full range')
    for part, code in (('skin', '#b98058'), ('eyes', '#4a2f1c'), ('shirt', '#c9c4ba'), ('shorts', '#2f3a46')): p.add_argument('--' + part, default=code)
    a = p.parse_args(); name = ''.join(c for c in a.name if c.isalnum() or c in ' -_').strip() or f'person-{a.seed}'
    print('Loading GNM...'); gnm = load()
    print('Shaping', name + '...'); m = build(gnm, person(gnm, a.seed, a.variety), vars(a))
    out = HERE / 'characters'; out.mkdir(exist_ok=True); data = glb(m, name); (out / (name + '.glb')).write_bytes(data)
    print(f"Saved {out / (name + '.glb')}\n{np.ptp(m['points'][:, 1]) * 100:.0f} cm tall, {sum(len(t) for t in m['parts'].values()):,} triangles, {len(m['names'])} bones, expressions: {', '.join(m['faces'])}, {len(data) / 1e6:.1f} MB")


if __name__ == '__main__':
    main()
