"""Reading images and fitting them into the model frame without stretching."""
import base64
import io
from dataclasses import dataclass
from pathlib import Path
from typing import Union

import cv2
import numpy as np
from PIL import Image, ImageOps

MAX_BYTES = 15 * 1024 * 1024


def load(source: Union[str, Path, bytes, Image.Image]) -> Image.Image:
    """Opens a path, raw bytes or PIL image as upright RGB (phone photos carry their rotation in EXIF)."""
    if isinstance(source, Image.Image):
        img = source
    elif isinstance(source, (bytes, bytearray)):
        if len(source) > MAX_BYTES:
            raise ValueError('The image is larger than 15 MB.')
        img = Image.open(io.BytesIO(source))
    else:
        img = Image.open(source)
    img = ImageOps.exif_transpose(img)
    if img.mode in ('RGBA', 'LA', 'P'):
        rgba = img.convert('RGBA')
        white = Image.new('RGBA', rgba.size, (255, 255, 255, 255))
        img = Image.alpha_composite(white, rgba)
    return img.convert('RGB')


def from_data_url(data_url: str) -> Image.Image:
    if not isinstance(data_url, str):
        raise ValueError('Expected an image data URL.')
    prefix, _, payload = data_url.partition(',')
    formats = {'data:image/jpeg;base64': 'JPEG', 'data:image/png;base64': 'PNG',
               'data:image/webp;base64': 'WEBP'}
    if prefix not in formats or not payload or len(payload) > 4 * ((MAX_BYTES + 2) // 3):
        raise ValueError('Expected a JPG, PNG or WebP up to 15 MB.')
    raw = base64.b64decode(payload, validate=True)
    with Image.open(io.BytesIO(raw), formats=[formats[prefix]]) as image:
        if max(image.size) > 12000 or image.width * image.height > 50_000_000:
            raise ValueError('Image exceeds the resolution limit.')
        return load(image)


def to_data_url(img: Image.Image, quality: int = 92) -> str:
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=quality)
    return 'data:image/jpeg;base64,' + base64.b64encode(out.getvalue()).decode()


def shrink(img: Image.Image, max_side: int) -> Image.Image:
    """Scales down so the longer side is at most max_side; never scales up."""
    w, h = img.size
    scale = max_side / max(w, h)
    if scale >= 1:
        return img
    return img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)


@dataclass(frozen=True)
class Box:
    """Where an image sits inside the padded frame."""
    left: int
    top: int
    width: int
    height: int


def fit(arr: np.ndarray, width: int, height: int, fill: int = 0, nearest: bool = False) -> tuple[np.ndarray, Box]:
    """Resizes arr to fit inside width x height (keeping its shape) and pads the rest with fill."""
    h, w = arr.shape[:2]
    scale = min(width / w, height / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    if nearest:
        interp = cv2.INTER_NEAREST_EXACT
    else:
        interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    resized = cv2.resize(arr, (nw, nh), interpolation=interp)
    left, top = (width - nw) // 2, (height - nh) // 2
    canvas = np.full((height, width) + arr.shape[2:], fill, dtype=arr.dtype)
    canvas[top:top + nh, left:left + nw] = resized
    return canvas, Box(left, top, nw, nh)


def unfit(canvas: Union[np.ndarray, Image.Image], box: Box):
    """Crops the padding back off."""
    if isinstance(canvas, Image.Image):
        return canvas.crop((box.left, box.top, box.left + box.width, box.top + box.height))
    return canvas[box.top:box.top + box.height, box.left:box.left + box.width]


def to_tensor_range(arr: np.ndarray):
    """uint8 HxW[xC] -> float tensor CxHxW in [-1, 1]."""
    import torch
    t = torch.from_numpy(np.array(arr, copy=True))
    if t.ndim == 2:
        t = t[None]
    else:
        t = t.permute(2, 0, 1)
    return t.float() / 127.5 - 1.0


def from_tensor_range(t) -> Image.Image:
    """float tensor CxHxW in [-1, 1] -> PIL RGB."""
    arr = ((t.float().clamp(-1, 1) + 1) * 127.5).round().byte().permute(1, 2, 0).cpu().numpy()
    return Image.fromarray(arr)
