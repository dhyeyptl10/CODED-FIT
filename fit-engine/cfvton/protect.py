"""
Face protection: the customer's face comes back pixel for pixel.

The base model already keeps identity well, but a try-on that changes a face
even slightly feels wrong to the person in the photo. After generation, the
original face (from the 68 DWPose face points, extended up to the hairline) is
blended back over the result with a soft edge.
"""
import cv2
import numpy as np

from .pose import face_points

MIN_POINTS = 20


def face_mask(pose: dict, height: int, width: int) -> np.ndarray:
    """Soft 0..1 mask of the face, in the same pixel frame as the image the pose came from."""
    pts = face_points(pose)
    mask = np.zeros((height, width), np.float32)
    if len(pts) < MIN_POINTS:
        return mask
    xy = pts * np.array([width, height], np.float32)
    x0, y0 = xy.min(axis=0)
    x1, y1 = xy.max(axis=0)
    fw, fh = x1 - x0, y1 - y0
    if fw < 8 or fh < 8:
        return mask
    # The 68 points stop at the eyebrows; reach up to the hairline, but stay inside the face width.
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2 - fh * 0.12
    axes = (int(fw * 0.52), int(fh * 0.68))
    cv2.ellipse(mask, (int(cx), int(cy)), axes, 0, 0, 360, 1.0, -1)
    feather = int(max(fw, fh) * 0.18) | 1
    return cv2.GaussianBlur(mask, (feather, feather), 0)


def restore_face(original: np.ndarray, result: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Blends the original face back over the result. All arrays share one pixel frame."""
    if mask.max() <= 0:
        return result
    m = mask[..., None]
    out = original.astype(np.float32) * m + result.astype(np.float32) * (1 - m)
    return out.round().clip(0, 255).astype(np.uint8)
