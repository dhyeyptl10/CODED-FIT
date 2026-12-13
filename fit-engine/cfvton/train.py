"""
Fine-tunes your own model: LoRA adapters on top of the frozen base model.

Objective: rectified flow, the same objective the base model was trained with.
  x_t = t * image + (1 - t) * noise,   the model predicts v = image - noise,
with t drawn from a logit-normal and shifted toward the noisy end (as the
sampler spends its steps there). Conditions are dropped 10% of the time so
classifier-free guidance keeps working.

Fits an 8 GB GPU (RTX 4060 laptop): bf16 frozen base, fp32 adapters, gradient
checkpointing per transformer block, batch 1 with gradient accumulation.
Every --save-every steps it writes adapter-<step>.safetensors, adapter-latest
and a sample sheet from held-out products to CFVTON_HOME/runs/<name>/.
"""
import json
import math
import random
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from torch.utils.checkpoint import checkpoint

from . import config, lora
from .images import from_tensor_range, to_tensor_range
from .prepare import read_sample


class Samples(torch.utils.data.Dataset):
    def __init__(self, folders: list):
        self.folders = folders

    def __len__(self):
        return len(self.folders)

    def __getitem__(self, i):
        s = read_sample(self.folders[i])
        return {
            'target': to_tensor_range(s['target']),
            'before': to_tensor_range(s['before']),
            'garment': to_tensor_range(s['garment']),
            'person_pose': to_tensor_range(s['person_pose']),
            'garment_pose': to_tensor_range(s['garment_pose']),
            'category': torch.tensor(config.CATEGORY_IDS[s['meta']['category']]),
        }


def cached(split_name: str) -> list:
    root = config.CACHE / split_name
    return sorted(p for p in root.iterdir() if (p / 'meta.json').exists()) if root.exists() else []


def enable_checkpointing(net) -> None:
    """Recompute each transformer block in the backward pass instead of storing its activations."""
    blocks = list(net.double_blocks) + list(net.single_blocks) + list(getattr(net, 'x_patch_mixer', []))
    for block in blocks:
        forward = block.forward

        def wrapped(*args, _f=forward, **kwargs):
            if torch.is_grad_enabled():
                return checkpoint(_f, *args, use_reentrant=False, **kwargs)
            return _f(*args, **kwargs)
        block.forward = wrapped


def sample_times(n: int, shift: float, device) -> torch.Tensor:
    from ._vendor import time_shift
    u = torch.sigmoid(torch.randn(n, device=device))
    return time_shift(-shift, 1.0, u.clamp(1e-4, 1 - 1e-4))


def lr_at(step: int, base: float, warmup: int, total: int) -> float:
    if step < warmup:
        return base * (step + 1) / warmup
    progress = (step - warmup) / max(1, total - warmup)
    return base * (0.1 + 0.9 * 0.5 * (1 + math.cos(math.pi * min(1.0, progress))))


@torch.no_grad()
def sample_sheet(engine, folders: list, path: Path, steps: int = 20) -> None:
    """Held-out products: before | garment | ground truth | your model."""
    from .engine import Prepared
    rows = []
    for f in folders:
        s = read_sample(f)
        prep = Prepared(s['before'], s['person_pose'], s['garment'], s['garment_pose'], s['meta']['category'],
                        None, None, None)
        out = np.asarray(from_tensor_range(engine.sample(prep, steps=steps, seed=0)))
        rows.append(np.concatenate([s['before'], s['garment'], s['target'], out], axis=1))
    if rows:
        Image.fromarray(np.concatenate(rows, axis=0)).save(path, quality=90)


