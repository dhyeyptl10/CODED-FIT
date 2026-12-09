/**
 * Body scan, run entirely in the browser with Google MediaPipe Pose Landmarker
 * (33 body points plus a person segmentation mask). The photo is not sent anywhere
 * to be analysed; only the result the person chooses to save goes to our server.
 *
 * Measurements are estimates from one front photo and the height the person gives.
 * Girths assume an elliptical cross-section, so they are a starting point to check
 * with a tape, not a guarantee.
 */
import type { BodyShape, Landmark } from '@/services/api';

export const POSE_MODEL_URL =
  process.env.NEXT_PUBLIC_POSE_MODEL_URL ||
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const WASM_PATH = '/mediapipe/wasm';
export const MODEL_NAME = 'mediapipe-pose-landmarker-full';

const MAX_SIDE = 1600;
const CUTOUT_MAX_H = 1400;

export const LM = {
  nose: 0, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28, lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32
} as const;

export class ScanError extends Error {}

export interface ScanEstimates {
  chestIn: number;
  waistIn: number;
  hipIn: number;
  shoulderIn: number;
  sleeveIn: number;
  inseamIn: number;
}

export interface ScanResult {
  photo: Blob;
  cutout: Blob;
  cutoutUrl: string;
  cutoutWidth: number;
  cutoutHeight: number;
  /** Pose points relative to the cut-out image. */
  landmarks: Landmark[];
  bodyTop: number;
  bodyBottom: number;
  estimates: ScanEstimates;
  /** Where each estimate came from: the photo outline, or height and weight. */
  sources: Record<keyof ScanEstimates, 'photo' | 'height-weight'>;
  bodyShape: BodyShape;
  quality: { score: number; warnings: string[] };
  model: string;
}

export type ScanStage = 'preparing' | 'loading-model' | 'detecting' | 'measuring' | 'cutting-out';

/* ───────── Model ───────── */

type Landmarker = import('@mediapipe/tasks-vision').PoseLandmarker;
let landmarker: Promise<Landmarker> | null = null;

function loadLandmarker(): Promise<Landmarker> {
  if (!landmarker) {
    landmarker = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM_PATH);
      const options = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
        runningMode: 'IMAGE' as const,
        numPoses: 2,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        outputSegmentationMasks: true
      });
      try {
        return await PoseLandmarker.createFromOptions(files, options('GPU'));
      } catch {
        return await PoseLandmarker.createFromOptions(files, options('CPU'));
      }
    })().catch(err => {
      landmarker = null;
      throw new ScanError(
        `The body model could not be loaded. Check your connection and try again.${err?.message ? ` (${err.message})` : ''}`
      );
    });
  }
  return landmarker;
}

/** Starts downloading the model early, e.g. when the person ticks the consent box. */
export function warmUpScanner() {
  loadLandmarker().catch(() => {});
}

/* ───────── Image preparation ───────── */

async function decode(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new ScanError('That file could not be opened as a photo. Use a JPG, PNG or HEIC photo from your camera.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Decodes, turns upright and downsizes the photo. Re-drawing it also drops EXIF data such as GPS. */
async function prepare(file: Blob) {
  if (file.size > 25 * 1024 * 1024) throw new ScanError('That photo is over 25 MB. Choose a smaller one.');
  const img = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  if (Math.min(w, h) < 360) throw new ScanError('That photo is too small. Use one at least 360 pixels wide.');
  if (h < w * 1.1) throw new ScanError('Use a portrait (upright) photo that shows your whole body.');
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  if ('close' in img && typeof img.close === 'function') img.close();
  return { canvas, ctx, w, h };
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new ScanError('The photo could not be saved.'))), type, q));

/* ───────── Geometry ───────── */

/** Ellipse perimeter (Ramanujan) for a girth seen from the front as width w with depth = k·w. */
const girth = (w: number, k: number) => {
  const a = w / 2;
  const b = (w * k) / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
};
const CM_PER_IN = 2.54;
const round = (n: number, step = 0.5) => Math.round(n / step) * step;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Typical girths for a height and BMI (inches): a rough population average, used only
 * where the photo outline can't be read.
 */
