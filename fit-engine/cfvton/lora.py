"""
LoRA adapters: how your own model is stored.

The base model stays frozen. Training adds small low-rank matrices next to its
attention and MLP layers; only those are learned and saved. The adapter file
(a few dozen MB) *is* your model: the base weights plus your adapter.
"""
import json
import math
import re
from pathlib import Path

import torch
from safetensors.torch import load_file, save_file
from torch import nn

# Attention and MLP layers inside the transformer blocks. Modulation and the
# embedders are left alone: they carry timing/category, not appearance.
DEFAULT_TARGETS = r'(double_blocks|single_blocks|x_patch_mixer)\.\d+\.(img_attn\.qkv|img_attn\.proj|txt_attn\.qkv|txt_attn\.proj|img_mlp\.0|img_mlp\.2|txt_mlp\.0|txt_mlp\.2|linear1|linear2)$'


class LoRALinear(nn.Module):
    def __init__(self, base: nn.Linear, rank: int, alpha: float, dropout: float = 0.0):
        super().__init__()
        self.base = base
        self.rank = rank
        self.scale = alpha / rank
        self.down = nn.Parameter(torch.empty(rank, base.in_features, dtype=torch.float32))
        self.up = nn.Parameter(torch.zeros(base.out_features, rank, dtype=torch.float32))
        nn.init.kaiming_uniform_(self.down, a=math.sqrt(5))
        self.dropout = nn.Dropout(dropout) if dropout > 0 else nn.Identity()
        self.enabled = True

    def forward(self, x):
        out = self.base(x)
        if not self.enabled:
            return out
        h = self.dropout(x).to(self.down.dtype) @ self.down.t()
        return out + ((h @ self.up.t()) * self.scale).to(out.dtype)


def inject(model: nn.Module, rank: int = 32, alpha: float = 32.0, dropout: float = 0.0,
           targets: str = DEFAULT_TARGETS) -> list[str]:
    """Wraps every matching nn.Linear in a LoRALinear. Returns the wrapped module names."""
    pattern = re.compile(targets)
    names = [n for n, m in model.named_modules() if isinstance(m, nn.Linear) and pattern.search(n)]
    for name in names:
        parent_name, _, child = name.rpartition('.')
        parent = model.get_submodule(parent_name) if parent_name else model
        base = getattr(parent, child)
        lora = LoRALinear(base, rank, alpha, dropout).to(base.weight.device)
        setattr(parent, child, lora)
    if not names:
        raise ValueError('No layers matched the LoRA targets.')
    return names


def lora_parameters(model: nn.Module):
    return [p for m in model.modules() if isinstance(m, LoRALinear) for p in (m.down, m.up)]


@torch.no_grad()
def merge(model: nn.Module) -> int:
    """Folds every adapter into its base layer (W += scale * up @ down) and removes the wrapper,
    so your model runs exactly as fast as the base model. One-way: use only for serving."""
    merged = 0
    for name, m in list(model.named_modules()):
        if isinstance(m, LoRALinear):
            w = m.base.weight
            if m.enabled:
                w.copy_((w.float() + m.scale * (m.up @ m.down)).to(w.dtype))
            parent_name, _, child = name.rpartition('.')
            setattr(model.get_submodule(parent_name) if parent_name else model, child, m.base)
            merged += 1
    return merged


def set_enabled(model: nn.Module, enabled: bool) -> None:
    for m in model.modules():
        if isinstance(m, LoRALinear):
            m.enabled = enabled


def save(model: nn.Module, path: Path, meta: dict) -> None:
    tensors = {}
    for name, m in model.named_modules():
        if isinstance(m, LoRALinear):
            tensors[f'{name}.down'] = m.down.detach().float().cpu().contiguous()
            tensors[f'{name}.up'] = m.up.detach().float().cpu().contiguous()
    first = next(m for m in model.modules() if isinstance(m, LoRALinear))
    info = {'format': 'cfvton-lora-1', 'rank': first.rank, 'alpha': first.scale * first.rank, **meta}
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    save_file(tensors, str(path), metadata={k: json.dumps(v) for k, v in info.items()})


def read_meta(path: Path) -> dict:
    from safetensors import safe_open
    with safe_open(str(path), 'pt') as f:
        return {k: json.loads(v) for k, v in (f.metadata() or {}).items()}


def load(model: nn.Module, path: Path) -> dict:
    """Injects adapters matching the file and loads them. Returns the adapter's metadata."""
    meta = read_meta(path)
    if meta.get('format') != 'cfvton-lora-1':
        raise ValueError(f'{path} is not a Coded Fit adapter.')
    tensors = load_file(str(path))
    wanted = sorted({k.rsplit('.', 1)[0] for k in tensors})
    names = inject(model, rank=int(meta['rank']), alpha=float(meta['alpha']),
                   targets='^(' + '|'.join(re.escape(n) for n in wanted) + ')$')
    if sorted(names) != wanted:
        raise ValueError('The adapter does not match this base model.')
    for name in names:
        m = model.get_submodule(name)
        m.down.data.copy_(tensors[f'{name}.down'])
        m.up.data.copy_(tensors[f'{name}.up'])
    return meta
