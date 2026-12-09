/**
 * Fit preview: compares a garment's size-chart measurements with a body profile,
 * and works out where that garment would sit on the person's own outline.
 *
 * GARMENT_CHART is CODED FIT's standard grading. Replace it with the pattern
 * measurements for each product when those are available.
 */
import type { BodyProfile, StoreProduct } from '@/services/api';

export type Family = 'tee' | 'shirt' | 'hoodie' | 'jacket' | 'blazer' | 'trousers' | 'shorts';
export type FitStyle = 'slim' | 'regular' | 'relaxed' | 'oversized';

const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
/** Body chest (in) each letter size is cut for: the middle of its range. */
const BODY_CHEST: Record<string, number> = { XS: 35, S: 37.5, M: 40.5, L: 43.5, XL: 46.5, XXL: 49.5 };
/** Body waist (in) each letter size is cut for, for trousers. */
const BODY_WAIST: Record<string, number> = { XS: 28, S: 30, M: 32, L: 34, XL: 36, XXL: 38 };

/** Extra garment chest over body chest (in), by fit. */
const CHEST_EASE: Record<FitStyle, number> = { slim: 2, regular: 4, relaxed: 6, oversized: 10 };

/** Size M garment, in inches. Each size up adds `step` to length and 0.5 to sleeve. */
const GARMENT_CHART: Record<Family, { length: number; step: number; sleeve: 'short' | 'long'; sleeveM: number; dropShoulder: number }> = {
  tee: { length: 28, step: 1, sleeve: 'short', sleeveM: 8, dropShoulder: 0 },
  shirt: { length: 30, step: 1, sleeve: 'long', sleeveM: 25, dropShoulder: 0 },
  hoodie: { length: 27.5, step: 1, sleeve: 'long', sleeveM: 25.5, dropShoulder: 1.5 },
  jacket: { length: 27, step: 1, sleeve: 'long', sleeveM: 25.5, dropShoulder: 0.5 },
  blazer: { length: 30, step: 0.75, sleeve: 'long', sleeveM: 25, dropShoulder: 0 },
  trousers: { length: 32, step: 0, sleeve: 'short', sleeveM: 0, dropShoulder: 0 },
  shorts: { length: 9, step: 0, sleeve: 'short', sleeveM: 0, dropShoulder: 0 }
};

export const FAMILY_LABEL: Record<Family, string> = {
  tee: 'T-shirt', shirt: 'Shirt', hoodie: 'Hoodie', jacket: 'Jacket', blazer: 'Blazer', trousers: 'Trousers', shorts: 'Shorts'
};

export function familyOf(p: Pick<StoreProduct, 'categorySlug' | 'tags' | 'name'>): Family | null {
  const tags = (p.tags || []).map(t => t.toLowerCase());
  const has = (...t: string[]) => t.some(x => tags.includes(x) || p.name.toLowerCase().includes(x));
  switch (p.categorySlug) {
    case 't-shirts': return 'tee';
    case 'shirts': return 'shirt';
    case 'hoodies': return 'hoodie';
    case 'jackets': return 'jacket';
    case 'tailoring': return 'blazer';
    case 'trousers-denim': return has('shorts') ? 'shorts' : 'trousers';
    default: return null;
  }
}

export function fitStyleOf(p: Pick<StoreProduct, 'tags' | 'name'>): FitStyle {
  const text = `${(p.tags || []).join(' ')} ${p.name}`.toLowerCase();
  if (text.includes('oversized') || text.includes('boxy')) return 'oversized';
  if (text.includes('slim') || text.includes('fitted')) return 'slim';
  if (text.includes('relaxed') || text.includes('wide')) return 'relaxed';
  return 'regular';
}

export type Verdict = 'tight' | 'close' | 'regular' | 'loose' | 'roomy';
export const VERDICT_LABEL: Record<Verdict, string> = {
  tight: 'Too tight', close: 'Close fit', regular: 'Comfortable', loose: 'Loose', roomy: 'Very loose'
};

export interface AreaFit {
  area: string;
  body: number;
  garment: number;
  ease: number;
  verdict: Verdict;
}

export interface GarmentFit {
  family: Family;
  style: FitStyle;
  size: string;
  areas: AreaFit[];
  /** Garment length from the shoulder (tops) or the crotch (bottoms), in inches. */
  length: number;
  sleeve: number;
  chest: number;
  waist: number;
  hemNote: string;
}

const verdict = (ease: number, base: number): Verdict =>
  ease < 0 ? 'tight' : ease < base * 0.5 ? 'close' : ease <= base * 1.6 + 1 ? 'regular' : ease <= base * 2.6 + 2 ? 'loose' : 'roomy';

const stepOf = (size: string) => Math.max(0, LETTERS.indexOf(size as (typeof LETTERS)[number]));

