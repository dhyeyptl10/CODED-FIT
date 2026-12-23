'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface FilterState {
  category: string;
  gender: string;
  fit: string;
  maxPrice: number;
  inStock: boolean;
  sort: string;
}

export const SHOP_CATEGORIES = ['T-Shirts', 'Shirts', 'Hoodies', 'Jackets', 'Bottoms', 'Accessories'];
const GENDERS: [string, string][] = [['all', 'All'], ['men', 'Men'], ['women', 'Women'], ['unisex', 'Unisex']];
const FITS = ['all', 'oversized', 'relaxed', 'regular', 'slim'];

type PanelProps = { filters: FilterState; onChange: (f: FilterState) => void; priceCeiling: number; counts?: Record<string, number> };

const chip = (active: boolean) =>
  `px-3 py-1.5 text-[13px] border transition-colors ${active ? 'bg-obsidian text-white border-obsidian' : 'bg-surface text-obsidian border-border-light hover:border-obsidian'}`;

/** The filter controls. Used in the desktop sidebar and inside the phone drawer. */
export function FilterPanel({ filters, onChange, priceCeiling, counts }: PanelProps) {
  return (
    <div className="space-y-6 text-sm">
      <fieldset>
        <legend className="font-semibold text-obsidian mb-2">Category</legend>
        <div className="flex flex-col">
          {['', ...SHOP_CATEGORIES].map(cat => {
            const active = filters.category === cat;
            return (
              <button
                key={cat || 'all'}
                onClick={() => onChange({ ...filters, category: cat })}
                aria-pressed={active}
                className={`flex justify-between py-1.5 text-left transition-colors ${active ? 'text-obsidian font-semibold' : 'text-gray-600 hover:text-obsidian'}`}
              >
                <span className={active ? 'border-b-2 border-vermillion' : ''}>{cat || 'All pieces'}</span>
                {counts && <span className="text-gray-400 text-xs">{cat ? counts[cat] || 0 : counts.__all || 0}</span>}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="pt-5 border-t border-border-light">
        <legend className="font-semibold text-obsidian mb-2">Shop for</legend>
        <div className="flex flex-wrap gap-1.5">
          {GENDERS.map(([value, label]) => (
            <button key={value} onClick={() => onChange({ ...filters, gender: value })} aria-pressed={filters.gender === value} className={chip(filters.gender === value)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="pt-5 border-t border-border-light">
        <legend className="font-semibold text-obsidian mb-2">Fit</legend>
        <div className="flex flex-wrap gap-1.5">
          {FITS.map(fit => (
            <button key={fit} onClick={() => onChange({ ...filters, fit })} aria-pressed={filters.fit === fit} className={`${chip(filters.fit === fit)} capitalize`}>
              {fit === 'all' ? 'Any fit' : fit}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="pt-5 border-t border-border-light">
        <legend className="w-full flex justify-between font-semibold text-obsidian mb-2">
          <span>Max price</span>
          <span>₹{Math.min(filters.maxPrice, priceCeiling).toLocaleString('en-IN')}</span>
        </legend>
        <input
          type="range"
          aria-label="Maximum price"
          min={500}
          max={priceCeiling}
          step={100}
          value={Math.min(filters.maxPrice, priceCeiling)}
          onChange={e => onChange({ ...filters, maxPrice: Number(e.target.value) })}
          className="w-full accent-[#e5192b]"
        />
      </fieldset>

      <label className="pt-5 border-t border-border-light flex items-center gap-2 cursor-pointer">
        <input type="checkbox" className="w-4 h-4 accent-[#e5192b]" checked={filters.inStock} onChange={e => onChange({ ...filters, inStock: e.target.checked })} />
        Hide sold-out pieces
      </label>
    </div>
  );
}

type DrawerProps = PanelProps & { isOpen: boolean; onClose: () => void; onReset: () => void; resultCount: number };

export const FilterDrawer: React.FC<DrawerProps> = ({ isOpen, onClose, onReset, resultCount, ...panel }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[60] overflow-hidden" role="dialog" aria-modal="true" aria-label="Filters">
      <div className="absolute inset-0 bg-black/50 cf-fade" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-sm bg-surface flex flex-col shadow-2xl cf-slide-in">
          <div className="px-6 py-4 border-b border-border-light flex justify-between items-center">
            <h3 className="font-headline font-black text-2xl text-obsidian uppercase">Filters</h3>
            <div className="flex items-center gap-4">
              <button onClick={onReset} className="text-sm text-gray-500 hover:text-obsidian underline underline-offset-2">Clear all</button>
              <button onClick={onClose} aria-label="Close filters" className="text-gray-500 hover:text-obsidian"><X size={22} /></button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-6"><FilterPanel {...panel} /></div>
          <div className="p-4 border-t border-border-light">
            <button onClick={onClose} className="cf-btn cf-btn-dark w-full">Show {resultCount} piece{resultCount === 1 ? '' : 's'}</button>
          </div>
        </div>
      </div>
    </div>
  );
};
