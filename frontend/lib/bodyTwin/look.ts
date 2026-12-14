/**
 * The product's own look for the 3D twin: its photo, cropped to the garment, as a texture, and the
 * garment's colour for the parts the photo does not cover. A photo of someone wearing the piece
 * gives the colour only: mapped onto the twin it would print their face on the chest.
 */
import * as THREE from 'three';

const MAX_SIDE = 1024;
/** RGB distance from the photo's corner colour above which a pixel counts as garment. */
const GARMENT_DIFF = 18;
/** Where to read the garment's colour in a photo of someone wearing it (fractions of the figure's box). */
const WORN_PATCH = {
  top: { y: [0.28, 0.42], x: [0.38, 0.62] },
  bottom: { y: [0.58, 0.72], x: [0.35, 0.65] }
} as const;

export interface PhotoAnalysis {
  /** The garment's (or figure's) box in pixels, inclusive. */
  x0: number; y0: number; x1: number; y1: number;
  color: string;
  /** Not a whole garment on its own: worn by someone (a narrow head on top) or cut off by the frame. */
  onModel: boolean;
}

/** Finds the garment on a plain background. Null when there is nothing that looks like one. */
export function analysePhoto(data: Uint8ClampedArray, w: number, h: number, kind: 'top' | 'bottom' = 'top'): PhotoAnalysis | null {
  // The backdrop: the median colour of a 2-pixel frame, and how much it varies (studio gradients).
  const frame: number[][] = [[], [], []];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= 2 && x < w - 2 && y >= 2 && y < h - 2) continue;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) frame[c].push(data[i + c]);
    }
  }
  const median = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)];
  const bg = frame.map(median);
  const dist = (i: number) => Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
  const frameDist: number[] = [];
  for (let k = 0; k < frame[0].length; k++) frameDist.push(Math.hypot(frame[0][k] - bg[0], frame[1][k] - bg[1], frame[2][k] - bg[2]));
  frameDist.sort((p, q) => p - q);
  const threshold = Math.max(GARMENT_DIFF, 3 * frameDist[Math.floor(frameDist.length * 0.75)] + 6);
  const isGarment = (x: number, y: number) => dist((y * w + x) * 4) > threshold;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isGarment(x, y)) continue;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (n < (w * h) / 50) return null;

  // A garment laid flat (or on a form) is wide at the top: shoulders, sleeves or a waistband.
  // A person is narrow there: the head.
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  let topWidth = 0;
  for (const f of [0.04, 0.07, 0.1]) {
    const y = y0 + Math.round(f * (bh - 1));
    let first = -1, last = -1;
    for (let x = x0; x <= x1; x++) {
      if (!isGarment(x, y)) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first >= 0) topWidth = Math.max(topWidth, (last - first + 1) / bw);
  }
  // A packshot has a margin all round; a garment running off an edge is part of a bigger picture.
  const edgeShare = (count: number, along: (k: number) => boolean) => {
    let hits = 0;
    for (let k = 0; k < count; k++) if (along(k)) hits++;
    return hits / count;
  };
  const cutOff = Math.max(
    edgeShare(w, x => isGarment(x, 0)), edgeShare(w, x => isGarment(x, h - 1)),
    edgeShare(h, y => isGarment(0, y)), edgeShare(h, y => isGarment(w - 1, y))
  ) > 0.15;
  const onModel = topWidth < 0.4 || cutOff;

  const patch = WORN_PATCH[kind];
  const area = onModel
    ? {
        ya: y0 + Math.round(patch.y[0] * (bh - 1)), yb: y0 + Math.round(patch.y[1] * (bh - 1)),
        xa: x0 + Math.round(patch.x[0] * (bw - 1)), xb: x0 + Math.round(patch.x[1] * (bw - 1))
      }
    : { ya: y0, yb: y1, xa: x0, xb: x1 };
  let r = 0, g = 0, b = 0, m = 0;
  for (let y = area.ya; y <= area.yb; y++) {
    for (let x = area.xa; x <= area.xb; x++) {
      if (!isGarment(x, y)) continue;
      const i = (y * w + x) * 4;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; m++;
    }
  }
  if (!m) return null;
  const hex = (v: number) => Math.round(v / m).toString(16).padStart(2, '0');
  return { x0, y0, x1, y1, color: `#${hex(r)}${hex(g)}${hex(b)}`, onModel };
}

/** The product's declared colour when it is a valid hex, else the colour sampled from its photo. */
export function garmentColor(declared: string | null | undefined, sampled: string | null | undefined): string {
  const hex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  if (declared && hex.test(declared)) return declared;
  if (sampled && hex.test(sampled)) return sampled;
  return '#777777';
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

/**
 * The photo as a texture (null for a photo of someone wearing it) and the garment's colour.
 * Null when the photo cannot be read: it failed to load, or it comes from another site without
 * permission to read its pixels (a "tainted" canvas). The caller then uses the product's colour.
 */
export async function loadGarmentLook(url: string, kind: 'top' | 'bottom' = 'top'): Promise<{ texture: THREE.Texture | null; color: string } | null> {
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const found = analysePhoto(ctx.getImageData(0, 0, w, h).data, w, h, kind); // throws on a tainted canvas
    if (!found) return null;
    if (found.onModel) return { texture: null, color: found.color };

    const crop = document.createElement('canvas');
    crop.width = found.x1 - found.x0 + 1;
    crop.height = found.y1 - found.y0 + 1;
    crop.getContext('2d')!.drawImage(canvas, found.x0, found.y0, crop.width, crop.height, 0, 0, crop.width, crop.height);
    const texture = new THREE.CanvasTexture(crop);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { texture, color: found.color };
  } catch {
    return null;
  }
}
