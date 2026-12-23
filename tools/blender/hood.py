"""The hood: two sides, sewn to each other and to the neck seam of the draped sweatshirt, hanging down behind the neck.

It is dropped once, on size M. The other sizes get the same hood, a little bigger or smaller and moved to their own neck
seam, so its folds stay where they are when the website glides from size to size.
"""
import numpy as np
import bpy
from mathutils.bvhtree import BVHTree
import drape as dr, finish, pattern as pt


def sew(work):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P = pt.Pattern('sweatshirt'); W = finish.Welded(P); p = W.finished(work, 'M')
    dr.solid(dr.body(.016, 'down', sewing=True))
    dr.solid(dr.new_object('shirt', p, W.faces[~W.collar_faces]), 3)
    tri, flat, names = P.hood_mesh(); f, n = flat['M'], len(flat['M'])
    ring = {s: p[W.neck_seam(s)] for s in 'rl'}; nape, lean = ring['r'][0], np.radians(125)
    # Each side starts flat (so its lengths are true) and already hangs behind the back; the neck seam pulls it forward around the neck.
    y, z = f[:, 0] * np.cos(lean) - f[:, 1] * np.sin(lean), f[:, 0] * np.sin(lean) + f[:, 1] * np.cos(lean)
    sides = [np.c_[np.full(n, x), nape[1] + .016 - y, nape[2] + .016 + z] for x in (.10, -.10)]
    v = np.concatenate([*sides, ring['r'], ring['l']]); m = len(names['lower'])
    seams = [(names['lower'][i] + n * k, 2 * n + m * k + i) for k in (0, 1) for i in range(m)] + [(i, i + n) for i in names['crown']]
    o = dr.new_object('hood', v, np.r_[tri, tri[:, ::-1] + n], seams)
    o.vertex_groups.new(name='pin').add(list(range(2 * n, len(v))), 1, 'REPLACE')
    c = dr.cloth(o, mass=.42, bend=8); c.settings.vertex_group_mass = 'pin'; c.settings.quality = 8
    for frame, value in ((1, 4), (60, 4), (85, 25)): c.settings.sewing_force_max = value; c.settings.keyframe_insert('sewing_force_max', frame=frame)
    s = c.collision_settings; s.use_self_collision = True; s.self_distance_min = .005; s.self_friction = 3
    q = dr.run(o, c, 120, ((1, .3), (40, .3), (60, 1.)), 'hood', seams)
    dr.check(q, np.concatenate([f, f, np.zeros((2 * m, 2))]), np.r_[tri, tri + n], 'hood'); np.savez(f'{work}/hood.npz', p=q[:2 * n]); dr.say('hood done')


def spread(sheet, ids, move, fade):
    """Moves these corners and lets the cloth around them follow, less and less the further away."""
    n = sheet.n; A = np.zeros((n, n)); A[sheet.both[:, 0], sheet.both[:, 1]] = 1; L = np.diag(A.sum(1) + fade) - A
    free = np.setdiff1d(np.arange(n), ids); out = np.zeros((n, 3)); out[ids] = move
    out[free] = np.linalg.solve(L[np.ix_(free, free)], -L[np.ix_(free, ids)] @ move); return out


class Hood:
    """The hood's cloth: `faces` over its own corners (both sides, seam closed), `shape[size]`, and where it meets the neck."""
    def __init__(self, W, shirts, work):
        tri, flat, names = W.P.hood_mesh(); n = len(flat['M']); self.tri, self.flat, self.side = tri, flat['M'], n
        crown = np.zeros(n, bool); crown[names['crown']] = True
        self.corner = np.r_[np.arange(n), np.where(crown, np.arange(n), n + np.cumsum(~crown) - 1)]; self.n = n + int((~crown).sum())
        self.raw = np.r_[tri[:, ::-1], tri + n]; self.faces = self.corner[self.raw]; S = finish.Sheet(self.faces, self.n)
        lower = np.r_[self.corner[names['lower']], self.corner[names['lower'][1:] + n]]; self.lower = {'r': self.corner[names['lower']], 'l': self.corner[names['lower'] + n]}
        ring = lambda p: np.r_[p[W.neck_seam('r')], p[W.neck_seam('l')][1:]]
        q = np.load(f'{work}/hood.npz')['p']; flip = np.array([-1, 1, 1]); q = (q[:n] + q[n:] * flip) / 2; q[crown, 0] = 0  # both sides alike
        p = np.zeros((self.n, 3)); p[self.corner[n:]] = q * flip; p[:n] = q
        p += spread(S, lower, ring(shirts['M']) - p[lower], .06)
        seam = np.maximum(S.around(lower, 5, .8), S.around(self.corner[names['crown']], 2, .6))[:, None]; hold = np.ones((self.n, 1)); hold[lower] = 0
        for step in range(16): p += (S.mean(p) - p) * (.5 if step < 5 else .45 * seam) * hold
        inside = np.flatnonzero(S.around(lower, 3, .99) == 0)  # everything but the rows next to the neck seam
        self.shape = {}
        for s in pt.SIZES:
            big = 1 + .02 * pt.STEPS[s]; a, b = ring(shirts['M']), ring(shirts[s]); g = (p - a[0]) * big + b[0]
            g += spread(S, lower, b - g[lower], .004)
            skin = BVHTree.FromPolygons([tuple(v) for v in shirts[s]], [tuple(int(i) for i in f) for f in W.faces[~W.collar_faces]])
            for _ in range(2): g = finish.clear(g, skin, .004, .03, inside); g = finish.clear(g, W.skin, .004, .03, inside)
            self.shape[s] = g
