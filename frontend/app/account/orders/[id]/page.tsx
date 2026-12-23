'use client';

import React, { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Truck, CreditCard, MapPin, RotateCcw, XCircle } from 'lucide-react';
import { api, errorMessage, type ApiOrder } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { openCheckout } from '@/lib/checkout';
import { OrderTracker } from '@/components/orders/OrderTracker';
import { RETURN_LABEL, STATUS_LABEL, STATUS_TONE, dateTime, inr, shortDate } from '@/components/orders/orderStatus';

const CANCEL_REASONS = ['Ordered by mistake', 'Found a better price', 'Delivery is too slow', 'Want a different size or colour', 'Other'];
const RETURN_REASONS = ['Doesn’t fit', 'Not as described', 'Damaged or faulty', 'Received the wrong item', 'Changed my mind'];
const REFUND_LABEL: Record<string, string> = { pending: 'Refund in progress', processed: 'Refunded', failed: 'Refund failed — our team will contact you', manual: 'Refund being handled by our team' };

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { isAuthenticated, ready, openLoginModal, user } = useAuthStore();
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'' | 'cancel' | 'return'>('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    api.getOrder(id).then(r => setOrder(r.order)).catch(e => setError(errorMessage(e)));
  }, [id]);

  useEffect(() => {
    if (ready && isAuthenticated) load();
  }, [ready, isAuthenticated, load]);

  useEffect(() => {
    if (!isAuthenticated || !order?.payment.awaitingCapture || order.status !== 'pending_payment') return;
    const timer = setInterval(() => { if (!document.hidden) load(); }, 10000);
    return () => clearInterval(timer);
  }, [isAuthenticated, order?.payment.awaitingCapture, order?.status, load]);

  const act = async (fn: () => Promise<{ order: ApiOrder }>, done: string) => {
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      setOrder(r.order);
      setPanel('');
      setReason('');
      setDetails('');
      setNotice(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    if (!order) return;
    setBusy(true);
    setError('');
    try {
      const s = await api.createPaymentSession(order._id);
      const result = await openCheckout(s, { name: s.prefill?.name || user?.name, email: s.prefill?.email || user?.email, contact: s.prefill?.contact || user?.phone });
      const r = await api.verifyPayment({ orderId: order._id, ...result });
      setOrder(r.order);
      setNotice(r.order.status === 'confirmed' ? 'Payment received. Your order is confirmed.' : '');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (ready && !isAuthenticated) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-headline font-black text-3xl uppercase">Sign in to see this order</h1>
        <button className="cf-btn cf-btn-primary" onClick={() => openLoginModal('signin')}>Sign in</button>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 space-y-4">
        {error ? (
          <>
            <p className="cf-error">{error}</p>
            <Link href="/account?tab=orders" className="cf-link">Back to my orders</Link>
          </>
        ) : (
          <p className="text-gray-500">Loading order…</p>
        )}
      </div>
    );
  }

  const a = order.shippingAddress;
  const returnLabel = order.returnRequest ? RETURN_LABEL[order.returnRequest.status] : '';
  const refund = order.refund?.status && order.refund.status !== 'none' ? REFUND_LABEL[order.refund.status] : '';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <Link href="/account?tab=orders" className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-obsidian">
        <ArrowLeft size={15} /> My orders
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-border-light">
        <div>
          <p className="cf-kicker mb-1">Placed {shortDate(order.createdAt)}</p>
          <h1 className="font-headline font-black text-4xl text-obsidian uppercase tracking-tight">Order {order.orderNumber}</h1>
        </div>
        <span className="cf-status !text-sm" data-tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status] || order.status}</span>
      </div>

      {notice && <p className="cf-success" role="status">{notice}</p>}
      {error && <p className="cf-error" role="alert">{error}</p>}

      {order.status === 'pending_payment' && order.payment.awaitingCapture && (
        <p className="cf-note" role="status">Waiting for payment confirmation. This page will update automatically. Please don’t pay again.</p>
      )}
      {order.status === 'pending_payment' && !order.payment.awaitingCapture && (
        <div className="cf-note flex flex-wrap items-center justify-between gap-3">
          <span>This order is waiting for payment{order.expiresAt ? ` and will be cancelled if unpaid by ${dateTime(order.expiresAt)}` : ''}.</span>
          <button className="cf-btn cf-btn-primary" disabled={busy} onClick={pay}><CreditCard size={15} /> Pay {inr(order.totals.total)}</button>
        </div>
      )}

      {order.status !== 'pending_payment' && order.status !== 'cancelled' && order.status !== 'payment_failed' && (
        <section className="bg-surface border border-border-light p-5 sm:p-6 space-y-4">
          <OrderTracker order={order} />
          {order.tracking?.number && (
            <p className="text-sm text-gray-700 flex items-center gap-2 pt-2 border-t border-border-light">
              <Truck size={15} /> {order.tracking.carrier || 'Courier'} · {order.tracking.number}
              {order.tracking.url && /^https?:\/\//.test(order.tracking.url) && (
                <a href={order.tracking.url} target="_blank" rel="noopener noreferrer" className="cf-link ml-1">Track parcel</a>
              )}
            </p>
          )}
        </section>
      )}

      {order.status === 'cancelled' && (
        <p className="cf-note">
          Cancelled{order.cancellation?.at ? ` on ${shortDate(order.cancellation.at)}` : ''}{order.cancellation?.reason ? ` · ${order.cancellation.reason}` : ''}.
          {refund ? ` ${refund}.` : order.payment.method === 'cod' ? ' Nothing was charged.' : ''}
        </p>
      )}
      {(returnLabel || (refund && order.status !== 'cancelled')) && (
        <p className="cf-note">{[returnLabel, refund].filter(Boolean).join(' · ')}{order.returnRequest?.reason ? ` — ${order.returnRequest.reason}` : ''}</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 bg-surface border border-border-light divide-y divide-border-light" aria-label="Items">
          {order.items.map(i => (
            <div key={i._id} className="p-4 sm:p-5 flex gap-4">
              <img src={i.image || '/images/placeholder.svg'} alt={i.name} className="w-20 h-24 object-cover bg-alabaster-card shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-headline font-bold text-lg uppercase leading-tight text-obsidian">{i.custom?.title || i.name}</p>
                <p className="text-sm text-gray-600 mt-1">Size {i.size}{i.color ? ` · ${i.color}` : ''} · Qty {i.qty}</p>
                {i.kind === 'custom' && <p className="text-xs text-gray-500 mt-1">Made for you · not returnable</p>}
              </div>
              <p className="font-semibold text-obsidian whitespace-nowrap">{inr(i.lineTotal)}</p>
            </div>
          ))}
        </section>

        <aside className="space-y-4">
          <section className="bg-surface border border-border-light p-5 space-y-2 text-sm">
            <h2 className="font-headline font-bold text-lg uppercase mb-2">Payment</h2>
            <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{inr(order.totals.subtotal)}</span></div>
            {order.totals.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>−{inr(order.totals.discount)}</span></div>}
            <div className="flex justify-between text-gray-600"><span>Delivery</span><span>{order.totals.shipping ? inr(order.totals.shipping) : 'Free'}</span></div>
            <div className="flex justify-between font-semibold text-obsidian pt-2 border-t border-border-light"><span>Total</span><span>{inr(order.totals.total)}</span></div>
            <p className="text-xs text-gray-500">Includes GST of {inr(order.totals.tax)}</p>
            <p className="pt-2 text-gray-700">
              {order.payment.method === 'cod' ? 'Cash on delivery' : 'Paid online'}
              {order.payment.status === 'paid' ? ' · Paid' : order.payment.status === 'refunded' ? ' · Refunded' : order.payment.method === 'cod' && order.status !== 'cancelled' ? ' · Pay on delivery' : ''}
            </p>
          </section>

          <section className="bg-surface border border-border-light p-5 text-sm">
            <h2 className="font-headline font-bold text-lg uppercase mb-2 flex items-center gap-2"><MapPin size={16} /> Delivery address</h2>
            <p className="text-gray-700 leading-relaxed">
              <strong className="text-obsidian">{a.fullName}</strong><br />
              {a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />
              {a.city}, {a.state} {a.postalCode}<br />
              Mobile {a.phone}
            </p>
          </section>

          {(order.canCancel || order.canReturn) && !panel && (
            <div className="flex flex-col gap-2">
              {order.canCancel && <button className="cf-btn cf-btn-secondary" onClick={() => setPanel('cancel')}><XCircle size={15} /> Cancel order</button>}
              {order.canReturn && <button className="cf-btn cf-btn-secondary" onClick={() => setPanel('return')}><RotateCcw size={15} /> Return items</button>}
            </div>
          )}

          {panel && (
            <form
              className="bg-surface border border-obsidian p-5 space-y-3 cf-pop"
              onSubmit={e => {
                e.preventDefault();
                if (!reason) { setError('Choose a reason.'); return; }
                if (panel === 'cancel') act(() => api.cancelOrder(order._id, reason), 'Your order has been cancelled.');
                else act(() => api.requestReturn(order._id, reason, details), 'Return requested. We’ll email you pickup details once it’s approved.');
              }}
            >
              <h2 className="font-headline font-bold text-lg uppercase">{panel === 'cancel' ? 'Cancel this order?' : 'Return items'}</h2>
              <label className="cf-field">
                <span className="cf-label">Reason</span>
                <select className="cf-input" value={reason} onChange={e => setReason(e.target.value)} required>
                  <option value="">Choose a reason</option>
                  {(panel === 'cancel' ? CANCEL_REASONS : RETURN_REASONS).map(r => <option key={r}>{r}</option>)}
                </select>
              </label>
              {panel === 'return' && (
                <label className="cf-field">
                  <span className="cf-label">Anything else? (optional)</span>
                  <textarea className="cf-input" rows={3} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} />
                </label>
              )}
              {panel === 'return' && <p className="text-xs text-gray-500">Ready-made pieces only. Pieces made for you can’t be returned.</p>}
              <div className="flex gap-2">
                <button type="submit" className="cf-btn cf-btn-primary flex-1" disabled={busy}>{busy ? 'Sending…' : panel === 'cancel' ? 'Cancel order' : 'Request return'}</button>
                <button type="button" className="cf-btn cf-btn-secondary" onClick={() => setPanel('')}>Keep it</button>
              </div>
            </form>
          )}
        </aside>
      </div>

      {order.timeline.length > 0 && (
        <section className="bg-surface border border-border-light p-5 sm:p-6" aria-labelledby="hist-h">
          <h2 id="hist-h" className="font-headline font-bold text-lg uppercase mb-3">History</h2>
          <ol className="space-y-2 text-sm">
            {[...order.timeline].reverse().map((t, i) => (
              <li key={i} className="flex gap-4">
                <span className="text-gray-500 w-36 shrink-0">{dateTime(t.at)}</span>
                <span className="text-obsidian">{STATUS_LABEL[t.status] || t.status.replace(/_/g, ' ')}{t.note ? ` — ${t.note}` : ''}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
