# The 3D garments, made in Blender

The Design studio's 3D view (`/studio`, **3D**) shows one garment at a time: T-shirt, sweatshirt, hoodie, zip hoodie or tank top.
Each garment is three files in `frontend/public/models`: `blank-NAME.glb` (all sizes) and two cloth pictures.
These scripts make them. The website never runs Blender, so nothing has to be running for customers.

| Script | What it does |
| --- | --- |
| `pattern.py` | Cuts the pieces (front, back, sleeves, hood) for every size, from the size chart in `frontend/lib/fitPreview.ts`. |
| `drape.py` | Sews them around a 178 cm body and lets the cloth fall. Also the command to run. |
| `hood.py` | Sews the hood onto the sweatshirt in M, and fits it to the other sizes. |
| `finish.py` | Straightens the seams, adds pocket, cords, eyelets and zip, works out the soft shade in the folds, draws ribs and stitches, and writes the files. |

The files hold the shop's sizes, XS to XXL, and one more at each end: `XS-slim` (XS in a slim fit) and `XXL-wide` (XXL oversized).
The website mixes two neighbouring sizes for every other fit. It must never go past the ends: there the cloth tears and the body shows through.

There are three cuts to sew: `tee`, `tank` and `sweatshirt`. The hoodie and the zip hoodie are the sweatshirt with a hood and their trims.

Made with Blender 5.3.1; nothing else to install. From the project folder, in PowerShell:

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
$work = "$env:USERPROFILE\coded-fit-engine\garments"; New-Item -ItemType Directory -Force $work
foreach ($cut in 'tee','tank','sweatshirt') { foreach ($size in 'XS-slim','XS','S','M','L','XL','XXL','XXL-wide') { & $blender -b --python tools/blender/drape.py -- sew $cut $size $work } }
& $blender -b --python tools/blender/drape.py -- hood $work
foreach ($name in 'tee','tank','sweatshirt','hoodie','zip-hoodie') { & $blender -b --python tools/blender/drape.py -- build $name $work "$PWD\frontend\public\models" }
```

A size takes about half a minute to sew, a file 10 to 20 seconds to build. `$work` keeps the sewn sizes, so a change in `finish.py` needs only the last line.

- `sew` prints the widest open seam (up to about 10 mm; the build closes it) and the cloth's length against the pattern (1.00).
- Look at every size afterwards. A size can slip off the shoulders while it is sewn; then give it another starting size (`start` in `pattern.py`). `npm test` in `frontend` checks the shoulders, the sizes and the parts of every file.
- If the size chart changes, change `CHEST` (and `STEPS`, the lengths) in `pattern.py` and in `frontend/lib/studio3d/garment.ts` too, then make the files again.

The body is our own simple shape, built from the measurements in `RINGS`: no downloaded model, so no licence to follow.
