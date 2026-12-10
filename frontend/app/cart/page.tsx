'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCartStore } from '@/store/cartStore';
import { CartItem } from '@/components/ecommerce/CartItem';
import { BagSummary } from '@/components/ecommerce/BagSummary';
import { errorMessage } from '@/services/api';
import { inr } from '@/lib/collections';

export default function CartPage() {
  const { items, totals, clearCart, error } = useCartStore();
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  useEffect(() => { document.title = 'Your bag | Coded Fit'; }, []);

  const clear = async () => {
    if (!window.confirm('Remove everything from your bag?')) return;
    setClearing(true);
    setClearError('');
    try { await clearCart(); } catch (e) { setClearError(errorMessage(e)); } finally { setClearing(false); }
  };

  return (
    <section className="bag-page">
      <Link className="back-link" href="/shop">← Continue shopping</Link>
      <h1 tabIndex={-1}>Your bag</h1>
      {items.length === 0 ? (
        <p className="empty-note">Your bag is empty. <Link href="/shop">Explore the collection</Link> or <Link href="/studio">design your own</Link>.</p>
      ) : (
        <>
          {(error || clearError) && <p role="alert" className="cf-error">{error || clearError}</p>}
          <div className="bag-lines">{items.map(item => <CartItem key={item.id} item={item} />)}</div>
          <p className="bag-total"><strong>Subtotal</strong><span>{inr(totals.subtotal)}</span></p>
          <div className="bag-summary">
            <BagSummary />
            <button onClick={clear} disabled={clearing} className="link-button bag-clear">{clearing ? 'Removing…' : 'Remove everything'}</button>
          </div>
        </>
      )}
    </section>
  );
}
