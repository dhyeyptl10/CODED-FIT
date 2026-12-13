import { useFitStore } from '@/store/fitStore';
import type { BodyProfile } from '@/services/api';

/** Keeps the size suggestions on product pages in step with the saved profile. */
export function syncFitStore(p: BodyProfile | null) {
  if (!p) return;
  useFitStore.setState({
    heightCm: p.heightCm, weightKg: p.weightKg, chestIn: p.chestIn, waistIn: p.waistIn, hipIn: p.hipIn,
    shoulderIn: p.shoulderIn, inseamIn: p.inseamIn, bodyShape: p.bodyShape, preferredFit: p.preferredFit,
    bmi: p.bmi ?? 0, recommendedSize: p.recommendedSize as never, verifiedByUser: true, isAIEstimated: p.source === 'photo_scan'
  });
}

export type ShirtFit = 'slim' | 'regular' | 'relaxed';

/** A shirt that already fits, measured lying flat. Chest and waist are typed pit-to-pit (half). */
export interface ShirtMeasures {
  chestFlat: number | '';
  waistFlat: number | '';
  shoulderIn: number | '';
  sleeveIn: number | '';
  lengthIn: number | '';
  collarIn: number | '';
}

export const SHIRT_FIELDS: { key: keyof ShirtMeasures; label: string; hint: string; min: number; max: number; optional?: boolean }[] = [
  { key: 'chestFlat', label: 'Chest, flat', hint: 'Button it, lay it flat. Measure straight across, armpit to armpit.', min: 15, max: 35 },
  { key: 'shoulderIn', label: 'Shoulder', hint: 'Shoulder seam to shoulder seam, across the back.', min: 12, max: 30 },
  { key: 'sleeveIn', label: 'Sleeve', hint: 'From the shoulder seam to the end of the cuff.', min: 15, max: 40 },
  { key: 'lengthIn', label: 'Length', hint: 'Back of the collar seam down to the hem.', min: 22, max: 40 },
  { key: 'waistFlat', label: 'Waist, flat', hint: 'Straight across at the narrowest point. Leave empty if unsure.', min: 13, max: 34, optional: true },
  { key: 'collarIn', label: 'Collar', hint: 'Unbutton it, lay it flat: centre of the button to the far end of the buttonhole.', min: 12, max: 24, optional: true }
];

// Room a shirt of each fit leaves around the body, in inches of circumference.
const EASE: Record<ShirtFit, { chest: number; waist: number }> = {
  slim: { chest: 4, waist: 4 },
  regular: { chest: 6, waist: 6 },
  relaxed: { chest: 8, waist: 8 }
};

const round = (v: number) => Math.round(v * 2) / 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function checkShirt(m: ShirtMeasures): string {
  for (const f of SHIRT_FIELDS) {
    const v = m[f.key];
    if (v === '') {
      if (!f.optional) return `Add the ${f.label.toLowerCase()}.`;
      continue;
    }
    if (!Number.isFinite(v) || v < f.min || v > f.max) return `${f.label} should be between ${f.min} and ${f.max} inches.`;
  }
  return '';
}

/**
 * Turns the shirt into what we save: the shirt's own numbers (what a tailor cuts from)
 * and an estimate of the body inside it (what size suggestions use).
 */
export function shirtToProfile(m: ShirtMeasures, fit: ShirtFit) {
  const chest = Number(m.chestFlat) * 2;
  const waist = m.waistFlat === '' ? null : Number(m.waistFlat) * 2;
  const ease = EASE[fit];
  const body: Record<string, number | string> = {
    chestIn: round(clamp(chest - ease.chest, 25, 65)),
    shoulderIn: round(Number(m.shoulderIn)),
    sleeveIn: round(Number(m.sleeveIn)),
    preferredFit: fit
  };
  if (waist) body.waistIn = round(clamp(waist - ease.waist, 20, 60));
  if (m.collarIn !== '') body.neckIn = round(clamp(Number(m.collarIn) - 0.5, 11, 24));
  const referenceGarment: Record<string, number> = {
    chestIn: chest, shoulderIn: Number(m.shoulderIn), sleeveIn: Number(m.sleeveIn), lengthIn: Number(m.lengthIn)
  };
  if (waist) referenceGarment.waistIn = waist;
  if (m.collarIn !== '') referenceGarment.collarIn = Number(m.collarIn);
  return { body, referenceGarment };
}

export const SOURCE_LABEL: Record<string, string> = {
  reference_garment: 'From your best-fitting shirt',
  manual: 'From your body measurements',
  photo_scan: 'From your photo scan (beta)'
};
