"""
Cloth-agnostic mask for CatVTON, built from the two SCHP human parsers only.

CatVTON's own AutoMasker also uses DensePose, which needs detectron2 and does
not build on Windows. The parsers already label clothes, arms, legs, face and
hair, which is what the mask needs; DensePose mostly refined the torso and
hands. Hands are protected here by keeping the lower end of each arm segment.
"""
import os

import cv2
import numpy as np
from PIL import Image

from model.SCHP import SCHP  # type: ignore  (from the downloaded CatVTON code)

ATR = {'Background': 0, 'Hat': 1, 'Hair': 2, 'Sunglasses': 3, 'Upper-clothes': 4, 'Skirt': 5, 'Pants': 6,
       'Dress': 7, 'Belt': 8, 'Left-shoe': 9, 'Right-shoe': 10, 'Face': 11, 'Left-leg': 12, 'Right-leg': 13,
       'Left-arm': 14, 'Right-arm': 15, 'Bag': 16, 'Scarf': 17}
LIP = {'Background': 0, 'Hat': 1, 'Hair': 2, 'Glove': 3, 'Sunglasses': 4, 'Upper-clothes': 5, 'Dress': 6,
       'Coat': 7, 'Socks': 8, 'Pants': 9, 'Jumpsuits': 10, 'Scarf': 11, 'Skirt': 12, 'Face': 13,
       'Left-arm': 14, 'Right-arm': 15, 'Left-leg': 16, 'Right-leg': 17, 'Left-shoe': 18, 'Right-shoe': 19}

# What gets repainted, and what must stay as it is, per garment area.
MASK_CLOTHES = {
    'upper': ['Upper-clothes', 'Coat', 'Dress', 'Jumpsuits'],
    'lower': ['Pants', 'Skirt', 'Dress', 'Jumpsuits'],
    'overall': ['Upper-clothes', 'Dress', 'Pants', 'Skirt', 'Coat', 'Jumpsuits'],
}
MASK_BODY = {
    'upper': ['Left-arm', 'Right-arm'],
    'lower': ['Left-leg', 'Right-leg'],
    'overall': ['Left-arm', 'Right-arm', 'Left-leg', 'Right-leg'],
}
PROTECT = {
    'upper': ['Left-leg', 'Right-leg', 'Skirt', 'Pants'],
    'lower': ['Left-arm', 'Right-arm', 'Face', 'Upper-clothes', 'Coat'],
    'overall': [],
}
ALWAYS_PROTECT = ['Hat', 'Hair', 'Sunglasses', 'Glove', 'Bag', 'Left-shoe', 'Right-shoe', 'Scarf', 'Socks']


def parts(names, parse, mapping):
    out = np.zeros(parse.shape, np.uint8)
    for n in names:
        if n in mapping:
            out |= (parse == mapping[n]).astype(np.uint8)
    return out


def both(names, lip, atr):
    return parts(names, lip, LIP) | parts(names, atr, ATR)


def odd(n):
    return n if n % 2 else n + 1


def hands_of(arms):
    """The lowest ~18% of each connected arm region approximates the hand."""
    out = np.zeros_like(arms)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(arms, 8)
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        if area < 50:
            continue
        cut = y + int(h * 0.82)
        region = (labels == i).astype(np.uint8)
        region[:cut, :] = 0
        out |= region
    return out


class Masker:
    def __init__(self, schp_dir, device='cuda'):
        self.atr = SCHP(ckpt_path=os.path.join(schp_dir, 'exp-schp-201908301523-atr.pth'), device=device)
        self.lip = SCHP(ckpt_path=os.path.join(schp_dir, 'exp-schp-201908261155-lip.pth'), device=device)

    def __call__(self, image: Image.Image, area: str = 'upper') -> Image.Image:
        atr = np.array(self.atr(image))
        lip = np.array(self.lip(image))
        h, w = lip.shape
        k_small = np.ones((odd(max(w, h) // 250),) * 2, np.uint8)
        blur = odd(max(w, h) // 25)

        face = parts(['Face'], lip, LIP)
        arms = both(['Left-arm', 'Right-arm'], lip, atr)
        hands = cv2.dilate(hands_of(arms), k_small, iterations=1) if area != 'lower' else np.zeros_like(face)
        strong_protect = face | hands

        weak_protect = (both(PROTECT[area], lip, atr) | both(ALWAYS_PROTECT, lip, atr) | strong_protect)
        clothes = both(MASK_CLOTHES[area], lip, atr)
        body = both(MASK_BODY[area], lip, atr)
        background = parts(['Background'], lip, LIP) & parts(['Background'], atr, ATR)

        # Grow the garment + body area a little so the new piece can be a different shape.
        grow = cv2.dilate(clothes | body, np.ones((odd(max(w, h) // 60),) * 2, np.uint8), iterations=2)
        mask = (grow & (1 - background)) | clothes

        contours, _ = cv2.findContours(mask * 255, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        hull = np.zeros_like(mask)
        for c in contours:
            if cv2.contourArea(c) > 0.002 * w * h:
                cv2.fillPoly(hull, [cv2.convexHull(c)], 1)
        mask = hull & (1 - weak_protect)
        mask = cv2.GaussianBlur(mask * 255, (blur, blur), 0)
        mask = (mask >= 25).astype(np.uint8)
        mask = (mask | clothes) & (1 - strong_protect)
        mask = cv2.dilate(mask, k_small, iterations=1)
        return Image.fromarray(mask * 255)
