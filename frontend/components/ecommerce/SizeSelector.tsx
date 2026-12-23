'use client';

import React from 'react';
import Link from 'next/link';
import { Ruler } from 'lucide-react';

interface Props {
  sizes: string[];
  selectedSize: string;
  onSelect: (size: string) => void;
  /** Shown only when the shopper has entered their own measurements. */
  recommendedSize?: string;
  /** Units left per size; sizes at 0 can't be picked. */
  stock?: (size: string) => number;
}

export const SizeSelector: React.FC<Props> = ({ sizes, selectedSize, onSelect, recommendedSize, stock }) => {
  const left = stock && selectedSize ? stock(selectedSize) : undefined;
  return (
    <div className="space-y-2.5">
      <div className="flex justify-between items-center text-sm">
        <span className="font-semibold text-obsidian">
          Size{selectedSize && <span className="font-normal text-gray-600">: {selectedSize}</span>}
        </span>
        <div className="flex items-center gap-3 text-xs">
          {recommendedSize && sizes.includes(recommendedSize) && <span className="text-gray-600">Your size from your measurements: <strong className="text-obsidian">{recommendedSize}</strong></span>}
          <Link href="/fit?tab=size" className="text-obsidian hover:text-vermillion flex items-center gap-1 underline underline-offset-2">
            <Ruler size={12} /> Find my size
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Size">
        {sizes.map(size => {
          const isSelected = selectedSize === size;
          const out = stock ? stock(size) <= 0 : false;
          return (
            <button
              key={size}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={out}
              onClick={() => onSelect(size)}
              aria-label={out ? `${size}, sold out` : size}
              className={`relative py-3 font-mono text-sm font-bold border transition-colors ${
                out
                  ? 'text-gray-300 border-border-light line-through'
                  : isSelected
                  ? 'bg-obsidian text-white border-obsidian'
                  : 'bg-surface text-obsidian border-border-light hover:border-obsidian'
              }`}
            >
              {size}
              {recommendedSize === size && !out && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-vermillion" aria-hidden />}
            </button>
          );
        })}
      </div>
      {left !== undefined && left > 0 && left <= 5 && <p className="text-xs font-medium text-vermillion">Only {left} left in {selectedSize}</p>}
    </div>
  );
};
