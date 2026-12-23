'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { User, Package, MapPin, Heart, Settings, LogOut, Ruler, Scissors, Pencil, Trash2, Plus, LayoutDashboard } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage, toStoreProduct, type Address, type ApiOrder, type StoreProduct } from '@/services/api';
import { OrderCard } from '@/components/orders/OrderCard';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';
import AddressForm from '@/components/account/AddressForm';

const TABS = [
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'addresses', label: 'Addresses', icon: MapPin },
  { id: 'wishlist', label: 'Wishlist', icon: Heart },
  { id: 'profile', label: 'Profile', icon: Settings }
] as const;
type Tab = (typeof TABS)[number]['id'];

export default function AccountPage() {
  return (
    <Suspense fallback={<p className="p-10 text-gray-500">Loading your account…</p>}>
      <Account />
    </Suspense>
  );
}

function Account() {
  const { user, isAuthenticated, ready, openLoginModal, logout } = useAuthStore();
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get('tab') || 'orders';
  const tab: Tab = raw === 'returns' ? 'orders' : (TABS.some(t => t.id === raw) ? raw : 'orders') as Tab;

  if (!ready) return <p className="max-w-5xl mx-auto px-4 py-16 text-gray-500">Loading your account…</p>;

  if (!isAuthenticated || !user) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
        <User size={36} className="mx-auto text-gray-300" />
        <h1 className="font-headline font-black text-4xl text-obsidian uppercase">Your account</h1>
        <p className="text-gray-600">Sign in to track orders, manage addresses and see your wishlist.</p>
        <div className="flex gap-3 justify-center">
          <button onClick={() => openLoginModal('signin')} className="cf-btn cf-btn-primary">Sign in</button>
          <button onClick={() => openLoginModal('register')} className="cf-btn cf-btn-secondary">Create account</button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 pb-6 border-b border-border-light">
        <div className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-obsidian text-white font-headline font-black text-2xl flex items-center justify-center">{user.name.charAt(0).toUpperCase()}</span>
          <div>
            <p className="cf-kicker mb-2">My account</p>
            <h1 className="font-headline font-black text-4xl leading-none text-obsidian uppercase">Hi, {user.name.split(' ')[0]}</h1>
            <p className="text-sm text-gray-500 mt-1">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {user.role !== 'customer' && <Link href={user.role === 'admin' ? '/admin' : '/manager'} className="cf-btn cf-btn-secondary !min-h-0 !py-2.5"><LayoutDashboard size={14} /> {user.role === 'admin' ? 'Store admin' : 'Manager dashboard'}</Link>}
          <button onClick={() => logout().then(() => router.push('/'))} className="cf-btn cf-btn-secondary !min-h-0 !py-2.5"><LogOut size={14} /> Sign out</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <nav aria-label="Account sections" className="md:col-span-3 flex md:flex-col gap-1 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
          {TABS.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <Link
                key={t.id}
                href={`/account?tab=${t.id}`}
                scroll={false}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 px-4 py-3 text-sm font-semibold whitespace-nowrap border-l-0 md:border-l-2 border-b-2 md:border-b-0 transition-colors ${
                  active ? 'border-vermillion text-obsidian bg-alabaster-card' : 'border-transparent text-gray-500 hover:text-obsidian'
                }`}
              >
                <Icon size={16} /> {t.label}
              </Link>
            );
          })}
          <div className="hidden md:block mt-6 pt-6 border-t border-border-light space-y-1">
            <Link href="/visualizer" className="flex items-center gap-3 px-4 py-2 text-sm text-gray-600 hover:text-obsidian"><Ruler size={15} /> My 3D body and measurements</Link>
            <Link href="/studio" className="flex items-center gap-3 px-4 py-2 text-sm text-gray-600 hover:text-obsidian"><Scissors size={15} /> Customize</Link>
          </div>
        </nav>

        <div className="md:col-span-9 min-w-0">
          {tab === 'orders' && <OrdersTab />}
          {tab === 'addresses' && <AddressesTab />}
          {tab === 'wishlist' && <WishlistTab />}
          {tab === 'profile' && <ProfileTab />}
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-5">
      <h2 className="font-headline font-black text-3xl uppercase text-obsidian">{children}</h2>
      {action}
    </div>
  );
}

function OrdersTab() {
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.getMyOrders().then(r => setOrders(r.orders)).catch(e => setError(errorMessage(e)));
  }, []);
  return (
    <section>
      <SectionTitle>Orders</SectionTitle>
      {error && <p className="cf-error">{error}</p>}
      {!orders && !error && <p className="text-gray-500">Loading orders…</p>}
      {orders && orders.length === 0 && (
        <div className="cf-catalog-message">
          <h3>No orders yet</h3>
          <p>When you place an order, you can track it here.</p>
          <Link href="/shop" className="cf-btn cf-btn-primary">Start shopping</Link>
        </div>
      )}
      <div className="space-y-4">{orders?.map(o => <OrderCard key={o._id} order={o} />)}</div>
      {orders && orders.length > 0 && <p className="text-xs text-gray-500 mt-4">To return a delivered piece, open the order. Returns are open for 15 days after delivery.</p>}
    </section>
  );
}

function AddressesTab() {
  const [list, setList] = useState<Address[] | null>(null);
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.getAddresses().then(r => setList(r.addresses)).catch(e => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<{ addresses: Address[] }>) => {
    setError('');
    try { setList((await fn()).addresses); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <section>
      <SectionTitle action={!editing && <button className="cf-btn cf-btn-dark !min-h-0 !py-2.5" onClick={() => setEditing('new')}><Plus size={14} /> Add address</button>}>Addresses</SectionTitle>
      {error && <p className="cf-error mb-4">{error}</p>}
      {editing && (
        <div className="bg-surface border border-obsidian p-5 mb-6 cf-pop">
          <h3 className="font-headline font-bold text-xl uppercase mb-4">{editing === 'new' ? 'New address' : 'Edit address'}</h3>
          <AddressForm
            initial={editing === 'new' ? undefined : editing}
            onSaved={(_, all) => { setList(all); setEditing(null); }}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}
      {!list && !error && <p className="text-gray-500">Loading addresses…</p>}
      {list && list.length === 0 && !editing && <p className="text-gray-600">You haven’t saved an address yet. Add one now, or at checkout.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {list?.map(a => (
          <div key={a._id} className={`bg-surface border p-5 text-sm space-y-3 ${a.isDefault ? 'border-obsidian' : 'border-border-light'}`}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-obsidian">{a.fullName}{a.label && <span className="ml-2 text-[11px] uppercase tracking-wide text-gray-500 border border-border-light px-1.5 py-0.5">{a.label}</span>}</p>
              {a.isDefault && <span className="cf-status" data-tone="info">Default</span>}
            </div>
            <p className="text-gray-600 leading-relaxed">{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}<br />Mobile {a.phone}</p>
            <div className="flex flex-wrap gap-4 pt-1">
              <button className="cf-link inline-flex items-center gap-1" onClick={() => setEditing(a)}><Pencil size={13} /> Edit</button>
              {!a.isDefault && <button className="cf-link" onClick={() => run(() => api.setDefaultAddress(a._id))}>Make default</button>}
              <button className="cf-link inline-flex items-center gap-1 !text-gray-500 hover:!text-vermillion" onClick={() => window.confirm('Delete this address?') && run(() => api.removeAddress(a._id))}><Trash2 size={13} /> Delete</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function WishlistTab() {
  const [items, setItems] = useState<StoreProduct[] | null>(null);
  const [error, setError] = useState('');
  const wishlist = useAuthStore(s => s.user?.wishlist);
  useEffect(() => {
    api.getWishlist().then(r => setItems(r.items.map(toStoreProduct))).catch(e => setError(errorMessage(e)));
  }, []);
  const shown = items?.filter(p => !wishlist || wishlist.includes(p.id));
  return (
    <section>
      <SectionTitle>Wishlist</SectionTitle>
      {error && <p className="cf-error">{error}</p>}
      {!items && !error && <p className="text-gray-500">Loading your wishlist…</p>}
      {shown && shown.length === 0 && (
        <div className="cf-catalog-message">
          <h3>Nothing saved yet</h3>
          <p>Tap the heart on any piece to keep it here.</p>
          <Link href="/shop" className="cf-btn cf-btn-primary">Browse the shop</Link>
        </div>
      )}
      {shown && shown.length > 0 && <ProductGrid products={shown} columns={3} />}
    </section>
  );
}

function ProfileTab() {
  const { user, setAuth } = useAuthStore();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwMsg, setPwMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState('');

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('profile');
    setMsg(null);
    try {
      const r = await api.updateMe({ name, phone });
      const current = useAuthStore.getState();
      if (current.user) useAuthStore.setState({ user: { ...current.user, ...r.user } });
      setMsg({ text: 'Profile saved.', ok: true });
    } catch (err) {
      setMsg({ text: errorMessage(err), ok: false });
    } finally {
      setBusy('');
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('pw');
    setPwMsg(null);
    try {
      const r = await api.changePassword(pw.current, pw.next);
      setAuth(r.user);
      setPw({ current: '', next: '' });
      setPwMsg({ text: 'Password changed. Other devices have been signed out.', ok: true });
    } catch (err) {
      setPwMsg({ text: errorMessage(err), ok: false });
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="space-y-8">
      <div>
        <SectionTitle>Profile</SectionTitle>
        <form onSubmit={saveProfile} className="bg-surface border border-border-light p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="cf-field"><span className="cf-label">Name</span><input className="cf-input" value={name} onChange={e => setName(e.target.value)} required autoComplete="name" /></label>
          <label className="cf-field"><span className="cf-label">Mobile number</span><input className="cf-input" value={phone} onChange={e => setPhone(e.target.value)} inputMode="numeric" maxLength={10} autoComplete="tel-national" /></label>
          <label className="cf-field sm:col-span-2"><span className="cf-label">Email</span><input className="cf-input bg-alabaster-card" value={user?.email || ''} readOnly /></label>
          {msg && <p className={`sm:col-span-2 ${msg.ok ? 'cf-success' : 'cf-error'}`}>{msg.text}</p>}
          <div className="sm:col-span-2"><button className="cf-btn cf-btn-dark" disabled={busy === 'profile'}>{busy === 'profile' ? 'Saving…' : 'Save profile'}</button></div>
        </form>
      </div>
      <div>
        <h3 className="font-headline font-bold text-2xl uppercase mb-3">Change password</h3>
        <form onSubmit={savePassword} className="bg-surface border border-border-light p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="cf-field"><span className="cf-label">Current password</span><input className="cf-input" type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} required /></label>
          <label className="cf-field"><span className="cf-label">New password (8+ characters)</span><input className="cf-input" type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} required /></label>
          {pwMsg && <p className={`sm:col-span-2 ${pwMsg.ok ? 'cf-success' : 'cf-error'}`}>{pwMsg.text}</p>}
          <div className="sm:col-span-2"><button className="cf-btn cf-btn-dark" disabled={busy === 'pw'}>{busy === 'pw' ? 'Saving…' : 'Change password'}</button></div>
        </form>
      </div>
    </section>
  );
}
