'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Sparkles, Camera, Truck, RefreshCw, Star, Heart, Check, Banknote } from 'lucide-react';
import { ProductColor } from '@coded-fit/shared';
import { SizeSelector } from './SizeSelector';
import { ColorSelector } from './ColorSelector';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';
import { useFitStore } from '@/store/fitStore';
import { errorMessage, findVariant, sizeStock, type StoreProduct } from '@/services/api';

export const ProductDetails: React.FC<{ product: StoreProduct }> = ({ product }) => {
  const [color, setColor] = useState<ProductColor>(product.colors[0] || { name: 'Default', hex: '#111111' });
  const stockFor = (size: string) => sizeStock(product, size, product.colors.length ? color.name : undefined);
  const [size, setSize] = useState(() => product.sizes.find(s => stockFor(s) > 0) || '');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState('');

  const addItem = useCartStore(s => s.addItem);
  const { user, toggleWishlist, openLoginModal } = useAuthStore();
  const { recommendedSize, verifiedByUser } = useFitStore();

  const isWishlisted = user?.wishlist?.includes(product.id) || false;
  const soldOut = product.inventory.available <= 0;
  const discountPercent = product.compareAtPrice && product.compareAtPrice > product.price ? Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100) : 0;
  const rating = product.ratings;

  const handleAdd = async () => {
    setError('');
    if (!size) { setError('Choose a size.'); return; }
    const variant = findVariant(product, size, product.colors.length ? color.name : undefined);
    if (!variant || variant.stock <= 0) { setError('That size is sold out.'); return; }
    setAdding(true);
    try {
      await addItem({ productId: product.id, variantId: variant._id, size, colorName: variant.color, qty: 1 });
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async () => {
    if (!user) { openLoginModal('signin'); return; }
    try { await toggleWishlist(product.id); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div className="flex flex-col space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-2">
          {product.badge && <span className="bg-obsidian text-white text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-1">{product.badge}</span>}
          <span className="text-xs text-gray-500">{product.category}</span>
        </div>
        <h1 className="font-headline font-black text-4xl sm:text-5xl leading-[.95] text-obsidian tracking-tight uppercase">{product.name}</h1>
        {rating && rating.count > 0 ? (
          <a href="#reviews" className="inline-flex items-center gap-1.5 mt-3 text-sm text-gray-700 hover:text-obsidian">
            <Star size={15} className="text-vermillion" fill="currentColor" />
            <strong>{rating.average.toFixed(1)}</strong>
            <span className="text-gray-500 underline underline-offset-2">{rating.count} review{rating.count === 1 ? '' : 's'}</span>
          </a>
        ) : (
          <p className="mt-3 text-sm text-gray-500">No reviews yet</p>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-3 pb-5 border-b border-border-light">
        <span className="font-headline font-black text-4xl text-obsidian">₹{product.price.toLocaleString('en-IN')}</span>
        {discountPercent > 0 && (
          <>
            <span className="text-lg text-gray-400 line-through">₹{product.compareAtPrice!.toLocaleString('en-IN')}</span>
            <span className="bg-vermillion text-white text-xs font-mono font-bold px-2 py-1">{discountPercent}% off</span>
          </>
        )}
        <span className="text-xs text-gray-500 w-full">Price includes GST</span>
      </div>

      {product.colors.length > 1 && <ColorSelector colors={product.colors} selectedColor={color} onSelect={c => { setColor(c); setSize(''); }} />}

      {product.sizes.length > 0 && (
        <SizeSelector sizes={product.sizes} selectedSize={size} onSelect={setSize} stock={stockFor} recommendedSize={verifiedByUser ? recommendedSize : undefined} />
      )}

      <div className="space-y-3 pt-1">
        <div className="flex gap-3">
          <button onClick={handleAdd} disabled={adding || soldOut} className="cf-btn cf-btn-dark flex-1 !py-4 !text-[13px]">
            {added && <Check size={16} />}
            {soldOut ? 'Sold out' : adding ? 'Adding…' : added ? 'Added to bag' : 'Add to bag'}
          </button>
          <button
            onClick={handleWishlist}
            className={`w-14 border flex items-center justify-center transition-colors ${isWishlisted ? 'border-vermillion text-vermillion bg-red-50' : 'border-border-light hover:border-obsidian text-obsidian'}`}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            aria-pressed={isWishlisted}
          >
            <Heart size={20} fill={isWishlisted ? 'currentColor' : 'none'} />
          </button>
        </div>
        {error && <p role="alert" className="cf-error">{error}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {product.customizable && (
            <Link href={`/bespoke?productId=${product.id}`} className="cf-btn cf-btn-secondary">
              <Sparkles size={14} /> Customise this piece
            </Link>
          )}
          <Link href={`/try-on?productId=${product.id}`} className={`cf-btn cf-btn-secondary ${product.customizable ? '' : 'sm:col-span-2'}`}>
            <Camera size={14} /> Try it on with a photo
          </Link>
        </div>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5 border-t border-border-light text-xs text-gray-700">
        <li className="flex items-start gap-2"><Truck size={16} className="shrink-0" /> Free delivery on orders over ₹1,999</li>
        <li className="flex items-start gap-2"><RefreshCw size={16} className="shrink-0" /> Easy returns within 7 days of delivery</li>
        <li className="flex items-start gap-2"><Banknote size={16} className="shrink-0" /> Cash on delivery available</li>
      </ul>

      <div className="pt-5 border-t border-border-light space-y-4">
        <div>
          <h2 className="font-headline font-bold text-lg uppercase text-obsidian mb-2">Details</h2>
          <p className="text-[15px] text-gray-700 leading-relaxed">{product.description}</p>
        </div>
        {(product.fabric || product.care) && (
          <dl className="text-sm space-y-2">
            {product.fabric && <div className="flex gap-3"><dt className="text-gray-500 w-20 shrink-0">Fabric</dt><dd className="text-obsidian">{product.fabric}</dd></div>}
            {product.care && <div className="flex gap-3"><dt className="text-gray-500 w-20 shrink-0">Care</dt><dd className="text-obsidian">{product.care}</dd></div>}
          </dl>
        )}
      </div>
    </div>
  );
};
