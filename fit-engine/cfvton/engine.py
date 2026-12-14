"""
The try-on engine: person photo + garment photo -> the person wearing the garment.

Inputs are prepared the way the base model (FASHN VTON v1.5) was trained to see
them: the person photo (as it is, or with the old outfit greyed out: see parse.py) plus a drawing of their
pose, and the garment photo plus its pose (an empty pose for flat-lays).
FASHN's human parser (non-commercial weights) is never loaded. Garment photos worn by a model are
isolated from pose geometry instead (see isolate_worn_garment).
"""
import time
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import torch
from PIL import Image

from . import config, lora
from .compose import change_region, focus_box, others_mask, paste_back
from .garment import prepare as prepare_garment
from .images import Box, fit, from_tensor_range, load, shrink, to_tensor_range
from .pose import PoseDetector, found_person, is_worn
from .protect import face_mask, restore_face

GREY = 127  # what the base model was trained to read as "not garment"
MODES = ('auto', 'masked', 'maskless')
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
    cleared: Optional[np.ndarray] = None  # what was greyed out of the person photo (masked mode)
    cleared_core: Optional[np.ndarray] = None  # of that, the old garment and skin (no workspace)
    refine_limbs: bool = False  # auto mode: paint the arms (or legs) again in a second pass
    classes: Optional[np.ndarray] = None  # parsing of the person photo (see parse.py), when made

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
        self._segmenter = None
        self.load_seconds = round(time.time() - started, 1)

    # ------------------------------------------------------------------ inputs

    @property
    def segmenter(self):
        if self._segmenter is None:
            from .parse import Segmenter
            self._segmenter = Segmenter()
        return self._segmenter

    def prepare(self, person: Image.Image, garment: Image.Image, category: str = 'tops',
                garment_type: str = 'auto', mode: str = 'maskless') -> Prepared:
        """mode: "maskless" shows the model the person as photographed (sharpest prints, but an old
        long sleeve or trouser leg tends to stay); "masked" greys out the old outfit first (see
        parse.py); "auto" is maskless, plus a second pass that paints the arms (or legs) again when
        the old outfit covered them (see refine_limbs)."""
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

        cleared = core = None
        refine = False
        cls = None
        if mode not in MODES:
            raise ValueError(f'mode must be one of {MODES}')
        if mode != 'maskless' and found_person(p_pose):
            from .parse import clear_mask, needs_clearing
            cls = self.segmenter(p_np)
            if mode == 'masked':
                masks = clear_mask(p_np, cls, p_pose, category)
                if masks is not None:
                    cleared, core = masks
            else:
                refine = needs_clearing(cls, p_pose, category)
        p_in = p_np
        if cleared is not None:
            p_in = p_np.copy()
            p_in[cleared] = GREY
            notes.append('Cleared the old outfit first (masked mode).')
        person_canvas, box = fit(p_in, W, H)
        person_pose, _ = fit(PoseDetector.draw(p_pose, *p_np.shape[:2]), W, H, nearest=True)
        garment_canvas, _ = fit(g_np, W, H)
        garment_pose, _ = fit(PoseDetector.draw(g_pose, *g_np.shape[:2]), W, H, nearest=True)
        return Prepared(person_canvas, person_pose, garment_canvas, garment_pose, category, box,
                        p_np, face_mask(p_pose, *p_np.shape[:2]), notes, p_pose, cleared, core, refine, cls)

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
              focus: bool = True, mode: str = 'auto') -> Result:
        """focus=True: work on a crop around the main person and change only the garment area of the
        original photo, at its own resolution (see compose.py). focus=False: the whole photo goes
        through the model and comes back at the model's size (what training data prep expects)."""
        if not focus:
            return self._tryon_frame(person, garment, category, garment_type, steps, guidance, seed,
                                     protect_face, cfg_until, mode=mode)
        t0 = time.time()
        full = shrink(load(person), OUTPUT_MAX_SIDE)
        full_np = np.asarray(full)
        small = np.asarray(shrink(full, max(config.INPUT_H, config.INPUT_W)))
        box = focus_box(self.pose(small), full.width, full.height)
        crop = full.crop(box) if box else full
        r = self._tryon_frame(crop, garment, category, garment_type, steps, guidance, seed, protect_face,
                              cfg_until, keep_prep=True, mode=mode)
        t1 = time.time()
        prep = r.prep
        region = change_region(prep.pose, *prep.person_full.shape[:2], category)
        if prep.cleared is not None:
            # Everything greyed out was painted fresh: all of it must come back, with a soft edge.
            k = max(3, int(0.02 * prep.cleared.shape[0])) | 1
            grown = cv2.dilate(prep.cleared.astype(np.uint8), np.ones((k, k), np.uint8)).astype(np.float32)
            region = np.maximum(region, cv2.GaussianBlur(grown, (2 * k + 1, 2 * k + 1), 0))
        # Background and other people: where the model only redrew them, the original pixels return.
        from .parse import unchanged_weight
        classes = prep.classes if prep.classes is not None else self.segmenter(prep.person_full)
        region = region * unchanged_weight(np.asarray(r.image), prep.person_full, classes, prep.pose)
        others = others_mask(prep.pose, *prep.person_full.shape[:2])
        if others.any():
            # Other people in the photo keep their own pixels (a soft edge, inside their side).
            k = max(3, int(0.01 * others.shape[0])) | 1
            keep = cv2.erode(others.astype(np.uint8), np.ones((k, k), np.uint8)).astype(np.float32)
            region = region * (1 - cv2.GaussianBlur(keep, (2 * k + 1, 2 * k + 1), 0))
        out = paste_back(full_np, np.asarray(r.image), region, box or (0, 0, full.width, full.height))
        r.timings['finish'] = round(r.timings['finish'] + time.time() - t1, 2)
        if box:
            r.notes.append(f'Focused on the main person ({box[2] - box[0]}x{box[3] - box[1]} px of the photo).')
        return Result(Image.fromarray(out), round(time.time() - t0, 2), r.timings, r.notes, self.model_name)

    def refine_limbs(self, prep: Prepared, img: Image.Image, steps: int = 20, guidance: float = 1.5,
                     seed: int = 42, cfg_until: float = 0.5) -> Image.Image:
        """Second pass of auto mode. The first (maskless) pass dresses the person in the new garment
        but tends to keep an old long sleeve. Here its result, which already wears the new garment,
        has only the arms (or legs) greyed out, and the model paints them again: bare arms under a
        short sleeve, the right sleeve under a long one. Prints on the body stay from the first pass.
        prep.cleared becomes that area, so paste-back takes it from this pass."""
        from .parse import CLOTHES, limb_mask, repair
        first = np.asarray(img)
        original_cls = prep.classes if prep.classes is not None else self.segmenter(prep.person_full)
        m = limb_mask(first, self.segmenter(first), prep.pose, prep.category, prep.person_full, original_cls)
        if m is None:
            return img
        grey = first.copy()
        grey[m] = GREY
        canvas, _ = fit(grey, config.INPUT_W, config.INPUT_H)
        out = from_tensor_range(self.sample(replace(prep, person=canvas), steps=steps, guidance=guidance,
                                            seed=seed + 1, cfg_until=cfg_until))
        b = prep.box
        h, w = first.shape[:2]
        out = np.asarray(out.crop((b.left, b.top, b.left + b.width, b.top + b.height)).resize((w, h), Image.LANCZOS))
        # Grey the model left where the old garment was (a cuff by the hand) is filled in from around
        # it; elsewhere the first pass's pixels come back.
        out, _ = repair(out, first, self.segmenter(out), m, m & (original_cls == CLOTHES))
        k = max(3, int(0.006 * h)) | 1
        soft = cv2.GaussianBlur(m.astype(np.float32), (2 * k + 1, 2 * k + 1), 0)[..., None]
        merged = (out.astype(np.float32) * soft + first.astype(np.float32) * (1 - soft)).round().astype(np.uint8)
        prep.cleared = m if prep.cleared is None else (prep.cleared | m)
        prep.notes.append('Painted the arms or legs again: the old outfit covered them (auto mode).')
        return Image.fromarray(merged)

    def _tryon_frame(self, person, garment, category, garment_type, steps, guidance, seed, protect_face,
                     cfg_until, keep_prep: bool = False, mode: str = 'maskless') -> Result:
        timings = {}
        t0 = time.time()
        prep = self.prepare(person, garment, category, garment_type, mode)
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
        if prep.cleared is not None:
            from .parse import repair
            fixed, n = repair(np.asarray(img), prep.person_full, self.segmenter(np.asarray(img)),
                              prep.cleared, prep.cleared_core)
            if n:
                img = Image.fromarray(fixed)
                prep.notes.append(f'Repaired {n} px the model left grey.')
        if prep.refine_limbs:
            t3 = time.time()
            img = self.refine_limbs(prep, img, steps=steps, guidance=guidance, seed=seed, cfg_until=cfg_until)
            timings['refine'] = round(time.time() - t3, 2)
            t2 += timings['refine']   # 'finish' counts only the finishing work
        if protect_face:
            img = Image.fromarray(restore_face(prep.person_full, np.asarray(img), prep.face))
        timings['finish'] = round(time.time() - t2, 2)
        return Result(img, round(time.time() - t0, 2), timings, prep.notes, self.model_name,
                      prep if keep_prep else None)