/** Size-chart measurements of `size`, compared with the body profile. */
export function garmentFit(product: StoreProduct, size: string, body: BodyProfile): GarmentFit | null {
  const family = familyOf(product);
  if (!family) return null;
  const style = fitStyleOf(product);
  const chart = GARMENT_CHART[family];
  const bottoms = family === 'trousers' || family === 'shorts';
  const numeric = Number(size);
  const steps = Number.isFinite(numeric) ? (numeric - 32) / 2 : stepOf(size) - 2;

  if (bottoms) {
    const bodyWaist = Number.isFinite(numeric) ? numeric : BODY_WAIST[size] ?? 32;
    const waistG = bodyWaist + 1;
    const hipG = bodyWaist + (style === 'relaxed' ? 10 : 8);
    const length = chart.length;
    const areas: AreaFit[] = [
      { area: 'Waist', body: body.waistIn, garment: waistG, ease: waistG - body.waistIn, verdict: verdict(waistG - body.waistIn, 1) },
      { area: 'Hips', body: body.hipIn, garment: hipG, ease: hipG - body.hipIn, verdict: verdict(hipG - body.hipIn, 3) }
    ];
    const diff = length - body.inseamIn;
    const hemNote = family === 'shorts'
      ? `Inseam ${length}″: ends above the knee.`
      : Math.abs(diff) <= 1
        ? `Inseam ${length}″: ends at your ankle.`
        : diff > 0
          ? `Inseam ${length}″: about ${diff.toFixed(1)}″ longer than your leg. Plan a hem or a cuff.`
          : `Inseam ${length}″: about ${(-diff).toFixed(1)}″ short of your ankle.`;
    return { family, style, size, areas, length, sleeve: 0, chest: 0, waist: waistG, hemNote };
  }

  const chest = (BODY_CHEST[size] ?? 40.5) + CHEST_EASE[style];
  const base = CHEST_EASE[style];
  const length = chart.length + steps * chart.step + (style === 'oversized' ? 1.5 : 0);
  const sleeve = chart.sleeveM + steps * 0.5;
  const waistG = chest - (style === 'slim' ? 4 : 2);
  // Garment shoulder: the body's, plus 0.5″ ease and any drop, graded 0.6″ per size from the body's own size.
  const shoulderG = body.shoulderIn + 0.5 + chart.dropShoulder + (stepOf(size) - stepOf(body.recommendedSize)) * 0.6;
  const areas: AreaFit[] = [
    { area: 'Chest', body: body.chestIn, garment: chest, ease: chest - body.chestIn, verdict: verdict(chest - body.chestIn, base) },
    { area: 'Waist', body: body.waistIn, garment: waistG, ease: waistG - body.waistIn, verdict: verdict(waistG - body.waistIn, base) },
    { area: 'Shoulders', body: body.shoulderIn, garment: shoulderG, ease: shoulderG - body.shoulderIn, verdict: verdict(shoulderG - body.shoulderIn, 0.5 + chart.dropShoulder) }
  ];
  if (chart.sleeve === 'long') {
    const d = sleeve - body.sleeveIn;
    areas.push({ area: 'Sleeve', body: body.sleeveIn, garment: sleeve, ease: d, verdict: d < -1 ? 'tight' : d > 2 ? 'loose' : 'regular' });
  }
  const torso = body.heightCm / 2.54 * 0.3; // shoulder to hip, roughly 30% of height
  const hemNote = length > torso + 6 ? 'Hem sits below your hips (longline).' : length < torso + 1 ? 'Hem sits around your waistband (cropped).' : 'Hem sits over your hips.';
  return { family, style, size, areas, length, sleeve, chest, waist: waistG, hemNote };
}

/** Smallest size that is not tight anywhere, with your preferred ease. */
export function suggestSize(product: StoreProduct, body: BodyProfile): string | null {
  const sizes = product.sizes.filter(s => s !== 'One size');
  for (const s of sizes) {
    const f = garmentFit(product, s, body);
    if (f && f.areas.filter(a => a.area !== 'Sleeve').every(a => a.verdict !== 'tight' && a.verdict !== 'close')) return s;
  }
  return sizes[sizes.length - 1] ?? null;
}

/* ───────── Drawing on the person's outline ───────── */

type Pt = { x: number; y: number };

