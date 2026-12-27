import json, struct
import numpy as np
import pytest
import character as c

COLOURS = dict(skin='#b98058', eyes='#4a2f1c', shirt='#c9c4ba', shorts='#2f3a46')


@pytest.fixture(scope='module')
def gnm(): return c.load()


@pytest.fixture(scope='module')
def made(gnm): return c.build(gnm, c.person(gnm, 1), COLOURS)


def turn(axis_angle):
    a = np.linalg.norm(axis_angle)
    if a == 0: return np.eye(3)
    x, y, z = axis_angle / a; k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def pose(m, points, turns):
    """What any GLB viewer does with the skeleton in the file."""
    r, at = [], []
    for i, p in enumerate(m['parents']):
        local = turn(turns[i])
        r.append(local if p < 0 else r[p] @ local); at.append(m['joints'][i] if p < 0 else at[p] + r[p] @ (m['joints'][i] - m['joints'][p]))
    moved = np.einsum('jab,vb->jva', np.array(r), points) + (np.array(at) - np.einsum('jab,jb->ja', np.array(r), m['joints']))[:, None]
    return sum(moved[m['bones'][:, k], np.arange(len(points))] * m['share'][:, k:k + 1] for k in range(4))


def test_the_same_seed_is_the_same_person_and_another_seed_is_not(gnm):
    assert np.array_equal(c.person(gnm, 7), c.person(gnm, 7)) and not np.allclose(c.person(gnm, 7), c.person(gnm, 8))


def test_people_have_believable_heights_and_stand_on_the_ground(gnm):
    for seed in range(12):
        v = np.asarray(gnm(identity=c.person(gnm, seed)))
        assert 1.4 < np.ptp(v[:, 1]) < 2.15 and abs(v[:, 1].min()) < 0.03


def test_the_skeleton_in_the_file_moves_the_body_as_gnm_does(gnm, made):
    who, turns = c.person(gnm, 1), np.zeros((gnm.num_joints, 3), np.float32); at = made['names'].index
    turns[at('left_arm')] = [0, 0, 0.9]; turns[at('right_elbow')] = [-1.1, 0, 0]; turns[at('left_leg')] = [-0.9, 0, 0]; turns[at('left_knee')] = [1.0, 0, 0]; turns[at('head')] = [0, 0.5, 0]
    rest, wanted = (np.asarray(gnm(identity=who, rotations=gnm.world_aligned_to_bone_aligned_rotations(t)))[made['keep']] for t in (turns * 0, turns))
    n = len(rest); whole = {**made, 'bones': made['bones'][:n], 'share': made['share'][:n]}; off = np.linalg.norm(pose(whole, rest, turns) - wanted, axis=1)
    assert np.linalg.norm(wanted - rest, axis=1).max() > 0.3 and off.max() < 0.005


def test_clothes_cover_the_body_and_never_sink_into_it(gnm):
    inside, above = c.clothed(gnm); cover = inside > 0; v = np.asarray(gnm(identity=c.person(gnm, 3)), np.float64)
    t = np.asarray(gnm.template_vertex_positions); trunk = c.mask(gnm, 'skin') & (abs(t[:, 0]) < 0.14) & (t[:, 1] > 0.6) & (t[:, 1] < 1.36)
    assert cover[trunk].all() and not cover[c.mask(gnm, 'left_hand') | c.mask(gnm, 'right_hand')].any()
    away = ((c.drape(gnm, v, cover) - v) * np.asarray(gnm.compute_vertex_normals(v))).sum(1)
    assert away[cover].min() > -1e-6 and away[cover].max() < 0.06


def test_expressions_change_the_face_and_nothing_below_the_neck(made):
    low = made['points'][:, 1] < 1.25
    for name, d in made['faces'].items(): assert 0.002 < np.linalg.norm(d, axis=1).max() < 0.06, name; assert abs(d[low]).max() < 1e-4, name


def test_the_glb_is_whole(made):
    data = c.glb(made, 'Test'); magic, version, size = struct.unpack('<4sII', data[:12]); n = struct.unpack('<I', data[12:16])[0]; doc = json.loads(data[20:20 + n])
    assert (magic, version, size) == (b'glTF', 2, len(data)) and doc['buffers'][0]['byteLength'] == len(data) - 28 - n
    for v in doc['bufferViews']: assert v['byteOffset'] % 4 == 0 and v['byteOffset'] + v['byteLength'] <= doc['buffers'][0]['byteLength']
    assert len(doc['skins'][0]['joints']) == 64 and np.allclose(made['share'].sum(1), 1) and all(t.max() < len(made['points']) for t in made['parts'].values())


def test_expressions_are_the_same_every_time(gnm):
    a, b = c.expressions(gnm), c.expressions(gnm)
    assert list(a) == ['blink', 'smile', 'surprise', 'sad', 'talk'] and all(np.array_equal(a[n], b[n]) for n in a)


def test_hems_are_clean_lines_with_one_colour_on_each_side(gnm, made):
    cloth = [c.rgb(COLOURS[k]) for k in ('shirt', 'shorts')]; kind = np.array([np.isclose(made['colours'], k).all(1) for k in cloth]); worn = kind[0] + 2 * kind[1]
    tri = worn[made['parts']['skin and clothes']]; assert (tri == tri[:, :1]).all() and all((tri[:, 0] == k).sum() > 2000 for k in (0, 1, 2))


def test_cutting_hems_opens_no_holes(gnm, made):
    p = np.unique(np.round(made['points'], 7), axis=0, return_inverse=True)[1].ravel(); t = p[made['parts']['skin and clothes']]
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); _, n = np.unique(e, axis=0, return_counts=True)
    q = np.asarray(gnm.triangles); q = q[(c.mask(gnm, 'skin') | c.mask(gnm, 'gums') | c.mask(gnm, 'teeth') | c.mask(gnm, 'tongue'))[q].all(1)]
    f = np.sort(np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 0]]]), 1); _, m = np.unique(f, axis=0, return_counts=True)
    assert (n == 1).sum() <= (m == 1).sum() + 4


def test_the_clothes_are_one_piece_with_no_stray_patches(gnm):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    cover = c.clothed(gnm)[0] > 0; e = np.asarray(gnm.edge_list); e = e[cover[e].all(1)]; n = len(cover)
    kind = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]
    assert len(np.unique(kind[cover])) == 1