def train(name: str, steps: int = 3000, lr: float = 1e-4, rank: int = 32, alpha: float = 32.0, accum: int = 4,
          cond_drop: float = 0.1, shift: float = 1.5, save_every: int = 250, seed: int = 0,
          resume: bool = False, limit: int = 0) -> Path:
    from .engine import Engine

    folders = cached('train')
    if limit:
        folders = folders[:limit]
    if not folders:
        raise SystemExit('No prepared samples. Run: python -m cfvton prepare')
    held = cached('eval')[:4] or folders[:2]

    run = config.RUNS / name
    run.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(seed)
    random.seed(seed)

    engine = Engine(model='base')
    net, device, dtype = engine.net, engine.device, engine.dtype
    adapter_latest = run / 'adapter-latest.safetensors'
    start_step = 0
    if resume and adapter_latest.exists():
        meta = lora.load(net, adapter_latest)
        start_step = int(meta.get('step', 0))
    else:
        lora.inject(net, rank=rank, alpha=alpha)
    params = lora.lora_parameters(net)
    for p in params:
        p.requires_grad_(True)
    enable_checkpointing(net)
    net.train()

    opt = torch.optim.AdamW(params, lr=lr, betas=(0.9, 0.99), weight_decay=0.0)
    opt_file = run / 'optimizer.pt'
    if resume and opt_file.exists():
        opt.load_state_dict(torch.load(opt_file, map_location=device))

    loader = torch.utils.data.DataLoader(Samples(folders), batch_size=1, shuffle=True, num_workers=2,
                                         drop_last=True, persistent_workers=True)
    config_out = dict(name=name, base='fashn-vton-1.5', steps=steps, lr=lr, rank=rank, alpha=alpha, accum=accum,
                      cond_drop=cond_drop, shift=shift, samples=len(folders), seed=seed)
    (run / 'config.json').write_text(json.dumps(config_out, indent=1), encoding='utf-8')
    log = open(run / 'log.jsonl', 'a', encoding='utf-8')
    n_params = sum(p.numel() for p in params)
    print(f'Training {name}: {len(folders)} samples, {n_params / 1e6:.1f}M adapter parameters, '
          f'steps {start_step}->{steps}', flush=True)

    step, started, running = start_step, time.time(), None
    data = iter(loader)
    while step < steps:
        for g in opt.param_groups:
            g['lr'] = lr_at(step, lr, warmup=min(100, steps // 10), total=steps)
        opt.zero_grad(set_to_none=True)
        total = 0.0
        for _ in range(accum):
            try:
                b = next(data)
            except StopIteration:
                data = iter(loader)
                b = next(data)
            x1 = b['target'].to(device, dtype)
            x0 = torch.randn_like(x1)
            t = sample_times(x1.shape[0], shift, device).to(dtype)
            xt = t.view(-1, 1, 1, 1) * x1 + (1 - t.view(-1, 1, 1, 1)) * x0
            keep = torch.rand(x1.shape[0], device=device) >= cond_drop
            pred = net(xt, t, ca_images=b['before'].to(device, dtype), garment_images=b['garment'].to(device, dtype),
                       person_poses=b['person_pose'].to(device, dtype), garment_poses=b['garment_pose'].to(device, dtype),
                       mask=keep, garment_categories=b['category'].to(device))['x']
            loss = torch.nn.functional.mse_loss(pred.float(), (x1 - x0).float())
            (loss / accum).backward()
            total += loss.item() / accum
        if not math.isfinite(total):
            raise SystemExit(f'Loss became {total} at step {step}; lower --lr and resume.')
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        opt.step()
        step += 1
        running = total if running is None else 0.98 * running + 0.02 * total
        if step % 10 == 0 or step == steps:
            rec = {'step': step, 'loss': round(total, 5), 'smooth': round(running, 5), 'lr': opt.param_groups[0]['lr'],
                   'sec_per_step': round((time.time() - started) / (step - start_step), 2),
                   'gpu_gb': round(torch.cuda.max_memory_allocated() / 2**30, 2) if device.type == 'cuda' else 0}
            log.write(json.dumps(rec) + '\n')
            log.flush()
            print(rec, flush=True)
        if step % save_every == 0 or step == steps:
            meta = {'name': name, 'step': step, 'base': 'fashn-vton-1.5', 'samples': len(folders)}
            lora.save(net, run / f'adapter-{step:05d}.safetensors', meta)
            lora.save(net, adapter_latest, meta)
            torch.save(opt.state_dict(), opt_file)
            net.eval()
            sample_sheet(engine, held, run / f'samples-{step:05d}.jpg')
            net.train()
    log.close()
    return adapter_latest


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description='Train your own try-on model (LoRA on the base model).')
    ap.add_argument('--name', default='coded-fit-v1')
    ap.add_argument('--steps', type=int, default=3000)
    ap.add_argument('--lr', type=float, default=1e-4)
    ap.add_argument('--rank', type=int, default=32)
    ap.add_argument('--alpha', type=float, default=32.0)
    ap.add_argument('--accum', type=int, default=4, help='gradient accumulation (effective batch size)')
    ap.add_argument('--save-every', type=int, default=250)
    ap.add_argument('--resume', action='store_true')
    ap.add_argument('--limit', type=int, default=0, help='use only the first N samples (for quick tests)')
    args = ap.parse_args(argv)
    print('Adapter:', train(args.name, args.steps, args.lr, args.rank, args.alpha, args.accum,
                            save_every=args.save_every, resume=args.resume, limit=args.limit))
    return 0
