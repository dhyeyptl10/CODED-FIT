'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { BodyProfile, StoreProduct } from '@/services/api';
import { useCatalog } from '@/lib/useCatalog';
import { garmentFit, garmentShapes, suggestSize, FAMILY_LABEL, VERDICT_LABEL, type Verdict } from '@/lib/fitPreview';
import type { GarmentOverlay } from './BodyFigure';

const CATEGORIES = [
  { slug: 't-shirts', label: 'T-shirts' },
  { slug: 'shirts', label: 'Shirts' },
  { slug: 'hoodies', label: 'Hoodies' },
  { slug: 'jackets', label: 'Jackets' },
  { slug: 'tailoring', label: 'Tailoring' },
  { slug: 'trousers-denim', label: 'Trousers' }
];

const TONE: Record<Verdict, string> = {
  tight: 'text-[#e5192b]',
  close: 'text-amber-700',
  regular: 'text-gray-900',
  loose: 'text-gray-600',
  roomy: 'text-gray-600'
};

interface Props {
  profile: BodyProfile;
  cutout: { width: number; height: number } | null;
  onOverlay: (o: GarmentOverlay | null) => void;
  /** The piece and size being looked at, for the 3D twin. */
  onSelection?: (s: { product: StoreProduct; size: string } | null) => void;
}

/** Pick a product and size; see how it compares with your measurements and where it sits on your outline. */
export function FitPreview({ profile, cutout, onOverlay, onSelection }: Props) {
  const [category, setCategory] = useState('t-shirts');
  const { products, loading, error, retry } = useCatalog({ category, limit: 12 });
  const [product, setProduct] = useState<StoreProduct | null>(null);
  const [size, setSize] = useState('');

  useEffect(() => {
    if (products.length && (!product || product.categorySlug !== category)) setProduct(products[0]);
  }, [products, product, category]);

  const suggested = useMemo(() => (product ? suggestSize(product, profile) : null), [product, profile]);
  useEffect(() => {
    if (product) setSize(suggested && product.sizes.includes(suggested) ? suggested : product.sizes[0] || '');
  }, [product, suggested]);

  const fit = useMemo(() => (product && size ? garmentFit(product, size, profile) : null), [product, size, profile]);

  useEffect(() => {
    onSelection?.(product && size ? { product, size } : null);
  }, [product, size, onSelection]);

  const cutW = cutout?.width ?? 0;
  const cutH = cutout?.height ?? 0;
  useEffect(() => {
    if (!fit || !product || !cutW || !cutH) return onOverlay(null);
    const shapes = garmentShapes(fit, profile, cutW, cutH);
    onOverlay(shapes ? { ...shapes, color: product.colors[0]?.hex || '#777777', label: `${product.id}-${size}` } : null);
  }, [fit, product, size, profile, cutW, cutH, onOverlay]);

  return (
    <section aria-labelledby="fit-preview-title">
      <h2 id="fit-preview-title" className="font-headline text-2xl font-black uppercase tracking-tight">Try a piece on your profile</h2>
      <p className="mt-1 text-sm text-gray-600">
        Pick a piece and a size. We compare its size chart with your measurements and sketch where it sits on your outline.
      </p>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Clothing type">
        {CATEGORIES.map(c => (
          <button key={c.slug} type="button" role="tab" aria-selected={category === c.slug} onClick={() => { setCategory(c.slug); setProduct(null); }} className={`cf-option shrink-0 ${category === c.slug ? 'is-active' : ''}`}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
        {loading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 w-20 shrink-0 animate-pulse rounded bg-gray-100" />)}
        {error && (
          <p className="cf-error">
            {error} <button type="button" onClick={retry} className="cf-link">Try again</button>
          </p>
        )}
        {!loading && !error && products.length === 0 && <p className="text-sm text-gray-500">Nothing in this category right now.</p>}
        {!loading &&
          products.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setProduct(p)}
              aria-pressed={product?.id === p.id}
              className={`w-20 shrink-0 text-left transition ${product?.id === p.id ? 'opacity-100' : 'opacity-70 hover:opacity-100'}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.images[0]} alt="" className={`aspect-[3/4] w-full rounded object-cover ${product?.id === p.id ? 'outline outline-2 outline-offset-2 outline-[#e5192b]' : ''}`} loading="lazy" />
              <span className="mt-1.5 block line-clamp-2 text-[11px] leading-tight text-gray-800">{p.name}</span>
            </button>
          ))}
      </div>

      {product && fit && (
        <div className="cf-fade mt-4 rounded border border-gray-200">
          <div className="flex items-start justify-between gap-4 border-b border-gray-200 p-4">
            <div>
              <p className="font-semibold text-gray-900">{product.name}</p>
              <p className="text-[13px] text-gray-500">
                {FAMILY_LABEL[fit.family]} · {fit.style} fit
              </p>
            </div>
            <Link href={`/product/${product.slug}`} className="cf-link inline-flex shrink-0 items-center gap-1 text-sm">
              View <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="p-4">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
              {product.sizes.map(s => (
                <button key={s} type="button" role="radio" aria-checked={size === s} onClick={() => setSize(s)} className={`cf-option relative min-w-[3rem] ${size === s ? 'is-active' : ''}`}>
                  {s}
                  {s === suggested && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[#e5192b]" aria-label="Suggested" />}
                </button>
              ))}
            </div>
            {suggested && (
              <p className="mt-2 text-[13px] text-gray-600">
                Suggested size <strong className="text-gray-900">{suggested}</strong>, the smallest that isn’t tight anywhere.
              </p>
            )}

            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-gray-500">
                  <th className="pb-2 font-semibold">Area</th>
                  <th className="pb-2 text-right font-semibold">You</th>
                  <th className="pb-2 text-right font-semibold">Garment</th>
                  <th className="pb-2 pl-4 font-semibold">Fit</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {fit.areas.map(a => (
                  <tr key={a.area} className="border-t border-gray-100">
                    <td className="py-2">{a.area}</td>
                    <td className="py-2 text-right">{a.body}″</td>
                    <td className="py-2 text-right">{a.garment.toFixed(1)}″</td>
                    <td className={`py-2 pl-4 font-medium ${TONE[a.verdict]}`}>{VERDICT_LABEL[a.verdict]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[13px] text-gray-700">{fit.hemNote}</p>
            <p className="mt-3 text-[11px] leading-relaxed text-gray-500">
              The sketch shows where the garment sits, drawn from your measurements and our standard size chart. It isn’t a photo of the fabric on you.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
