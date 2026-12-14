"""
Clearing the old outfit before a try-on (the base model's "masked" input).

In maskless mode the model sees the person as photographed and has to guess what
is under the old garment. Going from long sleeves to short ones it keeps a dark
sleeve and the old cuff; over a layered outfit it keeps the layer underneath.
In masked mode the old garment, and the skin the new one may or may not cover
(arms, torso), are greyed out and the model paints that area fresh. FASHN VTON
v1.5 was trained on both kinds of input.

Parsing uses MediaPipe's multiclass selfie segmenter (Apache-2.0, 16 MB), not
FASHN's human parser, whose weights are non-commercial. It tells hair, face
skin, body skin, clothes and accessories apart but puts every garment in one
"clothes" class, so the pose (where each garment can be) and colour (top vs
trousers) split them.
"""
import atexit
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

from . import config
from .compose import (L_ANK, L_ELB, L_HIP, L_KNEE, L_SH, L_WRI, R_ANK, R_ELB, R_HIP, R_KNEE, R_SH, R_WRI,
                      body_points, garment_area, others_mask)

BACKGROUND, HAIR, BODY_SKIN, FACE_SKIN, CLOTHES, OTHERS = range(6)
SEGMENTER = config.WEIGHTS / 'segmenter' / 'selfie_multiclass_256x256.tflite'

COVERED = 0.5        # share of the forearm (or shin) under clothes that counts as "covered"


class Segmenter:
    """Per-pixel classes (BACKGROUND .. OTHERS) of an RGB uint8 image, at the image's size."""

    def __init__(self, path: Path = SEGMENTER):
        if not Path(path).exists():
            raise FileNotFoundError(f'Segmenter not found at {path}. Run fit-engine/setup.ps1.')
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
        self._mp = mp
        self._seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=BaseOptions(model_asset_path=str(path)), output_category_mask=True,
            output_confidence_masks=False))
        # Close it before interpreter shutdown: closing during it raises a harmless but noisy error.
        atexit.register(self._seg.close)

    def __call__(self, rgb: np.ndarray) -> np.ndarray:
        image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        return self._seg.segment(image).category_mask.numpy_view().reshape(rgb.shape[:2]).copy()


# ------------------------------------------------------------------ geometry

def _points(pose: dict, h: int, w: int) -> dict:
    return {i: np.array([x * w, y * h]) for i, (x, y) in body_points(pose).items()}


def _line(mask: np.ndarray, a, b, thick: float) -> None:
    cv2.line(mask, tuple(int(v) for v in a), tuple(int(v) for v in b), 1, max(2, int(thick)))


def _segment_samples(cls: np.ndarray, a, b, start: float, end: float, n: int = 40) -> np.ndarray:
    """Classes along the segment a -> b, from share `start` to `end` of the way."""
    h, w = cls.shape
    ts = np.linspace(start, end, n)
    xy = np.array(a)[None] + ts[:, None] * (np.array(b) - np.array(a))[None]
    xs = np.clip(xy[:, 0].round().astype(int), 0, w - 1)
    ys = np.clip(xy[:, 1].round().astype(int), 0, h - 1)
    return cls[ys, xs]


def hand_mask(pose: dict, h: int, w: int, sw: float) -> np.ndarray:
    """Both hands (from the 21 hand points each, or a disc past the wrist when they are not found)."""
    mask = np.zeros((h, w), np.uint8)
    hands = pose.get('hands')
    found = [False, False]
    if hands is not None:
        for k, hand in enumerate(np.asarray(hands, np.float32).reshape(-1, 21, 2)[:2]):
            ok = (hand[:, 0] >= 0) & (hand[:, 1] >= 0) & (hand[:, 0] <= 1) & (hand[:, 1] <= 1)
            if ok.sum() >= 6:
                pts = (hand[ok] * np.array([w, h])).astype(np.int32)
                cv2.fillConvexPoly(mask, cv2.convexHull(pts), 1)
                found[k] = True
    p = _points(pose, h, w)
    for k, (elb, wri) in enumerate(((R_ELB, R_WRI), (L_ELB, L_WRI))):
        if wri in p and not found[k] and elb in p:
            centre = p[wri] + 0.35 * (p[wri] - p[elb])
            cv2.circle(mask, tuple(int(v) for v in centre), int(0.28 * sw), 1, -1)
    grow = int(0.1 * sw) | 1
    return cv2.dilate(mask, np.ones((grow, grow), np.uint8)) > 0


