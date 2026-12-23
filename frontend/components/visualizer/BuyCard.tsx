'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Loader2, ShoppingBag } from 'lucide-react';
import { errorMessage, findVariant, sizeStock, type BodyProfile, type StoreProduct } from '@/services/api';
import { garmentFit, suggestSize, VERDICT_LABEL } from '@/lib/fitPreview';
import { inr } from '@/lib/collections';
import { useCartStore } from '@/store/cartStore';

interface Props {
  product: StoreProduct;
  profile: BodyProfile;
  size: string;
  onSize: (size: string) => void;
  /** Worn in 3D, so another size shows on the body. */
  in3d: boolean;
}

/** The piece you are wearing: your size, how it fits, and into the bag. */
export function BuyCard({ product, profile, size, onSize, in3d }: Props) {
  const addItem = useCartStore(s => s.addItem);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const suggested = suggestSize(product, profile);
  const fit = size ? garmentFit(product, size, profile) : null;
  const colour = product.colors[0]?.name;
  const out = !!size && sizeStock(product, size, colour) <= 0;

  const add = async () => {
    const variant = findVariant(product, size, colour) || findVariant(product, size);
    if (!variant) return setError('Choose a size.');
    setBusy(true);
    setError('');
    try {
      await addItem({ productId: product.id, variantId: variant._id, size, colorName: variant.color, qty: 1 });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="border border-gray-900 p-4 sm:p-5" aria-label={`You are wearing ${product.name}`}>
      <div className="flex gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={product.images[0]} alt="" className="h-24 w-[72px] shrink-0 bg-gray-100 object-cover" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold leading-tight">{product.name}</h3>
            <p className="shrink-0 text-lg font-semibold tabular-nums">{inr(product.price)}</p>
          </div>
          <p className="mt-1 text-[13px] text-gray-600">
            {suggested ? <>Your size is <strong className="text-gray-900">{suggested}</strong>.{in3d && product.sizes.length > 1 ? ' Pick another one to see it tighter or roomier.' : ''}</> : 'Choose the size you normally wear.'}
          </p>
          <Link href={`/product/${product.slug}`} className="cf-link mt-1 inline-block text-[13px]">Fabric, care and reviews</Link>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
        {product.sizes.map(s => {
          const none = sizeStock(product, s, colour) <= 0;
          return (
            <button key={s} type="button" role="radio" aria-checked={size === s} onClick={() => onSize(s)} title={none ? `${s} is sold out` : undefined} className={`min-w-[2.75rem] border px-3 py-2 text-sm font-semibold ${size === s ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'} ${none ? 'line-through opacity-60' : ''}`}>
              {s}
            </button>
          );
        })}
      </div>
      {fit && <p className="mt-3 text-[13px] text-gray-700">{fit.areas.map(a => `${a.area}: ${VERDICT_LABEL[a.verdict].toLowerCase()}`).join(' · ')}</p>}
      <button type="button" onClick={add} disabled={busy || out || !size} className="cf-btn cf-btn-primary mt-4 w-full">
        {busy ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />} {out ? `${size} is sold out` : 'Add to bag'}
      </button>
      {error && <p role="alert" className="cf-error mt-3">{error}</p>}
    </article>
  );
}
