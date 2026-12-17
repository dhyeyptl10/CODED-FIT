import type { CollarStyle, GarmentType } from '@coded-fit/shared';

/**
 * Made to measure: which garments are offered, what each one lets you choose, and the price.
 * The server works the price out again (backend/services/pricing.js); these numbers only preview it.
 */
export const MONOGRAM_PRICE = 250;
export const COLLAR_PRICE = 150;

type Detail = 'collar' | 'cuff' | 'button';
export interface Garment { id: GarmentType; label: string; blank?: string; category: string; details: Detail[] }

const GARMENTS: Garment[] = [
  { id: 'shirt', label: 'Shirt', category: 'Shirts', details: ['collar', 'cuff', 'button'] },
  { id: 'tshirt', label: 'T-shirt', blank: 'tee', category: 'T-Shirts', details: [] },
  { id: 'hoodie', label: 'Hoodie', blank: 'hoodie', category: 'Hoodies', details: [] },
  { id: 'jacket', label: 'Jacket', blank: 'jacket', category: 'Jackets', details: ['button'] },
  { id: 'pants', label: 'Trousers', blank: 'jogger', category: 'Bottoms', details: [] }
];

interface Base { studioType?: string; customizable?: boolean; category: string }

/** The store piece an order is based on: the studio's plain garment, or a shop piece marked for it. */
export function baseFor<T extends Base>(garment: GarmentType, products: T[]): T | undefined {
  const g = GARMENTS.find(x => x.id === garment);
  if (!g) return undefined;
  return products.find(p => !!g.blank && p.studioType === g.blank) || products.find(p => !!p.customizable && p.category === g.category);
}

export const offered = (products: Base[]) => GARMENTS.filter(g => baseFor(g.id, products));

export const detailsFor = (garment: GarmentType): Detail[] => GARMENTS.find(g => g.id === garment)?.details ?? [];

export function tailoringPrice(p: { garment: GarmentType; base: number; fabric: number; collar: CollarStyle; monogram: string }) {
  const collar = detailsFor(p.garment).includes('collar') && p.collar !== 'spread' ? COLLAR_PRICE : 0;
  return p.base + p.fabric + collar + (p.monogram.trim() ? MONOGRAM_PRICE : 0);
}

/** "chestIn" → "Chest (in)"; "shirtLengthIn" → "Best shirt, length (in)". */
export function measureLabel(key: string) {
  const [, shirt, name, unit] = /^(shirt(?=[A-Z]))?(.+?)(In|Cm|Kg)$/.exec(key) || [];
  if (!name) return key;
  const word = name.toLowerCase();
  return `${shirt ? `Best shirt, ${word}` : word[0].toUpperCase() + word.slice(1)} (${unit.toLowerCase()})`;
}
