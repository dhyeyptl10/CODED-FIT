'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage, type ApiOrder } from '@/services/api';
import { measureLabel } from '@/lib/tailoring';
import { OPTIONS, PART_NAMES, PATTERNS, choices, inWords, reopen } from '@/lib/designer/parts';
import { drawingUrl } from '@/lib/designer/picture';
import { RETURN_LABEL, STATUS_LABEL, STATUS_TONE, inr, shortDate } from '@/components/orders/orderStatus';

const NEXT: Record<string, string[]> = { confirmed: ['processing'], processing: ['shipped'], shipped: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'] };
const RETURN_NEXT: Record<string, string[]> = { requested: ['approved', 'rejected'], approved: ['received'], received: ['refunded'] };
const TABS = ['orders', 'returns', 'stock'] as const;

export default function AdminPage() {
  const { user, ready, openLoginModal } = useAuthStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>('orders');
  const [metrics, setMetrics] = useState<any>(null);
  const [error, setError] = useState('');

  const loadMetrics = useCallback(() => api.admin.metrics().then(r => setMetrics(r.metrics)).catch(e => setError(errorMessage(e))), []);
  useEffect(() => { if (user?.role === 'admin') loadMetrics(); }, [user?.role, loadMetrics]);

  if (!ready) return <p className="p-10 text-gray-500">Loading…</p>;
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-headline font-black text-4xl uppercase">Store admin</h1>
        <p className="text-gray-600">Sign in with an administrator account.</p>
        <button className="cf-btn cf-btn-primary" onClick={() => openLoginModal('signin')}>Sign in</button>
      </div>
    );
  }
  if (user.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-headline font-black text-4xl uppercase">No access</h1>
        <p className="text-gray-600">This area is for store administrators.</p>
        <Link href="/" className="cf-btn cf-btn-secondary">Back to the store</Link>
      </div>
    );
  }

  const tiles: [string, string | number, string?][] = metrics
    ? [
        ['Revenue, last 30 days', inr(metrics.revenue30d), `${inr(metrics.revenue)} all time`],
        ['Orders, last 30 days', metrics.orders30d, `${metrics.orders} all time`],
        ['To ship', metrics.awaitingFulfilment],
        ['Open returns', metrics.openReturns, metrics.pendingRefunds ? `${metrics.pendingRefunds} refunds pending` : undefined],
        ['Low-stock sizes', metrics.lowStockVariants],
        ['Customers', metrics.customers, `${metrics.products} products live`]
      ]
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-border-light">
        <div>
          <p className="cf-kicker mb-1">Store admin</p>
          <h1 className="font-headline font-black text-4xl uppercase">Operations</h1>
        </div>
        <button className="cf-btn cf-btn-secondary !min-h-0 !py-2.5" onClick={loadMetrics}><RefreshCw size={14} /> Refresh</button>
      </div>
      {error && <p className="cf-error">{error}</p>}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="bg-white border border-border-light p-4">
            <p className="text-xs text-gray-500">{label}</p>
            <p className="font-headline font-black text-3xl text-obsidian mt-1">{value}</p>
            {sub && <p className="text-[11px] text-gray-500 mt-1">{sub}</p>}
          </div>
        ))}
      </div>

      <div className="flex gap-1 border-b border-border-light" role="tablist">
        {TABS.map(t => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-4 py-2.5 text-sm font-semibold capitalize border-b-2 -mb-px ${tab === t ? 'border-vermillion text-obsidian' : 'border-transparent text-gray-500 hover:text-obsidian'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'orders' && <OrdersAdmin onChange={loadMetrics} />}
      {tab === 'returns' && <ReturnsAdmin onChange={loadMetrics} />}
      {tab === 'stock' && <StockAdmin onChange={loadMetrics} />}
    </div>
  );
}

function OrdersAdmin({ onChange }: { onChange: () => void }) {
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api.admin.orders(status ? `&status=${status}` : '').then(r => setOrders(r.items)).catch(e => setError(errorMessage(e))), [status]);
  useEffect(() => { load(); }, [load]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <label className="text-sm text-gray-600">Show</label>
        <select className="cf-input !w-auto !py-2" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All orders</option>
          {Object.keys(STATUS_LABEL).filter(s => s !== 'return_requested').map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      </div>
      {error && <p className="cf-error">{error}</p>}
      {!orders && <p className="text-gray-500">Loading orders…</p>}
      {orders?.length === 0 && <p className="text-gray-600">No orders here.</p>}
      <div className="space-y-3">{orders?.map(o => <AdminOrderRow key={o._id} order={o} onSaved={() => { load(); onChange(); }} />)}</div>
    </section>
  );
}

