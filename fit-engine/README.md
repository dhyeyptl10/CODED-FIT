# Coded Fit try-on engine (`cfvton`)

Your own virtual try-on AI: put any garment on any person's photo, plus size
recommendations from body and garment measurements. It runs on your own GPU,
with no API costs and no customer photos sent anywhere.

It stands apart from the website. The website keeps using its current try-on server
(port 7860) until you decide to switch.

## How it works

```
person photo ─┐
              ├─ pose (DWPose) ─┐
garment photo ┘                 ├─► base model (FASHN VTON v1.5, Apache-2.0)
                                │    + YOUR adapter (LoRA, trained on your photos)
                                ▼
                     dressed photo ─► face restored from the original ─► result
```

- **Base model**: FASHN VTON v1.5, a 972M-parameter try-on model working directly in
  pixels (sharp prints and text). Apache-2.0, so commercial use is allowed. See [LICENSES.md](LICENSES.md).
- **Your model** = base + an adapter (about 88 MB) learned only from your own photos. Training
  teaches it your garments, fabrics, fits and photo style.
- **Focus and paste-back** (`compose.py`): the model works on a crop around the main person, and only the
  garment area of its output goes back into the original photo. The result keeps the photo's own resolution
  (up to 2048 px), and other people and the background stay the original pixels.
- **Old sleeves cleared** (`parse.py`, `--mode auto`, the default): left alone, the model keeps an old long
  sleeve or cuff under a new short-sleeve top. When the old outfit covers the forearms (or shins), a second
  pass greys out just the arms (or legs) of the first result, which already wears the new garment, and the
  model paints them again. Parsing uses MediaPipe's Apache-2.0 segmenter (not FASHN's non-commercial parser);
  pose and GrabCut tell the top from the trousers. About twice the time when it runs (~65 s).
  `--mode masked` greys out the whole old outfit instead (prints come out softer); `--mode maskless` skips it.
- **Other people stay**: anyone else in the photo is found by the pose detector and keeps their own pixels;
  background the model only redrew goes back to the original pixels.
- **Face guard**: the face is copied back from the original photo, so the model can never change who the person is.
- **Garment photos**:
  - Flat-lay / ghost-mannequin product photos work best and are auto-cropped.
  - Photos of a model wearing the garment also work. The other person (face, trousers) is
    greyed out first, so it is not copied over.
- **Size fit** (`sizefit.py`): compares body measurements with the size chart, with ease
  per fit preference (slim / regular / relaxed). It recommends a size and explains where it is tight or loose.

## Status

| Part | State |
|---|---|
| Try-on with the base model | **works**: tested on 8 site photos, about 32 s each on the RTX 4060 laptop GPU, 2.7 GB GPU memory |
| Local server, same API as the website's | **works**: tested `/health`, `/tryon`, `/fit` and error cases over HTTP |
| Dataset checker, sample prep, training, resume, scoring | **works end to end**: smoke-tested on a 4-photo throwaway set (pipeline only, not quality) |
| Your own trained model | **waiting for the dataset**: see [DATASET.md](DATASET.md) |
| Unit tests | 26 pass, CPU only, in seconds |

## Setup (once)

```powershell
.\setup.ps1
```

This creates `%USERPROFILE%\coded-fit-engine\` (venv, base model, pose and segmenter weights, about 8 GB
including PyTorch), outside OneDrive. Then check it:

```powershell
& "$env:USERPROFILE\coded-fit-engine\venv\Scripts\python.exe" -m pytest tests
```

All commands below run from this folder with that Python. Shorthand:
`$py = "$env:USERPROFILE\coded-fit-engine\venv\Scripts\python.exe"`.

## Use it

```powershell
# One try-on
& $py -m cfvton tryon person.jpg shirt.jpg --out result.jpg
& $py -m cfvton tryon person.jpg trousers.jpg --category bottoms

# As a local server on port 7861
& $py -m cfvton serve
```

Faster or finer: `--steps 10` takes about 17 s and looks almost the same; `--steps 30` takes about 60 s.

## Train your own model (when the dataset is ready)

```powershell
& $py -m cfvton check D:\coded-fit-dataset           # 1. fix every error it lists
$env:CFVTON_DATASET = 'D:\coded-fit-dataset'
& $py -m cfvton prepare                              # 2. builds training samples (resumable)
& $py -m cfvton train --name coded-fit-v1            # 3. trains (resumable with --resume)
& $py -m cfvton evaluate --adapter "$env:USERPROFILE\coded-fit-engine\runs\coded-fit-v1\adapter-latest.safetensors"
```

- **prepare**: for each photo of a model wearing product A, the base model first dresses
  that photo in a different product B. The training sample is then "photo wearing B" + "flat-lay of A"
  → "the real photo wearing A". The target is always a real photo, so the model learns real
  fabric drape and fit, not the base model's guesses.
- **train**: LoRA fine-tune with gradient checkpointing (3.6 GB GPU memory). It writes adapters,
  a loss log and sample sheets from held-out products to `runs/<name>/` every 250 steps.
- **evaluate**: scores base vs your model on products never trained on (SSIM, PSNR, colour ΔE),
  writes a report plus a side-by-side sheet to `reports/`, and says whether to switch.
  It needs 20+ held-out samples before it recommends anything.

Time on this laptop: about 33 s per pair to prepare (1,000 pairs ≈ 9 h) and about 6 s per
training sample (the default 3,000 steps × 4 ≈ 20 h). Both resume after a stop. A rented
cloud GPU is several times faster if needed.

## Switching the website to it (later, your call)

When you are happy with the results, set one line in `backend/.env`:

```
LOCAL_TRYON_URL=http://127.0.0.1:7861
```

and run `& $py -m cfvton serve --model <path to your adapter>` instead of the old server.
No website code changes: the API is the same (`POST /tryon {person, garment, area}` →
`{image, seconds}`). To switch back, remove the line.

## Files

```
cfvton/
  engine.py    inputs → base model (+ your adapter) → result; sampling
  pose.py      DWPose wrapper; tells real faces from ones the detector invents on shirts
  garment.py   crops product photos; never repaints them
  protect.py   face mask and restore
  compose.py   focus crop on the main person; paste only the garment area back; other people
  parse.py     clothes/skin parsing; top vs trousers; clearing old sleeves; grey repair
  lora.py      adapters: inject, save, load, merge
  sizefit.py   size recommendation
  dataset.py   dataset layout + checker + held-out split
  prepare.py   builds training samples
  train.py     fine-tuning
  evaluate.py  scoring base vs yours
  server.py    local web service (port 7861)
tests/         unit tests (CPU)
```

Big files never go in the repo: weights, dataset, cache, runs and reports live in
`%USERPROFILE%\coded-fit-engine` (change with `CFVTON_HOME`).
