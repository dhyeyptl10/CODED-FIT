"""Turns the draped sizes into the website's files: one GLB per garment (size M, every other size as a morph), and two cloth pictures."""
import json, math, os, struct
import bmesh, bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import drape as dr, pattern as pt


def normals(p, f):
    n = np.zeros_like(p); a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]; w = np.cross(b - a, c - a)
    for k in range(3): np.add.at(n, f[:, k], w)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Sheet:
    """Cloth as triangles F: its open edges, who lies next to whom, and smoothing."""
    def __init__(self, F, n):
        self.F, self.n = F, n
        pairs = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); seen = {tuple(e) for e in pairs}
        self.open = np.array([(b, a) not in seen for a, b in pairs]); self.rim = pairs[self.open]  # in the direction of their triangle
        self.edge = np.zeros(n, bool); self.edge[self.rim.ravel()] = True
        self.both = np.unique(np.concatenate([pairs, pairs[:, ::-1]]), axis=0)
        links = np.concatenate([self.both[~self.edge[self.both[:, 0]]], self.rim, self.rim[:, ::-1]])
        self.links, self.degree = links, np.maximum(np.bincount(links[:, 0], minlength=n), 1)[:, None]
        self.inner = self.both[self.edge[self.both[:, 0]] & ~self.edge[self.both[:, 1]]]

    def mean(self, p):
        out = np.zeros_like(p); np.add.at(out, self.links[:, 0], p[self.links[:, 1]]); return out / self.degree

    def around(self, ids, steps, fade):
        """1 at these corners, fading out over the next rings."""
        w = np.zeros(self.n); w[ids] = 1; first = np.unique(self.both[:, 0], return_index=True)[1]
        for _ in range(steps): w = np.maximum(w, fade * np.maximum.reduceat(w[self.both[:, 1]], first))
        return w

    def fold(self, p, up, thick, deep=.017):
        """The cloth's edge: its thickness, and the strip turned inwards."""
        go = np.zeros_like(p); np.add.at(go, self.inner[:, 0], p[self.inner[:, 1]] - p[self.inner[:, 0]]); go -= (go * up).sum(1, keepdims=True) * up
        go /= np.maximum(np.linalg.norm(go, axis=1, keepdims=True), 1e-9)
        for _ in range(2): go = np.where(self.edge[:, None], (go + self.mean(go)) / 2, go)
        a = p - up * thick; return a, a + go * deep - up * .0006


def clear(p, skin, away=.0035, reach=.05, only=None):
    """Smoothing must not let what is underneath show through the cloth."""
    for i in range(len(p)) if only is None else only:
        at, out, _, _ = skin.find_nearest(Vector(p[i]), reach)
        if at and (Vector(p[i]) - at).dot(out) < away: p[i] = at + out * away
    return p