function AdminOrderRow({ order, onSaved }: { order: ApiOrder; onSaved: () => void }) {
  const [to, setTo] = useState('');
  const [tracking, setTracking] = useState({ carrier: '', number: '', url: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const customer = typeof order.user === 'object' && order.user ? order.user : null;
  const options = NEXT[order.status] || [];

  const save = async () => {
    if (!to) return;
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

  return (
    <div className="bg-white border border-border-light p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{order.orderNumber} <span className="text-gray-500 font-normal">· {shortDate(order.createdAt)}</span></p>
          <p className="text-sm text-gray-600">
            {customer ? `${customer.name} · ${customer.email}` : order.shippingAddress.fullName} · {order.items.reduce((n, i) => n + i.qty, 0)} items · {inr(order.totals.total)} · {order.payment.method === 'cod' ? 'COD' : 'Online'} ({order.payment.status})
          </p>
          <p className="text-xs text-gray-500">{order.items.map(i => `${i.name} (${i.size}) ×${i.qty}`).join(', ')}</p>
          {order.items.filter(i => i.kind === 'custom' && i.custom).map(i => <MakingNotes key={i._id} item={i} />)}
        </div>
        <span className="cf-status" data-tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status] || order.status}</span>
      </div>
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
        </div>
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

function ReturnsAdmin({ onChange }: { onChange: () => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.admin.returns().then(r => setList(r.returns)).catch(e => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const move = async (id: string, status: string) => {
    setError('');
    try { await api.admin.updateReturn(id, { status }); load(); onChange(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <section className="space-y-3">
      {error && <p className="cf-error">{error}</p>}
      {!list && <p className="text-gray-500">Loading returns…</p>}
      {list?.length === 0 && <p className="text-gray-600">No return requests.</p>}
      {list?.map(r => (
        <div key={r._id} className="bg-white border border-border-light p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{r.order?.orderNumber || 'Order'} <span className="font-normal text-gray-500">· {r.user?.name} · {shortDate(r.createdAt)}</span></p>
            <p className="text-sm text-gray-600">{r.reason}{r.details ? ` — ${r.details}` : ''}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="cf-status" data-tone={r.status === 'requested' ? 'warn' : r.status === 'rejected' ? 'bad' : 'good'}>{RETURN_LABEL[r.status] || r.status}</span>
            {(RETURN_NEXT[r.status] || []).map(s => (
              <button key={s} className={`cf-btn !min-h-0 !py-2 ${s === 'rejected' ? 'cf-btn-secondary' : 'cf-btn-dark'}`} onClick={() => move(r._id, s)}>
                {s === 'approved' ? 'Approve' : s === 'rejected' ? 'Decline' : s === 'received' ? 'Mark received' : 'Refund'}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function StockAdmin({ onChange }: { onChange: () => void }) {
  const [filter, setFilter] = useState<'low' | 'out' | 'all'>('low');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.admin.inventory>>['rows'] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const load = useCallback(() => api.admin.inventory(filter).then(r => setRows(r.rows)).catch(e => setError(errorMessage(e))), [filter]);
  useEffect(() => { load(); }, [load]);

  const save = async (productId: string, variantId: string) => {
    const n = Number(edits[variantId]);
    if (!Number.isInteger(n) || n < 0) { setError('Stock must be a whole number, 0 or more.'); return; }
    setError('');
    try { await api.admin.setStock(productId, variantId, n); setEdits(e => { const c = { ...e }; delete c[variantId]; return c; }); load(); onChange(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <label className="text-sm text-gray-600">Show</label>
        <select className="cf-input !w-auto !py-2" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="low">Low stock (5 or fewer)</option>
          <option value="out">Sold out</option>
          <option value="all">All sizes</option>
        </select>
      </div>
      {error && <p className="cf-error">{error}</p>}
      {!rows && <p className="text-gray-500">Loading stock…</p>}
      {rows?.length === 0 && <p className="text-gray-600">Nothing to show.</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto bg-white border border-border-light">
          <table className="w-full text-sm">
            <thead className="bg-alabaster-card text-left">
              <tr><th className="p-3">Product</th><th className="p-3">Size</th><th className="p-3">Colour</th><th className="p-3">In stock</th><th className="p-3">In unpaid orders</th><th className="p-3">Set stock</th></tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {rows.map(r => (
                <tr key={r.variantId}>
                  <td className="p-3">{r.productName}<span className="block text-xs text-gray-400">{r.sku}</span></td>
                  <td className="p-3">{r.size}</td>
                  <td className="p-3">{r.color}</td>
                  <td className={`p-3 font-semibold ${r.stock <= 0 ? 'text-vermillion' : ''}`}>{r.stock}</td>
                  <td className="p-3">{r.reserved}</td>
                  <td className="p-3">
                    <div className="flex gap-2">
                      <input className="cf-input !w-20 !py-1.5" inputMode="numeric" value={edits[r.variantId] ?? ''} placeholder={String(r.stock)} onChange={e => setEdits({ ...edits, [r.variantId]: e.target.value })} aria-label={`New stock for ${r.productName} ${r.size}`} />
                      <button className="cf-btn cf-btn-dark !min-h-0 !py-1.5 !px-3" disabled={edits[r.variantId] === undefined || edits[r.variantId] === ''} onClick={() => save(r.productId, r.variantId)}>Save</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
