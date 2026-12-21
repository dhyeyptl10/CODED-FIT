"""
The engine as a local web service, speaking the same API as tryon-service/
(the website's current try-on server), plus a few extras:

  GET  /health  -> {"ready", "error", "gpu", "model"}
  POST /tryon   {"person": <data URL>, "garment": <data URL>, "area": "upper"|"lower"|"overall",
                 "seed"?, "steps"?, "garmentType"?: "auto"|"flat-lay"|"model",
                 "mode"?: "auto"|"masked"|"maskless"}
             -> {"image": <JPEG data URL>, "seconds", "model", "notes", "timings"}
  POST /fit     {"body": {...}, "sizeChart": {...}, "category"?: "tops", "preferred"?: "regular"}
             -> size recommendation (see sizefit.py)

Listens on 127.0.0.1:7861 by default, beside the website's server on 7860.
The website switches to it later by setting LOCAL_TRYON_URL=http://127.0.0.1:7861.
Photos stay in memory for one request; nothing is written to disk.
"""
import os
import threading
from contextlib import asynccontextmanager

import torch
from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from . import config
from .images import from_data_url, to_data_url
from .sizefit import recommend

AREA_TO_CATEGORY = {'upper': 'tops', 'lower': 'bottoms', 'overall': 'one-pieces'}
state = {'engine': None, 'error': None}
gpu_lock = threading.Lock()


def _load():
    try:
        from .engine import Engine
        state['engine'] = Engine(model=os.environ.get('CFVTON_MODEL', config.MODEL))
        print(f"Engine ready: {state['engine'].model_name} in {state['engine'].load_seconds}s", flush=True)
    except Exception as e:  # reported on /health instead of crashing
        state['error'] = f'{type(e).__name__}: {e}'
        print('Engine failed to load:', state['error'], flush=True)


@asynccontextmanager
async def lifespan(_app):
    # Load in the background so /health answers ("still loading") straight away.
    threading.Thread(target=_load, daemon=True).start()
    yield


app = FastAPI(title='Coded Fit try-on engine', lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request, _error):
    # Pydantic errors can include the original photo or measurements.
    return JSONResponse(status_code=422, content={'detail': 'Invalid fitting request.'})


class TryOn(BaseModel):
    person: str
    garment: str
    area: str = 'upper'
    seed: int = 42
    steps: int = 20
    garmentType: str = 'auto'
    mode: str = 'auto'


class Fit(BaseModel):
    body: dict
    sizeChart: dict
    category: str = 'tops'
    preferred: str = 'regular'
    skip: list = []


@app.get('/health')
def health():
    e = state['engine']
    return {'ready': e is not None, 'error': 'Model unavailable' if state['error'] else None,
            'engine': 'cfvton', 'baseModel': 'fashn-vton-1.5',
            'gpu': torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
            'model': e.model_name if e else None}


@app.post('/tryon')
def tryon(body: TryOn):
    engine = state['engine']
    if engine is None:
        raise HTTPException(503, 'The try-on model is unavailable or still loading.')
    if body.area not in AREA_TO_CATEGORY:
        raise HTTPException(400, 'area must be upper, lower or overall.')
    if body.garmentType not in ('auto', 'flat-lay', 'model'):
        raise HTTPException(400, 'garmentType must be auto, flat-lay or model.')
    if body.mode not in ('auto', 'masked', 'maskless'):
        raise HTTPException(400, 'mode must be auto, masked or maskless.')
    if not 4 <= body.steps <= 60:
        raise HTTPException(400, 'steps must be between 4 and 60.')
    # Reserve the GPU before expanding two compressed inputs in memory.
    if not gpu_lock.acquire(timeout=30):
        raise HTTPException(503, 'The fitting room is busy. Please try again shortly.')
    try:
        try:
            person = from_data_url(body.person)
            garment = from_data_url(body.garment)
        except Exception:
            raise HTTPException(400, 'Could not read the supplied pictures.') from None
        try:
            r = engine.tryon(person, garment, AREA_TO_CATEGORY[body.area], garment_type=body.garmentType,
                             steps=body.steps, seed=body.seed, mode=body.mode)
        except torch.cuda.OutOfMemoryError:
            raise HTTPException(503, 'The GPU ran out of memory. Close other GPU apps and try again.')
        finally:
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
    finally:
        gpu_lock.release()
    return {'image': to_data_url(r.image), 'seconds': r.seconds, 'model': r.model, 'notes': r.notes,
            'timings': r.timings}


@app.post('/fit')
def fit(body: Fit):
    try:
        return recommend(body.body, body.sizeChart, body.category, body.preferred, tuple(body.skip))
    except ValueError as e:
        raise HTTPException(400, str(e))


def main(argv=None):
    import argparse
    import uvicorn
    ap = argparse.ArgumentParser(description='Run the try-on engine as a local web service.')
    ap.add_argument('--port', type=int, default=7861)
    ap.add_argument('--model', default=None, help='"base" or a path to your adapter')
    args = ap.parse_args(argv)
    if args.model:
        os.environ['CFVTON_MODEL'] = args.model
    uvicorn.run('cfvton.server:app', host='127.0.0.1', port=args.port, limit_concurrency=8, access_log=False)
    return 0