class Welded:
    """A garment's pieces with their seams closed."""
    def __init__(self, P):
        self.P = P; faces, part, seams, self.flat, self.at = P.mesh()
        for k in (1, 2, 3):  # these pieces are drawn from the inside
            i = part[faces[:, 0]] == k; faces[i] = faces[i][:, ::-1]
        root = np.arange(len(part))
        def top(i):
            while root[i] != i: i = root[i]
            return i
        for a, b in seams: root[max(top(a), top(b))] = min(top(a), top(b))
        root = np.array([top(i) for i in range(len(root))]); keep, corner = np.unique(root, return_inverse=True); self.corner = corner = corner.ravel()
        self.raw, self.part, self.n, self.faces = faces, part, len(keep), corner[faces]
        self.sheet = Sheet(self.faces, self.n); self.count = np.bincount(corner)[:, None]
        self.near = self.sheet.around(corner[np.unique(np.array(seams))], 4, .72)
        M = self.flat['M']; d = np.full(len(M), 9.)
        for k, piece in enumerate(('front', 'back')): i = part == k; d[i] = pt.line_distance(M[i], M[self.line(piece, 'neck')])[0]
        self.neck = d; rib = np.maximum((d < P.collar - .001).astype(float), P.in_band(M, part, 'M'))
        self.rib = np.zeros(self.n); np.maximum.at(self.rib, corner, rib); self.collar_faces = (d[faces] < P.collar + .0015).all(1)
        self.skin = None; count = P.counts; line = lambda piece, name, side, ids: [self.at[(piece, name, side, i)] for i in ids]
        self.rings, self.runs = [np.r_[self.neck_seam('r'), self.neck_seam('l')[-2:0:-1]]], [corner[line('front', n, s, range(count[('body', n)] + 1))] for n in ('shoulder', 'side') for s in 'rl']
        if P.sleeves:
            n = count[('body', 'armhole')]; self.rings += [corner[line('front', 'armhole', s, range(n + 1)) + line('back', 'armhole', s, range(n - 1, 0, -1))] for s in 'rl']
            self.runs += [corner[line(p, 'under', 'r', range(count[('sleeve', 'under')] + 1))] for p in P.parts[2:]]

    def fair(self, p):
        """A seam is a clean line: takes the zigzag out of it without making it shorter."""
        for much in (.5, -.53):
            for c in self.rings: q = p[c]; p[c] += much * ((np.roll(q, 1, 0) + np.roll(q, -1, 0)) / 2 - q)
            for c in self.runs: q = p[c]; p[c[1:-1]] += much * ((q[:-2] + q[2:]) / 2 - q[1:-1])
        return p

    def line(self, piece, name):
        """The corners of a line of a piece, from its right end over the middle to its left end."""
        n = max(t[3] for t in self.at if t[0] == piece and t[1] == name)
        return [self.at[(piece, name, s, i)] for s, js in (('l', range(n, 0, -1)), ('r', range(n + 1))) for i in js]

    def neck_seam(self, side):
        """Where a hood is sewn on: from the middle of the back to the middle of the front."""
        n = {p: self.P.counts[(p, 'collar')] for p in ('front', 'back')}
        shoulder = self.at[('back', 'yoke', side, self.P.counts[('body', 'yoke')])]
        return self.corner[[self.at[('back', 'collar', side if i else 'r', i)] for i in range(n['back'])] + [shoulder] + [self.at[('front', 'collar', side if i else 'r', i)] for i in range(n['front'] - 1, -1, -1)]]

    def finished(self, work, size):
        if self.skin is None:
            self.form = dr.body(.011, self.P.g['arms']); self.skin = BVHTree.FromObject(self.form, bpy.context.evaluated_depsgraph_get())
        S, near = self.sheet, self.near[:, None]
        q = np.load(f'{work}/{self.P.name}-{size}.npz')['p']; p = np.zeros((self.n, 3)); np.add.at(p, self.corner, q); p /= self.count
        for step in range(14):
            for _ in range(4): p = self.fair(p)
            p += (S.mean(p) - p) * (.5 if step < 2 else .5 * near) * np.where(S.edge, .8, 1)[:, None]
        for _ in range(3): p = clear(p, self.skin); p += (S.mean(p) - p) * .25 * near * ~S.edge[:, None]
        for _ in range(4): p = self.fair(p)
        p = clear(p, self.skin); return p + normals(p, S.F) * .0011 * self.rib[:, None]


# ── the finished garment ─────────────────────────────────────────────────────────────────

# Metres of cloth on the cloth pictures, and where the (0, 0) of each piece is on them: (x, z, which way its x runs, so that nothing is mirrored when you look at it).
SWEAT = dict(w=1.24, h=1.39, at=[(.31, .73, 1), (.93, .73, -1), (.205, 1.37, -1), (.615, 1.37, -1), (.90, .82, 1), (.90, .82, 1)])
LAYOUT = {'tee': dict(w=1.24, h=1.01, at=[(.31, .73, 1), (.93, .73, -1), (.31, .97, -1), (.93, .97, -1)]),
          'tank': dict(w=1.24, h=.77, at=[(.31, .75, 1), (.93, .75, -1)]), 'sweatshirt': SWEAT, 'hoodie': SWEAT, 'zip-hoodie': SWEAT}
ZIP = (1.20, 1.375)      # the zip's top on the pictures
KINDS = ['front', 'back', 'sleeves', 'hood', 'pocket', 'trim', 'metal']
WIDE = 2048              # width of the pictures in pixels: 1.65 px per mm


