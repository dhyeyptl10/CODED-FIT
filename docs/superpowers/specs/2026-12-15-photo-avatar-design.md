# Photo → 3D person (avatar): design

Date: 2026-12-15. Status: draft for the owner's approval.

## Intent

The owner wants a photo of a person to become that person's full 3D model: face, hair, body and
clothes, which can be turned all the way round. On the store, this means a customer sees *themselves*
in 3D, ideally wearing a Coded Fit piece, instead of a mannequin built from numbers.

The measurement-based "3D twin" (branch `feat/3d-body-twin`) stays. It is the fit map (where a size
is tight or loose) and the fallback when there is no photo or the GPU is off.

## What the customer sees

On `/visualizer`, in the "3D twin" tab:

```
┌──────────────────────────────┐
│  [ My 3D ]  [ Fit map ]      │   My 3D: the model made from your photo
│                              │   Fit map: the measurement twin, coloured
│          (3D model)          │
│        drag to turn          │
│                              │
│  ◀ ▶ ⟲   ☐ Wearing: Washed   │   ☐ wearing the piece picked on the right
│           Tee                │
│  [ Make my 3D ]  ~1–2 min    │
└──────────────────────────────┘
```

1. First time: "Make my 3D" explains, in one short box, where the photo goes (below) and asks for a
   yes. Nothing is sent before that yes.
2. After the yes: a progress line (queued → starting the GPU → dressing → building → ready). The
   person can leave the tab; the result waits in their account.
3. Ready: their model stands on the floor disc, scaled to their saved height, and turns like the twin.
4. "Wearing this piece" (optional): the same, but the photo is first dressed in the selected piece
   with our try-on engine, so the model wears it. The try-on does not know sizes, so a dressed model
   belongs to the **product**, not the size: switching M → L reuses it, and sizes are compared in the
   fit map only. The label says the piece, never a size.
5. "Delete my 3D models" sits with the existing photo and profile delete controls.

## Goals

- One front, full-length photo → a textured (coloured) 3D model of that person within about 2
  minutes, viewable on phone and desktop.
- Optionally wearing a Coded Fit top or bottom (try-on first, then 3D).
- Every part commercially usable; the customer's photo goes only to Coded Fit's own engine.

## Non-goals

- Posable or animated avatars (no skeleton, no walking).
- Exact sizing from the 3D model. Sizes still come from measurements and the size chart.
- A fit map painted on the photo model (it stays on the measurement twin).
- Multi-photo or video scanning.

## Anti-goals (a failure even if it "works")

