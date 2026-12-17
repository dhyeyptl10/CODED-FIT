/**
 * Our stylist: shop pieces picked for a person's own body, each with the reason in one line.
 * Built on simple, well-known dressing rules (line, volume, length), from height, weight, shoulders and the size we recommend.
 */
import type { StoreProduct } from '@/services/api';

export interface BodyFacts {
  heightCm?: number;
  weightKg?: number;
  shoulderIn?: number;
  waistIn?: number;
  hipIn?: number;
  bodyShape?: string;
  recommendedSize?: string;
  preferredFit?: string;
}

export interface StylePick { product: StoreProduct; reason: string; score: number }

type Piece = Pick<StoreProduct, 'slug' | 'name' | 'categorySlug' | 'colors' | 'fit' | 'sizes'>;

const lightness = (hex = '#888888') => {
  const v = parseInt(hex.replace('#', '').slice(0, 6), 16) || 0;
  return (((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255;
};
const OPEN = ['zip-hoodies', 'cardigans', 'denim-jackets', 'windbreakers', 'jackets'];
const HEAVY = ['hoodies', 'sweatshirts', 'puffer-jackets'];
const SHORT = ['t-shirts', 'polo-shirts', 'tank-tops', 'sweatshirts'];
const LAYERS = ['jackets', 'denim-jackets', 'windbreakers', 'cardigans', 'puffer-jackets'];

/** Up to `take` pieces for this body, best first, no more than two of a kind. Nothing without height and weight. */
export function forYourBody<T extends Piece>(products: T[], body: BodyFacts, take = 6): { product: T; reason: string; score: number }[] {
  const h = body.heightCm ?? 0, w = body.weightKg ?? 0;
  if (!h || !w) return [];
  const bmi = w / (h / 100) ** 2;
  const full = bmi >= 27 || body.bodyShape === 'plus';
  const slim = !full && bmi < 20;
  const broad = body.bodyShape === 'inverted_triangle' || body.bodyShape === 'athletic' || (!!body.shoulderIn && !!body.waistIn && body.shoulderIn * 2.2 > body.waistIn * 1.45 && body.shoulderIn >= 19);
  const pear = body.bodyShape === 'pear' || (!!body.hipIn && !!body.shoulderIn && body.hipIn > body.shoulderIn * 2.3);

  const scored = products.flatMap(p => {
    if (body.recommendedSize && p.sizes.length && !p.sizes.includes(body.recommendedSize)) return [];
    const kind = p.categorySlug, text = `${p.slug} ${p.name}`.toLowerCase();
    const across = /stripe|breton/.test(text), deep = lightness(p.colors[0]?.hex) < 0.35, roomy = /roomy|relaxed|oversized|boxy|dropped/i.test(p.fit || '');
    const why: [number, string][] = [];
    if (full) {
      if (OPEN.includes(kind)) why.push([3, 'An open front makes one long line from top to bottom.']);
      if (deep) why.push([2, 'A deep colour gives a clean, smooth line.']);
      if (roomy) why.push([1, 'Room through the body, so it skims rather than clings.']);
      if (kind === 'tank-tops') why.push([-4, '']);
      if (across) why.push([-3, '']);
      if (kind === 'puffer-jackets') why.push([-2, '']);
    }
    if (slim) {
      if (HEAVY.includes(kind)) why.push([3, 'Heavier cloth adds shape to a slim frame.']);
      if (across) why.push([3, 'Stripes across add width to a slim frame.']);
      if (roomy) why.push([1, 'A roomy cut gives a slim frame more presence.']);
      if (kind === 'tank-tops') why.push([-2, '']);
    }
    if (broad) {
      if (/raglan/.test(text)) why.push([3, 'Raglan sleeves soften broad shoulders.']);
      if (['t-shirts', 'polo-shirts'].includes(kind) && !roomy) why.push([2, 'A clean tee shows off your shoulders.']);
    }
    if (pear && ['denim-jackets', 'jackets'].includes(kind)) why.push([2, 'A jacket with structured shoulders balances the hips.']);
    if (h < 168) {
      if (SHORT.includes(kind)) why.push([1, 'It ends at the hip, so your legs look longer.']);
      if (['cardigans', 'puffer-jackets'].includes(kind)) why.push([-1, '']);
    }
    if (h >= 183 && LAYERS.includes(kind)) why.push([2, 'Layers and longer lines suit your height.']);
    if (body.preferredFit === 'oversized' || body.preferredFit === 'relaxed') { if (roomy) why.push([1, 'The relaxed fit you like.']); }
    else if (body.preferredFit === 'slim' && roomy) why.push([-1, '']);
    const score = why.reduce((s, [n]) => s + n, 0);
    const best = why.filter(([n, r]) => n > 0 && r).sort((a, b) => b[0] - a[0])[0];
    return score > 0 && best ? [{ product: p, reason: best[1], score }] : [];
  });

  scored.sort((a, b) => b.score - a.score);
  const per = new Map<string, number>(), out: typeof scored = [];
  for (const s of scored) {
    const n = per.get(s.product.categorySlug) ?? 0;
    if (n >= 2) continue;
    per.set(s.product.categorySlug, n + 1);
    out.push(s);
    if (out.length >= take) break;
  }
  return out;
}