def pocket_lines(P, zipped):
    """The kangaroo pocket on size M's front: its outlines, and the slanted edges you put your hands in."""
    m = P.measures('M'); low = -m['length'] + P.band + .001; wide, top, tall = .196, .122, .232
    slant = pt.curve((wide, low + .050), (wide - .012, low + .110), (top + .034, low + .165), (top, low + tall), 60)
    right = np.r_[[(wide, low)], slant]; left = right[::-1] * (-1, 1)
    outlines = [np.r_[right, left]] if not zipped else [np.r_[[(.0135, low)], right, [(.0135, low + tall)]], np.r_[left, [(-.0135, low)], [(-.0135, low + tall)]]]
    return outlines, [slant, slant * (-1, 1)]


class Surface:
    """Finds a place given on a flat piece on the draped cloth of any size."""
    def __init__(self, flat, tri, corners):
        self.flat, self.tri, self.corners = flat, tri, corners

    def locate(self, points):
        a, b, c = (self.flat[self.tri[:, k]] for k in range(3)); u, v = b - a, c - a; det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]; spot = []
        for q in np.asarray(points, float):
            w = q - a; s, t = (w[:, 0] * v[:, 1] - w[:, 1] * v[:, 0]) / det, (u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]) / det
            i = np.argmax(np.minimum(np.minimum(s, t), 1 - s - t)); spot.append((i, 1 - s[i] - t[i], s[i], t[i]))
        spot = np.array(spot); return self.corners[self.tri[spot[:, 0].astype(int)]], spot[:, 1:, None]

    @staticmethod
    def lift(spot, p, up, height=0.):
        ids, share = spot; n = (up[ids] * share).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True)
        return (p[ids] * share).sum(1) + n * np.reshape(height, (-1, 1)), n


