# Dataset guide: how to shoot and organise it

This is what your own model learns from. Quality here decides quality of the model.
Give this page to whoever shoots and labels the photos.

## What one product needs

1. **One product photo** (`product.jpg`)
   - Flat-lay or ghost mannequin, **front side**, garment fully visible, not cut off.
   - Plain white or light-grey background, no props, soft even light, no hard shadows.
   - Ironed: no wrinkles or folds that are not part of the design.
   - Shorter side at least **768 px** (1500+ recommended). Sharp: the fabric texture must be visible.
2. **1 to 5 photos of a model wearing it** (`model_01.jpg`, `model_02.jpg`, …)
   - Portrait (taller than wide), knees-up or full body, **front-facing** or slightly turned.
   - Plain background, good light, the whole garment visible (no crossed arms over it, no bag straps).
   - Different poses across photos: arms down, one hand in pocket, slight turn.
   - Longer side at least **1024 px** (2000+ recommended).
   - The model wears the garment the way a customer would (tucked/untucked as designed).
3. **`info.json`**: category, size chart, and who wears which size in which photo.

## Folder layout

```
dataset/
  models.json
  shirts/
    oxford-white/
      product.jpg
      model_01.jpg
      model_02.jpg
      info.json
    linen-blue/
      ...
  trousers/
    chino-beige/
      ...
```

Group folders (`shirts/`, `trousers/`) can be named anything. The product folder name is its ID.

## `info.json`

```json
{
  "name": "Oxford White Shirt",
  "category": "tops",
  "sizes": {
    "S":  { "chestIn": 40, "waistIn": 38, "shoulderIn": 17,   "sleeveIn": 24.5, "lengthIn": 29 },
    "M":  { "chestIn": 43, "waistIn": 41, "shoulderIn": 18,   "sleeveIn": 25,   "lengthIn": 30 },
    "L":  { "chestIn": 46, "waistIn": 44, "shoulderIn": 19,   "sleeveIn": 25.5, "lengthIn": 31 }
  },
  "photos": {
    "model_01.jpg": { "model": "m01", "size": "M" },
    "model_02.jpg": { "model": "m02", "size": "L" }
  }
}
```

- `category`: `tops` (shirts, tees, jackets), `bottoms` (trousers, shorts, skirts) or `one-pieces`.
- `sizes`: the **garment's** measurements in inches, measured flat. Chest and waist are pit-to-pit × 2.
- `photos`: every worn photo, which model, which size they wear in it.

## `models.json` (everyone photographed)

```json
{
  "m01": { "consent": "CF-2027-001", "heightCm": 178, "chestIn": 38, "waistIn": 32,
           "hipIn": 38, "shoulderIn": 17.5, "sleeveIn": 25, "inseamIn": 31 },
  "m02": { "consent": "CF-2027-002", "heightCm": 168, "chestIn": 42, "waistIn": 36 }
}
```

- **`consent` is required.** It is the ID of a signed form in which the person agrees that their
  photos may be used to train an AI model. No consent ID → their photos are rejected by the checker.
  Keep the signed forms; never put them in this folder.
- Body measurements in inches (height in cm), measured by someone with a tape. These are what makes
  size-aware fit possible later, so measure carefully.
- **Never use customer photos** (from the website or anywhere else) in this dataset.

## Variety (so it works for every customer)

- Different body types: slim, average, broad, plus-size. Different heights. Different skin tones.
- Every size of a product, not just M.
- Prints, logos, stripes, checks and plain colours: prints and text are the hardest for AI, so include plenty.

## How much

| Pairs (product × worn photo) | What you get |
|---|---|
| under 300 | not enough to train yet |
| 300+ | enough to start |
| 1,000+ | good |
| 2,000+ | great |

At least 2 products per category (the training step needs another product to swap with).
About 10% of products are automatically held back and never trained on: they are used to score the model honestly.

## Check before handing over

```powershell
& "$env:USERPROFILE\coded-fit-engine\venv\Scripts\python.exe" -m cfvton check "D:\path\to\dataset"
```

Run from the `fit-engine` folder. Errors must be fixed; warnings lower quality.
