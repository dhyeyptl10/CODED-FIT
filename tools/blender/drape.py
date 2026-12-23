"""Sews a plain garment in Blender, drops it on a body, and writes the one 3D file the Design studio shows.

  blender -b --python tools/blender/drape.py -- sew tee M WORK           drape one size (up to three at once)
  blender -b --python tools/blender/drape.py -- hood WORK                the hood, on the draped sweatshirt in M
  blender -b --python tools/blender/drape.py -- build hoodie WORK OUT    all sizes in one file, plus its cloth pictures

See tools/blender/README.md.
"""
import math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import pattern as pt

T0 = time.time()
say = lambda *a: print('##', f'{time.time() - T0:5.1f}s', *a, flush=True)
NECK_Z = 1.497                 # height of the neck point on the body (178 cm)
SHOULDER = np.array([0.168, 0.006, 1.418])
# 'out': straight, 42 degrees from hanging down. 'down': closer to the body, elbows a little bent. `top`: where a sleeve starts on the arm.
ARMS = {
    'out': dict(out=(42, 42), forward=0, top=.045, shown=.235, sewn=.42, wrist=9,
                radius=([-.055, -.045, -.02, .03, .14, .28, .45], [.012, .028, .044, .050, .045, .039, .034])),
    'down': dict(out=(32, 21), forward=20, top=.070, shown=.612, sewn=.73, wrist=.610,  # a hand below the wrist holds the cuff up
                 radius=([-.055, -.045, -.02, .03, .14, .28, .36, .50, .60, .635, .67, .71, .73], [.012, .028, .044, .050, .046, .041, .040, .032, .028, .032, .044, .036, .012])),
}


def arm(style, side, l):
    """Middle of the arm at distances l from the shoulder, its direction, and two directions across it."""
    A = ARMS[style]; g = np.linspace(-.06, .80, 431); bend = pt.ramp((g - .20) / .20)
    out, forward = np.radians(A['out'][0] + (A['out'][1] - A['out'][0]) * bend), np.radians(A['forward'] * bend)
    d = np.c_[side * np.sin(out), -np.sin(forward) * np.cos(out), -np.cos(forward) * np.cos(out)]
    c = np.cumsum((d + np.roll(d, 1, 0)) / 2 * (g[1] - g[0]), 0); c -= [np.interp(0, g, c[:, k]) for k in range(3)]
    at = lambda v: np.array([np.interp(l, g, v[:, k]) for k in range(3)]).T
    c, d = at(c) + SHOULDER * (side, 1, 1), at(d); d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = np.array([side * math.cos(math.radians(A['out'][0])), 0, math.sin(math.radians(A['out'][0]))]); n = n - (d @ n)[:, None] * d; n /= np.linalg.norm(n, axis=1, keepdims=True)
    return c, d, n, np.cross(d, n)


def around_body(P, flat, part, size):
    """Where the pieces hang before they are sewn: front before the body, back behind it, sleeves around the arms."""
    m = P.measures(size); out = np.zeros((len(flat), 3)); half = m['half']
    b = 0.8 * half / 1.4224
    for k, sign in ((0, -1), (1, 1)):
        i = part == k; x, z = flat[i].T
        up = pt.ramp((z + m['slope'] + m['armhole']) / m['armhole'])
        R = half / np.radians(90 - 28 * up); a = x / R
        out[i] = np.c_[R * np.sin(a), sign * (b + 0.012 - (b + (0.8 * R - b) * up) * (1 - np.cos(a))), z + NECK_Z + 0.022]
    A = ARMS[P.g['arms']]
    for k, side in ((2, 1), (3, -1)):
        i = part == k
        if not i.any(): continue
        s, t = flat[i].T; r = np.abs(s).max() / math.pi * 1.03
        if P.band:  # a long sleeve narrows down to its cuff
            wide, cap = np.abs(s).max(), m['armhole'] * m['cap']; r = (wide + (m['cuff'] - wide) * np.clip((-t - cap) / (m['sleeve'] - cap), 0, 1)) / math.pi * 1.03
        a = s / r
        c, _, n, q = arm(P.g['arms'], side, A['top'] - t * min(1, (A['wrist'] - A['top']) / m['sleeve']))
        out[i] = c + np.reshape(r, (-1, 1)) * (np.cos(a)[:, None] * n + np.sin(a)[:, None] * q)
    return out


# ── the body it is dropped on ────────────────────────────────────────────────────────────

RINGS = [  # height, half width, half depth, forward (−) or back (+)
    (.74, .152, .110, .008), (.82, .163, .119, .012), (.93, .168, .118, .008), (1.02, .160, .109, .002), (1.10, .152, .105, -.002), (1.20, .160, .113, -.004),
    (1.30, .171, .121, -.006), (1.37, .172, .115, -.001), (1.415, .160, .098, .005), (1.447, .132, .082, .010), (1.472, .098, .069, .013), (1.497, .072, .061, .013),
    (1.53, .060, .057, .008), (1.60, .056, .056, .000)]