class Trims:
    """Everything put on top of the cloth: pocket, cords, eyelets, zip."""
    def __init__(self): self.v, self.polys, self.uvs, self.kind, self.n = {s: [] for s in pt.SIZES}, [], [], [], 0

    def add(self, points, polys, kind, uv=None):
        k = len(points['M']); uv = np.full((k, 2), .001) if uv is None else uv
        for s in pt.SIZES: self.v[s].append(points[s])
        for f in polys: self.polys.append([int(i) + self.n for i in f]); self.uvs.append([uv[i] for i in f]); self.kind.append(KINDS.index(kind))
        self.n += k

    def tube(self, path, radius, kind, sides=7):
        """A cord along path[size]; radius per point."""
        out = {}
        for s, c in path.items():
            d = np.gradient(c, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); x = np.array([1., 0, 0]) - d[:, :1] * d; x /= np.linalg.norm(x, axis=1, keepdims=True); y = np.cross(d, x)
            a = np.linspace(0, 2 * math.pi, sides, endpoint=False); out[s] = np.concatenate([q + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w) for q, r, u, w in zip(c, radius, x, y)])
        n = len(radius); polys = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(n - 1) for j in range(sides)]
        self.add(out, [*polys, tuple(range(sides))[::-1], tuple(range((n - 1) * sides, n * sides))], kind)

    def pocket(self, surface, shirts, ups, outline, openings, uv_of):
        o = np.concatenate([pt.even(np.array([a, b]), max(1, round(np.hypot(*(b - a)) / .011)))[:-1] for a, b in zip(outline, np.roll(outline, -1, 0))]); q = np.r_[o, pt.fill(o, [], .012)]
        n, k = len(q), len(o); open_ = np.min([pt.line_distance(q, l)[0] for l in openings], 0); height = .0024 + .0040 * (1 - pt.ramp(open_ / .030)); spot = surface.locate(q); points = {}
        for s in pt.SIZES:
            top, _ = surface.lift(spot, shirts[s], ups[s], height); base, _ = surface.lift(spot, shirts[s], ups[s], -.001); points[s] = np.r_[top, top[:k], base[:k]]
        walls = [(n + k + i, n + k + (i + 1) % k, n + (i + 1) % k, n + i) for i in range(k)]
        self.add(points, [*pt.triangles(q, [], k), *walls], 'pocket', np.r_[uv_of(q), uv_of(o), uv_of(o)])

    def zip(self, P, surface, shirts, ups, layout):
        m = P.measures('M'); top, end = -(m['front'] + P.collar), -m['length']; rows = np.linspace(top, end, round((top - end) / .0135)); x = np.array([-.0105, -.0040, -.0032, .0032, .0040, .0105]); h = np.array([.0012, .0016, .0036, .0036, .0016, .0012])
        q = np.array([(a, z) for z in rows for a in x]); spot = surface.locate(q); w = len(x)
        uv = np.c_[(ZIP[0] + q[:, 0]) / layout['w'], (ZIP[1] + q[:, 1] - top) / layout['h']]; points = {s: surface.lift(spot, shirts[s], ups[s], np.tile(h, len(rows)))[0] for s in pt.SIZES}
        cell = lambda i, j: (i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1)
        self.add(points, [cell(i, j) for i in range(len(rows) - 1) for j in (0, 4)], 'trim', uv); self.add(points, [cell(i, j) for i in range(len(rows) - 1) for j in (1, 2, 3)], 'metal', uv)
        # the slider and its tab
        def block(wide, tall, thick, z, off): return np.array([(a * wide / 2, z + b * tall / 2, off + c * thick / 2) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)])
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; spot = surface.locate([(0, top - .014), (0, top - .040)])
        for part in (block(.0105, .013, .0050, 0, .0052), block(.0065, .027, .0016, -.019, .0074), block(.0040, .006, .0036, -.004, .0078)):
            points = {}
            for s in pt.SIZES:
                (c, below), up = surface.lift(spot, shirts[s], ups[s]); n = up[0]; v = c - below; v -= n * (v @ n); v /= np.linalg.norm(v); points[s] = c + part[:, :1] * np.cross(v, n) + part[:, 1:2] * v + part[:, 2:] * n
            self.add(points, faces, 'metal')

    def cords(self, H, shapes, ups, faces, hood_at):
        """Two eyelets low on the hood's front edge, and the cords hanging from them down the chest."""
        end = H.flat[len(H.lower['r']) - 1]
        surface = Surface(H.flat, H.tri, np.arange(H.side)); spot = surface.locate([end + (-.027, .040)]); rng = np.linspace(0, 1, 22)
        for side in (0, 1):
            ids = hood_at[H.corner[spot[0] + side * H.side]]; eye, cord = {}, {}
            for s in pt.SIZES:
                (c,), (n,) = surface.lift((ids, spot[1]), shapes[s], ups[s]); x = np.cross([0, 0, 1.], n); x /= np.linalg.norm(x); y = np.cross(n, x); a = np.linspace(0, 2 * math.pi, 14, endpoint=False)[:, None]; b = np.linspace(0, 2 * math.pi, 5, endpoint=False)
                eye[s] = np.concatenate([c + n * (.0012 + .0011 * math.sin(t)) + (.0052 + .0013 * math.cos(t)) * (np.cos(a) * x + np.sin(a) * y) for t in b])
                skin = BVHTree.FromPolygons([tuple(v) for v in shapes[s]], [tuple(int(i) for i in f) for f in faces]); path = [c - n * .004, c + n * .0042]; long_ = .215 + .004 * pt.STEPS[s]; front = path[1][1]; sway = .010 * (1, -1)[side]
                for t in rng[1:]:
                    q = np.array([path[1][0] + sway * math.sin(t * 2.2), 0, path[1][2] - .004 - long_ * t]); hit = skin.ray_cast(Vector((q[0], -1, q[2])), Vector((0, 1, 0)))[0]
                    if hit: front = min(front + .0015, hit.y - .0034)
                    path.append(np.array([q[0], front, q[2]]))
                path = np.array(path)
                for _ in range(3): path[2:-1] = (path[1:-2] + 2 * path[2:-1] + path[3:]) / 4
                cord[s] = path
            ring = [(i * 14 + j, i * 14 + (j + 1) % 14, ((i + 1) % 5) * 14 + (j + 1) % 14, ((i + 1) % 5) * 14 + j) for i in range(5) for j in range(14)]; self.add(eye, ring, 'metal')
            n = len(rng) + 1; self.tube({s: c[:n - 2] for s, c in cord.items()}, np.full(n - 2, .0027), 'trim'); self.tube({s: c[n - 3:] for s, c in cord.items()}, np.full(3, .0030), 'metal')