def _limbs(pose: dict, h: int, w: int, sw: float, arms: bool, legs: bool) -> np.ndarray:
    p = _points(pose, h, w)
    mask = np.zeros((h, w), np.uint8)
    if arms:
        for a, b in ((R_SH, R_ELB), (R_ELB, R_WRI), (L_SH, L_ELB), (L_ELB, L_WRI)):
            if a in p and b in p:
                _line(mask, p[a], p[b], 0.7 * sw)
    if legs:
        for a, b in ((R_HIP, R_KNEE), (R_KNEE, R_ANK), (L_HIP, L_KNEE), (L_KNEE, L_ANK)):
            if a in p and b in p:
                _line(mask, p[a], p[b], 0.8 * sw)
    return mask > 0


# ------------------------------------------------------------------ top vs trousers

def lower_garment(rgb: np.ndarray, cls: np.ndarray, pose: dict) -> np.ndarray:
    """Clothes pixels that belong to the trousers/skirt rather than the top.

    GrabCut over the clothes pixels: sure trousers along the thighs and far below the hips, sure top
    across the chest, and a colour model of each plus smooth boundaries decide the rest. Colour
    alone fails on real photos: a white tee in shade and faded denim are both pale blue."""
    h, w = cls.shape
    p = _points(pose, h, w)
    clothes = cls == CLOTHES
    out = np.zeros((h, w), bool)
    if not all(i in p for i in (R_SH, L_SH, R_HIP, L_HIP)) or not clothes.any():
        return out
    sh_y = (p[R_SH][1] + p[L_SH][1]) / 2
    hip_y = (p[R_HIP][1] + p[L_HIP][1]) / 2
    torso = max(hip_y - sh_y, 1.0)
    hw = max(np.linalg.norm(p[R_HIP] - p[L_HIP]), 1.0)
    rows = np.arange(h)[:, None]

    top = np.zeros((h, w), np.uint8)           # sure top: the chest, and the upper arms
    xs = sorted(p[i][0] for i in (R_SH, L_SH, R_HIP, L_HIP))
    cv2.rectangle(top, (int(xs[0]), int(sh_y + 0.05 * torso)), (int(xs[-1]), int(hip_y - 0.3 * torso)), 1, -1)
    for a, b in ((R_SH, R_ELB), (L_SH, L_ELB)):
        if a in p and b in p:
            _line(top, p[a], p[a] + 0.6 * (p[b] - p[a]), 0.3 * hw)
    thigh = np.zeros((h, w), np.uint8)         # sure trousers: the lower thighs
    for hip, knee in ((R_HIP, R_KNEE), (L_HIP, L_KNEE)):
        if knee in p:
            _line(thigh, p[hip] + 0.5 * (p[knee] - p[hip]), p[knee], 0.35 * hw)
    if not thigh.any():
        cv2.rectangle(thigh, (int(xs[1]), int(hip_y + 0.7 * hw)), (int(xs[2]), int(hip_y + 1.2 * hw)), 1, -1)
    below = rows > hip_y + 0.45 * torso       # past where any top reaches
    sure_lo = clothes & ((thigh > 0) | below)
    sure_up = clothes & (top > 0) & ~sure_lo
    if sure_lo.sum() < 50:
        return out
    if sure_up.sum() < 50:
        return clothes & (rows > hip_y)

    # Work at half size (enough for a mask, 4x faster). Non-clothes pixels are painted the top's
    # colour and fixed as "not trousers", so the background never enters either colour model.
    sc = 0.5
    small = lambda a: cv2.resize(a.astype(np.uint8), None, fx=sc, fy=sc, interpolation=cv2.INTER_NEAREST) > 0  # noqa: E731
    img = rgb.copy()
    img[~clothes] = np.median(rgb[sure_up], axis=0).astype(np.uint8)
    img = cv2.resize(img, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
    c, lo, up = small(clothes), small(sure_lo), small(sure_up)
    gc = np.full(c.shape, cv2.GC_BGD, np.uint8)
    waist = (np.arange(c.shape[0])[:, None] >= sc * hip_y)
    gc[c] = cv2.GC_PR_BGD
    gc[c & waist] = cv2.GC_PR_FGD
    gc[up] = cv2.GC_BGD
    gc[lo] = cv2.GC_FGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(img, gc, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        return clothes & (rows > hip_y)
    lower = ((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)).astype(np.uint8)
    lower = cv2.resize(lower, (w, h), interpolation=cv2.INTER_NEAREST)
    lower = cv2.morphologyEx(lower, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    # Keep only trousers connected to the sure part (drops stray patches on the top).
    n, labels = cv2.connectedComponents((lower & clothes).astype(np.uint8))
    hit = np.unique(labels[sure_lo & (labels > 0)])
    return np.isin(labels, hit[hit > 0]) | sure_lo


# ------------------------------------------------------------------ the mask

def needs_clearing(cls: np.ndarray, pose: dict, category: str) -> bool:
    """True when the old outfit covers skin the new garment may show: forearms for a top, shins
    for trousers. Then the maskless model would keep the old sleeve or leg (auto mode)."""
    h, w = cls.shape
    p = _points(pose, h, w)
    pairs = []
    if category in ('tops', 'one-pieces'):
        pairs += [(R_ELB, R_WRI), (L_ELB, L_WRI)]
    if category in ('bottoms', 'one-pieces'):
        pairs += [(R_KNEE, R_ANK), (L_KNEE, L_ANK)]
    for a, b in pairs:
        if a in p and b in p and np.mean(_segment_samples(cls, p[a], p[b], 0.3, 0.9) == CLOTHES) > COVERED:
            return True
    return False


def clear_mask(rgb: np.ndarray, cls: np.ndarray, pose: dict, category: str):
    """What to grey out before a masked try-on, following the base model's training recipe: the
    old garment, plus the skin of the limbs the new one may cover, grown into a workspace for loose
    fits. Never the face, hair, hands, accessories, the garment the customer keeps (trousers for a
    top, the top for trousers), or anyone else in the photo.

    Returns (cleared, core): both boolean masks; core is the old garment and skin alone (without
    the workspace). None if the body is unclear. (Greying out only the sleeves was tried: the model
    then keeps the old garment's body and draws a vest-like hybrid.)"""
    h, w = cls.shape
    area, sw = garment_area(pose, h, w, category)
    if area is None:
        return None
    s = h / config.INPUT_H
    p = _points(pose, h, w)
    upper = category in ('tops', 'one-pieces')
    legs = category in ('bottoms', 'one-pieces')
    near = cv2.dilate(area, np.ones((int(0.3 * sw) | 1,) * 2, np.uint8)) > 0
    clothes = cls == CLOTHES
    hands = hand_mask(pose, h, w, sw) & ~clothes          # a cuff over the wrist is garment, not hand
    others = others_mask(pose, h, w)                     # clearly someone else
    closer_to_others = others_mask(pose, h, w, margin=0.0)

    if category == 'one-pieces':
        old, keep = clothes & near, np.zeros((h, w), bool)
    else:
        lower = lower_garment(rgb, cls, pose)
        old = clothes & near & (~lower if category == 'tops' else lower)
        keep = clothes & ~old   # the other garment
    skin = (cls == BODY_SKIN) & _limbs(pose, h, w, sw, arms=upper, legs=legs) & ~hands
    if upper:
        neck_y = min(p[i][1] for i in (R_SH, L_SH) if i in p) - 0.2 * sw
        torso_skin = (cls == BODY_SKIN) & (area > 0)
        torso_skin[:max(0, int(neck_y))] = False
        skin |= torso_skin
    base = ((old | skin) & ~others).astype(np.uint8)
    if not base.any():
        return None
    base = cv2.morphologyEx(base, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(15 * s) | 1,) * 2))

    # Workspace for a garment bigger than the old one (the base model's own dilation: 33 px
    # sideways, 16 up and down at 864 px tall), kept near this person.
    work = cv2.dilate(base, np.ones((int(32 * s) | 1, int(66 * s) | 1), np.uint8)) > 0
    work &= cv2.dilate(area, np.ones((int(0.45 * sw) | 1,) * 2, np.uint8)) > 0
    work &= ~closer_to_others
    feet = np.zeros((h, w), bool)
    if legs:
        ankles = [p[i][1] for i in (R_ANK, L_ANK) if i in p]
        if ankles:
            feet[int(max(ankles) + 0.15 * sw):] = True
    keep_out = np.isin(cls, (HAIR, FACE_SKIN, OTHERS)) | hands | keep | feet
    if not upper:
        keep_out |= (cls == BODY_SKIN) & _limbs(pose, h, w, sw, arms=True, legs=False)
    buffer = cv2.dilate(base, np.ones((int(4 * s) | 1,) * 2, np.uint8)) > 0
    cleared = (buffer & ~(hands | np.isin(cls, (HAIR, FACE_SKIN))) | (work & ~keep_out)) & ~others
    return cleared, base.astype(bool) & cleared


def is_leftover_grey(out: np.ndarray, out_cls: np.ndarray, cleared: np.ndarray) -> np.ndarray:
    """Greyed-out pixels the model left grey. In masked mode it repaints body and garment, but not
    background it never had to paint in training (where a loose old garment was, or thin slivers
    of grey next to kept pixels), and leaves a flat grey "ghost" there. A new garment that is grey
    itself is clothes in the output's own parsing, so it is never taken for leftover."""
    o = out.astype(np.int16)
    flat = (np.abs(o - 127) < 30).all(axis=2) & ((o.max(axis=2) - o.min(axis=2)) < 16)
    left = cleared & flat & (out_cls != CLOTHES) & (out_cls != BODY_SKIN)
    left = cv2.morphologyEx(left.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.dilate(left, np.ones((5, 5), np.uint8)).astype(bool) & cleared


def repair(out: np.ndarray, original: np.ndarray, out_cls: np.ndarray, cleared: np.ndarray,
           core: np.ndarray) -> tuple:
    """Fixes leftover grey: where only the workspace was greyed (background, trousers, a hand's
    edge), the original pixels come back; where the old garment was, the hole is filled from the
    surrounding pixels. Returns (repaired image, number of pixels fixed)."""
    left = is_leftover_grey(out, out_cls, cleared)
    if not left.any():
        return out, 0
    fixed = out.copy()
    restore = left & ~core
    fixed[restore] = original[restore]
    fill = left & core
    if fill.any():
        fixed = cv2.inpaint(fixed, fill.astype(np.uint8), 7, cv2.INPAINT_TELEA)
    return fixed, int(left.sum())


def limb_mask(rgb: np.ndarray, cls: np.ndarray, pose: dict, category: str, original: np.ndarray,
              original_cls: np.ndarray) -> Optional[np.ndarray]:
    """The arms below the sleeve's usual end (for a top) or the legs below mid-thigh (for bottoms),
    for the second pass of auto mode: on a photo that already wears the new garment (rgb, cls),
    these are painted again, so an old long sleeve or trouser leg the first pass kept turns into
    what the new garment really shows. Wherever the original photo had the old garment it is
    included, whatever the first pass made of it (a kept cuff can look like a bracelet); the
    garment the customer keeps, hands, face, hair and anyone else never are."""
    h, w = cls.shape
    area, sw = garment_area(pose, h, w, category)
    if area is None:
        return None
    s = h / config.INPUT_H
    p = _points(pose, h, w)
    upper = category in ('tops', 'one-pieces')
    band = np.zeros((h, w), np.uint8)
    if upper:
        for sh, elb, wri in ((R_SH, R_ELB, R_WRI), (L_SH, L_ELB, L_WRI)):
            if sh in p and elb in p:
                _line(band, p[sh] + 0.35 * (p[elb] - p[sh]), p[elb], 0.75 * sw)
                if wri in p:
                    _line(band, p[elb], p[wri], 0.75 * sw)
                    _line(band, p[wri], p[wri] + 0.3 * (p[wri] - p[elb]), 0.6 * sw)
    if category in ('bottoms', 'one-pieces'):
        for hip, knee, ank in ((R_HIP, R_KNEE, R_ANK), (L_HIP, L_KNEE, L_ANK)):
            if hip in p and knee in p:
                _line(band, p[hip] + 0.5 * (p[knee] - p[hip]), p[knee], 0.9 * sw)
                if ank in p:
                    _line(band, p[knee], p[ank], 0.9 * sw)
    old_clothes = original_cls == CLOTHES
    if category == 'one-pieces':
        kept = np.zeros((h, w), bool)
    else:
        lower = lower_garment(original, original_cls, pose)
        kept = lower if category == 'tops' else (old_clothes & ~lower)
        old_clothes &= ~kept
    hands = hand_mask(pose, h, w, sw) & ~(cls == CLOTHES) & ~old_clothes
    m = (band > 0) & (np.isin(cls, (CLOTHES, BODY_SKIN)) | old_clothes) & ~hands & ~kept
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((int(9 * s) | 1,) * 2, np.uint8))
    m = cv2.dilate(m, np.ones((int(5 * s) | 1,) * 2, np.uint8)) > 0
    accessory = (cls == OTHERS) & ~old_clothes
    m &= ~(hands | kept | accessory | np.isin(cls, (HAIR, FACE_SKIN)) | others_mask(pose, h, w))
    return m if m.any() else None


def unchanged_weight(out: np.ndarray, original: np.ndarray, original_cls: np.ndarray, pose: dict) -> np.ndarray:
    """0..1 per pixel: how much of the model's output to keep outside the main person's own old
    outfit and skin (background, other people). Where the model only redrew what was there (small
    colour difference), the original pixel is sharper and exact, so the weight goes to 0; where it
    drew something new (the new garment reaching over the background) it stays 1. Inside the main
    person's outfit and skin it is always 1: a new garment may share the old one's colour."""
    h, w = original_cls.shape
    own = np.isin(original_cls, (CLOTHES, BODY_SKIN)) & ~others_mask(pose, h, w, margin=0.0)
    lab_o = cv2.cvtColor(out, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab_i = cv2.cvtColor(original, cv2.COLOR_RGB2LAB).astype(np.float32)
    k = max(9, int(0.025 * h)) | 1   # smooth, so no patchwork of original and redrawn pixels
    diff = cv2.GaussianBlur(np.linalg.norm(lab_o - lab_i, axis=2), (k, k), 0)
    keep_out = np.clip((diff - 14.0) / 16.0, 0, 1)
    keep_out = cv2.GaussianBlur(keep_out, (k, k), 0)
    return np.where(own, 1.0, keep_out).astype(np.float32)
