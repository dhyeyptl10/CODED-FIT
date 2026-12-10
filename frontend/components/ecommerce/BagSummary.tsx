'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Tag, Truck, X } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Coupon box, totals and the checkout button. Shared by the bag drawer and the bag page. */
export function BagSummary({ onCheckout }: { onCheckout?: () => void }) {
  const { totals, hasIssues, applyCoupon, removeCoupon } = useCartStore();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    const res = await applyCoupon(code);
    setMsg({ text: res.message, error: !res.success });
    if (res.success) setCode('');
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    try { await removeCoupon(); setMsg(null); } finally { setBusy(false); }
  };

  const toFree = totals.freeShippingThreshold - (totals.subtotal - totals.discount);

  return (
    <div className="space-y-4">
      <div>
        {totals.appliedCoupon ? (
          <div className="flex justify-between items-center bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm">
            <span className="text-emerald-800 font-semibold flex items-center gap-1.5"><Tag size={14} /> {totals.appliedCoupon.code} applied</span>
            <button onClick={remove} disabled={busy} className="text-gray-500 hover:text-vermillion p-0.5" aria-label="Remove code"><X size={15} /></button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex gap-2">
            <label htmlFor="bag-coupon" className="sr-only">Discount code</label>
            <input id="bag-coupon" value={code} onChange={e => setCode(e.target.value)} placeholder="Try CODED10" className="cf-input !py-2 uppercase flex-1" />
            <button type="submit" disabled={busy || !code.trim()} className="cf-btn cf-btn-dark !px-4 !py-2">Apply</button>
          </form>
        )}
        {msg && <p className={`text-xs mt-1.5 ${msg.error ? 'text-vermillion' : 'text-emerald-700'}`}>{msg.text}</p>}
      </div>

      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between text-gray-600"><dt>Subtotal</dt><dd>{inr(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div className="flex justify-between text-emerald-700 font-medium"><dt>Discount</dt><dd>−{inr(totals.discount)}</dd></div>}
        <div className="flex justify-between text-gray-600"><dt>Delivery</dt><dd>{totals.shipping === 0 ? <strong className="text-emerald-700">Free</strong> : inr(totals.shipping)}</dd></div>
        <div className="pt-2 border-t border-border-light flex justify-between font-headline font-bold text-xl text-obsidian uppercase"><dt>Total</dt><dd>{inr(totals.total)}</dd></div>
        <p className="text-xs text-gray-500">Prices include GST of {inr(totals.tax)}.</p>
      </dl>

      <div className="ship-progress">
        <p><Truck size={14} aria-hidden="true" /> {toFree > 0 ? `Add ${inr(toFree)} more for free standard shipping.` : 'You’ve unlocked free standard shipping.'}</p>
        <div className="ship-bar" role="progressbar" aria-label="Progress to free shipping" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, ((totals.subtotal - totals.discount) / (totals.freeShippingThreshold || 1)) * 100))}>
          <span style={{ width: `${Math.min(100, ((totals.subtotal - totals.discount) / (totals.freeShippingThreshold || 1)) * 100)}%` }} />
        </div>
      </div>

      {hasIssues ? (
        <p className="cf-error">Some items need attention before you can check out.</p>
      ) : (
        <Link href="/checkout" onClick={onCheckout} className="checkout-button">
          Checkout <ArrowRight size={16} />
        </Link>
      )}
    </div>
  );
}
