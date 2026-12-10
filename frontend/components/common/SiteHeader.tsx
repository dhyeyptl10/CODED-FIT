'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, X, Heart, User, ShoppingBag, ArrowUpRight, Package, MapPin, LogOut, Ruler, Camera, Scissors, Palette } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';

const LINKS: [string, string][] = [
  ['Shop', '/shop'],
  ['Men', '/shop?gender=men'],
  ['Women', '/shop?gender=women'],
  ['Design studio', '/studio'],
  ['Find my size', '/visualizer']
];
const CATEGORIES: [string, string][] = [
  ['T-shirts', '/shop?category=T-Shirts'],
  ['Shirts', '/shop?category=Shirts'],
  ['Hoodies', '/shop?category=Hoodies'],
  ['Jackets', '/shop?category=Jackets'],
  ['Trousers', '/shop?category=Bottoms'],
  ['Tailoring', '/shop?category=Tailoring'],
  ['Accessories', '/shop?category=Accessories'],
  ['All clothing', '/shop']
];
const TOOLS: [typeof Ruler, string, string][] = [
  [Palette, 'Design studio', '/studio'],
  [Scissors, 'Made to measure', '/bespoke?mode=tailoring'],
  [Ruler, 'Find my size', '/visualizer'],
  [Camera, 'Photo try-on', '/try-on']
];
const POPULAR = ['oversized', 'linen', 'black tee', 'hoodie', 'denim'];
const TICKER = ['Free delivery over ₹1,999', 'Design your own in the studio', '7-day returns on ready-made pieces', 'Sizes from your own measurements', 'Made to measure tailoring'];

/** True when the current page is what this link points to. */
function useIsActive() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (href: string) => {
    const url = new URL(href, 'http://x');
    if (url.pathname !== pathname) return false;
    if (url.pathname !== '/shop') return true;
    return ['gender', 'category', 'search'].every(k => (url.searchParams.get(k) || '') === (params.get(k) || ''));
  };
}

function NavLinks() {
  const isActive = useIsActive();
  return <>{LINKS.map(([label, href]) => <Link key={label} href={href} aria-current={isActive(href) ? 'page' : undefined}>{label}</Link>)}</>;
}
function PlainLinks() {
  return <>{LINKS.map(([label, href]) => <Link key={label} href={href}>{label}</Link>)}</>;
}