/** Polygons (in cut-out pixels) for the garment as it would sit on the scanned body. */
export function garmentShapes(fit: GarmentFit, body: BodyProfile, W: number, H: number): { body: string; sleeves: string[] } | null {
  const scan = body.scan;
  if (!scan?.landmarks?.length || scan.bodyTop === undefined || scan.bodyBottom === undefined) return null;
  const P = (i: number): Pt => ({ x: scan.landmarks[i][0] * W, y: scan.landmarks[i][1] * H });
  const pxPerIn = ((scan.bodyBottom - scan.bodyTop) * H) / (body.heightCm / 2.54);
  const ls = P(11), rs = P(12), lh = P(23), rh = P(24);
  const sMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const T = hMid.y - sMid.y;
  // Person's left shoulder appears on the image's right in a front photo.
  const dir = ls.x > rs.x ? 1 : -1;
  const pts = (a: Pt[]) => a.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  if (fit.family === 'trousers' || fit.family === 'shorts') {
    // A worn garment's front width is about its girth / 2.7 (an ellipse, not a flat lay).
    const halfWaist = (fit.waist / 2.7 / 2) * pxPerIn;
    const waistY = hMid.y - T * 0.12;
    const crotchY = hMid.y + T * 0.32;
    const leg = (hip: Pt, knee: Pt, ankle: Pt, outer: number) => {
      const hemY = Math.min(crotchY + fit.length * pxPerIn, ankle.y + 0.6 * pxPerIn);
      const t = clamp01((hemY - hip.y) / Math.max(1, ankle.y - hip.y));
      const kneeT = clamp01((knee.y - hip.y) / Math.max(1, ankle.y - hip.y));
      const at = (tt: number) => (tt <= kneeT ? lerp(hip, knee, tt / Math.max(kneeT, 0.01)) : lerp(knee, ankle, (tt - kneeT) / Math.max(1 - kneeT, 0.01)));
      const hem = at(t);
      const half = (fit.style === 'relaxed' ? 4.2 : 3.4) * pxPerIn;
      return { hem, half, outer };
    };
    const L = leg(P(23), P(25), P(27), dir);
    const R = leg(P(24), P(26), P(28), -dir);
    const shape = [
      { x: hMid.x - dir * halfWaist, y: waistY },
      { x: hMid.x + dir * halfWaist, y: waistY },
      { x: L.hem.x + dir * L.half, y: L.hem.y },
      { x: L.hem.x - dir * L.half * 0.9, y: L.hem.y },
      { x: hMid.x, y: crotchY },
      { x: R.hem.x + dir * R.half * 0.9, y: R.hem.y },
      { x: R.hem.x - dir * R.half, y: R.hem.y }
    ];
    return { body: pts(shape), sleeves: [] };
  }

  const chart = GARMENT_CHART[fit.family];
  const halfChest = (fit.chest / 2.7 / 2) * pxPerIn;
  const halfHem = ((fit.style === 'slim' ? fit.waist : fit.chest) / 2.7 / 2) * pxPerIn;
  const shoulderOut = chart.dropShoulder * pxPerIn * 0.5;
  const neckHalf = Math.abs(ls.x - rs.x) * 0.2;
  const shoulderTop = sMid.y - T * 0.04;
  const armpitY = sMid.y + T * 0.24;
  const hemY = shoulderTop + fit.length * pxPerIn * 0.97;
  const hemX = sMid.x + (hMid.x - sMid.x) * clamp01((hemY - sMid.y) / T);
  const seamL = { x: ls.x + dir * shoulderOut, y: ls.y - T * 0.02 };
  const seamR = { x: rs.x - dir * shoulderOut, y: rs.y - T * 0.02 };
  const shape = [
    { x: sMid.x - dir * neckHalf, y: shoulderTop - T * 0.03 },
    { x: sMid.x, y: shoulderTop + T * 0.07 },
    { x: sMid.x + dir * neckHalf, y: shoulderTop - T * 0.03 },
    seamL,
    { x: sMid.x + dir * halfChest, y: armpitY },
    { x: hemX + dir * halfHem, y: hemY },
    { x: hemX - dir * halfHem, y: hemY },
    { x: sMid.x - dir * halfChest, y: armpitY },
    seamR
  ];
  const sleeve = (seam: Pt, elbow: Pt, wrist: Pt, out: number) => {
    const armLenPx = dist(seam, elbow) + dist(elbow, wrist);
    const want = Math.min(fit.sleeve * pxPerIn, armLenPx * 1.08);
    const end = want <= dist(seam, elbow) ? lerp(seam, elbow, want / Math.max(1, dist(seam, elbow))) : lerp(elbow, wrist, Math.min(1.08, (want - dist(seam, elbow)) / Math.max(1, dist(elbow, wrist))));
    const topW = 2.6 * pxPerIn;
    const endW = (chart.sleeve === 'long' ? 1.7 : 2.2) * pxPerIn;
    const nrm = (a: Pt, b: Pt) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: -dy / l, y: dx / l }; };
    const n1 = nrm(seam, elbow);
    const mid = want > dist(seam, elbow) ? elbow : end;
    const n2 = nrm(mid, end.x === mid.x && end.y === mid.y ? { x: mid.x, y: mid.y + 1 } : end);
    const s = Math.sign(n1.x * out) || 1;
    const poly = [
      { x: seam.x + n1.x * topW * s * 0.2, y: seam.y + n1.y * topW * s * 0.2 },
      { x: seam.x - n1.x * topW * s, y: seam.y - n1.y * topW * s + T * 0.2 },
      ...(mid !== end ? [{ x: mid.x - n2.x * endW * s * 1.1, y: mid.y - n2.y * endW * s * 1.1 }] : []),
      { x: end.x - n2.x * endW * s, y: end.y - n2.y * endW * s },
      { x: end.x + n2.x * endW * s, y: end.y + n2.y * endW * s },
      ...(mid !== end ? [{ x: mid.x + n2.x * endW * s * 1.1, y: mid.y + n2.y * endW * s * 1.1 }] : [])
    ];
    return pts(poly);
  };
  return {
    body: pts(shape),
    sleeves: [sleeve(seamL, P(13), P(15), dir), sleeve(seamR, P(14), P(16), -dir)]
  };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
