# Photo → 3D Person (Avatar) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in customer turns their own saved photo into a turnable 3D model of themselves (optionally wearing a Coded Fit piece), made by TRELLIS.2 on a rented GPU pod that the website starts and stops.

**Architecture:** The GPU side is `fit-engine` (Python, FastAPI): an async job API (`/avatar/jobs`) that optionally dresses the photo with the existing try-on engine, cuts the person out with MediaPipe, runs TRELLIS.2 and returns a normalised GLB. The backend (Node/Express) owns consent, limits, the pod's start/stop, polling and private storage, with its core in one dependency-injected service tested with fakes. The website adds a "My 3D" view and controls to the existing 3D twin stage and loads the GLB with three.js's `GLTFLoader`.

**Tech Stack:** Python 3 + PyTorch + FastAPI + trimesh (engine); Node 24 + Express + Mongoose, `node --test` (backend); Next.js 15 + React 19 + three.js 0.170, `node --test` (frontend); TRELLIS.2-4B on a Linux CUDA pod (≥ 24 GB).

**Spec:** `docs/superpowers/specs/2026-12-15-photo-avatar-design.md`

## Before you start

1. Finish plan `docs/superpowers/plans/2026-12-14-3d-body-twin.md` Task 3 (paused; see its ledger in `.superpowers/sdd/2026-12-14-3d-body-twin/progress.md`): the remaining browser checks and its final review. The twin is this feature's fit map and fallback.
2. Branch: `git switch -c feat/photo-avatar feat/3d-body-twin && git merge --no-ff feat/fit-engine-focus -m "merge: try-on engine (fit-engine-focus) into photo-avatar"`. The engine code below builds on `feat/fit-engine-focus` (try-on engine, `parse.py` segmenter, `LICENSES.md`). Expected: clean merge (the branches touch different folders).
3. **One deliberate change from the spec:** the spec asks for a Dockerfile. This plan instead installs the engine onto the pod's persistent volume with `fit-engine/pod/setup.sh` and points the provider's start command at `fit-engine/pod/start.sh`. A Docker image would need a container-registry account and a rebuild for every change. With a volume, the venv and weights survive stop/start, which the website's auto start/stop relies on. A Dockerfile can be added later without touching the API.
4. Engine tests run with the engine's venv: `"$USERPROFILE/coded-fit-engine/venv/Scripts/python.exe" -m pytest fit-engine/tests -q`.

## Global Constraints

