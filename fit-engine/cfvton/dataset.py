"""
Your dataset: layout, checking and reading. The full spec, for whoever shoots it,
is in DATASET.md.

  dataset/
    models.json                 everyone photographed: measurements + signed consent
    <any-group>/<product-id>/
      product.jpg               flat-lay or ghost-mannequin photo, plain background
      model_01.jpg ...          the product worn by a model (1 or more)
      info.json                 category, size chart, which model wears which size in which photo
"""
import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from PIL import Image

from . import config
from .garment import prepare as prepare_garment
from .images import load

IMAGE_EXT = ('.jpg', '.jpeg', '.png', '.webp')
BODY_RANGES = {'heightCm': (120, 230), 'chestIn': (25, 65), 'waistIn': (20, 60), 'hipIn': (25, 65),
               'shoulderIn': (12, 30), 'sleeveIn': (15, 40), 'inseamIn': (20, 42), 'neckIn': (11, 24)}
GARMENT_RANGES = {'chestIn': (25, 80), 'waistIn': (20, 75), 'hipIn': (25, 80), 'shoulderIn': (10, 35),
                  'sleeveIn': (5, 40), 'lengthIn': (10, 50), 'inseamIn': (15, 42), 'collarIn': (12, 24)}
MIN_PRODUCT_SIDE = 768
MIN_WORN_LONG_SIDE = 1024
BLUR_THRESHOLD = 60.0  # variance of the Laplacian on a 1024px copy; below this the photo is soft
TARGET_PAIRS = {'start': 300, 'good': 1000, 'great': 2000}
EVAL_SHARE = 0.1  # products held out from training, used only for scoring


@dataclass
class Pair:
    """One training example: a product photo and one photo of a model wearing it."""
    product_id: str
    category: str
    product_photo: Path
    worn_photo: Path
    model_id: str
    size: Optional[str]
    size_chart: dict
    body: dict

    @property
    def key(self) -> str:
        return f'{self.product_id}__{self.worn_photo.stem}'


@dataclass
class Report:
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    pairs: list = field(default_factory=list)
    per_category: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.errors

    def readiness(self) -> str:
        n = len(self.pairs)
        if n >= TARGET_PAIRS['great']:
            return f'{n} pairs: great.'
        if n >= TARGET_PAIRS['good']:
            return f'{n} pairs: good. {TARGET_PAIRS["great"]}+ will be better.'
        if n >= TARGET_PAIRS['start']:
            return f'{n} pairs: enough to start training. Aim for {TARGET_PAIRS["good"]}+.'
        return f'{n} pairs: not enough yet. Training needs at least {TARGET_PAIRS["start"]}.'


def is_eval(product_id: str) -> bool:
    """Stable held-out split by product, so the same products are never trained on."""
    return int(hashlib.sha1(product_id.encode()).hexdigest(), 16) % 1000 < EVAL_SHARE * 1000


def _photo(folder: Path, stem: str) -> Optional[Path]:
    for ext in IMAGE_EXT:
        for p in (folder / f'{stem}{ext}', folder / f'{stem}{ext.upper()}'):
            if p.exists():
                return p
    return None


def _check_numbers(values: dict, ranges: dict, where: str, report: Report) -> dict:
    out = {}
    for k, v in (values or {}).items():
        if k not in ranges:
            continue
        if not isinstance(v, (int, float)) or not ranges[k][0] <= v <= ranges[k][1]:
            report.errors.append(f'{where}: {k} = {v!r} is not a number between {ranges[k][0]} and {ranges[k][1]}.')
        else:
            out[k] = float(v)
    return out


def _image_issues(path: Path, kind: str) -> tuple[list, list, Optional[str]]:
    """Returns (errors, warnings, content hash) for one photo."""
    try:
        img = load(path)
    except Exception as e:
        return [f'{path}: cannot be opened ({type(e).__name__}).'], [], None
    w, h = img.size
    errors, warnings = [], []
    if kind == 'product' and min(w, h) < MIN_PRODUCT_SIDE:
        errors.append(f'{path}: {w}x{h} is too small; the shorter side must be at least {MIN_PRODUCT_SIDE}px.')
    if kind == 'worn' and max(w, h) < MIN_WORN_LONG_SIDE:
        errors.append(f'{path}: {w}x{h} is too small; the longer side must be at least {MIN_WORN_LONG_SIDE}px.')
    if kind == 'worn' and w > h:
        warnings.append(f'{path}: landscape photo; portrait (taller than wide) works best.')
    small = img.copy()
    small.thumbnail((1024, 1024))
    grey = cv2.cvtColor(np.asarray(small), cv2.COLOR_RGB2GRAY)
    sharpness = float(cv2.Laplacian(grey, cv2.CV_64F).var())
    if sharpness < BLUR_THRESHOLD:
        warnings.append(f'{path}: looks blurry (sharpness {sharpness:.0f}); reshoot if the fabric texture is not crisp.')
    if kind == 'product':
        _, rep = prepare_garment(img)
        warnings += [f'{path}: {n}' for n in rep.notes]
    tiny = np.asarray(img.convert('L').resize((16, 16), Image.BILINEAR))
    digest = hashlib.sha1((tiny > tiny.mean()).tobytes()).hexdigest()
    return errors, warnings, digest


