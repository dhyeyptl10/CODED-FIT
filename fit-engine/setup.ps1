# One-time setup for the Coded Fit try-on engine. Safe to run again.
# Puts everything big in %CFVTON_HOME% (default %USERPROFILE%\coded-fit-engine), outside OneDrive:
#   venv\ (~5 GB with PyTorch), vendor\fashn-vton-1.5\ (source), weights\ (~2.4 GB)
# Needs: Python 3.10-3.13, git, an NVIDIA GPU with a recent driver.
$ErrorActionPreference = 'Stop'
$Home_ = if ($env:CFVTON_HOME) { $env:CFVTON_HOME } else { Join-Path $env:USERPROFILE 'coded-fit-engine' }
$Venv = Join-Path $Home_ 'venv'
$Py = Join-Path $Venv 'Scripts\python.exe'
$Vendor = Join-Path $Home_ 'vendor\fashn-vton-1.5'
New-Item -ItemType Directory -Force $Home_ | Out-Null

if (-not (Test-Path $Py)) {
  Write-Host 'Creating the engine venv...'
  python -m venv $Venv
}
& $Py -m pip install --upgrade pip
& $Py -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu126
& $Py -m pip install -r (Join-Path $PSScriptRoot 'requirements.txt')

if (-not (Test-Path $Vendor)) {
  Write-Host 'Fetching FASHN VTON v1.5 (Apache-2.0)...'
  git clone --depth 1 https://github.com/fashn-AI/fashn-vton-1.5.git $Vendor
}
# --no-deps: its human parser (non-commercial licence) is deliberately not installed.
& $Py -m pip install --no-deps -e $Vendor
# MediaPipe for the clothes/skin segmenter. --no-deps: its own deps would add opencv-contrib-python,
# which clashes with opencv-python-headless (both are cv2), plus audio packages the engine never uses.
& $Py -m pip install --no-deps mediapipe==1.4.0 absl-py certifi

Write-Host 'Downloading weights (base model ~2 GB, DWPose ~360 MB, segmenter 16 MB)...'
& $Py -c @"
import os
from huggingface_hub import hf_hub_download
w = os.path.join(r'$Home_', 'weights')
hf_hub_download('fashn-ai/fashn-vton-1.5', 'model.safetensors', local_dir=os.path.join(w, 'fashn-vton-1.5'))
for f in ('yolox_l.onnx', 'dw-ll_ucoco_384.onnx'):
    hf_hub_download('fashn-ai/DWPose', f, local_dir=os.path.join(w, 'dwpose'))
# MediaPipe multiclass selfie segmenter (Apache-2.0): hair, face skin, body skin, clothes, accessories.
import hashlib, urllib.request
seg = os.path.join(w, 'segmenter', 'selfie_multiclass_256x256.tflite')
if not os.path.exists(seg):
    os.makedirs(os.path.dirname(seg), exist_ok=True)
    urllib.request.urlretrieve('https://storage.googleapis.com/mediapipe-models/image_segmenter/'
                               'selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite', seg)
digest = hashlib.sha256(open(seg, 'rb').read()).hexdigest()
assert digest == 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0', 'segmenter download is corrupt'
print('Weights ready in', w)
"@
Write-Host "Done. Run the tests:  & '$Py' -m pytest '$PSScriptRoot\tests'"
