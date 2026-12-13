"""
Size-aware fit: how each size of a garment will sit on a body.

A photo cannot tell whether M will be tight; measurements can. This compares
the body (from My fit) with the garment's own size chart and reports, per
size and per area, the room left ("ease") and a verdict, then recommends the
size that matches the person's preferred fit.

All numbers are inches. Body measurements are circumferences/lengths of the
body; garment measurements are of the garment itself (chest = pit-to-pit x 2).
"""
from dataclasses import dataclass, field

# Comfortable ease ranges (garment minus body), by preferred fit. Chest and
# waist are circumferences; shoulder and sleeve are lengths.
EASE = {
    'tops': {
        'chestIn':    {'slim': (2.5, 5.0), 'regular': (4.5, 8.0), 'relaxed': (7.5, 12.0)},
        'waistIn':    {'slim': (2.0, 5.0), 'regular': (4.0, 8.5), 'relaxed': (7.0, 13.0)},
        'shoulderIn': {'slim': (-0.5, 0.75), 'regular': (-0.25, 1.25), 'relaxed': (0.0, 2.5)},
        'sleeveIn':   {'slim': (-0.75, 0.75), 'regular': (-0.5, 1.0), 'relaxed': (-0.5, 1.5)},
    },
    'bottoms': {
        'waistIn':  {'slim': (0.0, 1.5), 'regular': (0.5, 2.0), 'relaxed': (1.0, 3.0)},
        'hipIn':    {'slim': (1.5, 3.5), 'regular': (3.0, 5.5), 'relaxed': (5.0, 9.0)},
        'inseamIn': {'slim': (-1.0, 0.5), 'regular': (-1.0, 0.5), 'relaxed': (-1.0, 0.75)},
    },
}
LABELS = {'chestIn': 'chest', 'waistIn': 'waist', 'shoulderIn': 'shoulders', 'sleeveIn': 'sleeves',
          'hipIn': 'hips', 'inseamIn': 'length'}
# How much each area decides the size (chest/waist decide; sleeves are alterable).
WEIGHT = {'chestIn': 3.0, 'waistIn': 2.0, 'shoulderIn': 2.0, 'sleeveIn': 1.0, 'hipIn': 3.0, 'inseamIn': 1.0}


@dataclass
class AreaFit:
    area: str
    ease: float
    verdict: str  # 'too tight' | 'snug' | 'good' | 'roomy' | 'too loose'


@dataclass
class SizeFit:
    size: str
    score: float  # 0 = perfect for the preferred fit; higher = further off
    areas: list = field(default_factory=list)

    @property
    def summary(self) -> str:
        off = [f'{a.verdict} at the {LABELS[a.area]}' for a in self.areas if a.verdict != 'good']
        return 'Fits well everywhere' if not off else ', '.join(off).capitalize()


def judge(ease: float, low: float, high: float) -> tuple[str, float]:
    """Verdict and penalty for one area. The penalty grows with distance outside the range."""
    span = max(high - low, 0.5)
    if ease < low:
        miss = (low - ease) / span
        return ('too tight' if miss > 0.5 else 'snug'), miss * 1.5  # tight is worse than loose
    if ease > high:
        miss = (ease - high) / span
        return ('too loose' if miss > 0.75 else 'roomy'), miss
    return 'good', 0.0


def fit_sizes(body: dict, size_chart: dict, category: str = 'tops', preferred: str = 'regular',
              skip: tuple = ()) -> list[SizeFit]:
    """Scores every size in size_chart ({'M': {'chestIn': 42, ...}, ...}) for this body, best first.

    skip: areas to ignore (e.g. ('shoulderIn',) for drop-shoulder styles).
    """
    if category not in EASE:
        raise ValueError(f'No fit rules for category {category!r}.')
    if preferred not in ('slim', 'regular', 'relaxed'):
        preferred = 'regular'
    rules = EASE[category]
    results = []
    for size, garment in size_chart.items():
        sf = SizeFit(size, 0.0)
        weight_total = 0.0
        for area, ranges in rules.items():
            if area in skip or area not in garment or not body.get(area):
                continue
            ease = float(garment[area]) - float(body[area])
            verdict, penalty = judge(ease, *ranges[preferred])
            sf.areas.append(AreaFit(area, round(ease, 2), verdict))
            sf.score += WEIGHT[area] * penalty
            weight_total += WEIGHT[area]
        if weight_total == 0:
            continue
        sf.score = round(sf.score / weight_total, 3)
        results.append(sf)
    if not results:
        raise ValueError('The body and the size chart share no measurements to compare.')
    return sorted(results, key=lambda s: s.score)


def recommend(body: dict, size_chart: dict, category: str = 'tops', preferred: str = 'regular',
              skip: tuple = ()) -> dict:
    ranked = fit_sizes(body, size_chart, category, preferred, skip)
    best = ranked[0]
    confident = best.score < 0.2 and (len(ranked) == 1 or ranked[1].score - best.score > 0.1)
    return {
        'size': best.size,
        'confident': confident,
        'summary': best.summary,
        'sizes': [{'size': s.size, 'score': s.score, 'summary': s.summary,
                   'areas': [a.__dict__ for a in s.areas]} for s in ranked],
    }
