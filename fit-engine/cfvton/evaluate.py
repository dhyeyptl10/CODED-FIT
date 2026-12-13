"""
Scoring: is your model better than the base model? Answered with numbers.

On held-out products (never trained on), each model redraws the "before"
photo in the real garment, and the result is compared with the real photo:

  ssim       structural similarity to the real photo        (higher is better)
  psnr       pixel accuracy, dB                             (higher is better)
  color_de   average colour error, CIE Lab delta E         (lower is better; < 3 is hard to see)
  seconds    time per image

Writes a JSON + Markdown report and a side-by-side sheet to CFVTON_HOME/reports/.
"""
import json
import time
from pathlib import Path

import numpy as np
from PIL import Image
from skimage.color import rgb2lab
from skimage.metrics import peak_signal_noise_ratio, structural_similarity

from . import config, lora
from .images import from_tensor_range
from .prepare import read_sample
from .train import cached

HIGHER_BETTER = {'ssim': True, 'psnr': True, 'color_de': False}
MIN_SAMPLES_TO_DECIDE = 20


def metrics(out: np.ndarray, real: np.ndarray, valid: np.ndarray) -> dict:
    """Compares out and real inside valid (the photo area, not the padding)."""
    ys, xs = np.where(valid)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    o, r = out[y0:y1, x0:x1], real[y0:y1, x0:x1]
    de = np.sqrt(((rgb2lab(o / 255.0) - rgb2lab(r / 255.0)) ** 2).sum(axis=2)).mean()
    return {
        'ssim': float(structural_similarity(o, r, channel_axis=2, data_range=255)),
        'psnr': float(peak_signal_noise_ratio(r, o, data_range=255)),
        'color_de': float(de),
    }


def evaluate(adapter: str = '', steps: int = 20, limit: int = 0, name: str = '') -> dict:
    from .engine import Engine, Prepared

    folders = cached('eval')
    if limit:
        folders = folders[:limit]
    if not folders:
        raise SystemExit('No held-out samples. Run: python -m cfvton prepare')
    engine = Engine(model=adapter or 'base', merge=False)
    models = [('base', False)] + ([('own', True)] if adapter else [])

    scores = {m: [] for m, _ in models}
    sheet_rows = []
    for f in folders:
        s = read_sample(f)
        prep = Prepared(s['before'], s['person_pose'], s['garment'], s['garment_pose'], s['meta']['category'],
                        None, None, None)
        valid = s['target'].sum(axis=2) > 0  # padding is pure black
        row = [s['before'], s['garment'], s['target']]
        for m, use_adapter in models:
            if adapter:
                lora.set_enabled(engine.net, use_adapter)
            t0 = time.time()
            out = np.asarray(from_tensor_range(engine.sample(prep, steps=steps, seed=0)))
            sec = time.time() - t0
            scores[m].append({**metrics(out, s['target'], valid), 'seconds': sec, 'sample': f.name})
            row.append(out)
        sheet_rows.append(np.concatenate(row, axis=1))

    summary = {m: {k: float(np.mean([r[k] for r in rows])) for k in ('ssim', 'psnr', 'color_de', 'seconds')}
               for m, rows in scores.items()}
    verdict = None
    if adapter:
        wins = sum((summary['own'][k] > summary['base'][k]) == hb for k, hb in HIGHER_BETTER.items())
        enough = len(folders) >= MIN_SAMPLES_TO_DECIDE
        verdict = {'own_wins': wins, 'of': len(HIGHER_BETTER), 'switch': enough and wins >= 2,
                   'advice': (f'Too few held-out samples to decide ({len(folders)}; need {MIN_SAMPLES_TO_DECIDE}+).'
                              if not enough else 'Your model scores better: switch to it.' if wins >= 2
                              else 'The base model still scores better: keep it, add data or train longer.')}

    stamp = time.strftime('%Y%m%d-%H%M%S')
    out_dir = config.REPORTS
    out_dir.mkdir(parents=True, exist_ok=True)
    base_name = f'{stamp}-{name or (Path(adapter).stem if adapter else "base")}'
    Image.fromarray(np.concatenate(sheet_rows[:8], axis=0)).save(out_dir / f'{base_name}.jpg', quality=88)
    report = {'adapter': adapter or None, 'samples': len(folders), 'steps': steps, 'summary': summary,
              'verdict': verdict, 'per_sample': scores}
    (out_dir / f'{base_name}.json').write_text(json.dumps(report, indent=1), encoding='utf-8')

    lines = [f'# Try-on score: {base_name}', '', f'Held-out samples: {len(folders)}, {steps} steps', '',
             '| Model | SSIM ↑ | PSNR ↑ | Colour ΔE ↓ | Seconds |', '|---|---|---|---|---|']
    for m, v in summary.items():
        lines.append(f"| {m} | {v['ssim']:.4f} | {v['psnr']:.2f} | {v['color_de']:.2f} | {v['seconds']:.1f} |")
    if verdict:
        lines += ['', f"**{verdict['advice']}** ({verdict['own_wins']}/{verdict['of']} metrics)"]
    lines += ['', 'Sheet columns: before | garment | real photo | ' + ' | '.join(m for m, _ in models)]
    (out_dir / f'{base_name}.md').write_text('\n'.join(lines), encoding='utf-8')
    print('\n'.join(lines))
    return report


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description='Score the base model, or your adapter against it.')
    ap.add_argument('--adapter', default='', help='path to adapter .safetensors (empty = base model only)')
    ap.add_argument('--steps', type=int, default=20)
    ap.add_argument('--limit', type=int, default=0)
    args = ap.parse_args(argv)
    evaluate(args.adapter, args.steps, args.limit)
    return 0
