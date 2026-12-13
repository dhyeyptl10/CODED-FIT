"""
Where everything lives, and which model the engine runs.

Code lives in the repo (fit-engine/). Everything big lives outside OneDrive, in
CFVTON_HOME (default: %USERPROFILE%/coded-fit-engine):

  venv/                       Python environment for the engine
  vendor/fashn-vton-1.5/      FASHN VTON v1.5 source (Apache-2.0), the base model's code
  weights/fashn-vton-1.5/     base model weights (model.safetensors, ~2 GB)
  weights/dwpose/             DWPose pose detector (Apache-2.0)
  dataset/                    your dataset (see DATASET.md)
  cache/                      prepared training samples
  runs/<name>/                training runs: adapters, samples, logs
  reports/                    scoring reports
"""
import os
from pathlib import Path

HOME = Path(os.environ.get('CFVTON_HOME', Path.home() / 'coded-fit-engine'))
WEIGHTS = HOME / 'weights'
BASE_WEIGHTS = WEIGHTS / 'fashn-vton-1.5' / 'model.safetensors'
DWPOSE_DIR = WEIGHTS / 'dwpose'
DATASET = Path(os.environ.get('CFVTON_DATASET', HOME / 'dataset'))
CACHE = Path(os.environ.get('CFVTON_CACHE', HOME / 'cache'))
RUNS = Path(os.environ.get('CFVTON_RUNS', HOME / 'runs'))
REPORTS = Path(os.environ.get('CFVTON_REPORTS', HOME / 'reports'))

# The model frame of the base model: height x width, in pixels.
INPUT_H, INPUT_W = 864, 576

# The model slot: "base" runs FASHN VTON v1.5 as released; a path to a LoRA
# adapter (.safetensors from training) runs your own model on top of it.
MODEL = os.environ.get('CFVTON_MODEL', 'base')

CATEGORIES = ('tops', 'bottoms', 'one-pieces')
CATEGORY_IDS = {'tops': 1, 'bottoms': 2, 'one-pieces': 3}  # as the base model was trained
