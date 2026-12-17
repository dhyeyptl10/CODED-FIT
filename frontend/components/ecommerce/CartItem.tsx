'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useCartStore, type BagItem } from '@/store/cartStore';
import { errorMessage } from '@/services/api';
import { finishWords, inWords } from '@/lib/designer/parts';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const SOURCE_LABEL: Record<string, string> = { 'print-studio': 'Custom print', design: 'Your own design', tailoring: 'Made to measure', 'design-studio': 'Custom design', bespoke: 'Made to measure' };

export const CartItem: React.FC<{ item: BagItem }> = ({ item }) => {
  const { updateQty, removeItem, closeDrawer } = useCartStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const outfit = item.outfit;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const maxQty = Math.min(10, item.available || 10);
  const details = outfit
    ? [
        outfit.garment && inWords(outfit.garment.parts),
        outfit.garment && finishWords(outfit.garment.parts),
        outfit.fabricName,
        outfit.fit && `${outfit.fit} fit`,
        outfit.options?.collar && `${outfit.options.collar} collar`,
        outfit.options?.cuff && `${outfit.options.cuff} cuff`,
        outfit.monogram && `Monogram “${outfit.monogram}”`
      ].filter(Boolean)
    : [];
  const printed = outfit?.printLayers?.filter(l => l.text || l.image) || [];

  return (
    <div className={`py-4 flex gap-4 items-start transition-opacity ${busy ? 'opacity-60' : ''}`}>
      <Link href={item.slug ? `/product/${item.slug}` : '/shop'} onClick={closeDrawer} className="w-20 h-24 bg-alabaster overflow-hidden shrink-0 relative border border-border-light">
        <img src={item.image || '/images/placeholder.svg'} alt={item.name} className="w-full h-full object-cover" />
        {outfit && (
          <span className="absolute bottom-0 inset-x-0 bg-obsidian text-white text-[9px] font-semibold uppercase tracking-wide text-center py-0.5">
            {SOURCE_LABEL[outfit.source] || 'Custom'}
          </span>
        )}
      </Link>

      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-start gap-2">
          <h4 className="font-headline font-bold text-base leading-tight text-obsidian uppercase">{item.name}</h4>
          <button onClick={() => run(() => removeItem(item.id))} disabled={busy} className="text-gray-400 hover:text-vermillion transition-colors p-1 -mr-1" aria-label={`Remove ${item.name}`}>
            <Trash2 size={15} />
          </button>
        </div>

        <p className="flex flex-wrap items-center gap-x-3 mt-1 text-xs text-gray-600">
          <span>Size <strong className="text-obsidian">{item.size}</strong></span>
          {item.colorName && (
            <span className="flex items-center gap-1">
              {item.colorHex && <span className="w-2.5 h-2.5 rounded-full border border-gray-300" style={{ backgroundColor: item.colorHex }} />}
              {item.colorName}
            </span>
          )}
        </p>

        {(details.length > 0 || printed.length > 0) && (
          <div className="mt-2 p-2 bg-alabaster border border-border-light text-[11px] text-gray-700 space-y-1">
            {details.length > 0 && <p className="capitalize">{details.join(' · ')}</p>}
            {printed.map(l => (
              <p key={l.id} className="flex items-center gap-2 break-all">
                {l.image && <img src={l.image} alt="Your artwork" className="w-8 h-8 object-contain bg-white border border-border-light" />}
                <span><span className="capitalize">{l.side}</span>: {l.kind === 'image' ? 'your artwork' : `“${l.text}”`}</span>
              </p>
            ))}
          </div>
        )}

        {item.issue && <p className="mt-2 text-xs font-medium text-vermillion">{item.issue}</p>}
        {error && <p role="alert" className="mt-2 text-xs font-medium text-vermillion">{error}</p>}

        <div className="flex justify-between items-center mt-3">
          <div className="flex items-center border border-border-light bg-white" role="group" aria-label="Quantity">
            <button onClick={() => run(() => updateQty(item.id, item.qty - 1))} disabled={busy} className="px-2.5 py-1.5 text-gray-500 hover:text-obsidian" aria-label="Decrease quantity">
              <Minus size={12} />
            </button>
            <span className="px-2.5 text-sm font-semibold text-obsidian min-w-[2ch] text-center" aria-live="polite">{item.qty}</span>
            <button onClick={() => run(() => updateQty(item.id, item.qty + 1))} disabled={busy || item.qty >= maxQty} className="px-2.5 py-1.5 text-gray-500 hover:text-obsidian disabled:opacity-30" aria-label="Increase quantity">
              <Plus size={12} />
            </button>
          </div>
          <div className="text-right">
            {item.originalPrice && <span className="block text-xs text-gray-400 line-through">{inr(item.originalPrice * item.qty)}</span>}
            <span className="font-headline font-bold text-lg text-obsidian">{inr(item.price * item.qty)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
