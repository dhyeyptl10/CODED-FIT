# Starts the CODED FIT try-on server on http://127.0.0.1:7860 (this computer only).
# The model takes about a minute to load; the backend reports "warming up" until then.
$Home_ = if ($env:CODEDFIT_AI_HOME) { $env:CODEDFIT_AI_HOME } else { Join-Path $env:USERPROFILE 'codedfit-ai' }
$Py = Join-Path $Home_ 'venv\Scripts\python.exe'
Set-Location $PSScriptRoot
& $Py -m uvicorn server:app --host 127.0.0.1 --port 7860
