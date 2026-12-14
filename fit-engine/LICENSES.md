# What this engine is built from, and what you may do with it

Checked December 2026. This is a practical summary, not legal advice. Before selling the
model or the technology (B2B), have a lawyer read the actual licence texts.

## Used by the engine (all allow commercial use)

| Part | What it does | Licence | Notes |
|---|---|---|---|
| FASHN VTON v1.5 (code + weights) | the base try-on model | **Apache-2.0** | Commercial use, changes and closed derivatives allowed. Keep the licence and a NOTICE of changes when you distribute it. |
| DWPose + YOLOX (ONNX weights, via FASHN) | body, hand and face points | Apache-2.0 | |
| MediaPipe multiclass selfie segmenter (`selfie_multiclass_256x256.tflite`) + MediaPipe library | hair / skin / clothes / accessory parsing, to clear the old outfit | **Apache-2.0** | Stated in Google's model card ("Licensed under Apache License, Version 2.0"). Its card puts surveillance and identity recognition out of scope; try-on is neither. |
| PyTorch, NumPy, OpenCV, Pillow, scikit-image, FastAPI, safetensors | plumbing | BSD / MIT / Apache-2.0 / HPND | |
| This engine's own code (`fit-engine/cfvton`) | everything around the model | yours | |

## Deliberately NOT used

| Part | Why not |
|---|---|
| FASHN human parser (`fashn-human-parser`) | Weights under NVIDIA's SegFormer licence: **non-commercial**. The engine never installs or loads it. Where parsing is needed (clearing an old long sleeve, masked mode), the Apache-2.0 MediaPipe segmenter above does it, with pose and GrabCut telling top from trousers. |
| CatVTON (the website's current local try-on) | **CC BY-NC-SA 4.0: non-commercial.** Not used here at all, not even as a starting point for training, because a model trained from it would inherit that licence. |
| SCHP body parsers (used by the website's current try-on) | Code is MIT, but the weights are trained on LIP/ATR research datasets whose terms are unclear for commercial use. |
| IDM-VTON, OOTDiffusion and most research try-on models | CC BY-NC-SA 4.0 (non-commercial). |
| VITON-HD, DressCode and similar public try-on datasets | Research-only terms. Your model is trained only on your own photos. |

## What "your own model" means legally

- Base weights: FASHN's, Apache-2.0. You may use them commercially and build on them.
- **Your adapter** (`adapter-*.safetensors`): learned only from your photos. Yours.
- **Your dataset**: yours, provided every person photographed signed consent for AI training.
- Customer photos are processed in memory for one request and never stored or trained on.
  For India's DPDP Act: ask consent before upload, state the purpose, don't keep the photos.

## If you ship the engine or the model to someone else (B2B)

Include the Apache-2.0 licence text of FASHN VTON v1.5 and DWPose, keep their copyright
notices, and note that you modified/fine-tuned the model. Your own code and adapter can stay closed.
