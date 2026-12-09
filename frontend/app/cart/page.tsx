'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShoppingBag, ShieldCheck, Trash2, RotateCcw } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { CartItem } from '@/components/ecommerce/CartItem';
import { BagSummary } from '@/components/ecommerce/BagSummary';
import { errorMessage } from '@/services/api';

export default function CartPage() {
  const { items, clearCart, error } = useCartStore();
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');

  const clear = async () => {
    if (!window.confirm('Remove everything from your bag?')) return;
    setClearing(true);
    setClearError('');
    try { await clearCart(); } catch (e) { setClearError(errorMessage(e)); } finally { setClearing(false); }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center space-y-5">
        <ShoppingBag size={44} className="mx-auto text-gray-300" />
        <h1 className="font-headline font-black text-4xl text-obsidian uppercase">Your bag is empty</h1>
        <p className="text-gray-500 max-w-sm mx-auto">Browse the collection or design a piece of your own in the studio.</p>
        <div className="flex flex-wrap gap-3 justify-center pt-2">
          <Link href="/shop" className="cf-btn cf-btn-primary">Shop all pieces</Link>
          <Link href="/studio" className="cf-btn cf-btn-secondary">Design your own</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap gap-4 justify-between items-end pb-5 border-b border-border-light">
        <div>
          <p className="cf-kicker mb-1">Shopping bag</p>
          <h1 className="font-headline font-black text-4xl text-obsidian tracking-tight uppercase">
            Your bag <span className="text-gray-400">({items.reduce((s, i) => s + i.qty, 0)})</span>
          </h1>
        </div>
        <button onClick={clear} disabled={clearing} className="text-sm text-gray-500 hover:text-vermillion flex items-center gap-1.5 transition-colors">
          <Trash2 size={14} /> {clearing ? 'Removing…' : 'Remove all'}
        </button>
      </div>

      {(error || clearError) && <p role="alert" className="cf-error">{error || clearError}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        <div className="lg:col-span-8 bg-white px-4 sm:px-6 border border-border-light divide-y divide-border-light">
          {items.map(item => <CartItem key={item.id} item={item} />)}
        </div>

        <aside className="lg:col-span-4 bg-white p-6 border border-border-light space-y-5 lg:sticky lg:top-28">
          <h2 className="font-headline font-bold text-lg text-obsidian uppercase tracking-wide">Order summary</h2>
          <BagSummary />
          <ul className="text-xs text-gray-500 space-y-1.5 pt-1">
            <li className="flex items-center gap-2"><RotateCcw size={13} /> Easy returns within 7 days of delivery</li>
            <li className="flex items-center gap-2"><ShieldCheck size={13} className="text-emerald-600" /> Cash on delivery and secure online payment</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
