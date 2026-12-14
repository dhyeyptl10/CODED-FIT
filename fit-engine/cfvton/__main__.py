"""
Coded Fit try-on engine. Run with the engine's Python:

  python -m cfvton tryon PERSON GARMENT [--category tops] [--out result.jpg]
  python -m cfvton fit --body body.json --chart chart.json
  python -m cfvton check [DATASET]          check the dataset before training
  python -m cfvton prepare [DATASET]        build training samples (GPU)
  python -m cfvton train --name coded-fit-v1
  python -m cfvton evaluate --adapter runs/coded-fit-v1/adapter-latest.safetensors
  python -m cfvton serve [--port 7861] [--model base|ADAPTER]
"""
import sys


def tryon_main(argv):
    import argparse
    from pathlib import Path
    ap = argparse.ArgumentParser(prog='cfvton tryon', description='Dress a person in a garment.')
    ap.add_argument('person')
    ap.add_argument('garment')
    ap.add_argument('--category', default='tops', choices=['tops', 'bottoms', 'one-pieces'])
    ap.add_argument('--garment-type', default='auto', choices=['auto', 'flat-lay', 'model'])
    ap.add_argument('--steps', type=int, default=20)
    ap.add_argument('--seed', type=int, default=42)
    ap.add_argument('--model', default=None, help='"base" or a path to your adapter')
    ap.add_argument('--mode', default='auto', choices=['auto', 'masked', 'maskless'],
                    help='masked clears the old outfit first; auto does it when sleeves or trousers are long')
    ap.add_argument('--no-face-protect', action='store_true')
    ap.add_argument('--out', default='tryon-result.jpg')
    args = ap.parse_args(argv)
    from . import config
    from .engine import Engine
    engine = Engine(model=args.model or config.MODEL)
    print(f'Loaded {engine.model_name} in {engine.load_seconds}s')
    r = engine.tryon(args.person, args.garment, args.category, garment_type=args.garment_type, steps=args.steps,
                     seed=args.seed, protect_face=not args.no_face_protect, mode=args.mode)
    r.image.save(args.out, quality=95)
    print(f'Saved {Path(args.out).resolve()} in {r.seconds}s {r.timings}')
    for n in r.notes:
        print('Note:', n)
    return 0


def fit_main(argv):
    import argparse
    import json
    from .sizefit import recommend
    ap = argparse.ArgumentParser(prog='cfvton fit', description='Recommend a size from body + size chart.')
    ap.add_argument('--body', required=True, help='JSON file of body measurements (inches)')
    ap.add_argument('--chart', required=True, help='JSON file: {"M": {"chestIn": 42, ...}, ...}')
    ap.add_argument('--category', default='tops')
    ap.add_argument('--preferred', default='regular')
    args = ap.parse_args(argv)
    body = json.load(open(args.body, encoding='utf-8'))
    chart = json.load(open(args.chart, encoding='utf-8'))
    print(json.dumps(recommend(body, chart, args.category, args.preferred), indent=1))
    return 0


def main():
    # Windows consoles default to a legacy code page; reports use characters like ↑ and ΔE.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='replace')
    commands = {
        'tryon': tryon_main,
        'fit': fit_main,
        'check': lambda a: __import__('cfvton.dataset', fromlist=['main']).main(a),
        'prepare': lambda a: __import__('cfvton.prepare', fromlist=['main']).main(a),
        'train': lambda a: __import__('cfvton.train', fromlist=['main']).main(a),
        'evaluate': lambda a: __import__('cfvton.evaluate', fromlist=['main']).main(a),
        'serve': lambda a: __import__('cfvton.server', fromlist=['main']).main(a),
    }
    if len(sys.argv) < 2 or sys.argv[1] not in commands:
        print(__doc__)
        return 2
    return commands[sys.argv[1]](sys.argv[2:])


if __name__ == '__main__':
    sys.exit(main())
