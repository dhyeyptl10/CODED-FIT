'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity, ArrowUpRight, Boxes, ChevronRight, CircleUserRound, ClipboardList, IndianRupee,
  LayoutGrid, LogOut, PackageCheck, RefreshCw, RotateCcw, Shirt, Store, TicketPercent, Truck, Users, type LucideIcon
} from 'lucide-react';
import { useAuthStore, type SessionUser } from '@/store/authStore';
import { Logo } from '@/components/common/Logo';
import { STATUS_LABEL, STATUS_TONE, inr, shortDate } from '@/components/orders/orderStatus';
import { api, type StaffMetrics } from '@/services/api';
import { PanelState, usePanel } from './Panel';
import { OrdersAdmin, ReturnsAdmin, StockAdmin } from './Fulfilment';
import { Accounts, ActivityLog, Catalogue, Coupons } from './Management';
import './staff.css';

const sections = {
  Overview: LayoutGrid, Orders: ClipboardList, Returns: RotateCcw, Inventory: Boxes,
  Catalogue: Shirt, Coupons: TicketPercent, Accounts: Users, Activity
};
type Tab = keyof typeof sections;
type StaffRole = 'admin' | 'manager';
type Navigate = (tab: Tab, filter?: string, query?: string) => void;
const common: Tab[] = ['Overview', 'Orders', 'Returns', 'Inventory'];
const adminOnly: Tab[] = ['Catalogue', 'Coupons', 'Accounts', 'Activity'];

export default function Dashboard({ role }: { role: StaffRole }) {
  const { ready, user, openLoginModal } = useAuthStore();
  const router = useRouter();
  useEffect(() => {
    if (user && user.role !== role && user.role !== 'customer') router.replace(user.role === 'admin' ? '/admin' : '/manager');
  }, [user, role, router]);

  if (!ready || (user && user.role !== 'customer' && user.role !== role)) return <p className="ops-empty" role="status">Checking access…</p>;
  if (!user || user.role === 'customer') return (
    <div className="ops-gate">
      <Link href="/"><Logo adaptive /></Link>
      <h1>{role === 'admin' ? 'Admin' : 'Manager'} dashboard</h1>
      <p>{user ? 'This account does not have staff access.' : 'Sign in with your store account to continue.'}</p>
      {user ? <Link className="cf-btn cf-btn-dark" href="/account">My account</Link> :
        <button className="cf-btn cf-btn-dark" onClick={() => openLoginModal('signin')}>Sign in</button>}
      <Link className="cf-link" href="/">Back to the store</Link>
    </div>
  );
  return <Workspace key={user.id} user={user} admin={role === 'admin'} />;
}

