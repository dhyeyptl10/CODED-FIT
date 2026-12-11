# One-time setup for the CODED FIT local try-on server (NVIDIA GPU, about 8 GB download).
# Installs into $env:USERPROFILE\codedfit-ai, outside OneDrive so the big files don't sync.
$ErrorActionPreference = 'Stop'
$Home_ = if ($env:CODEDFIT_AI_HOME) { $env:CODEDFIT_AI_HOME } else { Join-Path $env:USERPROFILE 'codedfit-ai' }
$Venv = Join-Path $Home_ 'venv'
$Py = Join-Path $Venv 'Scripts\python.exe'

New-Item -ItemType Directory -Force $Home_ | Out-Null
if (-not (Test-Path $Py)) { py -3 -m venv $Venv }
& $Py -m pip install --upgrade pip
& $Py -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu126
& $Py -m pip install -r (Join-Path $PSScriptRoot 'requirements.txt')
& $Py (Join-Path $PSScriptRoot 'download_weights.py')
Write-Host 'Setup finished. Start the server with tryon-service\start.ps1'
