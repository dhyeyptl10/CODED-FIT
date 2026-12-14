"""
Turns the dataset into training samples.

The base model is maskless: it sees a person wearing *something* and a garment,
and redraws the person in that garment. To teach it on your photos we need,
for every real photo of a model wearing product A:

  target   the real photo (model wearing A)           <- what it must learn to draw
  before   the same photo, but wearing another garment B, made by the base model
  garment  the flat-lay photo of A

So it learns to go from "wearing B" to the real "wearing A", and the quality it
learns comes from your real photos, not from generated ones. The face in
"before" is restored from the real photo, so identity is learned exactly.

Samples are cached under CFVTON_HOME/cache/<split>/<key>/ (JPEG + PNG, ~0.5 MB
each). The run can be stopped and restarted: finished samples are skipped.
"""
import json
import random
import time
from pathlib import Path

import numpy as np
from PIL import Image

from . import config
from .dataset import check, split
from .engine import Engine
from .images import fit, load, shrink


def _save(folder: Path, name: str, arr: np.ndarray) -> None:
    if arr.ndim == 2:
        Image.fromarray(arr).save(folder / f'{name}.png')
    else:
        Image.fromarray(arr).save(folder / f'{name}.jpg', quality=95)


def read_sample(folder: Path) -> dict:
    meta = json.loads((folder / 'meta.json').read_text(encoding='utf-8'))
    def rgb(n): return np.asarray(Image.open(folder / f'{n}.jpg').convert('RGB'))
    def grey(n): return np.asarray(Image.open(folder / f'{n}.png').convert('L'))
    return dict(target=rgb('target'), before=rgb('before'), garment=rgb('garment'),
                person_pose=grey('person_pose'), garment_pose=grey('garment_pose'), meta=meta)


def prepare(root: Path = config.DATASET, steps: int = 20, seed: int = 0, limit: int = 0) -> dict:
    rep = check(root, check_images=False)
    if not rep.ok:
        raise SystemExit('The dataset has errors. Run: python -m cfvton check')
    train, held = split(rep.pairs)
    engine = Engine(model='base')
    rng = random.Random(seed)
    H, W = config.INPUT_H, config.INPUT_W
    done = skipped = 0
    started = time.time()

    for split_name, pairs in (('train', train), ('eval', held)):
        # "Before" garments come from the same split, so held-out products never reach training.
        by_cat = {}
        for p in pairs:
            by_cat.setdefault(p.category, []).append(p)
        for pair in pairs:
            if limit and done >= limit:
                break
            out = config.CACHE / split_name / pair.key
            if (out / 'meta.json').exists():
                skipped += 1
                continue
            others = [p for p in by_cat[pair.category] if p.product_id != pair.product_id]
            if not others and split_name == 'eval':
                # Only the "before" garment is borrowed from training (it is erased, never a target).
                others = [p for p in train if p.category == pair.category]
            if not others:
                print(f'skip {pair.key}: needs another product in {pair.category} to make the "before" image')
                continue
            other = rng.choice(others)

            worn = shrink(load(pair.worn_photo), max(H, W))
            # "before": the real photo re-dressed in another product, face restored from the real photo.
            before = engine.tryon(worn, load(other.product_photo), pair.category, garment_type='flat-lay',
                                  steps=steps, seed=rng.randrange(1 << 30), protect_face=True, focus=False,
                                  mode='maskless').image
            prep = engine.prepare(worn, load(pair.product_photo), pair.category, garment_type='flat-lay')
            target, _ = fit(np.asarray(worn), W, H)
            before_c, _ = fit(np.asarray(before.resize(worn.size, Image.LANCZOS)), W, H)

            out.mkdir(parents=True, exist_ok=True)
            _save(out, 'target', target)
            _save(out, 'before', before_c)
            _save(out, 'garment', prep.garment)
            _save(out, 'person_pose', prep.person_pose)
            _save(out, 'garment_pose', prep.garment_pose)
            (out / 'meta.json').write_text(json.dumps({
                'product': pair.product_id, 'photo': pair.worn_photo.name, 'category': pair.category,
                'before_from': other.product_id, 'model': pair.model_id, 'size': pair.size,
                'body': pair.body, 'garment_size': pair.size_chart.get(pair.size or '', {}),
            }, indent=1), encoding='utf-8')
            done += 1
            rate = (time.time() - started) / done
            print(f'[{split_name}] {pair.key}  ({done} made, {rate:.1f}s each)', flush=True)
    return {'made': done, 'skipped': skipped, 'train': len(train), 'eval': len(held)}


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description='Prepare training samples from the dataset (uses the GPU).')
    ap.add_argument('root', nargs='?', default=str(config.DATASET))
    ap.add_argument('--steps', type=int, default=20, help='sampling steps for the "before" images')
    ap.add_argument('--limit', type=int, default=0, help='stop after this many new samples (0 = all)')
    args = ap.parse_args(argv)
    print(prepare(Path(args.root), steps=args.steps, limit=args.limit))
    return 0