function Workspace({ user, admin }: { user: SessionUser; admin: boolean }) {
  const logout = useAuthStore(s => s.logout);
  const router = useRouter();
  const [view, setView] = useState({ tab: 'Overview' as Tab, filter: '', query: '' });
  const [refresh, setRefresh] = useState(0);
  const { data, error, reload } = usePanel(api.admin.metrics);
  const { tab, filter, query } = view;
  useEffect(() => {
    // Close a revoked workspace when the user returns to the tab or leaves it open.
    const check = () => {
      if (!document.hidden) void api.getMe().then(({ user: current }) => {
        if (current.id !== user.id || current.role !== user.role) window.location.reload();
      }).catch(() => { /* A 401 clears the global session in the API client. */ });
    };
    const timer = window.setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [user.id, user.role]);
  const go: Navigate = (tab, filter = '', query = '') => {
    setView({ tab, filter, query });
    window.scrollTo({ top: 0 });
  };
  // Work waiting for somebody, beside its section.
  const waiting: Partial<Record<Tab, number>> = { Orders: data?.metrics.awaitingFulfilment, Returns: data?.metrics.openReturns };
  const navItem = (name: Tab) => {
    const Icon = sections[name];
    return <button key={name} aria-current={tab === name ? 'page' : undefined} onClick={() => go(name)}>
      <Icon size={17} />{name}
      {!!waiting[name] && <b aria-label={waiting[name] + ' waiting'}>{waiting[name]}</b>}
    </button>;
  };
  const title = admin ? 'Admin' : 'Manager';
  return <div className="ops">
    <aside>
      <Link href="/" className="ops-brand"><Logo tone="light" /></Link>
      <nav aria-label="Dashboard sections">
        <small>Operations</small>
        {common.map(navItem)}
        {admin && <><small>Administration</small>{adminOnly.map(navItem)}</>}
      </nav>
      <div className="ops-links">
        <Link href="/"><Store size={17}/>View store <ArrowUpRight size={14}/></Link>
        <Link href="/account?tab=profile"><CircleUserRound size={17}/>My account</Link>
        <button onClick={async () => { await logout(); router.replace('/'); }}><LogOut size={17}/>Sign out</button>
      </div>
    </aside>
    <div className="ops-main">
      <header className="ops-top">
        <div><strong>{title} dashboard</strong><ChevronRight size={14}/>{tab}</div>
        <div>
          <Link href="/account?tab=profile" className="ops-user"><b>{user.name[0]}</b><span>{user.name}</span></Link>
          <button className="ops-mobile" aria-label="Sign out" onClick={async () => { await logout(); router.replace('/'); }}><LogOut size={17}/></button>
        </div>
      </header>
      <div className="ops-content">
        <div className="ops-heading">
          <div>
            <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
            <h1>{tab === 'Overview' ? (admin ? 'Store overview' : 'Operations overview') : tab}</h1>
          </div>
          <button className="ops-button" onClick={() => { reload(); setRefresh(n => n + 1); }}><RefreshCw size={15}/>Refresh</button>
        </div>
        {tab === 'Overview' && <PanelState data={data} error={error} />}
        <div key={JSON.stringify([tab, filter, query, refresh])}>
          {tab === 'Overview' && data && <Overview admin={admin} metrics={data.metrics} go={go} />}
          {tab === 'Orders' && <OrdersAdmin initialStatus={filter} initialSearch={query} onChange={reload} />}
          {tab === 'Returns' && <ReturnsAdmin onChange={reload} />}
          {tab === 'Inventory' && <StockAdmin initialFilter={filter} initialSearch={query} onChange={reload} />}
          {admin && tab === 'Catalogue' && <Catalogue onChange={reload}/>}
          {admin && tab === 'Coupons' && <Coupons/>}
          {admin && tab === 'Accounts' && <Accounts onChange={reload}/>}
          {admin && tab === 'Activity' && <ActivityLog/>}
        </div>
      </div>
    </div>
  </div>;
}

/** What to do about a best seller's stock, at the pace it sold in the last 30 days. */
function stockAdvice({ stock, daysLeft, low }: StaffMetrics['bestSellers'][number]): [string, string] {
  if (!stock) return ['bad', 'Sold out · restock'];
  if (daysLeft <= 21) return ['bad', 'Restock now · about ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' left'];
  if (low.length) return ['warn', 'Running low in ' + (low.length > 3 ? low.length + ' sizes' : low.join(', '))];
  return ['good', 'Enough stock'];
}

function Overview({ metrics: m, admin, go }: { metrics: StaffMetrics; admin: boolean; go: Navigate }) {
  type Tile = [LucideIcon, string, string | number, string, Tab, string?];
  const tiles: Tile[] = admin ? [
    [IndianRupee, 'Paid sales · 30 days', inr(m.revenue30d ?? 0), inr(m.revenue ?? 0) + ' all time', 'Orders'],
    [ClipboardList, 'Orders · 30 days', m.orders30d ?? 0, m.orders + ' all time', 'Orders'],
    [Shirt, 'Live products', m.products ?? 0, 'Ready-made styles', 'Catalogue'],
    [Users, 'Customers', m.customers ?? 0, 'Registered accounts', 'Accounts']
  ] : [
    [PackageCheck, 'To dispatch', m.awaitingFulfilment, 'Confirmed or packing', 'Orders', 'dispatch'],
    [Truck, 'In transit', m.inTransit, 'With the courier', 'Orders', 'transit'],
    [RotateCcw, 'Open returns', m.openReturns, 'Awaiting completion', 'Returns'],
    [Boxes, 'Low stock', m.lowStockVariants, 'Variants at 5 or fewer', 'Inventory']
  ];
  const actions: [LucideIcon, string, number, Tab, string?][] = admin ? [
    [PackageCheck, 'Awaiting dispatch', m.awaitingFulfilment, 'Orders', 'dispatch'],
    [RotateCcw, 'Open returns', m.openReturns, 'Returns'],
    [IndianRupee, 'Unsettled refunds', m.pendingRefunds ?? 0, 'Orders', 'refunds'],
    [Boxes, 'Low-stock variants', m.lowStockVariants, 'Inventory']
  ] : [
    [ClipboardList, 'Start packing', m.stages[0].count, 'Orders', 'confirmed'],
    [PackageCheck, 'Add courier details', m.stages[1].count, 'Orders', 'processing'],
    [Truck, 'Check shipments', m.stages[2].count, 'Orders', 'shipped'],
    [CircleUserRound, 'Confirm delivery', m.stages[3].count, 'Orders', 'out_for_delivery']
  ];
  const active = m.awaitingFulfilment + m.inTransit;
  return <div className="ops-overview">
    <div className="ops-stats">{tiles.map(([Icon, label, value, caption, tab, filter]) =>
      <button key={label} onClick={() => go(tab, filter)}>
        <span><Icon size={17}/>{label}</span><strong>{value}</strong>
        <span>{caption}<ArrowUpRight size={16}/></span>
      </button>
    )}</div>
    <div className="ops-split">
      <section className="ops-box">
        <h2>Fulfilment <span>{active} active</span></h2>
        <div className="ops-stages">
          {m.stages.map(({ status, count }) => <button key={status} onClick={() => go('Orders', status)}>
            <span>{STATUS_LABEL[status]}</span>
            <i><i style={{ width: (100 * count / Math.max(1, active)) + '%' }}/></i>
            <b>{count}</b>
          </button>)}
        </div>
      </section>
      <section className="ops-box">
        <h2>{admin ? 'Needs attention' : 'Dispatch tasks'}</h2>
        <div className="ops-tasks">{actions.map(([Icon, text, n, tab, filter]) =>
          <button key={text} onClick={() => go(tab, filter)}><Icon size={16}/>{text}<b>{n}</b><ChevronRight size={15}/></button>
        )}</div>
      </section>
    </div>
    {m.bestSellers.length > 0 && <section className="ops-box">
      <h2>Selling most <span>Last 30 days</span></h2>
      <div className="ops-best">{m.bestSellers.map(p => {
        const [tone, advice] = stockAdvice(p);
        return <button key={p._id} onClick={() => go('Inventory', 'all', p.name)}>
          <img src={p.image} alt="" loading="lazy"/>
          <span><strong>{p.name}</strong>{p.sold} sold · {p.stock} in stock</span>
          <span className="cf-status" data-tone={tone}>{advice}</span>
        </button>;
      })}</div>
    </section>}
    <section className="ops-box">
      <h2>Latest active orders <button onClick={() => go('Orders')}>All orders <ArrowUpRight size={15}/></button></h2>
      {!m.recentOrders.length ? <p className="ops-empty">No active orders. Confirmed orders will appear here.</p> :
        <div className="ops-table"><table>
          <thead><tr><th>Order</th><th>Ship to</th><th>Date</th><th>Pieces</th><th>Status</th></tr></thead>
          <tbody>{m.recentOrders.map(o => <tr key={o._id}>
            <td><button className="cf-link" onClick={() => go('Orders', '', o.orderNumber)}>{o.orderNumber}</button></td>
            <td>{o.shippingAddress.fullName}</td><td>{shortDate(o.createdAt)}</td>
            <td>{o.items.reduce((n, i) => n + i.qty, 0)}</td>
            <td><span className="cf-status" data-tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</span></td>
          </tr>)}</tbody>
        </table></div>}
    </section>
  </div>;
}
