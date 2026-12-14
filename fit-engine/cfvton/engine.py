"""
The try-on engine: person photo + garment photo -> the person wearing the garment.

Inputs are prepared the way the base model (FASHN VTON v1.5) was trained to see
them, in its maskless mode: the person photo as it is plus a drawing of their
pose, and the garment photo plus its pose (an empty pose for flat-lays).
FASHN's human parser is never loaded. Garment photos worn by a model are
isolated from pose geometry instead (see isolate_worn_garment).
"""
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import torch
from PIL import Image

from . import config, lora
from .compose import change_region, focus_box, paste_back
from .garment import prepare as prepare_garment
from .images import Box, fit, from_tensor_range, load, shrink, to_tensor_range
from .pose import PoseDetector, found_person, is_worn
from .protect import face_mask, restore_face

GREY = 127  # what the base model was trained to read as "not garment"
OUTPUT_MAX_SIDE = 2048  # focused try-ons come back at the photo's size, up to this


@dataclass
class Prepared:
    """Model inputs for one person + garment, all in the model frame (H x W)."""
    person: np.ndarray          # H x W x 3 uint8, maskless: the person as photographed
    person_pose: np.ndarray     # H x W uint8 pose drawing
    garment: np.ndarray         # H x W x 3 uint8
    garment_pose: np.ndarray    # H x W uint8
    category: str
    box: Box                    # where the person photo sits inside the frame
    person_full: np.ndarray     # the person photo at working size (for the face)
    face: np.ndarray            # soft face mask at working size
    notes: list = field(default_factory=list)
    pose: Optional[dict] = None  # the person's pose at working size

    def tensors(self, device, dtype):
        def t(a):
            return to_tensor_range(a)[None].to(device=device, dtype=dtype)
        return dict(ca_images=t(self.person), person_poses=t(self.person_pose),
                    garment_images=t(self.garment), garment_poses=t(self.garment_pose),
                    garment_categories=torch.tensor([config.CATEGORY_IDS[self.category]], device=device))


@dataclass
class Result:
    image: Image.Image
    seconds: float
    timings: dict
    notes: list
    model: str
    prep: Optional[Prepared] = None


