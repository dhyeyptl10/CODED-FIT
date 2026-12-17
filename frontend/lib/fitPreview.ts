/**
 * Fit preview: compares a garment's size-chart measurements with a body profile.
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
    case 't-shirts': case 'polo-shirts': case 'tank-tops': return 'tee';
    case 'shirts': case 'long-sleeve': return 'shirt';
    case 'hoodies': case 'zip-hoodies': case 'sweatshirts': return 'hoodie';
    case 'jackets': case 'windbreakers': case 'denim-jackets': case 'puffer-jackets': case 'cardigans': return 'jacket';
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