function girthsFromHeightWeight(heightCm: number, bmi: number) {
  const f = Math.sqrt(bmi / 22.5);
  return {
    chestIn: clamp((0.565 * heightCm * f) / CM_PER_IN, 25, 65),
    waistIn: clamp((0.47 * heightCm * Math.pow(bmi / 22.5, 0.75)) / CM_PER_IN, 20, 60),
    hipIn: clamp((0.545 * heightCm * f) / CM_PER_IN, 25, 65)
  };
}

function bodyShapeFrom(e: ScanEstimates, bmi: number): BodyShape {
  if (bmi >= 30) return 'plus';
  const bust = e.chestIn;
  if (bust - e.waistIn >= 9 && bust - e.hipIn >= 2) return 'athletic';
  if (e.hipIn - bust >= 3.5) return 'pear';
  if (bust - e.hipIn >= 3.5) return 'inverted_triangle';
  if (e.waistIn <= 0.75 * Math.max(bust, e.hipIn)) return 'hourglass';
  return 'rectangle';
}

/* ───────── Scan ───────── */

export async function scanBody(
  file: Blob,
  person: { heightCm: number; weightKg: number },
  onStage: (s: ScanStage) => void = () => {}
): Promise<ScanResult> {
  onStage('preparing');
  const { canvas, ctx, w, h } = await prepare(file);

  onStage('loading-model');
  const model = await loadLandmarker();

  onStage('detecting');
  const result = model.detect(canvas);
  const poses = result.landmarks || [];
  let mask: Float32Array | null = null;
  try {
    if (!poses.length) {
      throw new ScanError('We couldn’t find a person in that photo. Stand in good light with your whole body in the frame.');
    }
    const second = poses[1];
    if (second && second.filter(p => (p.visibility ?? 0) > 0.6).length > 16) {
      throw new ScanError('There is more than one person in that photo. Use a photo of just you.');
    }
    const m = result.segmentationMasks?.[0];
    if (!m) throw new ScanError('The body outline could not be found. Try a photo against a plain background.');
    mask = new Float32Array(m.getAsFloat32Array());
  } finally {
    result.segmentationMasks?.forEach(x => x.close());
  }

  onStage('measuring');
  const lm = poses[0];
  const P = (i: number) => ({ x: lm[i].x * w, y: lm[i].y * h, z: lm[i].z, v: lm[i].visibility ?? 0 });
  const vis = (i: number) => lm[i].visibility ?? 0;

  const warnings: string[] = [];
  let score = 100;
  const warn = (msg: string, cost: number) => {
    if (!warnings.includes(msg)) warnings.push(msg);
    score -= cost;
  };

  // Whole body in frame.
  for (const [i, part] of [[LM.nose, 'head'], [LM.lShoulder, 'shoulders'], [LM.rShoulder, 'shoulders'], [LM.lHip, 'hips'], [LM.rHip, 'hips']] as const) {
    if (vis(i) < 0.5) throw new ScanError(`Your ${part} aren’t clear in that photo. Face the camera with your whole body in view.`.replace('head aren’t', 'head isn’t'));
  }
  // The model also guesses points outside the frame, so a foot counts only if it is inside the photo.
  const inFrame = (i: number) => vis(i) > 0.5 && lm[i].y < 0.985 && lm[i].y > 0 && lm[i].x > 0 && lm[i].x < 1;
  const feetSeen = (inFrame(LM.lAnkle) || inFrame(LM.lHeel)) && (inFrame(LM.rAnkle) || inFrame(LM.rHeel));
  const FEET = 'Your feet need to be in the photo, so we can measure your height in it.';
  if (!feetSeen) throw new ScanError(FEET);

  // The person's outline, read only inside a corridor around the skeleton, so a chair or
  // a wall the mask bleeds into is not counted as body.
  const TH = 0.6;
  const visible = lm.filter(p => (p.visibility ?? 0) > 0.5 && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1);
  const footY = Math.max(...[LM.lHeel, LM.rHeel, LM.lFoot, LM.rFoot, LM.lAnkle, LM.rAnkle].map(i => lm[i].y * h));
  const span = footY - lm[LM.nose].y * h;
  if (span < h * 0.25) throw new ScanError('Stand further from the camera, with your whole body in view.');
  const xLo = Math.max(0, Math.min(...visible.map(p => p.x * w)) - span * 0.08);
  const xHi = Math.min(w - 1, Math.max(...visible.map(p => p.x * w)) + span * 0.08);
  const on = (x: number, y: number) => x >= xLo && x <= xHi && y >= 0 && y < h && mask![(y | 0) * w + (x | 0)] > TH;

  // Top of the head: the first mask row above the nose, near the head's column.
  const headX = lm[LM.nose].x * w;
  const headHalf = span * 0.09;
  let top = -1;
  for (let y = 0; y < lm[LM.nose].y * h && top < 0; y++) {
    let count = 0;
    for (let x = Math.max(0, headX - headHalf); x < Math.min(w, headX + headHalf); x++) if (mask[y * w + (x | 0)] > TH) count++;
    if (count >= 3) top = y;
  }
  if (top < 0) throw new ScanError('The outline of your head could not be found. Try a photo against a plain background.');
  if (top <= 2) throw new ScanError('The top of your head is cut off. Leave a little space above your head.');
  // Soles: just under the lowest foot point (the mask below the feet is often floor or shadow).
  const bottom = Math.round(footY + span * 0.012);
  if (bottom >= h - 1) throw new ScanError(FEET);
  let left = xHi;
  let right = xLo;
  for (let y = top; y <= bottom; y += 2) {
    for (let x = Math.ceil(xLo); x <= xHi; x++) {
      if (mask[y * w + x] > TH) {
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }

  const heightPx = bottom - top;
  if (heightPx < h * 0.5) warn('You fill less than half the photo. Stand closer for more accurate measurements.', 10);
  if (heightPx < 600) warn('The photo is low resolution, so measurements are less precise.', 8);
  const cmPerPx = person.heightCm / heightPx;

  // Facing the camera: shoulders at a similar depth and the hips not much narrower than usual.
  const ls = P(LM.lShoulder);
  const rs = P(LM.rShoulder);
  const lh = P(LM.lHip);
  const rh = P(LM.rHip);
  if (Math.abs(ls.z - rs.z) > 0.25) warn('You seem turned to one side. A straight-on photo measures better.', 15);
  const shoulderSpan = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (shoulderSpan * cmPerPx < 22) warn('You seem turned to one side. A straight-on photo measures better.', 15);

  const sy = (ls.y + rs.y) / 2;
  const hy = (lh.y + rh.y) / 2;
  const T = hy - sy;
  if (T <= 0) throw new ScanError('Stand upright, facing the camera, and try again.');
  const centerX = (y: number) => {
    const t = clamp((y - sy) / T, 0, 1.4);
    return (ls.x + rs.x) / 2 + t * ((lh.x + rh.x) / 2 - (ls.x + rs.x) / 2);
  };
  /** Width of the body run through the centre line at row y (allows 2 px gaps), at most maxHalf each side. */
  const run = (y: number, maxHalf = Infinity) => {
    const yy = Math.round(y);
    let cx = Math.round(centerX(y));
    if (!on(cx, yy)) {
      let found = false;
      for (let d = 1; d < 25 && !found; d++) {
        if (on(cx - d, yy)) { cx -= d; found = true; } else if (on(cx + d, yy)) { cx += d; found = true; }
      }
      if (!found) return { l: cx, r: cx, w: 0, clipped: false };
    }
    const c0 = Math.round(centerX(y));
    let l = cx;
    while (l > 0 && c0 - l < maxHalf && (on(l - 1, yy) || on(l - 2, yy) || on(l - 3, yy))) l--;
    let r = cx;
    while (r < w - 1 && r - c0 < maxHalf && (on(r + 1, yy) || on(r + 2, yy) || on(r + 3, yy))) r++;
    return { l, r, w: r - l, clipped: c0 - l >= maxHalf || r - c0 >= maxHalf };
  };

  const chestY = sy + 0.28 * T;
  const chest = run(chestY, shoulderSpan * 0.75);
  let waist = { y: sy + 0.7 * T, ...run(sy + 0.7 * T, shoulderSpan * 0.7) };
  for (let f = 0.5; f <= 0.9; f += 0.02) {
    const y = sy + f * T;
    const r = run(y, shoulderSpan * 0.7);
    if (r.w > 0 && r.w < waist.w) waist = { y, ...r };
  }
  let hip = { y: hy, ...run(hy, shoulderSpan * 0.85) };
  for (let f = -0.05; f <= 0.3; f += 0.02) {
    const y = hy + f * T;
    const r = run(y, shoulderSpan * 0.85);
    if (r.w > hip.w) hip = { y, ...r };
  }
  const deltoid = run(sy + 0.06 * T, shoulderSpan * 0.85);

  // Arms against the body make the torso look wider than it is.
  const armInside = (i: number, row: { l: number; r: number }, y: number) => {
    const p = P(i);
    return p.v > 0.5 && Math.abs(p.y - y) < T * 0.35 && p.x > row.l + 2 && p.x < row.r - 2;
  };
  const armsTouch =
    chest.w > shoulderSpan * 1.45 ||
    [LM.lElbow, LM.rElbow].some(i => armInside(i, chest, chestY)) ||
    [LM.lWrist, LM.rWrist].some(i => armInside(i, hip, hip.y)) ||
    [LM.lElbow, LM.rElbow].some(i => armInside(i, waist, waist.y));
  if (armsTouch) warn('Your arms touch your body, so chest, waist and hip may read high. Hold them a little away from your sides.', 15);
  if (!chest.w || !waist.w || !hip.w) throw new ScanError('The body outline is incomplete. Try a photo against a plain background.');

  // Lighting, from the brightness of the person's pixels.
  const px = ctx.getImageData(0, 0, w, h).data;
  let lum = 0;
  let n = 0;
  for (let i = 0; i < w * h; i += 7) {
    if (mask[i] > TH) {
      lum += 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
      n++;
    }
  }
  lum /= Math.max(1, n);
  if (lum < 55) warn('The photo is dark. Better light gives a cleaner outline.', 10);
  else if (lum > 215) warn('The photo is very bright. Softer light gives a cleaner outline.', 8);

  for (const i of [LM.lElbow, LM.rElbow, LM.lWrist, LM.rWrist, LM.lKnee, LM.rKnee]) {
    if (vis(i) < 0.5) {
      warn('Some joints are hidden, so sleeve and leg lengths are rough.', 8);
      break;
    }
  }

  // Measurements.
  const toIn = (px: number) => (px * cmPerPx) / CM_PER_IN;
  const len = (a: number, b: number) => Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y);
  const side = vis(LM.lElbow) + vis(LM.lWrist) >= vis(LM.rElbow) + vis(LM.rWrist) ? 'l' : 'r';
  const arm = side === 'l' ? len(LM.lShoulder, LM.lElbow) + len(LM.lElbow, LM.lWrist) : len(LM.rShoulder, LM.rElbow) + len(LM.rElbow, LM.rWrist);
  const leg = (len(LM.lHip, LM.lKnee) + len(LM.lKnee, LM.lAnkle) + len(LM.rHip, LM.rKnee) + len(LM.rKnee, LM.rAnkle)) / 2;

  const shoulderPP = (toIn(deltoid.w) * 0.9 + toIn(shoulderSpan) * 1.25) / 2;
  const estimates: ScanEstimates = {
    chestIn: round(clamp(toIn(girth(chest.w, 0.72)), 25, 65)),
    waistIn: round(clamp(toIn(girth(waist.w, 0.74)), 20, 60)),
    hipIn: round(clamp(toIn(girth(hip.w, 0.8)), 25, 65)),
    shoulderIn: round(clamp(shoulderPP, 12, 30)),
    sleeveIn: round(clamp(toIn(arm) + 1, 15, 40)),
    inseamIn: round(clamp(toIn(leg) - (person.heightCm * 0.04) / CM_PER_IN, 20, 42))
  };
  const bmi = person.weightKg / (person.heightCm / 100) ** 2;

  // Where the outline can't be trusted for a girth (arms in the way, the outline runs into
  // something, or the figure is far from what height and weight suggest), use the
  // height-and-weight estimate instead and say so.
  const sources: Record<keyof ScanEstimates, 'photo' | 'height-weight'> = {
    chestIn: 'photo', waistIn: 'photo', hipIn: 'photo', shoulderIn: 'photo', sleeveIn: 'photo', inseamIn: 'photo'
  };
  const fromSize = girthsFromHeightWeight(person.heightCm, bmi);
  const rows = { chestIn: chest, waistIn: waist, hipIn: hip } as const;
  let replaced = 0;
  for (const key of ['chestIn', 'waistIn', 'hipIn'] as const) {
    const photo = estimates[key];
    const model = fromSize[key];
    const off = Math.abs(photo - model) / model > 0.22;
    if (rows[key].clipped || armsTouch || off) {
      estimates[key] = round(model);
      sources[key] = 'height-weight';
      replaced++;
    }
  }
  // Sleeve needs a straight arm; inseam a straight, upright leg.
  const angle = (a: number, b: number, c: number) => {
    const v1 = { x: P(a).x - P(b).x, y: P(a).y - P(b).y };
    const v2 = { x: P(c).x - P(b).x, y: P(c).y - P(b).y };
    return (Math.acos(clamp((v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1), -1, 1)) * 180) / Math.PI;
  };
  const elbow = side === 'l' ? angle(LM.lShoulder, LM.lElbow, LM.lWrist) : angle(LM.rShoulder, LM.rElbow, LM.rWrist);
  const typicalSleeve = (0.355 * person.heightCm) / CM_PER_IN;
  if (elbow < 150 || Math.abs(estimates.sleeveIn - typicalSleeve) / typicalSleeve > 0.15) {
    estimates.sleeveIn = round(typicalSleeve);
    sources.sleeveIn = 'height-weight';
    replaced++;
  }
  const typicalShoulder = (0.259 * person.heightCm) / CM_PER_IN;
  if (Math.abs(estimates.shoulderIn - typicalShoulder) / typicalShoulder > 0.15) {
    estimates.shoulderIn = round(typicalShoulder);
    sources.shoulderIn = 'height-weight';
    replaced++;
  }
  const typicalInseam = (0.45 * person.heightCm) / CM_PER_IN;
  if (Math.abs(estimates.inseamIn - typicalInseam) / typicalInseam > 0.15) {
    estimates.inseamIn = round(typicalInseam);
    sources.inseamIn = 'height-weight';
    replaced++;
  }
  if (replaced) warn('Some measurements couldn’t be read from the photo, so they are estimated from your height and weight instead. Check them with a tape.', 5 * replaced);
  const bodyShape = bodyShapeFrom(estimates, bmi);

  // Cut-out: the person on a transparent background, cropped to their outline.
  onStage('cutting-out');
  const pad = Math.round(heightPx * 0.04);
  const cx0 = clamp(left - pad, 0, w);
  const cy0 = clamp(top - pad, 0, h);
  const cx1 = clamp(right + pad, 0, w);
  const cy1 = clamp(bottom + pad, 0, h);
  const cw = cx1 - cx0;
  const ch = cy1 - cy0;
  const crop = ctx.getImageData(cx0, cy0, cw, ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const a = mask[(y + cy0) * w + (x + cx0)];
      crop.data[(y * cw + x) * 4 + 3] = Math.round(clamp((a - 0.45) / 0.3, 0, 1) * 255);
    }
  }
  const outScale = Math.min(1, CUTOUT_MAX_H / ch);
  const raw = document.createElement('canvas');
  raw.width = cw;
  raw.height = ch;
  raw.getContext('2d')!.putImageData(crop, 0, 0);
  const cut = document.createElement('canvas');
  cut.width = Math.round(cw * outScale);
  cut.height = Math.round(ch * outScale);
  const cctx = cut.getContext('2d')!;
  cctx.imageSmoothingQuality = 'high';
  cctx.drawImage(raw, 0, 0, cut.width, cut.height);

  let cutout = await toBlob(cut, 'image/webp', 0.9);
  if (cutout.type !== 'image/webp') cutout = await toBlob(cut, 'image/png');
  const photo = await toBlob(canvas, 'image/jpeg', 0.88);

  const landmarks: Landmark[] = lm.map(p => [
    (p.x * w - cx0) / cw,
    (p.y * h - cy0) / ch,
    p.z,
    clamp(p.visibility ?? 0, 0, 1)
  ]);

  return {
    photo,
    cutout,
    cutoutUrl: URL.createObjectURL(cutout),
    cutoutWidth: cut.width,
    cutoutHeight: cut.height,
    landmarks,
    bodyTop: (top - cy0) / ch,
    bodyBottom: (bottom - cy0) / ch,
    estimates,
    sources,
    bodyShape,
    quality: { score: clamp(Math.round(score), 0, 100), warnings },
    model: MODEL_NAME
  };
}
