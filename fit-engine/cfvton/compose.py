"""
Focus and paste-back: the model works on the main person only, and only the
garment area of its output goes back into the original photo.

Why: the model frame is small (576 x 864). Fed a whole photo, a person who fills
40% of it gets few pixels, other people in the photo get repainted too, and the
result comes back at the model's size. Instead:

  1. focus_box: crop the original around the main person (pose keypoints + margin,
     in the model's 2:3 shape), so the person fills the frame.
  2. change_region: from that person's pose, the area the garment can cover
     (torso, arms or legs, with room for loose fits).
  3. paste_back: blend the model's output into the full-size original inside that
     area only. Everything else (face, other people, background) stays the
     original pixels at the original resolution.
"""
import cv2
import numpy as np

from . import config

# OpenPose-18 body points, as DWPose returns them.
NECK, R_SH, R_ELB, R_WRI, L_SH, L_ELB, L_WRI = 1, 2, 3, 4, 5, 6, 7
R_HIP, R_KNEE, R_ANK, L_HIP, L_KNEE, L_ANK = 8, 9, 10, 11, 12, 13

FOCUS_MARGIN = 0.18      # room around the body, as a share of its height
FOCUS_MIN_GAIN = 0.85    # skip focusing when the crop would keep most of the photo anyway


def body_points(pose: dict) -> dict:
    """Visible body points of the main person as {index: (x, y)} in 0..1 coordinates."""
    cand = np.asarray(pose['bodies']['candidate'], np.float32).reshape(-1, 2)
    subset = np.asarray(pose['bodies']['subset'])
    if subset.size == 0:
        return {}
    row = subset.reshape(-1, subset.shape[-1])[0] if subset.ndim > 1 else subset
    pts = {}
    for i in range(min(18, len(row))):
        k = int(row[i])
        if k >= 0 and k < len(cand):
            x, y = cand[k]
            if 0 <= x <= 1 and 0 <= y <= 1:
                pts[i] = (float(x), float(y))
    return pts


SKELETON = ((1, 2), (1, 5), (2, 3), (3, 4), (5, 6), (6, 7), (1, 8), (8, 9), (9, 10), (1, 11), (11, 12),
            (12, 13), (1, 0), (0, 14), (14, 16), (0, 15), (15, 17), (2, 8), (5, 11))


def _skeleton_distance(people, height: int, width: int, fill_torso: bool) -> np.ndarray:
    """Distance in pixels from every pixel to the nearest bone of any of these people
    (each an (18, 2) array of 0..1 points, -1 where not visible); 0 inside the torso if fill_torso."""
    canvas = np.full((height, width), 255, np.uint8)
    for pts in people:
        pts = np.asarray(pts, np.float32).reshape(-1, 2)
        ok = lambda i: i < len(pts) and pts[i][0] >= 0 and pts[i][1] >= 0  # noqa: E731
        xy = lambda i: (int(pts[i][0] * width), int(pts[i][1] * height))  # noqa: E731
        for a, b in SKELETON:
            if ok(a) and ok(b):
                cv2.line(canvas, xy(a), xy(b), 0, 3)
        torso = [xy(i) for i in (2, 5, 11, 8) if ok(i)]
        if fill_torso and len(torso) == 4:
            cv2.fillConvexPoly(canvas, np.array(torso, np.int32), 0)
    return cv2.distanceTransform(canvas, cv2.DIST_L2, 5)


def others_mask(pose: dict, height: int, width: int, margin: float = 0.35) -> np.ndarray:
    """Pixels that belong to someone else in the photo: clearly closer to another person's bones
    than to the main person's, and not on the main person's own body. Nothing there may change.
    The main person is assumed in front (they are the biggest, most central one), so their torso
    and the band around their bones (margin x shoulder width) always stay theirs. All False when
    they are alone."""
    others = pose.get('others') or []
    pts = body_points(pose)
    if not others or not pts:
        return np.zeros((height, width), bool)
    main = np.full((18, 2), -1.0, np.float32)
    for i, xy in pts.items():
        main[i] = xy
    if R_SH in pts and L_SH in pts:
        sw = np.hypot((pts[R_SH][0] - pts[L_SH][0]) * width, (pts[R_SH][1] - pts[L_SH][1]) * height)
    else:
        sw = 0.15 * width
    d_main = _skeleton_distance([main], height, width, fill_torso=True)
    d_other = _skeleton_distance(others, height, width, fill_torso=False)
    return (d_other < 0.8 * d_main) & (d_main > margin * sw)


def focus_box(pose: dict, width: int, height: int):
    """Crop (left, top, right, bottom) in pixels around the main person, in the model's shape.
    None when there is no clear person, or when the crop would keep most of the photo."""
    pts = body_points(pose)
    if len(pts) < 6:
        return None
    xy = np.array(list(pts.values())) * np.array([width, height])
    x0, y0 = xy.min(axis=0)
    x1, y1 = xy.max(axis=0)
    bh = max(y1 - y0, 1.0)
    m = FOCUS_MARGIN * bh
    # The head sits above the neck/nose points, hands past the wrists, feet past the ankles.
    x0, x1 = x0 - m, x1 + m
    y0, y1 = y0 - 1.3 * m, y1 + m
    # Grow to the model's shape (W:H = 2:3) around the centre, never shrinking the body box.
    aspect = config.INPUT_W / config.INPUT_H
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    w, h = x1 - x0, y1 - y0
    if w / h < aspect:
        w = h * aspect
    else:
        h = w / aspect
    # Never bigger than the photo; then slide back inside it.
    scale = min(1.0, width / w, height / h)
    w, h = w * scale, h * scale
    left = int(round(min(max(cx - w / 2, 0), width - w)))
    top = int(round(min(max(cy - h / 2, 0), height - h)))
    right, bottom = int(round(left + w)), int(round(top + h))
    if (right - left) * (bottom - top) >= FOCUS_MIN_GAIN * width * height:
        return None
    return left, top, right, bottom