def check(root: Path = config.DATASET, check_images: bool = True) -> Report:
    """Checks the whole dataset. Errors block training; warnings lower quality."""
    root = Path(root)
    report = Report()
    if not root.exists():
        report.errors.append(f'{root} does not exist.')
        return report

    models_file = root / 'models.json'
    models = {}
    if not models_file.exists():
        report.errors.append(f'{models_file} is missing: list every person photographed, with measurements and consent.')
    else:
        try:
            raw = json.loads(models_file.read_text(encoding='utf-8'))
        except json.JSONDecodeError as e:
            raw = {}
            report.errors.append(f'{models_file}: not valid JSON ({e}).')
        for mid, m in raw.items():
            where = f'models.json -> {mid}'
            if not isinstance(m, dict):
                report.errors.append(f'{where}: must be an object.')
                continue
            if not str(m.get('consent', '')).strip():
                report.errors.append(f'{where}: no consent ID. Photos of a person without signed consent cannot be used.')
            body = _check_numbers(m, BODY_RANGES, where, report)
            if 'chestIn' not in body:
                report.warnings.append(f'{where}: no chest measurement; size-aware training needs it.')
            models[mid] = body

    seen_hashes = {}
    products = sorted(p.parent for p in root.rglob('info.json'))
    if not products:
        report.errors.append('No products found: each product folder needs an info.json.')
    for folder in products:
        pid = re.sub(r'[^a-z0-9-]+', '-', str(folder.relative_to(root)).lower().replace('\\', '/')).strip('-')
        where = str(folder.relative_to(root))
        try:
            info = json.loads((folder / 'info.json').read_text(encoding='utf-8'))
        except json.JSONDecodeError as e:
            report.errors.append(f'{where}/info.json: not valid JSON ({e}).')
            continue
        category = info.get('category')
        if category not in config.CATEGORIES:
            report.errors.append(f'{where}: category must be one of {", ".join(config.CATEGORIES)}.')
            continue
        chart = {}
        for size, values in (info.get('sizes') or {}).items():
            chart[size] = _check_numbers(values, GARMENT_RANGES, f'{where} size {size}', report)
        if not chart:
            report.warnings.append(f'{where}: no size chart; add garment measurements per size for size-aware fit.')

        product = _photo(folder, 'product')
        if not product:
            report.errors.append(f'{where}: product.jpg is missing.')
            continue
        photos = info.get('photos') or {}
        if not photos:
            report.errors.append(f'{where}: info.json lists no worn photos.')
        if check_images:
            errs, warns, digest = _image_issues(product, 'product')
            report.errors += errs
            report.warnings += warns

        for name, meta in photos.items():
            path = folder / name
            if not path.exists():
                report.errors.append(f'{where}: {name} is listed in info.json but not in the folder.')
                continue
            meta = meta or {}
            mid = meta.get('model')
            if mid not in models:
                report.errors.append(f'{where}/{name}: model {mid!r} is not in models.json.')
                continue
            size = meta.get('size')
            if chart and size not in chart:
                report.errors.append(f'{where}/{name}: size {size!r} is not in the size chart.')
            if check_images:
                errs, warns, digest = _image_issues(path, 'worn')
                report.errors += errs
                report.warnings += warns
                if digest and digest in seen_hashes:
                    report.warnings.append(f'{where}/{name}: looks like a duplicate of {seen_hashes[digest]}.')
                elif digest:
                    seen_hashes[digest] = f'{where}/{name}'
            report.pairs.append(Pair(pid, category, product, path, mid, size, chart, models[mid]))
        unlisted = [p.name for p in folder.iterdir() if p.suffix.lower() in IMAGE_EXT
                    and p.stem != 'product' and p.name not in photos]
        if unlisted:
            report.warnings.append(f'{where}: photos not listed in info.json are ignored: {", ".join(unlisted)}.')

    for p in report.pairs:
        report.per_category[p.category] = report.per_category.get(p.category, 0) + 1
    return report


def split(pairs: list) -> tuple[list, list]:
    train = [p for p in pairs if not is_eval(p.product_id)]
    held = [p for p in pairs if is_eval(p.product_id)]
    return train, held


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description='Check a Coded Fit dataset before training.')
    ap.add_argument('root', nargs='?', default=str(config.DATASET))
    ap.add_argument('--quick', action='store_true', help='skip opening every photo')
    args = ap.parse_args(argv)
    rep = check(Path(args.root), check_images=not args.quick)
    for e in rep.errors:
        print('ERROR  ', e)
    for w in rep.warnings:
        print('WARNING', w)
    train, held = split(rep.pairs)
    print()
    print(rep.readiness())
    print('Per category:', rep.per_category or '-')
    print(f'Training pairs: {len(train)}   held out for scoring: {len(held)}')
    print('READY' if rep.ok and len(rep.pairs) >= TARGET_PAIRS['start'] else 'NOT READY')
    return 0 if rep.ok else 1