def new_object(name, v, f, edges=()):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], list(edges), [tuple(int(i) for i in t) for t in f])
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def tube(rings):
    n = len(rings[0]); v = np.concatenate(rings)
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rings) - 1) for j in range(n)]
    return v, [*f, tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]


def body(voxel, style, sewing=False):
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False); A = ARMS[style]
    e = 2 / 2.35; ring = np.c_[np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e]
    H = np.array(RINGS); z = np.linspace(H[0, 0], H[-1, 0], 60)
    at = np.array([np.interp(z, H[:, 0], H[:, k]) for k in (1, 2, 3)]).T
    for _ in range(3):
        at[1:-1] = (at[:-2] + 2 * at[1:-1] + at[2:]) / 4
    parts = [new_object('torso', *tube([np.c_[ring[:, 0] * w, ring[:, 1] * d + c, np.full(48, h)] for h, (w, d, c) in zip(z, at)]))]
    for side in (1, -1):
        long_ = A['sewn' if sewing else 'shown']; L = np.linspace(-.055, long_, 22 if long_ < .5 else 40); r = np.interp(L, *A['radius']); c, _, n, q = arm(style, side, L)
        parts.append(new_object('arm', *tube([c[i] + r[i] * (np.cos(a)[:, None] * n[i] - np.sin(a)[:, None] * q[i]) for i in range(len(L))])))
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    o = parts[0]; bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    o.data.remesh_voxel_size = voxel; bpy.ops.object.voxel_remesh()
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = round(.09 / voxel); s.factor = .5; bpy.ops.object.modifier_apply(modifier='s')
    o.name = 'form'; o.data.shade_smooth(); return o


# ── dropping the cloth ───────────────────────────────────────────────────────────────────

def solid(o, friction=6):
    o.modifiers.new('hit', 'COLLISION'); o.collision.thickness_outer = .003; o.collision.cloth_friction = friction; o.collision.damping = .9


def cloth(o, mass, bend):
    m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings
    s.quality = 6; s.mass = mass; s.air_damping = 1.5
    s.tension_stiffness = 22; s.compression_stiffness = 18; s.shear_stiffness = 9; s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = s.shear_damping = 14; s.bending_damping = 1.0
    s.use_sewing_springs = True; s.sewing_force_max = 25
    c = m.collision_settings; c.collision_quality = 3; c.distance_min = .003; c.use_self_collision = False
    return m


def run(o, m, last, gravity, label, seams):
    g = m.settings.effector_weights
    for frame, value in gravity:
        g.gravity = value; g.keyframe_insert('gravity', frame=frame)
    m.point_cache.frame_start, m.point_cache.frame_end = 1, last
    for frame in range(1, last + 1):
        bpy.context.scene.frame_set(frame)
        if frame % 42 == 0 or frame == last:
            p = sampled(o); gap = np.linalg.norm(np.subtract(*[p[[q[k] for q in seams]] for k in (0, 1)]), axis=1); say(label, 'frame', frame, 'widest open seam mm', round(gap.max() * 1000, 1))
    return p


def check(p, f, faces, label):
    e = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)
    now, true = np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1), np.linalg.norm(f[e[:, 0]] - f[e[:, 1]], axis=1)
    say(label, 'cloth length against the pattern', f'{now.sum() / true.sum():.3f}')


def sew(garment, size, work):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = pt.Pattern(garment); faces, part, seams, flat, _ = P.mesh()
    solid(body(.016, P.g['arms'], sewing=True))
    wide = P.g['start'].get(size, size)  # small sizes start out wide, or they catch on the arms before they are sewn
    o = new_object(garment, around_body(P, flat[wide], part, wide), faces, seams); say(garment, size, 'cloth', len(o.data.vertices), 'seam stitches', len(seams))
    o.shape_key_add(name='Basis'); f = P.relaxed(flat[size], part, size)
    # The cloth's true lengths are the flat pattern's: first those of the size it is sewn in, then its own.
    # (A moving shape does this. Cloth > Rest Shape Key does nothing in Blender 5.3.1.)
    for name, lie, keys in (('Sewn', flat[wide], ((1, 0.), (2, 1.), (26, 1.), (42, 0.))), ('Own', f, ((1, 0.), (26, 0.), (42, 1.)))):
        key = o.shape_key_add(name=name); key.data.foreach_set('co', np.c_[lie[:, 0] + part * 2., np.zeros(len(f)), lie[:, 1]].ravel())
        for frame, value in keys:
            key.value = value; key.keyframe_insert('value', frame=frame)
    m = cloth(o, **P.g['cloth']); m.settings.use_dynamic_mesh = True
    p = run(o, m, 84, ((1, 0.), (22, .05), (34, 1.)), f'{garment} {size}', seams)
    check(p, f, faces, f'{garment} {size}'); np.savez(f'{work}/{garment}-{size}.npz', p=p); say(garment, size, 'done')


def sampled(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); p = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', p); e.to_mesh_clear(); return p.reshape(-1, 3)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    if args[0] == 'sew':
        sew(*args[1:4])
    elif args[0] == 'hood':
        import hood
        hood.sew(args[1])
    else:
        import finish
        finish.build(*args[1:4])