def change_region(pose: dict, height: int, width: int, category: str) -> np.ndarray:
    """0..1 mask of where the garment may appear, in the frame the pose came from.
    All ones when the body is not clear enough to tell (the whole frame may change)."""
    area, sw = garment_area(pose, height, width, category)
    if area is None:
        return np.ones((height, width), np.float32)
    grow = int(0.12 * sw) | 1
    mask = cv2.dilate(area, np.ones((grow, grow), np.uint8))
    feather = int(0.15 * sw) | 1
    return cv2.GaussianBlur(mask.astype(np.float32), (feather, feather), 0)


def garment_area(pose: dict, height: int, width: int, category: str):
    """(hard uint8 mask of the body area a garment of this category can cover, shoulder width in px),
    or (None, 0) when the body is not clear enough to tell."""
    pts = body_points(pose)
    p = {i: np.array([x * width, y * height]) for i, (x, y) in pts.items()}
    has = lambda *ids: all(i in p for i in ids)  # noqa: E731
    mask = np.zeros((height, width), np.uint8)

    shoulders = [p[i] for i in (R_SH, L_SH) if i in p]
    hips = [p[i] for i in (R_HIP, L_HIP) if i in p]
    if len(shoulders) < 2 and len(hips) < 2:
        return None, 0
    sw = np.linalg.norm(p[R_SH] - p[L_SH]) if has(R_SH, L_SH) else np.linalg.norm(p[R_HIP] - p[L_HIP]) * 1.3
    sw = max(sw, 0.05 * width)

    def limb(a, b, thick):
        if has(a, b):
            cv2.line(mask, tuple(int(v) for v in p[a]), tuple(int(v) for v in p[b]), 1, max(2, int(thick)))

    def poly(points):
        cv2.fillConvexPoly(mask, np.array(points, np.int32), 1)

    if category in ('tops', 'one-pieces') and len(shoulders) == 2:
        top_y = min(s[1] for s in shoulders) - 0.25 * sw          # collar and neckline
        if len(hips) == 2:
            hip_y = max(h[1] for h in hips)
            torso = hip_y - top_y
        else:
            torso = 1.6 * sw
            hip_y = top_y + torso
        hem_y = hip_y + 0.35 * torso                                 # loose and long tops
        xs = [s[0] for s in shoulders] + [h[0] for h in hips]
        x0, x1 = min(xs) - 0.3 * sw, max(xs) + 0.3 * sw
        poly([(x0, top_y), (x1, top_y), (x1, hem_y), (x0, hem_y)])
        for a, b in ((R_SH, R_ELB), (R_ELB, R_WRI), (L_SH, L_ELB), (L_ELB, L_WRI)):
            limb(a, b, 0.55 * sw)
        # Cuffs of long sleeves sit past the wrist point: reach a little further along the forearm.
        for elb, wri in ((R_ELB, R_WRI), (L_ELB, L_WRI)):
            if has(elb, wri):
                end = p[wri] + 0.25 * (p[wri] - p[elb])
                cv2.line(mask, tuple(int(v) for v in p[wri]), tuple(int(v) for v in end), 1, max(2, int(0.45 * sw)))

    if category in ('bottoms', 'one-pieces') and len(hips) == 2:
        hw = max(np.linalg.norm(p[R_HIP] - p[L_HIP]), 0.6 * sw)
        waist_y = min(h[1] for h in hips) - 0.35 * hw
        knees = [p[i] for i in (R_KNEE, L_KNEE) if i in p]
        knee_y = max(k[1] for k in knees) if knees else max(h[1] for h in hips) + 1.5 * hw
        xs = [h[0] for h in hips] + [k[0] for k in knees]
        poly([(min(xs) - 0.5 * hw, waist_y), (max(xs) + 0.5 * hw, waist_y),
              (max(xs) + 0.5 * hw, knee_y), (min(xs) - 0.5 * hw, knee_y)])
        for a, b in ((R_HIP, R_KNEE), (R_KNEE, R_ANK), (L_HIP, L_KNEE), (L_KNEE, L_ANK)):
            limb(a, b, 0.75 * hw)

    if mask.max() == 0:
        return None, 0
    return mask, sw


def paste_back(original: np.ndarray, generated: np.ndarray, region: np.ndarray, box) -> np.ndarray:
    """Blends generated (the crop, any size) into original inside region (same frame as generated).
    box is the crop in original's pixels. Returns a new full-size array."""
    left, top, right, bottom = box
    cw, ch = right - left, bottom - top
    gen = cv2.resize(generated, (cw, ch), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    m = cv2.resize(region.astype(np.float32), (cw, ch), interpolation=cv2.INTER_LINEAR)[..., None]
    out = original.copy()
    crop = out[top:bottom, left:right].astype(np.float32)
    out[top:bottom, left:right] = (gen * m + crop * (1 - m)).round().clip(0, 255).astype(np.uint8)
    return out