def isolate_worn_garment(rgb: np.ndarray, pose: dict, category: str) -> np.ndarray:
    """Greys out what is not the garment in a photo of someone wearing it, using pose geometry.

    Rough by design: it removes the face and the body areas the garment cannot
    cover, which is what keeps the model from copying the other person.
    """
    h, w = rgb.shape[:2]
    out = rgb.copy()
    body = np.asarray(pose['bodies']['candidate'], np.float32).reshape(-1, 2)
    subset = np.asarray(pose['bodies']['subset']).reshape(-1)

    def pt(i):
        if i < len(subset) and subset[i] >= 0:
            x, y = body[int(subset[i])]
            if x >= 0 and y >= 0:
                return np.array([x * w, y * h])
        return None

    neck, l_sh, r_sh, l_hip, r_hip = pt(1), pt(5), pt(2), pt(11), pt(8)
    shoulders = [p for p in (l_sh, r_sh) if p is not None]
    hips = [p for p in (l_hip, r_hip) if p is not None]

    face = face_mask(pose, h, w)
    out[face > 0.05] = GREY
    if category == 'tops' and shoulders:
        top = min(p[1] for p in shoulders)
        neck_y = neck[1] if neck is not None else top
        cut_top = int(max(0, neck_y - (top - neck_y) * 0.2 - 0.02 * h))
        out[:max(0, cut_top - int(0.06 * h))] = GREY
        if hips:
            hip_y = max(p[1] for p in hips)
            torso = hip_y - top
            out[int(min(h, hip_y + 0.35 * torso)):] = GREY
            # Between the hips and that line the hem meets the trousers: keep only garment-coloured pixels.
            xs = [p[0] for p in shoulders + hips]
            x0, x1 = int(max(0, min(xs))), int(min(w, max(xs)))
            y0, y1 = int(top + 0.25 * torso), int(top + 0.75 * torso)
            band0, band1 = int(max(0, hip_y - 0.05 * torso)), int(min(h, hip_y + 0.35 * torso))
            if x1 - x0 > 8 and y1 - y0 > 8 and band1 > band0:
                lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
                ref = np.median(lab[y0:y1, x0:x1].reshape(-1, 3), axis=0)
                dist = np.linalg.norm(lab[band0:band1] - ref, axis=2)
                spread = np.percentile(np.linalg.norm(lab[y0:y1, x0:x1] - ref, axis=2), 90)
                far = dist > max(25.0, 1.5 * spread)
                far = cv2.morphologyEx(far.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
                out[band0:band1][far] = GREY
    elif category == 'bottoms' and hips:
        waist = min(p[1] for p in hips) - 0.12 * h
        out[:max(0, int(waist))] = GREY
    return out


class Engine:
    def __init__(self, model: str = config.MODEL, device: Optional[str] = None, base_weights: Path = config.BASE_WEIGHTS,
                 merge: bool = True):
        """model: "base" or a path to your adapter. merge=True folds the adapter into the weights (fastest);
        merge=False keeps it switchable with lora.set_enabled (for scoring base vs your model)."""
        from ._vendor import TryOnModel, load_checkpoint

        self.device = torch.device(device or ('cuda' if torch.cuda.is_available() else 'cpu'))
        self.dtype = torch.bfloat16 if self.device.type == 'cuda' and torch.cuda.is_bf16_supported() else torch.float32
        if not Path(base_weights).exists():
            raise FileNotFoundError(f'Base weights not found at {base_weights}. Run fit-engine/setup.ps1.')

        started = time.time()
        # Build the model without allocating it, then take the weights straight from the file
        # onto the GPU: no full-precision copy in RAM (that needs ~6 GB and fails on a busy 16 GB PC).
        with torch.device('meta'):
            net = TryOnModel()
        state = load_checkpoint(str(base_weights), device=str(self.device))
        missing, unexpected = net.load_state_dict(state, strict=True, assign=True)
        del state
        net.requires_grad_(False)
        self.net = net.to(self.device, dtype=self.dtype).eval()
        self.model_name = 'base:fashn-vton-1.5'
        self.adapter_meta = None
        if model and model != 'base':
            self.adapter_meta = lora.load(self.net, Path(model))
            self.model_name = f"own:{self.adapter_meta.get('name', Path(model).stem)}"
            if merge:
                lora.merge(self.net)
        self.pose = PoseDetector(device=self.device.type)
        self.load_seconds = round(time.time() - started, 1)

    # ------------------------------------------------------------------ inputs

    def prepare(self, person: Image.Image, garment: Image.Image, category: str = 'tops',
                garment_type: str = 'auto') -> Prepared:
        if category not in config.CATEGORIES:
            raise ValueError(f'category must be one of {config.CATEGORIES}')
        H, W = config.INPUT_H, config.INPUT_W
        notes = []

        person = shrink(load(person), max(H, W))
        p_np = np.asarray(person)
        p_pose = self.pose(p_np)
        if not found_person(p_pose):
            notes.append('No clear person found in the photo: use a well-lit, front-facing photo from the knees up.')

        garment = load(garment)
        g_pose = None
        if garment_type == 'auto':
            g_np0 = np.asarray(shrink(garment, max(H, W)))
            g_pose = self.pose(g_np0)
            garment_type = 'model' if is_worn(g_pose) else 'flat-lay'
        if garment_type == 'flat-lay':
            garment, report = prepare_garment(garment)
            notes += report.notes
            g_np = np.asarray(shrink(garment, max(H, W)))
            g_pose = PoseDetector.flat_lay()
        else:
            g_np = np.asarray(shrink(garment, max(H, W)))
            g_pose = g_pose if g_pose is not None else self.pose(g_np)
            g_np = isolate_worn_garment(g_np, g_pose, category)
            notes.append('Garment photo is worn by a model; a flat-lay product photo gives sharper results.')

        person_canvas, box = fit(p_np, W, H)
        person_pose, _ = fit(PoseDetector.draw(p_pose, *p_np.shape[:2]), W, H, nearest=True)
        garment_canvas, _ = fit(g_np, W, H)
        garment_pose, _ = fit(PoseDetector.draw(g_pose, *g_np.shape[:2]), W, H, nearest=True)
        return Prepared(person_canvas, person_pose, garment_canvas, garment_pose, category, box,
                        p_np, face_mask(p_pose, *p_np.shape[:2]), notes, p_pose)

    # ---------------------------------------------------------------- sampling

    @torch.inference_mode()
    def sample(self, prep: Prepared, steps: int = 20, guidance: float = 1.5, seed: int = 42,
               shift: float = 1.5, skip_cfg_last: int = 1, cfg_until: float = 0.5) -> torch.Tensor:
        """Rectified-flow Euler sampling with classifier-free guidance, as the base model was trained.

        cfg_until: share of the steps that use guidance. Guidance doubles the cost of a step and
        matters most early (layout, colour); late steps only refine detail.
        """
        from ._vendor import get_rf_schedule

        cond = prep.tensors(self.device, self.dtype)
        gen = torch.Generator(device=self.device).manual_seed(seed)
        x = torch.randn((1, 3, config.INPUT_H, config.INPUT_W), generator=gen, device=self.device, dtype=self.dtype)
        ts = get_rf_schedule(num_steps=steps, mu=shift)
        for i, (t0, t1) in enumerate(zip(ts[:-1], ts[1:])):
            t = torch.full((1,), t0, device=self.device, dtype=self.dtype)
            if guidance == 1.0 or i >= steps - skip_cfg_last or i >= round(steps * cfg_until):
                v = self.net(x, t, **cond)['x']
            else:
                out = self.net.forward_for_cfg(x, t, **cond)
                v = out['v_u'] + guidance * (out['v_c'] - out['v_u'])
            x = x + (t1 - t0) * v
        return x[0].float().clamp(-1, 1)

    def tryon(self, person, garment, category: str = 'tops', garment_type: str = 'auto', steps: int = 20,
              guidance: float = 1.5, seed: int = 42, protect_face: bool = True, cfg_until: float = 0.5,
              focus: bool = True) -> Result:
        """focus=True: work on a crop around the main person and change only the garment area of the
        original photo, at its own resolution (see compose.py). focus=False: the whole photo goes
        through the model and comes back at the model's size (what training data prep expects)."""
        if not focus:
            return self._tryon_frame(person, garment, category, garment_type, steps, guidance, seed,
                                     protect_face, cfg_until)
        t0 = time.time()
        full = shrink(load(person), OUTPUT_MAX_SIDE)
        full_np = np.asarray(full)
        small = np.asarray(shrink(full, max(config.INPUT_H, config.INPUT_W)))
        box = focus_box(self.pose(small), full.width, full.height)
        crop = full.crop(box) if box else full
        r = self._tryon_frame(crop, garment, category, garment_type, steps, guidance, seed, protect_face,
                              cfg_until, keep_prep=True)
        t1 = time.time()
        prep = r.prep
        region = change_region(prep.pose, *prep.person_full.shape[:2], category)
        out = paste_back(full_np, np.asarray(r.image), region, box or (0, 0, full.width, full.height))
        r.timings['finish'] = round(r.timings['finish'] + time.time() - t1, 2)
        if box:
            r.notes.append(f'Focused on the main person ({box[2] - box[0]}x{box[3] - box[1]} px of the photo).')
        return Result(Image.fromarray(out), round(time.time() - t0, 2), r.timings, r.notes, self.model_name)

    def _tryon_frame(self, person, garment, category, garment_type, steps, guidance, seed, protect_face,
                     cfg_until, keep_prep: bool = False) -> Result:
        timings = {}
        t0 = time.time()
        prep = self.prepare(person, garment, category, garment_type)
        timings['prepare'] = round(time.time() - t0, 2)

        t1 = time.time()
        out = self.sample(prep, steps=steps, guidance=guidance, seed=seed, cfg_until=cfg_until)
        if self.device.type == 'cuda':
            torch.cuda.synchronize()
        timings['generate'] = round(time.time() - t1, 2)

        t2 = time.time()
        img = from_tensor_range(out)
        b = prep.box
        img = img.crop((b.left, b.top, b.left + b.width, b.top + b.height))
        h, w = prep.person_full.shape[:2]
        img = img.resize((w, h), Image.LANCZOS)
        if protect_face:
            img = Image.fromarray(restore_face(prep.person_full, np.asarray(img), prep.face))
        timings['finish'] = round(time.time() - t2, 2)
        return Result(img, round(time.time() - t0, 2), timings, prep.notes, self.model_name,
                      prep if keep_prep else None)