- Any non-commercial component anywhere in the pipeline (the rule already applied to FASHN's parser).
- A customer's photo sent to an outside AI company, or kept on the GPU server after the job.
- Making a 3D model of someone from a photo they uploaded of another person. The website only ever
  uses the signed-in customer's own saved profile photo, and the 3D consent asks them to confirm the
  photo is of themselves. (No face-matching: there is no commercially licensed model for it that
  would justify the extra scan, and the store does not hold identity documents to match against.)
- A spinner that never ends: every job finishes as ready or as a clear failure.

## Constraints

- **Hardware.** The owner's laptop GPU (RTX 4060, 8 GB) cannot run the model. TRELLIS.2 needs ≥ 24 GB
  and Linux. It runs on a **rented GPU pod** (a rented machine with its own disk) the owner pays for
  (owner's choice). The owner picks the provider and creates the account; the engine is a Docker
  image so any provider works. Weights live on the pod's persistent volume and download once.
  Serverless (scale-to-zero) GPU endpoints are not used: requests land on whichever worker is up,
  so the job folder is lost; every new worker downloads tens of GB of weights again; and their job
  queues keep the photo for a while, which breaks the privacy promise.
- **The engine's code builds on `feat/fit-engine-focus`** (the try-on engine, its MediaPipe
  segmenter `parse.py`, and `LICENSES.md` are there, not on `main`).
- **Licences.** TRELLIS.2 code and weights: MIT. Its default extras are not all commercial:
  - `nvdiffrast` / `nvdiffrec` (texture baking): NVIDIA Source Code License, research only → **not
    installed**. Colours come from the model's own per-voxel output (vertex colours) instead.
  - `RMBG-2.0` (background removal): CC BY-NC → **not installed**. The cut-out comes from the photo
    scan the site already makes (MediaPipe, Apache-2.0), and the try-on output is re-cut with the
    MediaPipe segmenter already in `fit-engine` (Apache-2.0).
  - DINOv3 (image encoder): Meta's DINOv3 License has no non-commercial clause; it asks for
    compliance with privacy law and, if the weights are passed on, a copy of the licence (we do not
    pass them on). Gated on Hugging Face with **manual** approval, so the owner asks early, and reads
    and accepts the terms with their own account.
  - FlexGEMM, o-voxel: MIT (LICENSE files read, 2026-12-15).
  - CuMesh: its own code is MIT, but it compiles in `cubvh`, which ships NVIDIA's instant-ngp licence
    (research or evaluation only) → **not installed**. TRELLIS.2 only needs it to close small holes
    and to bake textures; we close holes ourselves and do not bake.
  - Every part and its licence goes into `fit-engine/LICENSES.md`. A part whose licence is not
    confirmed commercial is not installed.
- **Privacy.** The page currently promises the photo is analysed in the browser and not sent to any
  AI. Making a 3D model needs the photo on our own GPU engine, so the copy and consent change (below).
- **No new web runtime dependency.** The viewer uses three.js 0.170 and its bundled `GLTFLoader`.

## Approaches considered

1. **Rented GPU server running TRELLIS.2 (picked by the owner).** Best quality of the commercially
   usable models; photos stay with Coded Fit. Costs GPU rent and a Linux setup.
2. Paid 3D API (Meshy, Tripo and similar). Fastest to build, but customers' photos go to an outside
   company and every model costs money.
3. A small model on the laptop (8 GB). Free, but people come out blob-like and the laptop must be on.
4. Human-specific avatar models (LHM, IDOL, DiGS-Avatar). Better bodies and posable, but they rely on
   SMPL-X and weights that are not cleared for commercial use. Ruled out by the licence rule.

## Design

### Phase 0: spike, the go/no-go gate

Before any product code, on a rented ≥ 24 GB Linux GPU, with the owner's own photo. **The owner
rents the pod and gives the builder SSH access; the builder runs the spike** (owner's choice). The
owner prepares: the pod (Linux, CUDA, ≥ 24 GB GPU, ≥ 100 GB persistent volume), SSH access for the
builder, and a Hugging Face token whose account has accepted the DINOv3 terms, set on the pod as an
environment variable (never pasted into chat). The builder tells the owner when the spike is done so
they can stop the pod.


1. Install TRELLIS.2 **without** nvdiffrast, nvdiffrec and RMBG-2.0. If the image-to-3D path cannot
   run without them, stop and report.
2. Feed it the owner's cut-out; export a GLB with vertex colours, decimated for the web.
3. Also: owner's photo → `cfvton` try-on with one catalogue tee → re-cut → TRELLIS.2.
4. Record: time per stage on that GPU, GPU memory, cold-start time (weights load), GLB size, and the
   orientation/scale of the output.
5. Show the owner both models turning (screenshots or a short local viewer). **The owner decides
   whether the quality is good enough.** If not, stop and come back with alternatives.

**Checked before renting the pod (2026-12-15, on the laptop, without the model's weights):**
- As shipped, TRELLIS.2 cannot even be imported without nvdiffrast (`o_voxel/__init__.py` imports
  its texture baker). With that import removed, CuMesh replaced by a stub and RMBG's class replaced,
  the image-to-3D pipeline imports and builds with none of the excluded parts loaded, and it asks
  for no RMBG weights. Whether it then makes a good person is still the spike's question.
- Its sparse attention needs `flash-attn` or `xformers` (no plain PyTorch path); we use `xformers`
  (BSD-3), which has a ready wheel for torch 2.6 / CUDA 12.4.
- Output is Z up; the same swap TRELLIS.2 uses for GLB makes it Y up. Its colours are sRGB, while
  glTF vertex colours are read as linear: convert on export, or the person looks washed out.
- A stopped pod frees its GPU. If someone else rents it, the provider refuses to start the pod
  (RunPod: HTTP 400). The website then shows "The 3D engine couldn't start. Try again later." at
  once, not after ten minutes.

The spike's scripts are throwaway. Its findings (timings, orientation, any licence surprise) are
written into this document before the plan is finalised.

### Engine (GPU side), inside `fit-engine`

A new module next to the try-on (`cfvton`), served by the same FastAPI app pattern:

- `POST /avatar/jobs`: body `{ person: data-URL (RGBA cut-out), garment?: data-URL, area?: 'upper' |
  'lower' }` → `{ id }`. One job runs at a time; others queue.
- `GET /avatar/jobs/{id}` → `{ status: queued | dressing | building | ready | failed, error? }`.
- `GET /avatar/jobs/{id}/model` → the GLB (`model/gltf-binary`).
- `DELETE /avatar/jobs/{id}`: deletes everything for the job; also automatic 15 minutes after ready
  or failed. Nothing is written outside a temporary job folder.
- Every request needs `Authorization: Bearer <AVATAR_ENGINE_TOKEN>`; served over HTTPS only.
- Pipeline: (optional) try-on with the existing engine → MediaPipe cut-out → TRELLIS.2 → mesh with
  vertex colours → decimate to ≤ 200k triangles → GLB, Y up, feet at y = 0, facing +Z, height 1.0
  (the website scales it to the person's height).
- `GET /health` reports whether the 3D model is loaded, so the website can say "starting".
- A `Dockerfile` (Linux, CUDA) that bakes in the code but **not** weights; weights download on first
  start using the owner's Hugging Face token (for the gated DINOv3).
- Owner's test command: `python -m cfvton avatar <photo> <out.glb> [--garment <img>]`, for photos the
  owner has the right to use. This is how the owner "sends any photo" outside the website.

The async job API (not one long request) is so that cold starts and 1–2 minute runs survive proxies
that cut long requests.

### Backend (Node)

- Settings: `AVATAR_ENGINE_URL`, `AVATAR_ENGINE_TOKEN`. When unset, the feature is off and the API
  says so; the button is hidden.
- New model `AvatarJob`: user, optional product id, engine job id, status, error, file name,
  created/updated. Only the latest 3 ready models per person are kept; older ones are deleted.
- `POST /api/fit-profile/avatar` `{ productId? }`: requires sign-in, a saved photo, and
  `consent: true` (which includes "this photo is of me"); limited to 3 per person per day, one
  running job per person, and a store-wide daily cap (`AVATAR_DAILY_CAP`, default 30). If a ready
  model for the same product (or the plain one) exists, it is returned instead of a new job. It reads the
  person's **own** saved cut-out from disk (never an uploaded image), the product photo the same way
  the try-on does, sends them to the engine, and returns the job.
- A small in-process poller follows running jobs (every 5 s, give up after 10 minutes → failed),
  downloads the GLB into the private body folder (mode 0600, like the photo), then deletes the
  engine job. On server start, jobs left running are marked failed ("the server restarted").
- `GET /api/fit-profile/avatar` (list), `GET .../avatar/:id` (status), `GET .../avatar/:id/model`
  (the GLB, owner only, like `body-scan/:kind`), `DELETE .../avatar/:id`.
- Deleting the photo or the whole profile also deletes every avatar file and job.

### Website

- In `BodyTwin3D`'s stage: a "My 3D / Fit map" switch when the person has a ready model; "Make my
  3D" otherwise. "Wearing this piece" uses the product and size already selected in `FitPreview`.
- The model loads with `GLTFLoader` from the private endpoint (fetched with the sign-in token into
  a blob URL, as the cut-out is today), is scaled to `heightCm`, and uses the same lights, floor,
  orbit controls, buttons and disposal as the twin.
- Consent box, shown before the first job (and stored with the job as `consent: true`):
  "To make your 3D model, your saved photo is sent to Coded Fit's own 3D engine, which runs on a GPU
  server we rent. It is used only to build your model and is deleted from that server when the
  model is done. Your model is saved to your account, only you can see it, and you can delete it at
  any time." A checkbox: "This is a photo of me." Buttons: "Make my 3D" (enabled once ticked) /
  "Not now".
- The "Before you add a photo" list gains one line about the optional 3D model.
- States: not available (engine off), starting, working (with stage), ready, failed (message +
  "Try again"), daily limit reached.

### Cost control and when the GPU is on

- **The website starts and stops the pod itself** (owner's choice). When a job arrives and the
  engine's `/health` does not answer, the backend asks the GPU provider's API to start the pod
  (`GPU_PROVIDER_API_KEY`, `GPU_POD_ID`; one small provider-specific module, written for whichever
  provider the owner rents from, which must offer start/stop by API). A check every minute stops
  the pod after 20 minutes with no queued or running job, also after a backend restart.
- The first customer after a quiet spell waits a few extra minutes while the pod starts and loads
  the weights from its volume; the page says "Starting the 3D engine (a few minutes)…".
- 3 models per person per day, one at a time, one job on the GPU at a time, and a store-wide cap
  of 30 a day (a setting). One GPU making one model at a time handles roughly 30–60 an hour.

### Failure modes and what the person sees

| Case | Result |
|---|---|
| Engine not configured | No button; the twin works as today |
| Pod stopped | Backend starts it; "Starting the 3D engine (a few minutes)…"; job continues |
| Pod does not answer within 10 minutes of starting | Failed: "The 3D engine couldn't start. Try again later." |
| Photo with no clear full body | Failed: "We couldn't build a model from this photo. Try a new full-length photo." |
| Try-on fails for that piece | Failed with the try-on's message; "Make my 3D" without the piece still works |
| 10 minutes without a result once the engine is up | Failed: "This took too long. Try again." |
| Model file over 25 MB | Failed (engine decimates first; this is a guard) |

## Decided by the owner

- Photo → full 3D person, not only a mannequin from measurements.
- Runs on a rented GPU server (not a paid API, not the laptop).
- Only commercially usable parts (standing rule).
- The website starts the pod when a job comes and stops it after 20 idle minutes.
- The owner rents the pod and gives SSH access; the builder runs the Phase 0 spike.

## Calls I made (the owner can correct these)

- The website only uses the customer's own saved photo; arbitrary photos only through the owner's
  command line test.
- Phase 0 spike with the owner's photo is a hard gate before product code.
- Vertex colours instead of baked textures (licence), MediaPipe instead of RMBG (licence).
- Async job API, token auth, nothing kept on the GPU server after the job.
- Keep the latest 3 models per person; 3 per day; one at a time; 30 a day store-wide.
- A dressed model belongs to the product, not the size (the try-on cannot show sizes).
- "This is a photo of me" in the 3D consent; no face-matching.
- A rented pod with a persistent volume, never a serverless endpoint.
- The measurement twin stays as the fit map and fallback. Its paused browser checks are finished first.
- The 3D model is not posed or animated in this version.

## Left to the builder

- Which GPU provider and plan (the owner rents it; anything Linux, CUDA, ≥ 24 GB).
- Exact decimation target, GLB size, and camera framing once the spike shows real output.
- How `feat/3d-body-twin` and `feat/fit-engine-focus` are brought together for this work.
- Wording of progress messages beyond the ones above.

## Testing

- Engine: unit tests for the job queue, auth, cleanup and the GLB normaliser (orientation, feet at 0,
  height 1) with a tiny synthetic mesh; the TRELLIS.2 call itself is checked in the spike and in a
  manual run on the GPU server.
- Backend: tests for consent required, own-photo only, limits, one job at a time, restart recovery,
  delete cascades, and that the model endpoint is owner-only. The engine is replaced by a small fake
  HTTP server in tests.
- Website: the existing Node tests for pure helpers (scaling and framing the model); browser check
  of each state on a local backend with the fake engine, then once against the real GPU server.
