/** Numbers behind the 3D body: how it changes with height, weight and a garment's size. No three.js here, so it can be tested. */

export interface BodySize { heightCm: number; weightKg: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * How much wider (+) or slimmer (−) the body is than on its photo: 0.1 = 10 % more girth.
 * A body is about as heavy as the room it takes: height × girth². Scaling to the new height already changes the girth in step.
 */
export function girthChange(photo: BodySize, now: BodySize): number {
  const taller = now.heightCm / photo.heightCm;
  return clamp(Math.sqrt(now.weightKg / photo.weightKg / taller ** 3) - 1, -0.24, 0.42);
}

/** How much roomier the chosen size is than the size that fits, from the same size chart: 0.07 = 7 % more cloth around. */
export function roomChange(chosen: { area: string; garment: number }[] | null, fitting: { area: string; garment: number }[] | null): number {
  const a = chosen?.[0], b = fitting?.[0];
  if (!a || !b || a.area !== b.area || !(b.garment > 0)) return 0;
  return clamp(a.garment / b.garment - 1, -0.1, 0.22);
}

export type PieceKind = 'top' | 'bottom' | 'shoes' | 'cap';
export const PIECE_KINDS: { kind: PieceKind; label: string; none: string; own: string }[] = [
  { kind: 'top', label: 'Top', none: 'As in your photo', own: 'a T-shirt, shirt, kurta, hoodie or jacket' },
  { kind: 'bottom', label: 'Trousers', none: 'As in your photo', own: 'trousers, jeans or shorts' },
  { kind: 'shoes', label: 'Shoes', none: 'As in your photo', own: 'shoes' },
  { kind: 'cap', label: 'Cap', none: 'No cap', own: 'a cap or hat' }
];

/** The part of the body a store product is worn on, or null. Same rule as the server. */
export function kindOfProduct(p: { name: string; categorySlug: string }): PieceKind | null {
  const name = p.name.toLowerCase();
  if (/\b(cap|hat|beanie)\b/.test(name)) return 'cap';
  if (/\b(shoes?|sneakers?|trainers?|boots?|loafers?)\b/.test(name)) return 'shoes';
  if (/trouser|jean|pant|jogger|^denim$|^shorts?$/.test(p.categorySlug)) return 'bottom';
  return p.categorySlug === 'accessories' ? null : 'top';
}

/** "about 14 min", "about 1 h 10 min" */
export function waitText(minutes: number | null | undefined): string {
  if (!minutes || minutes < 1) return 'almost ready';
  if (minutes < 60) return `about ${minutes} min`;
  const h = Math.floor(minutes / 60), m = Math.round((minutes % 60) / 5) * 5;
  return `about ${m === 60 ? h + 1 : h} h${m && m !== 60 ? ` ${m} min` : ''}`;
}