export function SiteHeader() {
  const { items, openDrawer } = useCartStore();
  const { user, openLoginModal, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [bump, setBump] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const count = items.reduce((n, i) => n + i.qty, 0);
  const lastCount = useRef(count);
  const saved = user?.wishlist?.length || 0;

  useEffect(() => { setMenuOpen(false); setSearchOpen(false); }, [pathname]);
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    if (count > lastCount.current) { setBump(true); const t = setTimeout(() => setBump(false), 500); lastCount.current = count; return () => clearTimeout(t); }
    lastCount.current = count;
  }, [count]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setSearchOpen(false); }
      if (e.key === '/' && !(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Hide the bar while scrolling down through content, bring it back on any scroll up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      setHidden(y > 260 && y > last + 4);
      if (y < last - 4) setHidden(false);
      last = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
    setSearchOpen(false);
    setMenuOpen(false);
  };
  const close = () => setMenuOpen(false);
  const open = menuOpen || searchOpen;

  return (
    <>
      <a href="#main-content" className="cf-skip-link">Skip to content</a>
      <div className="ed-ticker" aria-label={TICKER.join('. ')}>
        <div className="ed-ticker-track" aria-hidden="true">
          {[0, 1].map(n => <div key={n}>{TICKER.map(t => <span key={t}>{t}</span>)}</div>)}
        </div>
      </div>
      <header className={`ed-header ${scrolled ? 'is-scrolled' : ''} ${hidden && !open ? 'is-hidden' : ''}`}>
        <div className="ed-bar">
          <Link href="/" className="ed-brand" aria-label="CODED FIT home">codedfit<b>.</b></Link>
          <nav className="ed-nav" aria-label="Main navigation">
            <Suspense fallback={<PlainLinks />}><NavLinks /></Suspense>
          </nav>
          <div className="ed-tools">
            <button type="button" className="ed-icon" aria-label={searchOpen ? 'Close search' : 'Search'} aria-expanded={searchOpen} aria-controls="site-search" onClick={() => { setSearchOpen(!searchOpen); setMenuOpen(false); }}>
              {searchOpen ? <X size={21} strokeWidth={1.6} /> : <Search size={21} strokeWidth={1.6} />}
            </button>
            <Link href={user ? '/account?tab=wishlist' : '#'} onClick={e => { if (!user) { e.preventDefault(); openLoginModal('signin'); } }} className="ed-icon ed-hide-sm" aria-label={`Wishlist${saved ? `, ${saved} saved` : ''}`}>
              <Heart size={21} strokeWidth={1.6} />
              {saved > 0 && <span className="ed-count">{saved}</span>}
            </Link>
            {user ? (
              <Link className="ed-icon" href="/account" aria-label="My account"><span className="ed-avatar">{user.name.charAt(0).toUpperCase()}</span></Link>
            ) : (
              <button type="button" className="ed-icon" aria-label="Sign in" onClick={() => openLoginModal('signin')}><User size={21} strokeWidth={1.6} /></button>
            )}
            <button type="button" className="ed-icon" aria-label={`Bag, ${count} item${count === 1 ? '' : 's'}`} onClick={openDrawer}>
              <ShoppingBag size={21} strokeWidth={1.6} />
              {count > 0 && <span className={`ed-count ${bump ? 'bump' : ''}`}>{count}</span>}
            </button>
            <button type="button" className="ed-icon ed-burger" aria-label="Menu" aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => { setMenuOpen(!menuOpen); setSearchOpen(false); }}>
              <span /><span />
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="ed-search">
            <form id="site-search" role="search" onSubmit={submitSearch}>
              <input ref={searchRef} type="search" aria-label="Search the shop" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search styles, fabrics or colours" />
              <button type="submit">Search</button>
            </form>
            <div className="ed-popular">
              <span>Popular</span>
              {POPULAR.map(t => <Link key={t} href={`/shop?search=${encodeURIComponent(t)}`}>{t}</Link>)}
            </div>
          </div>
        )}

        {menuOpen && (
          <nav id="mobile-navigation" className="ed-drawer" aria-label="Mobile navigation">
            <form role="search" onSubmit={submitSearch}>
              <input type="search" aria-label="Search the shop" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search the shop" />
              <button type="submit">Search</button>
            </form>
            <div className="ed-drawer-main">
              {LINKS.map(([label, href]) => <Link key={label} href={href} onClick={close}>{label} <ArrowUpRight size={18} /></Link>)}
            </div>
            <h3>Shop by category</h3>
            <div className="ed-drawer-grid">{CATEGORIES.map(([label, href]) => <Link key={label} href={href} onClick={close}>{label}</Link>)}</div>
            <h3>Make it yours</h3>
            <div className="ed-drawer-list">{TOOLS.map(([Icon, label, href]) => <Link key={label} href={href} onClick={close}><Icon size={16} /> {label}</Link>)}</div>
            {user ? (
              <>
                <h3>Signed in as {user.name}</h3>
                <div className="ed-drawer-list">
                  <Link href="/account?tab=orders" onClick={close}><Package size={16} /> Orders</Link>
                  <Link href="/account?tab=wishlist" onClick={close}><Heart size={16} /> Wishlist{saved ? ` (${saved})` : ''}</Link>
                  <Link href="/account?tab=addresses" onClick={close}><MapPin size={16} /> Addresses</Link>
                  <button type="button" onClick={() => { close(); void logout(); }}><LogOut size={16} /> Sign out</button>
                </div>
              </>
            ) : (
              <div className="ed-drawer-account">
                <button type="button" className="cf-btn cf-btn-dark" onClick={() => { close(); openLoginModal('signin'); }}>Sign in</button>
                <button type="button" className="cf-btn cf-btn-secondary" onClick={() => { close(); openLoginModal('register'); }}>Join</button>
              </div>
            )}
          </nav>
        )}
      </header>
    </>
  );
}
