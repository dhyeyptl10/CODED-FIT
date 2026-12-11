"""
CODED FIT local try-on server: CatVTON on this computer's NVIDIA GPU.

POST /tryon  {"person": <data URL>, "garment": <data URL>, "area": "upper"|"lower"|"overall"}
          -> {"image": <JPEG data URL>, "seconds": float}
GET  /health -> {"ready": bool, "gpu": str}

Listens on 127.0.0.1 only; the CODED FIT backend is its only client.
Nothing is written to disk: photos live in memory for one request.
"""
import base64
import io
import os
import sys
import threading
import time

import torch
from fastapi import FastAPI, HTTPException
from PIL import Image, ImageFilter, ImageOps
from pydantic import BaseModel

HOME = os.environ.get('CODEDFIT_AI_HOME', os.path.join(os.path.expanduser('~'), 'codedfit-ai'))
sys.path.insert(0, os.path.join(HOME, 'catvton-src'))
os.environ.setdefault('HF_HOME', os.path.join(HOME, 'hf-cache'))
os.environ.setdefault('CATVTON_VAE', os.path.join(HOME, 'weights', 'sd-vae-ft-mse'))
os.environ.setdefault('HF_HUB_OFFLINE', '1')  # everything is local; never download at startup

from model.pipeline import CatVTONPipeline  # noqa: E402  (downloaded CatVTON code)
from masker import Masker  # noqa: E402

WEIGHTS = os.path.join(HOME, 'weights')
WIDTH, HEIGHT = int(os.environ.get('TRYON_WIDTH', 768)), int(os.environ.get('TRYON_HEIGHT', 1024))
STEPS = int(os.environ.get('TRYON_STEPS', 30))
MAX_BYTES = 12 * 1024 * 1024

app = FastAPI(title='CODED FIT try-on')
state = {'pipe': None, 'masker': None, 'error': None}
gpu_lock = threading.Lock()  # one fitting at a time on an 8 GB card


def load():
    try:
        if not torch.cuda.is_available():
            raise RuntimeError('No CUDA GPU found.')
        state['masker'] = Masker(os.path.join(WEIGHTS, 'CatVTON', 'SCHP'), device='cuda')
        state['pipe'] = CatVTONPipeline(
            base_ckpt=os.path.join(WEIGHTS, 'sd-inpainting'),
            attn_ckpt=os.path.join(WEIGHTS, 'CatVTON'),
            attn_ckpt_version='mix',
            weight_dtype=torch.bfloat16,
            device='cuda',
            skip_safety_check=True,
        )
        print('Try-on model ready on', torch.cuda.get_device_name(0), flush=True)
    except Exception as e:  # report on /health instead of crashing
        state['error'] = f'{type(e).__name__}: {e}'
        print('Try-on model failed to load:', state['error'], flush=True)


threading.Thread(target=load, daemon=True).start()


def decode(data_url: str, field: str) -> Image.Image:
    if not isinstance(data_url, str) or not data_url.startswith('data:image/') or ';base64,' not in data_url:
        raise HTTPException(400, f'{field} must be an image data URL.')
    raw = base64.b64decode(data_url.split(';base64,', 1)[1], validate=False)
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, f'{field} is too large.')
    try:
        img = Image.open(io.BytesIO(raw))
        img = ImageOps.exif_transpose(img)
        return img.convert('RGB')
    except Exception:
        raise HTTPException(400, f'{field} could not be read as an image.')


def fit_person(img: Image.Image) -> Image.Image:
    """Crop/pad the person photo to the model's 3:4 frame without stretching."""
    target = WIDTH / HEIGHT
    w, h = img.size
    if w / h > target:  # too wide: pad top and bottom
        new_h = round(w / target)
        canvas = Image.new('RGB', (w, new_h), (255, 255, 255))
        canvas.paste(img, (0, (new_h - h) // 2))
        img = canvas
    else:  # too tall: pad the sides
        new_w = round(h * target)
        canvas = Image.new('RGB', (new_w, h), (255, 255, 255))
        canvas.paste(img, ((new_w - w) // 2, 0))
        img = canvas
    return img.resize((WIDTH, HEIGHT), Image.LANCZOS)


class TryOn(BaseModel):
    person: str
    garment: str
    area: str = 'upper'
    seed: int = 42


@app.get('/health')
def health():
    return {
        'ready': state['pipe'] is not None,
        'error': state['error'],
        'gpu': torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
    }


@app.post('/tryon')
def tryon(body: TryOn):
    if state['pipe'] is None:
        raise HTTPException(503, state['error'] or 'The try-on model is still loading.')
    if body.area not in ('upper', 'lower', 'overall'):
        raise HTTPException(400, 'area must be upper, lower or overall.')
    person = fit_person(decode(body.person, 'person'))
    garment = decode(body.garment, 'garment')

    started = time.time()
    with gpu_lock:
        mask = state['masker'](person, body.area)
        generator = torch.Generator(device='cuda').manual_seed(body.seed)
        try:
            result = state['pipe'](
                image=person, condition_image=garment, mask=mask,
                num_inference_steps=STEPS, guidance_scale=2.5,
                height=HEIGHT, width=WIDTH, generator=generator,
            )[0]
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            raise HTTPException(503, 'The GPU ran out of memory. Close other GPU apps and try again.')
        finally:
            torch.cuda.empty_cache()

    # Keep the original pixels outside the clothing area (face, hair, background).
    soft = mask.convert('L').filter(ImageFilter.GaussianBlur(radius=max(WIDTH, HEIGHT) // 200 or 1))
    result = Image.composite(result.resize(person.size), person, soft)

    out = io.BytesIO()
    result.save(out, 'JPEG', quality=92)
    return {
        'image': 'data:image/jpeg;base64,' + base64.b64encode(out.getvalue()).decode(),
        'seconds': round(time.time() - started, 1),
    }
