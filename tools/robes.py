# Drapes the robes that `node tools/people.mjs --patterns <folder>` cut, as real cloth on a standing body:
#   blender --background --factory-startup --python tools/robes.py -- <folder> [cloak,coat,haori]
# Every point keeps its number, so tools/people.mjs can take the settled cloth back into the game.
import bpy, json, sys, time
import numpy as np
A = sys.argv[sys.argv.index('--') + 1:]; DIR = A[0]; NAMES = A[1].split(',') if len(A) > 1 else ['cloak', 'coat', 'haori']; FRAMES = 60
def solid(name, pos, idx):
    p = np.array(pos, dtype=np.float32).reshape(-1, 3); me = bpy.data.meshes.new(name); me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], np.array(idx).reshape(-1, 3).tolist()); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
for name in NAMES:
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.frame_start = 1; s.frame_end = FRAMES; d = json.load(open(f'{DIR}/{name}.json'))
    body = solid('body', d['body'], d['bodyIdx']); body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = 0.004; body.collision.cloth_friction = 12; body.collision.damping = 0.6
    robe = solid('robe', d['pos'], d['idx']); g = robe.vertex_groups.new(name='held')
    for i, w in enumerate(d['pin']):
        if w > 0: g.add([i], w, 'REPLACE')
    m = robe.modifiers.new('cloth', 'CLOTH'); c = m.settings; c.quality = 7; c.mass = 0.32; c.air_damping = 1.5; c.tension_stiffness = c.compression_stiffness = 18; c.shear_stiffness = 9; c.bending_stiffness = 0.45; c.tension_damping = c.compression_damping = 8; c.shear_damping = 6; c.bending_damping = 0.6
    c.vertex_group_mass = 'held'; c.pin_stiffness = 1.0; c.shrink_min = -d['slack']; k = m.collision_settings; k.use_collision = True; k.distance_min = 0.004; k.collision_quality = 3; k.use_self_collision = False; m.point_cache.frame_start = 1; m.point_cache.frame_end = FRAMES
    for f in range(1, FRAMES + 1): s.frame_set(f)
    e = robe.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; q = np.empty(len(e.vertices) * 3, dtype=np.float32); e.vertices.foreach_get('co', q); q = q.reshape(-1, 3); r = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1); was = np.array(d['pos'], dtype=np.float32).reshape(-1, 3); r.astype(np.float32).tofile(f'{DIR}/{name}.f32')
    print(f'{name}: {len(r)} points settled in {time.time() - t0:.0f}s, moved {np.linalg.norm(r - was, axis=1).mean() * 100:.1f} cm on average, {np.linalg.norm(r - was, axis=1).max() * 100:.1f} at most', flush=True)
