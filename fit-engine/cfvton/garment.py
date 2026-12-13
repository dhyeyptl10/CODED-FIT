"""
Garment photo prep.

The base model works best with a flat-lay or ghost-mannequin product photo on a
plain background, with the garment filling the frame. Product photos often have
wide empty margins, so this crops to the garment (when the background is plain)
and leaves a small margin. It never repaints the garment itself: a white shirt
on a white background is left exactly as shot.
"""
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image


@dataclass
class GarmentReport:
    plain_background: bool
    cropped: bool
    coverage: float  # share of the photo the garment fills after prep, 0..1
    notes: list


def _border(arr: np.ndarray, width: int) -> np.ndarray:
    return np.concatenate([arr[:width].reshape(-1, 3), arr[-width:].reshape(-1, 3),
                           arr[:, :width].reshape(-1, 3), arr[:, -width:].reshape(-1, 3)])


def prepare(img: Image.Image, margin: float = 0.06, tolerance: float = 18.0) -> tuple[Image.Image, GarmentReport]:
    arr = np.asarray(img.convert('RGB')).astype(np.int16)
    h, w = arr.shape[:2]
    bw = max(2, min(h, w) // 50)
    border = _border(arr, bw)
    bg = np.median(border, axis=0)
    spread = float(np.percentile(np.abs(border - bg).sum(axis=1), 90))
    notes = []

    if spread > 3 * tolerance:
        notes.append('Background is not plain: shoot on a plain white or light-grey background for the best results.')
        return img, GarmentReport(False, False, 1.0, notes)

    diff = np.abs(arr - bg).sum(axis=2)
    fg = (diff > tolerance * 3).astype(np.uint8)
    k = max(3, min(h, w) // 150) | 1
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((k, k), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    if count <= 1:
        notes.append('Could not find the garment: it may be the same colour as the background. Use a contrasting background.')
        return img, GarmentReport(True, False, 1.0, notes)

    # Keep every sizeable piece (sleeves can separate from the body in a flat-lay).
    keep = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= 0.01 * h * w]
    if not keep:
        keep = [1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))]
    x0 = min(stats[i, cv2.CC_STAT_LEFT] for i in keep)
    y0 = min(stats[i, cv2.CC_STAT_TOP] for i in keep)
    x1 = max(stats[i, cv2.CC_STAT_LEFT] + stats[i, cv2.CC_STAT_WIDTH] for i in keep)
    y1 = max(stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT] for i in keep)
    area = (x1 - x0) * (y1 - y0) / (h * w)
    if area < 0.04:
        notes.append('The garment is very small in the photo; shoot it closer.')

    mx, my = int((x1 - x0) * margin), int((y1 - y0) * margin)
    x0, y0 = max(0, x0 - mx), max(0, y0 - my)
    x1, y1 = min(w, x1 + mx), min(h, y1 + my)
    cropped = (x1 - x0) < w * 0.97 or (y1 - y0) < h * 0.97
    out = img.crop((x0, y0, x1, y1)) if cropped else img
    coverage = float(fg[y0:y1, x0:x1].mean()) if cropped else float(fg.mean())
    return out, GarmentReport(True, cropped, coverage, notes)
