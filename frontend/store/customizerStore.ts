import { create } from 'zustand';
import type { ButtonStyle, CollarStyle, CuffStyle, GarmentType } from '@coded-fit/shared';

export type Cut = 'slim' | 'regular' | 'relaxed' | 'oversized';

/** The made-to-measure piece being put together. */
export interface Design {
  garmentType: GarmentType;
  fabricId: string;
  colorHex: string;
  colorName: string;
  fit: Cut;
  collar: CollarStyle;
  cuff: CuffStyle;
  button: ButtonStyle;
  /** Initials on the chest; empty for none. */
  monogram: string;
}

interface CustomizerStore extends Design {
  change: (values: Partial<Design>) => void;
}

export const useCustomizerStore = create<CustomizerStore>(set => ({
  garmentType: 'tshirt',
  fabricId: 'gots_cotton',
  colorHex: '#1F2A44',
  colorName: 'Navy',
  fit: 'regular',
  collar: 'spread',
  cuff: 'barrel',
  button: 'matte-obsidian',
  monogram: '',
  change: values => set(values)
}));
