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

Write-Host 'Downloading weights (base model ~2 GB, DWPose ~360 MB)...'
& $Py -c @"
import os
from huggingface_hub import hf_hub_download
w = os.path.join(r'$Home_', 'weights')
hf_hub_download('fashn-ai/fashn-vton-1.5', 'model.safetensors', local_dir=os.path.join(w, 'fashn-vton-1.5'))
for f in ('yolox_l.onnx', 'dw-ll_ucoco_384.onnx'):
    hf_hub_download('fashn-ai/DWPose', f, local_dir=os.path.join(w, 'dwpose'))
print('Weights ready in', w)
"@
Write-Host "Done. Run the tests:  & '$Py' -m pytest '$PSScriptRoot\tests'"
