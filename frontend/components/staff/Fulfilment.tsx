'use client';

import React, { useState } from 'react';
import { Pager, SearchBox, usePanel, PanelState } from './Panel';
import { useAuthStore } from '@/store/authStore';

import { api, errorMessage, type ApiOrder } from '@/services/api';
import { measureLabel } from '@/lib/tailoring';
import { OPTIONS, PART_NAMES, PATTERNS, choices, inWords, reopen } from '@/lib/designer/parts';
import { drawingUrl } from '@/lib/designer/picture';
import { RETURN_LABEL, STATUS_LABEL, STATUS_TONE, inr, shortDate } from '@/components/orders/orderStatus';

const NEXT: Record<string, string[]> = { confirmed: ['processing'], processing: ['shipped'], shipped: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'] };
const RETURN_NEXT: Record<string, string[]> = { requested: ['approved', 'rejected'], approved: ['received'], received: ['refunded'] };
export function OrdersAdmin({ initialStatus, initialSearch, onChange }: { initialStatus: string; initialSearch: string; onChange: () => void }) {
  const admin = useAuthStore(s => s.user?.role === 'admin');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const { data, error, reload } = usePanel(api.admin.orders, '&' + new URLSearchParams({ status, search, page: String(page) }));

  return (
    <section className="space-y-4">
      <div className="ops-actions">
        <SearchBox label="Order number or recipient" value={search} onSearch={q => { setPage(1); setSearch(q); }}/>
        <select aria-label="Order status" className="cf-input !w-auto !py-2" value={status} onChange={e => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All orders</option>
          <option value="dispatch">To dispatch</option>
          <option value="transit">In transit</option>
          {admin && <option value="refunds">Unsettled refunds</option>}
          {Object.keys(STATUS_LABEL).filter(s => s !== 'return_requested').map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        {data && <span>{data.total} results</span>}
      </div>
      <PanelState data={data} error={error} empty={data?.items.length === 0 ? 'No matching orders.' : ''}/>
      {data?.items.map(o => <AdminOrderRow key={o._id} order={o} onSaved={() => { reload(); onChange(); }} />)}
      <Pager page={page} pages={data?.pages} setPage={setPage}/>
    </section>
  );
}

function AdminOrderRow({ order, onSaved }: { order: ApiOrder; onSaved: () => void }) {
  const admin = useAuthStore(s => s.user?.role === 'admin');
  const address = order.shippingAddress;
  const pieces = order.items.reduce((n, i) => n + i.qty, 0);
  const [reference, setReference] = useState('');
  const [to, setTo] = useState('');
  const [tracking, setTracking] = useState({ carrier: '', number: '', url: '' });
  const [cancelling, setCancelling] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const customer = typeof order.user === 'object' && order.user ? order.user : null;
  const options = NEXT[order.status] || [];

  const save = async () => {
    if (!to) return;
    if (to === 'delivered' && !window.confirm(order.payment.method === 'cod' ? 'Confirm delivery and collection of ' + inr(order.totals.total) + '?' : 'Confirm delivery to the customer?')) return;
    setBusy(true);
    setError('');
    try {
      await api.admin.setOrderStatus(order._id, { status: to, ...(to === 'shipped' ? { tracking } : {}) });
      setTo('');
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await api.admin.cancelOrder(order._id, why.trim()); onSaved(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="bg-surface border border-border-light p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{order.orderNumber} <span className="text-gray-500 font-normal">· {shortDate(order.createdAt)}</span></p>
          <p className="text-sm text-gray-600">
            {customer ? `${customer.name} · ${customer.email}` : address.fullName} · {pieces} {pieces === 1 ? 'item' : 'items'} · {inr(order.totals.total)} · {order.payment.method === 'cod' ? 'COD' : 'Online'} ({order.payment.status})
          </p>
          <p className="text-xs text-gray-500">{order.items.map(i => `${i.name} (${i.size}) ×${i.qty}`).join(', ')}</p>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-semibold">Delivery details</summary>
            <p>{[address.fullName, address.phone, address.line1, address.line2, address.city, address.state, address.postalCode].filter(Boolean).join(' · ')}</p>
            {order.tracking?.number && <p>{order.tracking.carrier} · {order.tracking.number}</p>}
          </details>
          {order.items.filter(i => i.kind === 'custom' && i.custom).map(i => <MakingNotes key={i._id} item={i} />)}
        </div>
        <span className="cf-status" data-tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status] || order.status}</span>
      </div>
      {admin && order.refund && order.refund.status !== 'none' && (
        <div className="ops-actions">
          Refund · {inr(order.refund.amount ?? 0)} · {order.refund.status}
          {order.refund.status === 'failed' && <p>Check the payment provider before arranging any manual payout.</p>}
          {['manual', 'failed'].includes(order.refund.status) && <>
            <input aria-label="Payout reference" className="cf-input !w-auto" placeholder="Bank reference or UTR" maxLength={100} value={reference} onChange={e => setReference(e.target.value)} />
            <button className="ops-button" disabled={busy || !reference.trim()} onClick={async () => {
              if (!window.confirm('Confirm this refund was already paid outside the store?')) return;
              setBusy(true);
              try { await api.admin.completeRefund(order._id, reference); onSaved(); }
              catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
            }}>Record payout</button>
          </>}
        </div>
      )}
      {options.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 pt-3 border-t border-border-light">
          <select className="cf-input !w-auto !py-2" value={to} onChange={e => setTo(e.target.value)} aria-label="Move order to">
            <option value="">Move to…</option>
            {options.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          {to === 'shipped' && (
            <>
              <input className="cf-input !w-36 !py-2" placeholder="Courier" value={tracking.carrier} onChange={e => setTracking({ ...tracking, carrier: e.target.value })} />
              <input className="cf-input !w-44 !py-2" placeholder="Tracking number" value={tracking.number} onChange={e => setTracking({ ...tracking, number: e.target.value })} />
              <input className="cf-input !w-56 !py-2" placeholder="Tracking link (optional)" value={tracking.url} onChange={e => setTracking({ ...tracking, url: e.target.value })} />
            </>
          )}
          <button className="cf-btn cf-btn-dark !min-h-0 !py-2.5" disabled={!to || busy} onClick={save}>{busy ? 'Saving…' : 'Update'}</button>
          {order.storeCanCancel && !cancelling && <button className="cf-link ml-auto" onClick={() => setCancelling(true)}>Cancel order</button>}
        </div>
      )}
      {cancelling && (
        <form className="ops-confirm space-y-3" onSubmit={cancel}>
          <p>Cancel <strong>{order.orderNumber}</strong>? The pieces go back into stock{order.payment.status === 'paid' ? ' and a refund of ' + inr(order.totals.total) + ' begins' : ''}. This can’t be undone.</p>
          <input required autoFocus className="cf-input !max-w-sm" maxLength={200} aria-label="Reason the customer will see" placeholder="Reason the customer will see" value={why} onChange={e => setWhy(e.target.value)} />
          <div className="ops-actions">
            <button disabled={busy || !why.trim()} className="ops-button primary">{busy ? 'Cancelling…' : 'Cancel this order'}</button>
            <button type="button" disabled={busy} className="ops-button" onClick={() => setCancelling(false)}>Keep it</button>
          </div>
        </form>
      )}
      {error && <p className="cf-error">{error}</p>}
    </div>
  );
}

/** What the workshop needs for one made-to-order piece. */
function MakingNotes({ item }: { item: ApiOrder['items'][number] }) {
  const c = item.custom;
  const o = c.options || {};
  const facts: [string, string][] = [
    ['Size', item.size], ['Colour', item.color || ''], ['Fabric', c.fabricName || ''], ['Fit', c.fit || ''],
    ['Collar', o.collar || ''], ['Cuff', o.cuff || ''], ['Buttons', o.button || ''], ['Pocket', o.pocket === 'none' ? '' : o.pocket || ''],
    ['Monogram', c.monogram || ''], ['Notes', c.notes || ''],
    ...Object.entries((c.measurements || {}) as Record<string, number>).map(([k, v]): [string, string] => [measureLabel(k), String(v)])
  ];
  const g = reopen(c.garment);
  if (g) {
    // The garment's own parts say the fit, collar, cuffs, buttons and pockets: they replace the order's plain words.
    facts.splice(3, 5, ['Garment', `${g.parts.cut === 'women' ? 'Women' : 'Men'}, ${g.parts.kind}`], ['Shape', inWords(g.parts)],
      ...(Object.keys(OPTIONS[g.parts.kind]) as (keyof typeof g.parts)[]).map((k): [string, string] => [PART_NAMES[k], choices(g.parts, k).find(o => o.id === g.parts[k])?.name || '']),
      ['Colours', [g.look.main, g.look.sleeves, g.look.trim, g.look.detail].filter((v, i, all) => all.indexOf(v) === i).join(', ')],
      ['Pattern', g.look.pattern === 'plain' ? '' : `${PATTERNS.find(p => p.id === g.look.pattern)?.name || g.look.pattern}, with ${g.look.second}`],
      ...g.layers.map((l, i): [string, string] => [`Print ${i + 1}`, `${l.side}: ${l.kind === 'text' ? `“${l.text}” in ${l.color}` : 'picture'}, at ${Math.round(l.x)}% across, ${Math.round(l.y)}% down`]));
  }
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold">To make: {c.title || item.name}</summary>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
        {facts.filter(([, v]) => v).map(([k, v], i) => <div key={`${k}-${i}`}><dt className="text-xs text-gray-500">{k}</dt><dd>{v.replace(/-/g, ' ')}</dd></div>)}
      </dl>
      {c.outfitId && <Artwork id={String(c.outfitId)} />}
    </details>
  );
}

/** The customer's design drawn large, with their own pictures, front and back: what the workshop cuts and prints from. */
function Artwork({ id }: { id: string }) {
  const [state, setState] = useState<{ urls: [string, string][]; error: string } | null>(null);
  const load = async () => {
    setState({ urls: [], error: '' });
    try {
      const { outfit } = await api.admin.design(id);
      const g = outfit.source === 'design' && reopen({ ...outfit.garment, name: outfit.title });
      const urls: [string, string][] = g ? (['front', 'back'] as const).map(side => [side, drawingUrl(g, { side })]) : (outfit.print?.layers || []).filter((l: { image?: string }) => l.image).map((l: { side: string; image: string }) => [`${l.side}, artwork`, l.image]);
      setState({ urls, error: urls.length ? '' : 'This piece has no pictures.' });
    } catch (e) {
      setState({ urls: [], error: errorMessage(e) });
    }
  };
  if (!state) return <button type="button" onClick={load} className="cf-link mt-3">Show the design and artwork</button>;
  return (
    <div className="mt-3">
      {state.error && <p className="text-gray-600">{state.error}</p>}
      <div className="flex flex-wrap gap-4">
        {state.urls.map(([label, url]) => (
          <a key={label} href={url} download={`${id}-${label.replace(/\W+/g, '-')}.${url.startsWith('data:image/svg') ? 'svg' : 'png'}`} className="block w-48 text-xs text-gray-600 hover:text-gray-900">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={label} className="aspect-[4/5] w-full border border-border-light bg-gray-50 object-contain" />
            <span className="mt-1 block capitalize">{label} · download</span>
          </a>
        ))}
      </div>
    </div>
  );
}

const payoutLabels: Record<string, string> = {
  manual: 'Manual payout due', failed: 'Check failed refund', pending: 'Refund pending', processed: 'Refunded'
};

export function ReturnsAdmin({ onChange }: { onChange: () => void }) {
  const admin = useAuthStore(s => s.user?.role === 'admin');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const { data, error: loadError, reload } = usePanel(api.admin.returns, '&page=' + page + '&status=' + filter);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const move = async (id: string, status: string) => {
    setError('');
    if (!window.confirm(status === 'refunded' ? 'Start the refund for the returned items?' : 'Confirm this change to ' + RETURN_LABEL[status].toLowerCase() + '?')) return;
    setBusy(true);
    try { await api.admin.updateReturn(id, { status }); reload(); onChange(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-3">
      {error && <p className="cf-error">{error}</p>}
      <select className="cf-input !w-auto" aria-label="Return status" value={filter} onChange={e => { setPage(1); setFilter(e.target.value); }}>
        <option value="">All returns</option>
        {Object.entries(RETURN_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <PanelState data={data} error={loadError} empty={data?.returns.length === 0 ? 'No return requests.' : ''}/>
      {data?.returns.map(r => (
        <div key={r._id} className="bg-surface border border-border-light p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{r.order?.orderNumber || 'Order'} <span className="font-normal text-gray-500">· {r.user?.name} · {shortDate(r.createdAt)}</span></p>
            <p>{r.items.map(i => {
              const item = r.order?.items.find(it => it._id === i.orderItem);
              return (item ? [item.name, item.size, item.color].filter(Boolean).join(' · ') : 'Item') + ' × ' + i.qty;
            }).join(', ')}</p>
            <p className="text-sm text-gray-600">{r.reason}{r.details ? ` — ${r.details}` : ''}</p>
          </div>
          <div className="ops-actions">
            <span className="cf-status" data-tone={r.status === 'requested' ? 'warn' : r.status === 'rejected' ? 'bad' : 'good'}>{RETURN_LABEL[r.status] || r.status}</span>
            {admin && r.status === 'refunded' && (
              <span className="cf-status" data-tone={r.order?.refund?.status === 'processed' ? 'good' : 'warn'}>
                {payoutLabels[r.order?.refund?.status ?? ''] || 'Check payout in Orders'}
              </span>
            )}
            {!admin && r.status === 'received' && <span>Awaiting admin refund</span>}
            {(RETURN_NEXT[r.status] || []).filter(s => admin || s !== 'refunded').map(s => (
              <button disabled={busy} key={s} className={`cf-btn !min-h-0 !py-2 ${s === 'rejected' ? 'cf-btn-secondary' : 'cf-btn-dark'}`} onClick={() => move(r._id, s)}>
                {s === 'approved' ? 'Approve' : s === 'rejected' ? 'Decline' : s === 'received' ? 'Mark received' : 'Refund'}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Pager page={page} pages={data?.pages} setPage={setPage}/>
    </section>
  );
}

export function StockAdmin({ initialFilter, initialSearch, onChange }: { initialFilter: string; initialSearch: string; onChange: () => void }) {
  const [filter, setFilter] = useState<'low' | 'out' | 'all'>(initialFilter === 'all' ? 'all' : 'low');
  const [search, setSearch] = useState(initialSearch);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const { data, error: loadError, reload } = usePanel(api.admin.inventory, new URLSearchParams({ filter, search, page: String(page) }).toString());
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const shown = data?.rows;
  const save = async (productId: string, variantId: string, previous: number) => {
    const n = Number(edits[variantId]);
    if (!Number.isInteger(n) || n < 0) { setError('Stock must be a whole number, 0 or more.'); return; }
    setError('');
    setBusy(true);
    setNotice('');
    try {
      await api.admin.setStock(productId, variantId, n, previous);
      setNotice('Stock saved.');
      setEdits(e => { const c = { ...e }; delete c[variantId]; return c; });
      reload();
      onChange();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-4">
      <div className="ops-actions">
        <SearchBox label="Search product or SKU" value={search} onSearch={q => { setPage(1); setSearch(q); }}/>
        <select aria-label="Stock filter" className="cf-input !w-auto !py-2" value={filter} onChange={e => { setPage(1); setFilter(e.target.value as typeof filter); }}>
          <option value="low">Low stock (5 or fewer)</option>
          <option value="out">Sold out</option>
          <option value="all">All sizes</option>
        </select>
      </div>
      {error && <p className="cf-error">{error}</p>}
      {notice && <p role="status" className="cf-success">{notice}</p>}
      <PanelState data={data} error={loadError} empty={shown?.length === 0 ? 'No matching variants.' : ''}/>
      {shown && shown.length > 0 && (
        <div className="overflow-x-auto bg-surface border border-border-light">
          <table className="ops-stock w-full text-sm">
            <thead className="bg-alabaster-card text-left">
              <tr><th className="p-3">Product</th><th className="p-3">Size</th><th className="p-3">Colour</th><th className="p-3">In stock</th><th className="p-3">In unpaid orders</th><th className="p-3">Set stock</th></tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {shown.map(r => (
                <tr key={r.variantId}>
                  <td className="p-3">{r.productName}<span className="block text-xs text-gray-400">{r.sku}</span></td>
                  <td className="p-3" data-label="Size">{r.size}</td>
                  <td className="p-3" data-label="Colour">{r.color}</td>
                  <td data-label="In stock" className={`p-3 font-semibold ${r.stock <= 0 ? 'text-vermillion' : ''}`}>{r.stock}</td>
                  <td className="p-3" data-label="Reserved">{r.reserved}</td>
                  <td className="p-3">
                    <div className="flex gap-2">
                      <input className="cf-input !w-20 !py-1.5" inputMode="numeric" value={edits[r.variantId] ?? ''} placeholder={String(r.stock)} onChange={e => setEdits({ ...edits, [r.variantId]: e.target.value })} aria-label={`New stock for ${r.productName} ${r.size}`} />
                      <button className="cf-btn cf-btn-dark !min-h-0 !py-1.5 !px-3" disabled={busy || edits[r.variantId] === undefined || edits[r.variantId] === ''} onClick={() => save(r.productId, r.variantId, r.stock)}>Save</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} pages={data?.pages} setPage={setPage}/>
    </section>
  );
}
