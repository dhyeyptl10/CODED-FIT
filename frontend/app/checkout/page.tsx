'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Lock, CreditCard, Truck, Banknote, Plus, MapPin } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';
import { openCheckout } from '@/lib/checkout';
import { api, errorMessage, type Address, type ApiOrder, type Totals } from '@/services/api';
import AddressForm from '@/components/account/AddressForm';
import { confetti } from '@/lib/motion';

type Quote = { totals: Totals; codAvailable: boolean; codLimit: number; onlinePaymentsEnabled: boolean; hasIssues: boolean };
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export default function CheckoutPage() {
  const router = useRouter();
  const { items, refresh } = useCartStore();
  const { user, isAuthenticated, ready, openLoginModal } = useAuthStore();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [addingAddress, setAddingAddress] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [method, setMethod] = useState<'cod' | 'razorpay'>('cod');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [pendingOrder, setPendingOrder] = useState<ApiOrder | null>(null);
  const [placed, setPlaced] = useState<ApiOrder | null>(null);
  const [shake, setShake] = useState(false);
  useEffect(() => { if (placed) { confetti(); window.scrollTo(0, 0); } }, [placed]);
  useEffect(() => { if (!error) return; setShake(true); const t = setTimeout(() => setShake(false), 420); return () => clearTimeout(t); }, [error]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [a, q] = await Promise.all([api.getAddresses(), api.checkoutQuote()]);
      setAddresses(a.addresses);
      setAddressId(prev => prev && a.addresses.some(x => x._id === prev) ? prev : (a.addresses.find(x => x.isDefault) || a.addresses[0])?._id || '');
      setAddingAddress(a.addresses.length === 0);
      setQuote(q);
      setMethod(m => (m === 'cod' && !q.codAvailable && q.onlinePaymentsEnabled ? 'razorpay' : m === 'razorpay' && !q.onlinePaymentsEnabled ? 'cod' : m));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && isAuthenticated) load();
    else if (ready) setLoading(false);
  }, [ready, isAuthenticated, load, items.length]);

  const payOnline = async (order: ApiOrder) => {
    const session = await api.createPaymentSession(order._id);
    const result = await openCheckout(session, {
      name: session.prefill?.name || user?.name,
      email: session.prefill?.email || user?.email,
      contact: session.prefill?.contact || user?.phone
    });
    const verified = await api.verifyPayment({ orderId: order._id, ...result });
    if (verified.order.status !== 'confirmed') {
      router.replace('/account/orders/' + order._id);
      return null;
    }
    return verified.order;
  };

  const placeOrder = async () => {
    if (processing) return;
    if (!addressId) { setError('Choose or add a delivery address.'); return; }
    setProcessing(true);
    setError('');
    try {
      if (pendingOrder) {
        // The order already exists and is waiting for payment: retry the payment only.
        const paid = await payOnline(pendingOrder);
        setPendingOrder(null);
        setPlaced(paid);
        return;
      }
      const { order } = await api.createOrder(addressId, method);
      await refresh();
      if (method === 'cod') { setPlaced(order); return; }
      setPendingOrder(order);
      const paid = await payOnline(order);
      setPendingOrder(null);
      setPlaced(paid);
    } catch (e) {
      setError(errorMessage(e));
      if (!pendingOrder) load();
    } finally {
      setProcessing(false);
    }
  };

  if (placed) {
    const cod = placed.payment.method === 'cod';
    return (
      <section className="order-page">
        <h1 tabIndex={-1}>Order confirmed</h1>
        <div className="order-body">
        <svg className="tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" /><path d="M15 27l8 8 15-17" /></svg>
        <p className="order-lead">
          Thanks{user?.name ? `, ${user.name.split(' ')[0]}` : ''}. Your order <strong className="text-obsidian">{placed.orderNumber}</strong> is confirmed.{' '}
          {cod ? `Please keep ${inr(placed.totals.total)} ready to pay when it arrives.` : `We’ve received your payment of ${inr(placed.totals.total)}.`}
        </p>
        <ol className="track" aria-label="Order progress"><li className="done">Order placed</li><li className="now">Packing</li><li>Shipped</li><li>Delivered</li></ol>
        <div className="order-meta-box">
          <div className="flex justify-between gap-4"><span className="text-gray-500">Payment</span><strong className="text-obsidian">{cod ? 'Cash on delivery' : 'Paid online'}</strong></div>
          <div className="flex justify-between gap-4"><span className="text-gray-500">Delivering to</span><strong className="text-obsidian text-right">{placed.shippingAddress.fullName}, {placed.shippingAddress.city}</strong></div>
          <div className="flex justify-between gap-4"><span className="text-gray-500">Tracking</span><strong className="text-obsidian text-right">Shared once your order ships</strong></div>
        </div>
        <div className="order-actions">
          <Link href={`/account/orders/${placed._id}`} className="checkout-button">Track your order</Link>
          <Link href="/shop" className="cf-btn cf-btn-secondary">Continue shopping</Link>
        </div>
        </div>
      </section>
    );
  }

  const header = (
    <div className="pb-5 border-b border-border-light">
      <Link className="back-link" href="/cart">← Back to bag</Link>
      <h1 className="ed-checkout-title">Checkout</h1>
    </div>
  );

  if (!ready || (isAuthenticated && loading && !quote)) {
    return <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">{header}<p className="text-gray-500">Loading your bag…</p></div>;
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <Lock className="mx-auto text-obsidian" size={32} />
        <h1 className="font-headline font-black text-3xl uppercase text-obsidian">Sign in to check out</h1>
        <p className="text-gray-600">Your bag is saved. Sign in or create an account and we’ll bring it with you.</p>
        <button className="cf-btn cf-btn-primary" onClick={() => openLoginModal('signin')}>Sign in</button>
      </div>
    );
  }

  if (!items.length && !pendingOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <h1 className="font-headline font-black text-3xl uppercase text-obsidian">Your bag is empty</h1>
        <p className="text-gray-600">Add something you like and come back here to check out.</p>
        <Link href="/shop" className="cf-btn cf-btn-primary">Shop all pieces</Link>
      </div>
    );
  }

  const totals = pendingOrder?.totals || quote?.totals;
  const canPay = !!addressId && !!quote && !quote.hasIssues && (method === 'cod' ? quote.codAvailable : quote.onlinePaymentsEnabled);
  const noMethod = quote && !quote.codAvailable && !quote.onlinePaymentsEnabled;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {header}

      {error && <p role="alert" className="cf-error">{error}</p>}
      {quote?.hasIssues && (
        <p role="alert" className="cf-error">
          Some items in your bag need attention (stock changed or an item is no longer sold). <Link href="/cart" className="underline font-semibold">Review your bag</Link>
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Address */}
          <section className="bg-surface p-6 border border-border-light space-y-4" aria-labelledby="ship-h">
            <div className="flex items-center justify-between gap-3">
              <h2 id="ship-h" className="font-headline font-bold text-lg text-obsidian uppercase tracking-wide">1. Delivery address</h2>
              {!addingAddress && addresses.length > 0 && !pendingOrder && (
                <button type="button" className="cf-link inline-flex items-center gap-1" onClick={() => setAddingAddress(true)}><Plus size={14} /> Add new</button>
              )}
            </div>

            {pendingOrder ? (
              <p className="text-sm text-gray-700">
                Delivering to {pendingOrder.shippingAddress.fullName}, {pendingOrder.shippingAddress.line1}, {pendingOrder.shippingAddress.city} {pendingOrder.shippingAddress.postalCode}.
              </p>
            ) : addingAddress ? (
              <AddressForm
                submitLabel="Save and deliver here"
                onSaved={(a, all) => { setAddresses(all); setAddressId(a._id); setAddingAddress(false); }}
                onCancel={addresses.length ? () => setAddingAddress(false) : undefined}
              />
            ) : (
              <div className="space-y-2" role="radiogroup" aria-label="Saved addresses">
                {addresses.map(a => (
                  <label key={a._id} className={`cf-option ${addressId === a._id ? 'is-active' : ''}`}>
                    <input type="radio" name="address" className="accent-[#e5192b] mt-1" checked={addressId === a._id} onChange={() => setAddressId(a._id)} />
                    <span className="text-sm leading-relaxed">
                      <strong className="text-obsidian">{a.fullName}</strong>
                      {a.label && <span className="ml-2 text-[11px] uppercase tracking-wide text-gray-500 border border-border-light px-1.5 py-0.5">{a.label}</span>}
                      <span className="block text-gray-600">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.postalCode}</span>
                      <span className="block text-gray-500">Mobile {a.phone}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>

          {/* 2. Payment */}
          <section className="bg-surface p-6 border border-border-light space-y-4" aria-labelledby="pay-h">
            <h2 id="pay-h" className="font-headline font-bold text-lg text-obsidian uppercase tracking-wide">2. Payment</h2>
            {pendingOrder ? (
              <p className="text-sm text-gray-700">Order {pendingOrder.orderNumber} is saved and waiting for payment. Pay now, or find it later in your orders.</p>
            ) : (
              <div className="space-y-2" role="radiogroup" aria-label="Payment method">
                <label className={`cf-option ${method === 'cod' ? 'is-active' : ''} ${quote?.codAvailable ? '' : 'is-disabled'}`}>
                  <input type="radio" name="pay" className="accent-[#e5192b] mt-1" disabled={!quote?.codAvailable} checked={method === 'cod'} onChange={() => setMethod('cod')} />
                  <Banknote size={18} className="text-obsidian mt-0.5 shrink-0" />
                  <span className="text-sm">
                    <strong className="text-obsidian block">Cash on delivery</strong>
                    <span className="text-gray-500">{quote?.codAvailable ? 'Pay in cash or UPI when your order arrives.' : `Available on orders up to ${inr(quote?.codLimit || 0)}.`}</span>
                  </span>
                </label>
                <label className={`cf-option ${method === 'razorpay' ? 'is-active' : ''} ${quote?.onlinePaymentsEnabled ? '' : 'is-disabled'}`}>
                  <input type="radio" name="pay" className="accent-[#e5192b] mt-1" disabled={!quote?.onlinePaymentsEnabled} checked={method === 'razorpay'} onChange={() => setMethod('razorpay')} />
                  <CreditCard size={18} className="text-obsidian mt-0.5 shrink-0" />
                  <span className="text-sm">
                    <strong className="text-obsidian block">UPI, cards and netbanking</strong>
                    <span className="text-gray-500">{quote?.onlinePaymentsEnabled ? 'Secure payment through Razorpay.' : 'Online payment isn’t available right now.'}</span>
                  </span>
                </label>
                {noMethod && <p className="cf-error">No payment method is available for this order. Reduce the bag below {inr(quote!.codLimit)} to use cash on delivery.</p>}
              </div>
            )}
          </section>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-5 bg-surface p-6 border border-border-light space-y-5 lg:sticky lg:top-28" aria-labelledby="sum-h">
          <h2 id="sum-h" className="font-headline font-bold text-lg text-obsidian uppercase tracking-wide">Order summary <span className="text-gray-400 font-medium">({items.reduce((n, i) => n + i.qty, 0)})</span></h2>

          <ul className="divide-y divide-border-light max-h-72 overflow-y-auto pr-1">
            {items.map(i => (
              <li key={i.id} className="py-3 first:pt-0 flex gap-3 text-sm">
                {i.image && <img src={i.image} alt="" className="w-14 h-16 object-cover bg-alabaster shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-obsidian truncate">{i.outfit?.title || i.name}</p>
                  <p className="text-gray-500 text-xs">Size {i.size}{i.colorName ? ` · ${i.colorName}` : ''} · Qty {i.qty}</p>
                </div>
                <span className="font-semibold text-obsidian whitespace-nowrap">{inr(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>

          {totals && (
            <dl className="space-y-2 text-sm pt-4 border-t border-border-light">
              <div className="flex justify-between text-gray-600"><dt>Subtotal</dt><dd>{inr(totals.subtotal)}</dd></div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium"><dt>Discount{totals.couponCode ? ` (${totals.couponCode})` : ''}</dt><dd>−{inr(totals.discount)}</dd></div>
              )}
              <div className="flex justify-between text-gray-600"><dt className="flex items-center gap-1.5"><Truck size={14} /> Delivery</dt><dd>{totals.shipping === 0 ? <strong className="text-emerald-700">Free</strong> : inr(totals.shipping)}</dd></div>
              <div className="pt-3 border-t border-border-light flex justify-between font-headline font-bold text-xl text-obsidian uppercase"><dt>Total</dt><dd>{inr(totals.total)}</dd></div>
              <p className="text-xs text-gray-500">Prices include GST of {inr(totals.tax)}.</p>
            </dl>
          )}

          <button type="button" onClick={placeOrder} disabled={processing || !canPay && !pendingOrder} className={`place-order ${processing ? 'busy' : ''} ${shake ? 'shake' : ''}`}>
            <span className="spinner" aria-hidden="true" />
            <span className="po-lock" aria-hidden="true"><Lock size={18} /></span>
            <span>{processing
              ? 'Placing your order…'
              : pendingOrder
              ? `Pay ${inr(pendingOrder.totals.total)}`
              : method === 'cod'
              ? `Place order · ${inr(totals?.total || 0)}`
              : `Pay ${inr(totals?.total || 0)}`}</span>
            <span className="po-arrow" aria-hidden="true"><svg className="i" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span>
          </button>
          {pendingOrder && <Link href={`/account/orders/${pendingOrder._id}`} className="block text-center cf-link">Pay later from my orders</Link>}

          <p className="flex items-center justify-center gap-2 text-xs text-gray-500">
            <ShieldCheck size={14} className="text-emerald-600" /> Easy returns within 15 days of delivery
          </p>
          <p className="flex items-center justify-center gap-2 text-xs text-gray-500 -mt-3">
            <MapPin size={13} /> Delivering across India
          </p>
        </aside>
      </div>
    </div>
  );
}
