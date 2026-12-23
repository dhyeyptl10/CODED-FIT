"""The plain garments as sewing patterns (front, back, sleeves, hood), cut to the store's own size chart.

Every size has the same corners in the same order, so the website can glide from one size to the next.
All lengths are metres. Flat pieces: x to the wearer's left, z up, (0, 0) where neck and shoulder seam meet (its height).
"""
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

IN = 0.0254
# The shop's sizes, and one more at each end: the smallest in a slim fit (2" less chest) and the biggest oversized (6" more).
# Every other fit lies between two of these. The website must never go past them: there the cloth would tear.
SIZES = ['XS-slim', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXL-wide']
# frontend/lib/fitPreview.ts: body chest per size + 4" for a regular fit, the same for every garment here.
CHEST = dict(zip(SIZES, (37, 39, 41.5, 44.5, 47.5, 50.5, 53.5, 59.5)))
STEPS = dict(zip(SIZES, (-2.2, -2, -1, 0, 1, 2, 3, 4.5)))  # how many sizes from M: lengths, shoulders and necks go by this


def tee(k):  # 28" long, 8" sleeves in M
    return dict(length=(28 + k) * IN, sleeve=(8 + 0.5 * k) * IN, shoulder=0.228 + 0.0076 * k, slope=0.046, armhole=0.212 + 0.0065 * k,
                neck=0.080 + 0.002 * k, front=0.092 + 0.003 * k, back=0.016, cuff=0.176 + 0.007 * k, dip=(0.020, 0.014), sweep=0, cap=0.50)


def tank(k):  # as long as the tee, 4.5 cm straps
    return dict(length=(28 + k) * IN, shoulder=0.143 + 0.003 * k, slope=0.015, armhole=0.236 + 0.0065 * k,
                neck=0.096 + 0.002 * k, front=0.142 + 0.003 * k, back=0.070 + 0.002 * k, dip=(0.016, 0.004), sweep=0.030)


def sweat(k):  # 27.5" long, sleeves 25.5" from the shoulder bone, whose seam sits 1.5" lower on the arm
    return dict(length=(27.5 + k) * IN, sleeve=(24 + 0.5 * k) * IN, shoulder=0.250 + 0.0076 * k, slope=0.054, armhole=0.234 + 0.0065 * k,
                neck=0.082 + 0.002 * k, front=0.084 + 0.003 * k, back=0.016, cuff=0.128 + 0.005 * k, dip=(0.014, 0.010), sweep=0, cap=0.42)


WIDE = {'XS-slim': 'L', 'XS': 'L', 'S': 'L', 'M': 'L'}
# step: distance between corners. start: the size it is sewn in before it takes its own. collar: width of the ribbed neck. band: ribbed hem and cuffs. arms: how the body holds them (drape.py).
GARMENTS = {
    'tee': dict(cut=tee, step=0.0115, collar=0.020, band=0, arms='out', start={**WIDE, 'XS-slim': 'XL', 'XXL': 'XL', 'XXL-wide': 'XL'}, cloth=dict(mass=.20, bend=1.1)),
    'tank': dict(cut=tank, step=0.0115, collar=0.012, band=0, arms='out', start={**WIDE, 'XXL': 'L', 'XXL-wide': 'XL'}, cloth=dict(mass=.20, bend=0.9)),
    'sweatshirt': dict(cut=sweat, step=0.0135, collar=0.022, band=0.062, arms='down', start=WIDE, cloth=dict(mass=.34, bend=9)),
}


def arc(points):
    return np.r_[0, np.cumsum(np.hypot(*np.diff(points, axis=0).T))]


def even(points, n):
    """n + 1 points at equal distances along a line"""
    s = arc(points)
    t = np.linspace(0, s[-1], n + 1)
    return np.c_[np.interp(t, s, points[:, 0]), np.interp(t, s, points[:, 1])]


def curve(a, b, c, d, n=200):
    t = np.linspace(0, 1, n)[:, None]
    a, b, c, d = (np.array(p, float) for p in (a, b, c, d))
    return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d


def ramp(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def mirrored(lines, order, inner=None):
    """Closed outline of the whole piece, the names of its corners, and an inner line (the collar seam)."""
    pts, names = [], []
    def add(p, tag):
        if pts and np.hypot(*(pts[-1] - p)) < 1e-9:
            names[-1].append(tag)
        else:
            pts.append(p); names.append([tag])
    for name in order:
        for i, p in enumerate(lines[name]):
            add(p, (name, 'r', i))
    for name in reversed(order):
        L = lines[name]
        for i in range(len(L) - 1, -1, -1):
            add(L[i] * (-1, 1), (name, 'l', i))
    if np.hypot(*(pts[0] - pts[-1])) < 1e-9:
        names[0] += names.pop(); pts.pop()
    extra, extra_names = [], []
    if inner:
        L = lines[inner]; n = len(L) - 1
        for i in range(n - 1, 0, -1):
            extra.append(L[i] * (-1, 1)); extra_names.append([(inner, 'l', i)])
        for i in range(0, n):
            extra.append(L[i]); extra_names.append([(inner, 'r', i)])
    return np.array(pts), names, np.array(extra).reshape(-1, 2), extra_names


def inside(poly, p):
    x, y = p[:, 0], p[:, 1]
    hit = np.zeros(len(p), bool)
    for (x0, y0), (x1, y1) in zip(poly, np.roll(poly, -1, 0)):
        cross = (y0 > y) != (y1 > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            hit ^= cross & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return hit


def line_distance(p, line, closed=False):
    """Distance from each point to a line, and how far along the line that is."""
    a = line; b = np.roll(line, -1, 0)
    if not closed:
        a, b = a[:-1], b[:-1]
    best, along, start = np.full(len(p), 9.0), np.zeros(len(p)), 0.0
    for q, r in zip(a, b):
        d = r - q; L = np.hypot(*d) or 1e-9
        t = np.clip(((p - q) @ d) / L ** 2, 0, 1)
        e = np.hypot(*(p - q - t[:, None] * d).T)
        near = e < best
        best[near], along[near] = e[near], start + t[near] * L
        start += L
    return best, along


def fill(outline, inner, step):
    """Points for the inside of a piece, in a honeycomb, away from its lines."""
    lo, hi = outline.min(0), outline.max(0)
    rows = np.arange(lo[1], hi[1], step * 0.866)
    reach = np.ceil(np.abs(outline[:, 0]).max() / step) * step
    p = np.array([(x + (i % 2) * step / 2, z) for i, z in enumerate(rows) for x in np.arange(-reach, hi[0], step)])
    p = p[inside(outline, p)]
    p = p[line_distance(p, outline, True)[0] > step * 0.6]
    return p[line_distance(p, inner)[0] > step * 0.6] if len(inner) else p


def triangles(points, edges, outline):
    """Triangles between the points, keeping to the given edges, inside an outline of `outline` corners."""
    v, _, f, origin, _, _ = delaunay_2d_cdt([Vector(p) for p in points], edges, [list(range(outline))], 1, 1e-7)
    back = [o[0] for o in origin]
    assert len(v) == len(points), (len(v), len(points))
    return np.array([[back[i] for i in t] for t in f])


def carry(points, faces, fixed, moved):
    """The inside corners of another size: they follow their neighbours when the outline moves."""
    n = len(points); A = np.zeros((n, n))
    for a, b, c in faces:
        A[a, b] = A[b, a] = A[b, c] = A[c, b] = A[a, c] = A[c, a] = 1
    L = np.diag(A.sum(1)) - A
    free = np.setdiff1d(np.arange(n), fixed)
    move = np.zeros((n, 2)); move[fixed] = moved - points[fixed]
    move[free] = np.linalg.solve(L[np.ix_(free, free)], -L[np.ix_(free, fixed)] @ move[fixed])
    return points + move


class Pattern:
    def __init__(self, name):
        self.name, self.g = name, GARMENTS[name]
        self.step, self.collar, self.band = (self.g[k] for k in ('step', 'collar', 'band'))
        self.counts = {}
        self.sleeves = 'sleeve' in self.g['cut'](0)
        self.parts = ['front', 'back'] + ['sleeve_l', 'sleeve_r'] * self.sleeves
        self.pieces('M')  # M decides how many corners every line has

    def measures(self, size):
        return dict(half=CHEST[size] / 4 * IN, **self.g['cut'](STEPS[size]))

    def count(self, name, points):
        return self.counts.setdefault(name, max(2, round(arc(points)[-1] / self.step)))

    def half_lines(self, m, back):
        """The right half (x > 0) of a front or back piece as named lines."""
        depth, dip = (m['back'] if back else m['front']), m['dip'][back]
        slope = m['slope'] / (m['shoulder'] - m['neck'])
        on = lambda x: (x, -(x - m['neck']) * slope)
        neck = lambda w, d, z0: curve((0, -d), (w * 0.62, -d), (w * 0.98, z0 - (d + z0) * 0.55), (w, z0))
        c = m['neck'] + self.collar
        tip, under = (m['shoulder'], -m['slope']), (m['half'], -m['slope'] - m['armhole'])
        return dict(neck=neck(m['neck'], depth, 0.0), collar=neck(c, depth + self.collar, on(c)[1]),
                    yoke=np.array([on(m['neck']), on(c)]), shoulder=np.array([on(c), tip]),
                    armhole=curve(tip, (tip[0] - dip, tip[1] - m['armhole'] * 0.42), (tip[0] - dip * 0.4 + m['sweep'], under[1] + 0.012), under),
                    side=np.array([under, (m['half'], -m['length'])]), hem=np.array([(m['half'], -m['length']), (0, -m['length'])]))

    def sleeve_lines(self, m, cap_length):
        """Right half of a sleeve: its cap is as long as half the armhole it is sewn to."""
        height = m['armhole'] * m['cap']
        cap = lambda b: curve((0, 0), (b * 0.40, 0), (b * 0.52, -height), (b, -height))
        lo, hi = 0.10, 0.32
        for _ in range(40):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if arc(cap(mid))[-1] < cap_length * 1.01 else (lo, mid)
        return dict(cap=cap(lo), under=np.array([(lo, -height), (m['cuff'], -m['sleeve'])]), cuff=np.array([(m['cuff'], -m['sleeve']), (0, -m['sleeve'])]))

    def pieces(self, size):
        """Outlines of the pieces for one size: {name: (outline, names, inner line, its names)}"""
        m, out, holes = self.measures(size), {}, []
        for name in ('front', 'back'):
            lines = {k: even(v, self.count((name if k in ('neck', 'collar') else 'body', k), v)) for k, v in self.half_lines(m, name == 'back').items()}
            holes.append(arc(lines['armhole'])[-1])
            out[name] = mirrored(lines, ['neck', 'yoke', 'shoulder', 'armhole', 'side', 'hem'], 'collar')
        if self.sleeves:
            raw = self.sleeve_lines(m, sum(holes) / 2)
            lines = {k: even(v, self.counts[('body', 'armhole')] if k == 'cap' else self.count(('sleeve', k), v)) for k, v in raw.items()}
            out['sleeve'] = mirrored(lines, ['cap', 'under', 'cuff'])
        return out

    def mesh(self):
        """M cut into triangles; every other size gets the same triangles. Returns faces, part per corner, seams, flat[size], names."""
        base, flat = self.pieces('M'), {s: [] for s in SIZES}
        others = {s: self.pieces(s) for s in SIZES if s != 'M'}
        faces, part, at, start, c = [], [], {}, 0, self.counts
        for k, name in enumerate(self.parts):
            piece = name.split('_')[0]
            outline, names, inner, inner_names = base[piece]
            points = np.r_[outline, inner, fill(outline, inner, self.step)]; fixed = len(outline) + len(inner)
            edges = []
            if len(inner):  # the collar seam, from shoulder to shoulder
                find = {tag: i for i, tags in enumerate(names) for tag in tags}
                chain = [find[('yoke', 'l', c[('body', 'yoke')])], *range(len(outline), fixed), find[('yoke', 'r', c[('body', 'yoke')])]]
                edges = list(zip(chain, chain[1:]))
            tri = triangles(points, edges, len(outline))
            flat['M'].append(points)
            for s, other in others.items():
                o, _, i, _ = other[piece]
                flat[s].append(carry(points, tri, np.arange(fixed), np.r_[o, i]))
            for i, tags in enumerate([*names, *inner_names]):
                for tag in tags:
                    at[(name, *tag)] = start + i
            faces.append(tri + start); part += [k] * len(points); start += len(points)
        seams = [((a, 'yoke', s, i), (b, 'yoke', s, i)) for a, b in [('front', 'back')] for s in 'rl' for i in range(c[('body', 'yoke')] + 1)]
        seams += [(('front', n, s, i), ('back', n, s, i)) for n in ('shoulder', 'side') for s in 'rl' for i in range(c[('body', n)] + 1)]
        if self.sleeves:
            n = c[('body', 'armhole')]
            seams += [(('sleeve_l', 'cap', s, i), (p, 'armhole', 'r', i)) for s, p in (('r', 'front'), ('l', 'back')) for i in range(n + 1)]
            seams += [(('sleeve_r', 'cap', s, i), (p, 'armhole', 'l', i)) for s, p in (('r', 'back'), ('l', 'front')) for i in range(n + 1)]
            seams += [((p, 'under', 'r', i), (p, 'under', 'l', i)) for p in self.parts[2:] for i in range(c[('sleeve', 'under')] + 1)]
        return np.concatenate(faces), np.array(part), sorted({(at[a], at[b]) for a, b in seams}), {s: np.concatenate(v) for s, v in flat.items()}, at

    def in_band(self, flat, part, size, soft=0.0):
        """1 on the ribbed hem and cuffs, 0 elsewhere."""
        m = self.measures(size); end = np.where(part < 2, m['length'], m.get('sleeve', 9))
        return ramp((self.band + soft - end - flat[:, 1]) / max(soft, 1e-6)) if self.band else np.zeros(len(flat))

    def relaxed(self, flat, part, size):
        """The cloth's own lengths: the ribbed hem and cuffs are knitted narrower than the cloth they are sewn to."""
        if not self.band: return flat
        around = 4 * self.measures(size)['half']; hem, cuff = max(.87, min(1, .98 / around)), .85
        narrow = 1 - self.in_band(flat, part, size, .07) * (1 - np.where(part < 2, hem, cuff))
        return np.c_[flat[:, 0] * narrow, flat[:, 1]]

    def hood(self, size):
        """One side of the hood: x forward, z up, (0, 0) at the nape. Its lower edge is as long as half the neck seam."""
        m, k = self.measures(size), STEPS[size]
        long_ = {name: arc(self.half_lines(m, name == 'back')['collar'])[-1] for name in ('front', 'back')}
        lower = lambda x: curve((0, 0), (x * .33, .012), (x * .66, -.020), (x, -.060))
        lo, hi = .15, .45
        for _ in range(40):
            mid = (lo + hi) / 2; lo, hi = (mid, hi) if arc(lower(mid))[-1] < sum(long_.values()) else (lo, mid)
        x, s = lo, 1 + .02 * k; b = lower(x); at = arc(b); nb, nf = self.counts[('back', 'collar')], self.counts[('front', 'collar')]
        t = np.r_[np.linspace(0, long_['back'], nb + 1), np.linspace(long_['back'], at[-1], nf + 1)[1:]]
        face = curve(b[-1], (x + .006, .05), (x - .002, .20 * s), (x - .020, .290 * s)); top = face[-1]
        crown = curve(top, (top[0] - .120, .345 * s), (-.075, .325 * s), (-.040, .120 * s), 120); nape = curve(crown[-1], (-.028, .06), (-.008, .03), (0, 0), 60)
        lines = dict(lower=np.c_[np.interp(t, at, b[:, 0]), np.interp(t, at, b[:, 1])], face=face, crown=np.r_[crown, nape[1:]])
        lines = {n: v if n == 'lower' else even(v, self.count(('hood', n), v)) for n, v in lines.items()}
        return np.r_[lines['lower'][:-1], lines['face'][:-1], lines['crown'][:-1]], {n: len(v) - 1 for n, v in lines.items()}

    def hood_mesh(self):
        outline, n = self.hood('M'); points = np.r_[outline, fill(outline, [], self.step)]
        tri = triangles(points, [], len(outline)); fixed = np.arange(len(outline))
        ids = np.arange(len(outline)); a, b = n['lower'], n['lower'] + n['face']
        names = dict(lower=ids[:a + 1], face=ids[a:b + 1], crown=np.r_[ids[b:], 0])
        return tri, {s: points if s == 'M' else carry(points, tri, fixed, self.hood(s)[0]) for s in SIZES}, names
