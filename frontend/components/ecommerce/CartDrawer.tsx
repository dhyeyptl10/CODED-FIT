'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { X, ShoppingBag } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { CartItem } from './CartItem';
import { BagSummary } from './BagSummary';

export const CartDrawer: React.FC = () => {
  const { items, isDrawerOpen, closeDrawer, error } = useCartStore();

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [isDrawerOpen, closeDrawer]);

  if (!isDrawerOpen) return null;
  const count = items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="fixed inset-0 z-[60] overflow-hidden" role="dialog" aria-modal="true" aria-label="Your bag">
      <div className="absolute inset-0 bg-black/50 cf-fade" onClick={closeDrawer} />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-md bg-surface flex flex-col shadow-2xl cf-slide-in">
          <div className="px-6 py-5 border-b border-border-light flex justify-between items-center">
            <h3 className="font-headline font-black text-2xl text-obsidian tracking-tight uppercase flex items-center gap-2">
              <ShoppingBag size={20} /> Your bag <span className="text-gray-400 font-semibold">({count})</span>
            </h3>
            <button aria-label="Close bag" onClick={closeDrawer} className="p-1.5 text-gray-500 hover:text-obsidian transition-colors">
              <X size={22} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 divide-y divide-border-light">
            {error && <p role="alert" className="cf-error my-4">{error}</p>}
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <ShoppingBag size={40} className="text-gray-300 mb-4" />
                <h4 className="font-headline font-bold text-2xl uppercase text-obsidian">Your bag is empty</h4>
                <p className="text-sm text-gray-500 max-w-xs mt-1">Find something you like, or design your own piece.</p>
                <div className="mt-6 flex flex-col gap-2 w-full max-w-xs">
                  <Link href="/shop" onClick={closeDrawer} className="cf-btn cf-btn-dark">Shop all pieces</Link>
                  <Link href="/studio" onClick={closeDrawer} className="cf-btn cf-btn-secondary">Design your own</Link>
                </div>
              </div>
            ) : (
              items.map(item => <CartItem key={item.id} item={item} />)
            )}
          </div>

          {items.length > 0 && (
            <div className="p-6 bg-alabaster border-t border-border-light space-y-3">
              <BagSummary onCheckout={closeDrawer} />
              <Link href="/cart" onClick={closeDrawer} className="block text-center cf-link">View full bag</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