def garment(name, work):
    """All sizes of a garment: its cloth, and the trims on top of it."""
    hooded = 'hoodie' in name; P = pt.Pattern('sweatshirt' if hooded else name); W = Welded(P); shapes = {s: W.finished(work, s) for s in pt.SIZES}; L = LAYOUT[name]
    raw, part, corner, flat, rib = W.raw, W.part, W.corner, W.flat['M'], W.rib; neck = None
    if hooded:
        import hood
        H = hood.Hood(W, shapes, work); at = np.zeros(H.n, int) - 1
        for side in 'rl': at[H.lower[side]] = W.neck_seam(side)
        new = at < 0; at[new] = W.n + np.arange(new.sum()); n = W.n + int(new.sum())
        for s in pt.SIZES: shapes[s] = np.r_[shapes[s], H.shape[s][new]]
        raw = np.r_[raw[~W.collar_faces], H.raw + len(part)]; part = np.r_[part, np.full(H.side, 4), np.full(H.side, 5)]; flat = np.r_[flat, H.flat, H.flat]; corner = np.r_[corner, at[H.corner]]; rib = np.r_[rib * (W.sheet.around(W.neck_seam('r'), 0, 0) == 0), np.zeros(n - W.n)]
        used = np.unique(corner[raw]); slot = np.full(n, -1); slot[used] = np.arange(len(used)); corner = slot[corner]; at = slot[at]; rib = rib[used]; shapes = {s: p[used] for s, p in shapes.items()}
    F, n = corner[raw], len(rib); S = Sheet(F, n); rim_raw = np.concatenate([raw[:, [0, 1]], raw[:, [1, 2]], raw[:, [2, 0]]]); all_raw = rim_raw; rim_raw = rim_raw[S.open]
    thick = (.0018 if not P.band else .0026) + .0012 * rib[:, None]; ids = np.flatnonzero(S.edge); slot = np.full(n, -1); slot[ids] = np.arange(len(ids)); r = len(ids); ups = {s: normals(p, F) for s, p in shapes.items()}; sizes = {}
    for s, p in shapes.items(): a, b = S.fold(p, ups[s], thick); sizes[s] = np.concatenate([p, a[ids], b[ids]])
    place = np.array(L['at']); uv_of = lambda q, k: np.c_[(place[k, 0] + place[k, 2] * q[:, 0]) / L['w'], (place[k, 1] + q[:, 1]) / L['h']]
    # corners of the turned edge on the pictures
    uv = uv_of(flat, part); go = np.zeros_like(flat); e = S.edge[corner[all_raw]]
    for i, j in ((0, 1), (1, 0)): inward = all_raw[e[:, i] & ~e[:, j]]; np.add.at(go, inward[:, i], flat[inward[:, j]] - flat[inward[:, i]])
    uv_in = uv_of(flat + go / np.maximum(np.linalg.norm(go, axis=1, keepdims=True), 1e-9) * .017, part)
    kinds = np.array([0, 1, 2, 2, 3, 3]); polys, uvs, kind = [*F.tolist()], [*uv[raw].tolist()], [*kinds[part[raw[:, 0]]].tolist()]
    for (a, b), (ra, rb) in zip(S.rim, rim_raw):
        A, B = n + slot[a], n + slot[b]
        polys += [[b, a, A, B], [B, A, A + r, B + r]]; uvs += [[uv[rb], uv[ra], uv[ra], uv[rb]], [uv[rb], uv[ra], uv_in[ra], uv_in[rb]]]; kind += [kinds[part[ra]]] * 2
    T = Trims()
    if hooded:
        front = Surface(flat, raw[part[raw[:, 0]] == 0], corner); outlines, openings = pocket_lines(P, name == 'zip-hoodie')
        for o in outlines: T.pocket(front, shapes, ups, o, openings, lambda q: uv_of(q, np.zeros(len(q), int)))
        if name == 'zip-hoodie': T.zip(P, front, shapes, ups, L)
        T.cords(H, shapes, ups, F, at)
    return P, W, (sizes, polys, uvs, kind), T, n


def mesh(name, sizes, polys, uvs, kind):
    o = dr.new_object(name, sizes['M'], polys); me = o.data; me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate([np.array(u) for u in uvs]).ravel())
    used = sorted(set(kind))
    for k in used: me.materials.append(bpy.data.materials.get(KINDS[k]) or bpy.data.materials.new(KINDS[k]))
    me.polygons.foreach_set('material_index', [used.index(k) for k in kind]); me.shade_smooth(); return o


