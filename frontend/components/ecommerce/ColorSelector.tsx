'use client';

import React from 'react';
import { ProductColor } from '@coded-fit/shared';

interface Props {
  colors: ProductColor[];
  selectedColor: ProductColor;
  onSelect: (color: ProductColor) => void;
}

export const ColorSelector: React.FC<Props> = ({ colors, selectedColor, onSelect }) => (
  <div className="space-y-2">
    <p className="text-sm font-semibold text-obsidian">
      Colour<span className="font-normal text-gray-600">: {selectedColor.name}</span>
    </p>
    <div className="flex items-center gap-2.5" role="radiogroup" aria-label="Colour">
      {colors.map(c => {
        const isSelected = selectedColor.name === c.name;
        return (
          <button
            key={c.name}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={c.name}
            onClick={() => onSelect(c)}
            className={`w-9 h-9 rounded-full p-0.5 border-2 transition-colors ${isSelected ? 'border-obsidian' : 'border-transparent hover:border-gray-300'}`}
            title={c.name}
          >
            <span className="block w-full h-full rounded-full border border-gray-300" style={{ backgroundColor: c.hex }} />
          </button>
        );
      })}
    </div>
  </div>
);