- Commits: author `dhyeyptl10`, **no** `Co-Authored-By` trailer (owner's standing rule). Never force-push.
- Licence rule: no non-commercial component anywhere. Never install `nvdiffrast`, `nvdiffrec`, `CuMesh` (it compiles in `cubvh`, under NVIDIA's research-only instant-ngp licence), `RMBG-2.0`, or FASHN's human parser. Every new part and its licence goes into `fit-engine/LICENSES.md`; a part whose licence is not confirmed commercial is not installed.
- Privacy: the website only ever sends the signed-in customer's **own saved cut-out** (never an uploaded image). The engine deletes a job's folder when it is fetched/deleted and at most 15 minutes after it finishes; it writes nothing else to disk. Backend model files are stored like the body photo (private folder, mode `0600`), served only to their owner.
- Secrets (pod SSH, Hugging Face token, provider API key, engine token) are set by the owner on the pod / in `backend/.env`; never pasted into chat, never committed.
- Engine GLB contract: Y up, feet at y = 0, facing +Z, height 1.0, centred on x/z, vertex colours (RGBA), ≤ 200,000 triangles.
- Limits: 3 jobs per person per rolling 24 h; one active job per person; store-wide `AVATAR_DAILY_CAP` (default 30) per rolling 24 h; keep the latest 3 ready models per person; pod start allowance 10 min; work timeout 10 min after the job reaches the engine; idle stop after `AVATAR_IDLE_STOP_MINUTES` (default 20); model file ≤ 25 MB; backend polls every 5 s, browser every 4 s.
- Backend env: `AVATAR_ENGINE_URL`, `AVATAR_ENGINE_TOKEN`, `GPU_PROVIDER` (`none` or the rented provider), `GPU_PROVIDER_API_KEY`, `GPU_POD_ID`, `AVATAR_DAILY_CAP`, `AVATAR_IDLE_STOP_MINUTES`. Engine env: `AVATAR_ENGINE_TOKEN`, `HF_TOKEN`. Feature is off when `AVATAR_ENGINE_URL` is unset.
- Statuses (backend): `starting | queued | dressing | building | ready | failed`. Engine: `queued | dressing | building | ready | failed`.
- Copy (exact):
  - Consent: "To make your 3D model, your saved photo is sent to Coded Fit's own 3D engine, which runs on a GPU server we rent. It is used only to build your model and is deleted from that server when the model is done. Your model is saved to your account, only you can see it, and you can delete it at any time."
  - Checkbox "This is a photo of me." Buttons "Make my 3D" / "Not now". Toggle "My 3D" / "Fit map". Checkbox "Wearing: {product name}".
  - Progress: starting "Starting the 3D engine (a few minutes)…", queued "Waiting for the 3D engine…", dressing "Dressing your photo in the piece…", building "Building your 3D model…", ready "Your 3D model is ready."
  - Errors: no body "We couldn't build a model from this photo. Try a new full-length photo."; pod "The 3D engine couldn't start. Try again later."; timeout "This took too long. Try again."; restart "The server restarted. Try again."; consent "Please confirm the photo is of you and agree first."; no photo "Add a full-length photo first."; off "3D models aren't available right now."; busy "Your 3D model is already being made."; limit "You can make 3 models a day. Try again tomorrow."; store cap "Lots of people are making 3D models today. Try again tomorrow."; piece "This piece can't be shown on a 3D model yet."; too large "This model came out too large. Try again."
- No new web runtime dependency (`GLTFLoader` from `three/addons/loaders/GLTFLoader.js`).

## Review Focus

1. A customer replaces or deletes their photo while models exist → every model of the old photo is deleted (files and records). Checked by the curl sequence in Task 6.
2. The backend restarts mid-job → that job ends as failed with the restart message, and the pod is still stopped after the idle time. Tests in Task 5 (`recover` and idle-after-recover).
3. Two tabs press "Make my 3D" at the same moment → exactly one job. Test in Task 5 (concurrent requests).
4. The pod's public address is hit without the token → 401 on every route including `/health`. Test in Task 3.
5. Leaving the page or switching product while a job runs or a model loads → no updates after unmount, blob URL revoked, GLB geometry/materials disposed, no console errors. Browser check in Task 8.

---

### Task 1: Spike on the rented pod (go/no-go gate)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-15-photo-avatar-design.md` (a "Spike findings" section)
- Throwaway scripts live only on the pod (`/workspace/spike/`), never committed.

**Interfaces:**
- Produces (in the spec's "Spike findings"): provider name and its start/stop API doc link; the TRELLIS.2 calls that turn an RGBA image into vertices, faces and per-vertex base colour **without nvdiffrast**; source axes (`up`, `front`) of the output; timings per stage and cold start; GPU memory peak; raw and decimated GLB sizes; licence files confirmed for CuMesh, FlexGEMM, o-voxel, DINOv3; the owner's verdict.

- [ ] **Step 1: Owner prerequisites (ask once, wait).** The owner: rents a Linux pod (CUDA 12.x, ≥ 24 GB GPU, ≥ 100 GB persistent volume at `/workspace`) from a provider with start/stop by API; accepts the DINOv3 terms on Hugging Face with their account; sets `HF_TOKEN` on the pod; gives SSH access. Record the provider name.
- [ ] **Step 2: Install without the non-commercial parts.** Clone `microsoft/TRELLIS.2` into `/workspace/spike`; install its requirements **excluding** `nvdiffrast`, `nvdiffrec` and the RMBG model; read the LICENSE file of CuMesh, FlexGEMM, o-voxel and DINOv3's licence. Expected: the image-to-3D pipeline imports and loads `microsoft/TRELLIS.2-4B`. If it cannot run without the excluded parts, stop: report to the owner, do not continue the plan.
- [ ] **Step 3: Owner's photo, plain.** Copy the owner's own photo (the one they shared for the try-on test; it lives outside the repo and is never committed) to the pod; cut out the main person with fit-engine's `compose.focus_box` + `parse.Segmenter` (the photo has a second person); run TRELLIS.2; extract a mesh with per-vertex base colour from the model's own output; save GLB with trimesh. Expected: a GLB that opens and shows a coloured person.
- [ ] **Step 4: Owner's photo, dressed.** Dress the photo with one catalogue tee (`frontend/public/images/catalog/slate-pocket-tee.jpg`) using `cfvton` on the pod, re-cut, TRELLIS.2, GLB. Expected: the model wears the tee.
- [ ] **Step 5: Measure and show.** Record everything in "Produces" above; render both GLBs turning (screenshots from 4 sides) and show the owner. Delete the owner's photo and outputs from the pod. Tell the owner the pod can be stopped.
- [ ] **Step 6: Gate.** Owner says the quality is good enough → write "Spike findings" into the spec and commit (`docs: photo avatar spike findings`). Otherwise stop the plan and report.

### Task 2: Engine: job queue and mesh normaliser (CPU only)

**Files:**
- Create: `fit-engine/cfvton/avatar_jobs.py`, `fit-engine/cfvton/avatar_mesh.py`
- Test: `fit-engine/tests/test_avatar.py`
- Modify: `fit-engine/requirements.txt` (`trimesh`, `fast-simplification`, `httpx`), `fit-engine/setup.ps1` (install them), `fit-engine/LICENSES.md` (trimesh MIT, fast-simplification MIT, httpx BSD-3)

**Interfaces:**
- Produces:
  - `@dataclass class Job: id: str; folder: Path; person: Image.Image; garment: Image.Image | None; area: str | None; status: str; error: str | None; created: float; finished: float | None`
  - `class JobQueue(root: Path, run: Callable[[Job, Callable[[str], None]], bytes], keep_seconds: int = 900, clock: Callable[[], float] = time.time)` with `submit(person, garment=None, area=None) -> str`, `status(id) -> dict | None` (`{'status', 'error'}`), `model(id) -> bytes | None`, `delete(id) -> bool`, `sweep() -> int`, `work_once() -> bool`, `start() -> None` (daemon worker thread calling `work_once` and `sweep`). `run` gets the job and a `report(stage)` callback (`'dressing'` / `'building'`) and returns GLB bytes; an exception fails the job with `str(exc)`. The GLB is written to `job.folder / 'model.glb'`.
  - `normalise(mesh: trimesh.Trimesh, up: str, front: str, max_faces: int = 200_000) -> trimesh.Trimesh` (`up`/`front` like `'+z'`, `'-y'`; result per the GLB contract) and `to_glb(mesh: trimesh.Trimesh) -> bytes`.

- [ ] **Step 1: Write the failing tests** in `test_avatar.py`:
  - `test_normalise_stands_the_mesh_up`: `trimesh.creation.box((0.2, 0.1, 0.5))` with vertex colours, `normalise(m, up='+z', front='+y')` → bounds y min ≈ 0 and max ≈ 1 (±1e-6), x and z centred (|centre| < 1e-6), x extent ≈ 0.4.
  - `test_normalise_decimates_and_keeps_colour`: `icosphere(subdivisions=6)` with colours, `max_faces=5000` → `len(faces) <= 5000`, `visual.vertex_colors.shape[1] == 4`.
  - `test_glb_round_trip`: `trimesh.load(io.BytesIO(to_glb(m)), file_type='glb', force='mesh')` has the same vertex count, and its colours converted back to sRGB match within 1/255.
  - `test_glb_colours_are_linear`: an sRGB vertex colour (0.8, 0.2, 0.1) is stored in `COLOR_0` as its linear value (±0.002), because glTF and three.js read vertex colours as linear.
  - `test_small_holes_are_closed`: a sphere with one small and one large hole → the small one is closed, the large one stays, winding stays consistent.
  - `test_job_runs_and_reports_stages`: a fake `run` reporting `'dressing'`, `'building'` and returning `b'glb'` → after `work_once()`, `status(id) == {'status': 'ready', 'error': None}`, `model(id) == b'glb'`; stages were visible to `status` during the run (record them from inside `run`).
  - `test_failed_job_keeps_the_message`: `run` raises `ValueError('no body')` → `{'status': 'failed', 'error': 'no body'}`, `model(id) is None`.
  - `test_jobs_run_one_at_a_time_in_order`: two submits; first `work_once()` runs the first only.
  - `test_delete_and_sweep_remove_the_folder`: `delete(id)` removes `root/id`; a finished job is swept when `clock` passes `keep_seconds`; `status` then returns `None`.
- [ ] **Step 2: Run and see them fail.** Run: `"$USERPROFILE/coded-fit-engine/venv/Scripts/python.exe" -m pytest fit-engine/tests/test_avatar.py -q`. Expected: FAIL (`ModuleNotFoundError: cfvton.avatar_jobs`), after `pip install trimesh fast-simplification httpx` into the venv.
- [ ] **Step 3: Implement** `avatar_jobs.py` (a `threading.Lock` around the dict; ids `secrets.token_hex(16)`; `shutil.rmtree` for cleanup) and `avatar_mesh.py` (rotate `up`→+Y and `front`→+Z, translate min-y to 0 and x/z centre to 0, scale height to 1, `simplify_quadric_decimation` when over `max_faces`, close boundary loops up to 3% of the height with a fan, export a GLB whose `COLOR_0` is **linear**, 16 bit).
- [ ] **Step 4: Run and see them pass.** Same command → all pass; then the whole engine suite → all pass.
- [ ] **Step 5: Commit** `git add fit-engine/cfvton/avatar_jobs.py fit-engine/cfvton/avatar_mesh.py fit-engine/tests/test_avatar.py fit-engine/requirements.txt fit-engine/setup.ps1 fit-engine/LICENSES.md && git commit -m "feat(avatar): engine job queue and GLB normaliser"`

### Task 3: Engine: pipeline, HTTP API, token, CLI, pod scripts

**Files:**
- Create: `fit-engine/cfvton/avatar.py` (pipeline), `fit-engine/cfvton/avatar_model.py` (TRELLIS.2 adapter), `fit-engine/pod/setup.sh`, `fit-engine/pod/start.sh`
- Modify: `fit-engine/cfvton/server.py`, `fit-engine/cfvton/__main__.py`, `fit-engine/README.md`, `fit-engine/LICENSES.md` (TRELLIS.2, DINOv3, CuMesh, FlexGEMM, o-voxel as confirmed in Task 1)
- Test: `fit-engine/tests/test_avatar_api.py`

**Interfaces:**
- Consumes: Task 2's `JobQueue`, `normalise`, `to_glb`; `parse.Segmenter`, `parse.BACKGROUND`; `engine.Engine.tryon`; Task 1's findings (TRELLIS.2 calls, source axes).
- Produces:
  - `class ImageTo3D: __init__(self) ; __call__(self, rgba: Image.Image) -> trimesh.Trimesh` (vertex colours; source axes as Task 1 found). GPU only.
  - `make_avatar(person: Image.Image, garment: Image.Image | None, area: str | None, *, tryon, image_to_3d, segment, report) -> bytes` where `tryon(person_rgb, garment, category) -> Image`, `segment(rgb_array) -> class map`, `image_to_3d(rgba) -> Trimesh`. Without a garment and with an alpha channel, the person's own alpha is used (no segmentation). Fewer than 2% person pixels → `ValueError("We couldn't build a model from this photo. Try a new full-length photo.")`. Ends with `to_glb(normalise(mesh, up, front))`.
  - HTTP: `POST /avatar/jobs {person, garment?, area?}` → `{id}` (400 on unreadable image or `area` not in `upper`/`lower`); `GET /avatar/jobs/{id}` → `{status, error}` (404 unknown); `GET /avatar/jobs/{id}/model` → `model/gltf-binary` (404 unless ready); `DELETE /avatar/jobs/{id}` → `{deleted: true}`. When env `AVATAR_ENGINE_TOKEN` is set, **every** route (including `/health` and `/tryon`) requires `Authorization: Bearer <token>`, else 401. `/health` adds `avatar: bool` (3D model loaded).
  - CLI: `python -m cfvton avatar <photo> <out.glb> [--garment <img>] [--area upper|lower]`; `python -m cfvton serve --host 0.0.0.0` (new `--host`, default `127.0.0.1`).

- [ ] **Step 1: Write the failing tests** (`fastapi.testclient.TestClient`; the app's queue and models replaced by fakes through a small `server.configure_avatar(queue)` hook):
  - `test_every_route_needs_the_token`: with `AVATAR_ENGINE_TOKEN=t`, `GET /health`, `POST /avatar/jobs`, `POST /tryon` → 401 without header; `GET /health` with `Bearer t` → 200.
  - `test_job_flow`: POST a small RGBA PNG data URL → id; `work_once()`; GET status → ready; GET model → bytes equal to the fake's; DELETE → later status 404.
  - `test_bad_input_is_400`: unreadable data URL → 400; `area='overall'` → 400.
  - `test_pipeline_dresses_then_builds`: `make_avatar` with fake `tryon`/`segment`/`image_to_3d`, a garment and `area='upper'` → `tryon` called with category `'tops'`; `image_to_3d` gets an RGBA whose alpha is 0 where `segment` said background; reported stages `['dressing', 'building']`.
  - `test_pipeline_uses_the_cutout_alpha`: no garment, RGBA person → `segment` not called; stages `['building']`.
  - `test_no_person_fails_clearly`: `segment` returns all background → `ValueError` with the exact no-body copy.
- [ ] **Step 2: Run and see them fail.** Run: `... -m pytest fit-engine/tests/test_avatar_api.py -q`. Expected: FAIL (no `/avatar` routes, no `cfvton.avatar`).
- [ ] **Step 3: Implement** the token dependency, routes, `make_avatar`, `ImageTo3D` (from Task 1's findings), the CLI, and `pod/setup.sh` (venv and weights under `/workspace/coded-fit`, never the excluded packages; prints what it installed) and `pod/start.sh` (`python -m cfvton serve --host 0.0.0.0 --port 7861`, for the provider's start command). The server loads `ImageTo3D` in the same background thread as the try-on engine; `/health.avatar` reflects it.
- [ ] **Step 4: Run and see them pass.** Engine suite → all pass.
- [ ] **Step 5: On the pod.** Run `pod/setup.sh`, set the provider's start command to `pod/start.sh`, restart the pod. Then from the laptop: `curl -H "Authorization: Bearer $T" $URL/health` → `ready: true, avatar: true`; submit the owner's cut-out with the CLI against the pod or with curl → ready within 5 minutes; GLB ≤ 25 MB opens with the right way up. Delete the test output on the pod.
- [ ] **Step 6: Commit** `git add fit-engine && git commit -m "feat(avatar): engine pipeline, job API and pod scripts"`

### Task 4: Backend: engine client and pod control

**Files:**
- Create: `backend/services/avatarEngine.js`, `backend/services/gpuPod.js`, `backend/tests/avatarEngine.test.js`, `backend/tests/gpuPod.test.js`
- Modify: `backend/package.json` (`"test": "node --test \"tests/**/*.test.js\""`), `backend/services/localTryOnService.js` (export `garmentDataUrl`), `backend/.env.example` (the backend env names above, explained)

**Interfaces:**
- Produces:
  - `class EngineError extends Error { status: number }`
  - `createEngineClient({ url, token, fetch = globalThis.fetch }) → { health(): Promise<{ up: boolean, ready: boolean }>, createJob({ person, garment, area }): Promise<string>, status(id): Promise<{ status, error }>, model(id): Promise<Buffer>, remove(id): Promise<void> }`. Every call sends `Authorization: Bearer <token>`; `health` never throws (network error → `{ up: false, ready: false }`, `ready` = `ready && avatar` from `/health`); other non-2xx → `EngineError(detail || 'The 3D engine failed.', status)`; timeouts 10 s (model download 60 s).
  - `createPodControl({ provider, apiKey, podId, fetch = globalThis.fetch }) → { enabled: boolean, start(): Promise<void>, stop(): Promise<void> }`. `provider: 'none'` (or missing key/pod id) → `enabled: false`, no-ops. One adapter for the provider recorded in Task 1, calling its documented start/stop endpoints with the API key.

- [ ] **Step 1: Write the failing tests** (`node:test`, a real `http.createServer` on port 0 as the fake engine; for the pod, an injected `fetch` that records calls):
  - `engine client sends the token`, `health is down when nothing listens` (closed port → `{ up: false, ready: false }`), `health needs the 3D model loaded` (`{ready: true, avatar: false}` → `ready: false`), `createJob posts the images` (body has `person`, `garment`, `area`; returns the id), `errors carry the engine's detail` (400 `{detail: 'x'}` → `EngineError('x', 400)`), `model returns the bytes`.
  - `pod control is off without a provider`, `pod control calls start and stop` (method, URL with the pod id, auth header as the provider's docs say).
- [ ] **Step 2: Run and see them fail.** Run: `cd backend && npm test`. Expected: FAIL (`Cannot find module '../services/avatarEngine'`).
- [ ] **Step 3: Implement** both modules and the `garmentDataUrl` export.
- [ ] **Step 4: Run and see them pass.** `cd backend && npm test` → all pass.
- [ ] **Step 5: Commit** `git add backend/services/avatarEngine.js backend/services/gpuPod.js backend/tests backend/package.json backend/services/localTryOnService.js backend/.env.example && git commit -m "feat(avatar): backend engine client and GPU pod control"`

### Task 5: Backend: the avatar service (consent, limits, pod, polling, storage)

**Files:**
- Create: `backend/services/avatarService.js`, `backend/tests/avatarService.test.js`

**Interfaces:**
- Consumes: Task 4's client and pod control (fakes in tests).
- Produces:
  - `class AvatarError extends Error { code: string; status: number }` with codes and statuses: `consent` 400, `no-photo` 400, `off` 503, `busy` 409, `limit` 429, `store-cap` 429, `piece` 400; messages = the copy in Global Constraints.
  - `createAvatarService({ store, engine, pod, files, inputs, clock = Date.now, limits = { perUser: 3, storeCap: 30, keep: 3 }, timeouts = { podStartMs: 600000, workMs: 600000, idleStopMs: 1200000 } })` →
    - `request(userId, { productId = null, consent }) → Promise<job>`
    - `tick() → Promise<void>` (one polling round)
    - `recover() → Promise<number>` (active jobs → failed with the restart copy)
    - `list(userId)`, `get(userId, id)` (null unless own), `modelPath(userId, id)` (null unless own and ready), `remove(userId, id)`, `removeAll(userId)`
  - Injected shapes: `store = { create(doc) → doc with id, update(id, patch), get(id), list({ userId?, statuses?, since? }), remove(id) }`; `files = { save(name, buffer), remove(name), path(name) }`; `inputs = { cutout(userId) → dataUrl | null, garment(productId) → { image, area } | null }`. A job doc: `{ id, userId, productId, status, error, engineId, fileName, consentAt, createdAt, startedAt, submittedAt, finishedAt }` (`consentAt` records the yes given in the request).
  - Rules: an off engine (`engine` null) → `off`. A ready job for the same `(userId, productId)` is returned instead of a new one. A new job is `queued` and submitted straight away when `engine.health()` is ready; otherwise `starting` (pod `start()` once per wake-up). `ready` stores `<id>.glb` via `files` (> 25 MB → failed, too-large copy), removes the engine job, and deletes the person's older ready models beyond `keep`. Per-user and store-wide counts use jobs created in the last 24 h. An in-process per-user lock makes concurrent `request` calls for one person yield one job and one `busy`. Idle stop: `pod.stop()` once no job has been active for `idleStopMs` (clock starts at service creation, so it also stops after `recover`).

- [ ] **Step 1: Write the failing tests** (in-memory `store`/`files`, fake `engine` and `pod` with call logs, a movable `clock`):
  - `needs consent`, `needs a saved photo`, `is off without an engine`, `a piece without a garment photo is refused` (`inputs.garment` → null),
  - `a refused pod start fails at once` (`pod.start()` rejects, e.g. the GPU was rented by someone else → the job is `failed` with the pod copy on the next tick, not after the 10-minute wait),
  - `one job at a time per person`, `concurrent requests make one job` (`Promise.allSettled` of two `request`s → one fulfilled, one `busy`),
  - `three a day per person` (4th → `limit`; after `clock` + 24 h → allowed), `store-wide cap` (30 across users → `store-cap`),
  - `reuses a ready model for the same piece`,
  - `happy path`: engine ready → `queued` with `engineId`; ticks map engine `dressing`→`building`→`ready`; file saved, `engine.remove` called, job `ready` with `fileName`,
  - `starts the pod when the engine is down` (job `starting`, `pod.start` once over several ticks; engine comes up → submitted), `gives up if the pod never answers` (clock + 10 min → failed, pod copy),
  - `times out slow work` (submitted + 10 min → failed, timeout copy, `engine.remove` called), `passes the engine's failure on`, `refuses an oversized model`,
  - `keeps the latest three models` (4th ready → oldest file and record removed),
  - `stops the idle pod` (no active job for 20 min → `pod.stop` once; not while a job is active), `recover fails running jobs and still stops the pod later`,
  - `only the owner sees a job` (`get`/`modelPath` for another user → null), `removeAll deletes files, records and engine jobs`.
- [ ] **Step 2: Run and see them fail.** `cd backend && npm test` → FAIL (`Cannot find module '../services/avatarService'`).
- [ ] **Step 3: Implement** `avatarService.js`.
- [ ] **Step 4: Run and see them pass.** `cd backend && npm test` → all pass.
- [ ] **Step 5: Commit** `git add backend/services/avatarService.js backend/tests/avatarService.test.js && git commit -m "feat(avatar): avatar service with consent, limits and pod control"`

### Task 6: Backend: model, routes, ticker and deletes

**Files:**
- Create: `backend/models/AvatarJob.js`, `backend/services/avatarStore.js` (Mongo adapter of `store`), `backend/services/avatarRuntime.js` (builds the service from env; `files` in `<bodyDir>/avatars`, mode `0600`; `inputs` from `FitProfile.photo.cutoutFile` and `Product` + category slug → `upper` for tops/jackets, `lower` for `trousers|denim|trousers-denim`, else null, image via `garmentDataUrl`), `backend/controllers/avatarController.js`, `backend/scripts/fakeAvatarEngine.js` (the engine API with a canned GLB; `FAKE_AVATAR=fail|slow` for error paths), `backend/tests/fixtures/avatar.glb` (a coloured box made with Task 2's `normalise` + `to_glb`, a few KB)
- Modify: `backend/routes/index.js`, `backend/controllers/fitProfileController.js` (`saveBodyScan` replacing a photo, `deleteBodyScan`, `deleteFitProfile` → `removeAll(userId)`), `backend/server.js` (when configured: `recover()` on boot, `tick()` every 5 s, unref'd), `backend/utils/validateEnv.js` (the new vars optional; `AVATAR_ENGINE_TOKEN` required when `AVATAR_ENGINE_URL` is set)

**Interfaces:**
- Consumes: Task 5's service; `protect`; `ownFile`/`bodyDir` patterns from `fitProfileController.js`.
- Produces (all `protect`ed; JSON `{ success, data }` like the other routes):
  - `POST /api/fit-profile/avatar` `{ productId?, consent }` → `{ job }` (AvatarError → its status and message)
  - `GET /api/fit-profile/avatar` → `{ jobs, available }` (`available` = engine configured)
  - `GET /api/fit-profile/avatar/:id` → `{ job }` (404 unless own)
  - `GET /api/fit-profile/avatar/:id/model` → the GLB, `Content-Type: model/gltf-binary`, `Cache-Control: private, no-store` (404 unless own and ready)
  - `DELETE /api/fit-profile/avatar/:id`, `DELETE /api/fit-profile/avatar` → `{ deleted }`
  - Job JSON: `{ id, productId, status, error, createdAt, finishedAt }` (never file names or engine ids).

- [ ] **Step 1: Make the fixture** with the engine venv: a 0.4 × 1.8 × 0.25 box, coloured, through `normalise(..., up='+y', front='+z')` and `to_glb` → `backend/tests/fixtures/avatar.glb`.
- [ ] **Step 2: Wire** the model, store, runtime, controller, routes, ticker and deletes.
- [ ] **Step 3: Check against the fake engine** (local Mongo; `node backend/scripts/fakeAvatarEngine.js` on 7862; `AVATAR_ENGINE_URL=http://127.0.0.1:7862`, `AVATAR_ENGINE_TOKEN=local-test`, `GPU_PROVIDER=none` in `backend/.env`), with a local test account that has a saved photo (see Task 8 Step 1 for which photo):
  - POST without `consent` → 400 consent copy; with it → `queued`; within ~10 s GET → `ready`; GET model → 200 `model/gltf-binary`, bytes equal the fixture.
  - Another user's token on that id → 404.
  - Three more POSTs for other pieces/limits → 4th in 24 h → 429 limit copy.
  - Re-upload the photo (or `DELETE /fit-profile/body-scan`) → `GET /fit-profile/avatar` lists no jobs and `<bodyDir>/avatars` holds none of that user's files (Review Focus 1).
  - Restart the backend during a `FAKE_AVATAR=slow` job → that job is `failed` with the restart copy (Review Focus 2).
  - `cd backend && npm test` → all pass.
- [ ] **Step 4: Commit** `git add backend && git commit -m "feat(avatar): avatar routes, storage and background polling"`

### Task 7: Website: API, helpers and the "My 3D" view

**Files:**
- Create: `frontend/lib/bodyTwin/avatar.ts`, `frontend/lib/bodyTwin/avatar.test.mjs`, `frontend/components/visualizer/AvatarControls.tsx`
- Modify: `frontend/services/api.ts`, `frontend/components/visualizer/BodyTwin3D.tsx`, `frontend/components/visualizer/ScanFlow.tsx` (one line in "Before you add a photo": "You can also make a 3D model of yourself from it, on our own 3D engine; only if you ask."), `frontend/app/visualizer/page.tsx` (privacy section: "Delete my 3D models")

**Interfaces:**
- Consumes: Task 6 routes.
- Produces:
  - `api.ts`: `type AvatarStatus = 'starting' | 'queued' | 'dressing' | 'building' | 'ready' | 'failed'`; `interface AvatarJob { id: string; productId: string | null; status: AvatarStatus; error: string | null; createdAt: string; finishedAt: string | null }`; `api.avatars(): Promise<{ jobs: AvatarJob[]; available: boolean }>`, `api.makeAvatar(body: { productId?: string; consent: true }): Promise<{ job: AvatarJob }>`, `api.avatar(id)`, `api.avatarModel(id): Promise<string>` (blob URL, same pattern as `privateImage`), `api.deleteAvatar(id)`, `api.deleteAvatars()`.
  - `avatar.ts`: `frameAvatar(box: { min: [number, number, number]; max: [number, number, number] }, heightCm: number): { scale: number; position: [number, number, number] }` (after `scale` then `position`, feet at y = 0, centred x/z, height = `heightCm / 100`; `heightCm` outside 120–220 or not finite → 178), `stageText(job: AvatarJob): string` (Global Constraints copy; failed → `job.error`), `isActive(status): boolean`.
  - `AvatarControls` props `{ product: StoreProduct | null; onModel: (url: string | null) => void }`: loads `api.avatars()`; hidden when `available` is false; consent box (copy, checkbox, "Make my 3D" enabled once ticked, "Not now") the first time per page visit; "Wearing: {product name}" checkbox when a product is selected; progress line from `stageText`, polling every 4 s while active, stopped on unmount and product change; picks the ready model for the selected product (when wearing) or the plain one, fetches its blob URL, calls `onModel`, revokes the previous URL.
  - `BodyTwin3D`: when it has a model URL, the look toggle becomes "My 3D" / "Fit map"; "My 3D" hides the twin figures and shows the GLB (`GLTFLoader`, materials `MeshStandardMaterial` with `vertexColors`, placed by `frameAvatar`, shadows on); disposed with `disposeTree` on change/unmount; "Fit map" shows the twin as today.

- [ ] **Step 1: Write the failing tests** in `avatar.test.mjs`:
  - `frames the model to the person's height`: box min `[-0.3, 0, -0.1]` max `[0.3, 1, 0.1]`, 178 → `scale` 1.78, `position` `[0, 0, 0]`; box min `[0.1, -0.5, 0]` max `[0.5, 0.5, 0.2]`, 160 → after transform min y 0, max y 1.6, x and z centred (±1e-9).
  - `bad heights fall back`: 0, NaN, 300 → height 1.78.
  - `stage text`: each status → its exact copy; failed → the job's error.
- [ ] **Step 2: Run and see them fail.** `cd frontend && npm test` → FAIL (`Cannot find module './avatar.ts'`).
- [ ] **Step 3: Implement** `avatar.ts`, the API methods, `AvatarControls`, the `BodyTwin3D` view, the ScanFlow line and the delete control.
- [ ] **Step 4: Run and see them pass.** `cd frontend && npm test && npm run typecheck` → clean.
- [ ] **Step 5: Commit** `git add frontend && git commit -m "feat(avatar): My 3D view and controls on the fit page"`

### Task 8: Local end-to-end with the fake engine

**Files:** none new (fixes only, each with a test where one can be written first).

- [ ] **Step 1:** Backend with the fake engine (Task 6 settings), frontend dev server, the local test account with measurements **and a saved photo**, added through the photo flow on localhost. Use the owner's own photo (with their OK) or a full-length image already in `frontend/public/images`. Never use a customer's photo. The fake engine ignores the picture, so any full-length photo the scan accepts will do.
- [ ] **Step 2: Browser checks**, each compared with the spec:
  - Engine unset → no 3D controls; the twin works as before.
  - Consent box text, checkbox gating the button, "Not now".
  - Progress lines in order; "My 3D" shows the fixture box standing on the floor at the profile's height; toggle to "Fit map" and back.
  - "Wearing: …" with a tee → a second model; switching size keeps it (no new job).
  - `FAKE_AVATAR=fail` → the no-body copy and "Make my 3D" again; daily limit → the limit copy.
  - "Delete my 3D models" → the view returns to the twin.
  - Review Focus 5: switch product and leave the page mid-job and mid-load → no console errors, no requests after leaving.
  - Phone width (375 px) usable.
- [ ] **Step 3:** `cd backend && npm test`, `cd frontend && npm test && npm run typecheck`, engine suite → all pass. Commit any fixes (`fix(avatar): …`).

### Task 9: Real pod end-to-end

**Files:** `fit-engine/README.md` (an "Avatar on a GPU pod" section: setup, start command, env, start/stop, costs to watch)

- [ ] **Step 1:** The owner sets `AVATAR_ENGINE_URL`, `AVATAR_ENGINE_TOKEN`, `GPU_PROVIDER`, `GPU_PROVIDER_API_KEY`, `GPU_POD_ID` in `backend/.env` and the same token on the pod (owner types the secrets).
- [ ] **Step 2:** Pod stopped → "Make my 3D" on localhost → "Starting the 3D engine (a few minutes)…" → ready; the model is the test photo's person, the right way up, at the profile height. Record the total time.
- [ ] **Step 3:** With `AVATAR_IDLE_STOP_MINUTES=2` temporarily, confirm the backend stops the pod (provider console shows it stopped); restore 20.
- [ ] **Step 4:** Confirm nothing is left in the pod's job folder; write the README section; commit `docs(avatar): running the 3D engine on a GPU pod`.