def grade(o, sizes):
    o.shape_key_add(name='M')
    for s in pt.SIZES:
        if s != 'M': o.shape_key_add(name=s).data.foreach_set('co', sizes[s].ravel())


def shade(o, distance, samples=96):
    """How much daylight reaches each corner, kept as its colour."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = distance
    o.data.color_attributes.new('Light', 'BYTE_COLOR', 'POINT'); o.data.color_attributes.active_color_index = 0; o.data.color_attributes.render_color_index = 0
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    sc.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO')
    c = np.empty(len(o.data.vertices) * 4); a = o.data.color_attributes['Light'].data; a.foreach_get('color', c); c = c.reshape(-1, 4)
    c[:, :3] = .30 + .70 * np.clip(c[:, :3], 0, 1) ** .9; c[:, 3] = 1; a.foreach_set('color', c.ravel()); return c[:, 0]


def pictures(name, P, folder):
    """The cloth close up: ribs, seams, stitches. One picture for the bumps, one for the shade."""
    np.seterr(over='ignore', under='ignore'); L = LAYOUT[name]; W, H = WIDE, round(WIDE * L['h'] / L['w']); height, dark = np.zeros((H, W), np.float32), np.ones((H, W), np.float32)
    uu, vv = np.meshgrid((np.arange(W) + .5) / W * L['w'], (1 - (np.arange(H) + .5) / H) * L['h'])
    shapes = P.pieces('M'); m = P.measures('M'); dent = lambda d, w: np.exp(-(d / w) ** 2); hooded = 'hoodie' in name
    def lines(piece, line):
        if line == 'collar': right = P.half_lines(m, piece == 'back')['collar']; return {'r': right, 'l': right * (-1, 1)}
        o, names, inner, inner_names = shapes[piece]; where = {t: p for p, ts in zip([*o, *inner], [*names, *inner_names]) for t in ts}
        return {s: np.array([where[(line, s, j)] for j in range(sum(1 for t in where if t[0] == line and t[1] == s))]) for s in 'rl'}
    both = lambda L: np.r_[L['l'][::-1], L['r'][1:]]; back = lambda piece, line: both({s: l[::-1] for s, l in lines(piece, line).items()})
    names = ['front', 'back', 'sleeve', 'sleeve'][:len(P.parts)] + ['hood'] * hooded + ['zip'] * (name == 'zip-hoodie')
    for piece, (centre, top, sign) in zip(names, [*L['at'][:len(P.parts) + hooded], (*ZIP, 1)]):
        outline = shapes[piece][0] if piece in shapes else P.hood('M')[0] if piece == 'hood' else np.array([(-.0125, -.62), (.0125, 0)])
        lo, hi = outline.min(0) - .012, outline.max(0) + .012; x, z = sign * (uu - centre), vv - top; box = (x > lo[0]) & (x < hi[0]) & (z > lo[1]) & (z < hi[1])
        xs, zs = x[0][box.any(0)], z[:, 0][box.any(1)]
        def near(line, reach=.036):
            """Distance from each pixel to a line and how far along it that is; 9 where it is further off than `reach`."""
            best, along, start = np.full((len(zs), len(xs)), 9., np.float32), np.zeros((len(zs), len(xs)), np.float32), 0.
            for a, b in zip(line, line[1:]):
                d = b - a; long_ = np.hypot(*d); lo, hi = np.minimum(a, b) - reach, np.maximum(a, b) + reach
                i, j = np.flatnonzero((zs > lo[1]) & (zs < hi[1])), np.flatnonzero((xs > lo[0]) & (xs < hi[0]))
                if long_ and len(i) and len(j):
                    at = np.s_[i[0]:i[-1] + 1, j[0]:j[-1] + 1]; u, v = xs[at[1]] - a[0], zs[at[0], None] - a[1]; t = np.clip((u * d[0] + v * d[1]) / long_ ** 2, 0, 1); e = np.hypot(u - t * d[0], v - t * d[1])
                    closer = e < best[at]; best[at] = np.where(closer, e, best[at]); along[at] = np.where(closer, start + t * long_, along[at])
                start += long_
            return best.ravel(), along.ravel()
        p = np.c_[x[box], z[box]]; h = np.zeros(len(p), np.float32); k = np.ones(len(p), np.float32)
        def seam(line, deep=1.):
            d, _ = near(line); g = dent(d, .0011); np.subtract(h, deep * g, out=h); np.multiply(k, 1 - .20 * deep * g, out=k)
        def stitches(d, along, at):
            on = .5 + .5 * np.tanh(6 * np.sin(2 * np.pi * along / .0031) + 3); g = dent(d - at, .00062)
            np.add(h, .55 * g * on - .5 * dent(d - at, .0016), out=h); np.multiply(k, 1 - .10 * dent(d - at, .0014), out=k)
        def hem(line, wide):
            d, along = near(line); step = 1 / (1 + np.exp((d - wide - .002) / .0004)); np.add(h, .5 * step, out=h); stitches(d, along, wide); stitches(d, along, wide - .0055)
        def band(end):  # the ribbed hem or cuff, below its seam
            d = p[:, 1] + end - P.band; on = 1 / (1 + np.exp(d / .0004)); wave = np.sin(2 * np.pi * p[:, 0] / .0046); g = dent(d, .0011)
            np.add(h, on * (.4 + .85 * wave) - 1.1 * g, out=h); np.multiply(k, (1 - .13 * on * (.5 - .5 * wave)) * (1 - .26 * g), out=k); stitches(d, p[:, 0], .0050)
        if piece == 'hood':
            n = P.hood('M')[1]; a, b = n['lower'], n['lower'] + n['face']; seam(outline[:a + 1], 1.2); seam(np.r_[outline[b:], outline[:1]], 1.2); d, along = near(outline[a:b + 1]); stitches(d, along, .026)
            for l, at in ((outline[:a + 1], .0050), (np.r_[outline[b:], outline[:1]], .0045)): d, along = near(l); stitches(d, along, at)
        elif piece == 'zip':
            t = p[:, 1] / .0042; left = p[:, 0] < 0; tooth = np.tanh(4 * np.sin(2 * np.pi * (t + .5 * left))); on = np.abs(p[:, 0]) < .0031; h += on * 1.6 * tooth; k *= np.where(on, .80 + .20 * tooth, .94)
        elif piece == 'sleeve':
            band(m['sleeve']) if P.band else hem(back(piece, 'cuff'), .021)
            seam(both(lines(piece, 'cap'))); [seam(l, .6) for l in lines(piece, 'under').values()]
            if P.band: d, along = near(both(lines(piece, 'cap'))); stitches(d, along, .0050)
        else:
            band(m['length']) if P.band else hem(back(piece, 'hem'), .023)
            for line, deep in (('armhole', 1.), ('shoulder', .8), ('side', .6)): [seam(l, deep) for l in lines(piece, line).values()] if not (name == 'tank' and line == 'armhole') else None
            d, along = near(both(lines(piece, 'neck')))
            if name == 'tank':  # ribbed all over, with a smooth binding round the neck and armholes
                arms = [near(l) for l in lines(piece, 'armhole').values()]; edge = np.min([d, *[a[0] for a in arms]], 0); wave = np.sin(2 * np.pi * p[:, 0] / .0046); on = 1 / (1 + np.exp((P.collar - edge) / .0003))
                h += on * .80 * wave + (1 - on) * .9; k *= 1 - .13 * on * (.5 - .5 * wave); g = dent(edge - P.collar - .0006, .0009); h -= 1.1 * g; k *= 1 - .24 * g
                for e, a in [(d, along), *arms]: stitches(np.where(e <= edge + 1e-6, e, 1), a, P.collar - .0022)
            elif not hooded:
                rib = 1 / (1 + np.exp((d - P.collar) / .0003)); h += rib * (.9 + .55 * np.sin(2 * np.pi * along / .0030)); k *= 1 - .10 * rib * (.5 - .5 * np.sin(2 * np.pi * along / .0030)); g = dent(d - P.collar - .0006, .0009); h -= 1.1 * g; k *= 1 - .26 * g
                stitches(d, along, P.collar + .0045)
            else: seam(both(lines(piece, 'collar')), 1.2)
            if hooded and piece == 'front':
                outlines, openings = pocket_lines(P, name == 'zip-hoodie')
                for o in outlines:
                    q = np.r_[o, o[:1]]; d, along = near(q); within = pt.inside(o, p); d = np.where(within, d, 1); stitches(d, along, .0042); stitches(d, along, .0098)
                for l in openings: d, along = near(l); stitches(np.where(pt.inside(pocket_lines(P, False)[0][0], p), d, 1), along, .0250)
                if name == 'zip-hoodie': d = np.abs(p[:, 0]); g = dent(d - .0118, .0012); h -= 1.1 * g; k *= 1 - .24 * g; stitches(d, p[:, 1], .0180)
        height[box], dark[box] = h, k
    rng = np.random.default_rng(7); noise = rng.standard_normal((H, W)).astype(np.float32)
    soft = lambda a, n: sum(np.roll(np.roll(a, i, 0), j, 1) for i in range(-n, n + 1) for j in range(-n, n + 1)) / (2 * n + 1) ** 2
    knit = soft(noise, 1); height += .30 * knit; dark *= 1 + .020 * knit + .10 * soft(noise, 4)
    gx, gy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * .55, (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * .55
    z = 1 / np.sqrt(gx * gx + gy * gy + 1); save(f'{folder}/blank-{name}-bumps.webp', np.stack([.5 - .5 * gx * z, .5 - .5 * gy * z, .5 + .5 * z], -1), 74); save(f'{folder}/blank-{name}-shade.webp', np.repeat(np.clip(dark, 0, 1.0)[..., None], 3, -1), 80)
    dr.say(name, 'pictures', (W, H))


def save(path, rgb, quality):
    H, W, _ = rgb.shape; im = bpy.data.images.new(os.path.basename(path), W, H, alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([rgb[::-1], np.ones((H, W, 1), rgb.dtype)], -1).astype(np.float32).ravel()); im.filepath_raw = path; im.file_format = 'WEBP'; im.save(filepath=path, quality=quality)


def lighter(path):
    """Rounds the sizes' moves to 0.06 mm and their light to half a degree: nobody sees it, and the file packs much smaller on its way to a phone."""
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = bytearray(b[28 + n:]); done = set()
    for t in (t for m in j['meshes'] for p in m['primitives'] for t in p.get('targets', [])):
        for what, i in t.items():
            a = j['accessors'][i]
            if i in done or a['componentType'] != 5126: continue
            done.add(i); start = j['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0); step = 2. ** (-14 if what == 'POSITION' else -7)
            v = np.frombuffer(data, '<f4', a['count'] * 3, start).reshape(-1, 3); v = (np.round(v / step) * step + 0.).astype('<f4'); data[start:start + v.nbytes] = v.tobytes()
            if 'min' in a: a['min'], a['max'] = v.min(0).tolist(), v.max(0).tolist()
    text = json.dumps(j, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)


def build(name, work, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles')
    P, W, cloth, T, n = garment(name, work); form = W.form; o = mesh('cloth', *cloth); dr.say(name, len(o.data.vertices), 'corners')
    form.hide_render = True; light = shade(o, .16); parts = [o]; dr.say(name, 'light', round(float(light[:n].min()), 2), round(float(light[:n].mean()), 2))
    if T.n:
        sizes = {s: np.concatenate(v) for s, v in T.v.items()}; t = mesh('trims', sizes, T.polys, T.uvs, T.kind); shade(t, .05, 64); grade(t, sizes); parts.append(t); t.hide_render = True
    grade(o, cloth[0]); form.hide_render = False
    bm = bmesh.new(); bm.from_mesh(form.data); bm.normal_update()
    for v in bm.verts: v.co -= v.normal * .003
    bm.to_mesh(form.data); bm.free(); dec = form.modifiers.new('d', 'DECIMATE'); dec.ratio = .45; bpy.context.view_layer.objects.active = form; bpy.ops.object.modifier_apply(modifier='d')
    form.data.materials.append(bpy.data.materials.new('form')); form.data.shade_smooth(); o.hide_render = True; shade(form, .10, 48); o.hide_render = False
    bpy.ops.object.select_all(action='DESELECT')
    for q in (*parts, form): q.select_set(True)
    out = f'{folder}/blank-{name}.glb'
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_morph=True, export_morph_normal=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    lighter(out); dr.say(name, 'file', os.path.getsize(out) // 1024, 'KB'); pictures(name, P, folder); dr.say(name, 'done')
