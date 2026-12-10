'use client';
import Link from 'next/link';
import { Logo } from './Logo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Search, X, Heart, User, ShoppingBag, ArrowUpRight, Package, MapPin, LogOut, Ruler, Camera, Scissors, Palette } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';
import { useCatalog } from '@/lib/useCatalog';
import { COLLECTIONS, shopHref, inr } from '@/lib/collections';

const LINKS: [string, string][] = [
  ['Shop', '/shop'],
  ['Collections', '/#collection'],
  ['New Beginning', '/#looks'],
  ['Design studio', '/studio'],
  ['Find my size', '/visualizer'],
  ['About', '#about'],
  ['FAQ', '#faq']
];
const MENU: [string, string][] = [['T-shirts', '/shop?category=t-shirts'], ['Sweatshirts', '/shop?category=sweatshirts'], ['Hoodies', '/shop?category=hoodies'], ['All clothing', '/shop']];
const TOOLS: [typeof Ruler, string, string][] = [
  [Palette, 'Design studio', '/studio'],
  [Scissors, 'Made to measure', '/bespoke?mode=tailoring'],
  [Ruler, 'Find my size', '/visualizer'],
  [Camera, 'Photo try-on', '/try-on']
];
const TICKER = ['Free standard shipping over ₹1,999', 'Use code CODED10 for 10% off', 'New drops every week', 'Design your own in the studio', 'Sizes from your own measurements'];

export function SiteHeader() {
  const { items, openDrawer } = useCartStore();
  const { user, openLoginModal, logout } = useAuthStore();
  const { products } = useCatalog();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const indRef = useRef<HTMLSpanElement>(null);
  const count = items.reduce((n, i) => n + i.qty, 0);
  const saved = user?.wishlist?.length || 0;

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products.filter(p => [p.name, ...p.colors.map(c => c.name), ...p.categories].join(' ').toLowerCase().includes(q)).slice(0, 6);
  }, [query, products]);

  const activeHref = pathname === '/shop' || pathname.startsWith('/product') ? '/shop' : LINKS.find(([, h]) => h === pathname)?.[1] || '';

  // Sliding red indicator under the hovered (or current) link.
  const placeIndicator = (link: HTMLElement | null) => {
    const ind = indRef.current;
    if (!ind) return;
    ind.style.opacity = link ? '1' : '0';
    if (link) { ind.style.setProperty('--x', `${link.offsetLeft}px`); ind.style.setProperty('--w', `${link.offsetWidth}px`); }
  };
  const currentLink = () => (activeHref ? navRef.current?.querySelector<HTMLElement>(`a[href="${activeHref}"]`) || null : null);

  useEffect(() => { setMenuOpen(false); setSearchOpen(false); setQuery(''); }, [pathname]);
  useEffect(() => {
    const t = setTimeout(() => placeIndicator(currentLink()), 60);
    const onResize = () => placeIndicator(currentLink());
    addEventListener('resize', onResize);
    document.fonts?.ready.then(onResize);
    return () => { clearTimeout(t); removeEventListener('resize', onResize); };
  }, [activeHref]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (searchOpen) setTimeout(() => searchRef.current?.focus(), 0); }, [searchOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setSearchOpen(false); }
      if (e.key === '/' && !(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) { e.preventDefault(); setSearchOpen(true); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  // Hide while scrolling down through content, come back on any scroll up.
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      setScrolled(y > 8);
      if (y > last && y > 220) setHidden(true);
      else if (y < last) setHidden(false);
      last = y;
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
    setSearchOpen(false);
    setMenuOpen(false);
  };
  const close = () => setMenuOpen(false);
  const busy = menuOpen || searchOpen;

  const results = (
    <div className="ed-hits">
      {query.trim() && !hits.length && <p>No styles found.</p>}
      {hits.map(p => (
        <Link key={p.id} href={`/product/${p.slug}`} className="search-hit" onClick={() => { setSearchOpen(false); close(); }}>
          <img src={p.images[0]} alt="" /><span>{p.name}</span><b>{inr(p.price)}</b>
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <a href="#main-content" className="cf-skip-link">Skip to content</a>
      <div className="ed-ticker" aria-label={TICKER.join('. ')}>
        <div className="ed-ticker-track" aria-hidden="true">
          {[0, 1].map(n => <div key={n}>{TICKER.map(t => <span key={t}>{t}</span>)}</div>)}
        </div>
      </div>
      <header className={`ed-header ${scrolled ? 'is-scrolled' : ''} ${hidden && !busy ? 'is-hidden' : ''}`}>
        <div className="ed-bar">
          <Link href="/" className="ed-brand" aria-label="Coded Fit home"><Logo /></Link>
          <nav
            ref={navRef}
            className="ed-nav"
            aria-label="Main navigation"
            onPointerOver={e => { const a = (e.target as HTMLElement).closest('a'); if (a) placeIndicator(a); }}
            onPointerLeave={() => placeIndicator(currentLink())}
            onFocus={e => placeIndicator((e.target as HTMLElement).closest('a'))}
            onBlur={() => placeIndicator(currentLink())}
          >
            {LINKS.map(([label, href]) => <Link key={label} href={href} aria-current={href === activeHref ? 'page' : undefined}>{label}</Link>)}
            <span ref={indRef} className="nav-ind" aria-hidden="true" />
          </nav>
          <div className="ed-tools">
            <button type="button" className="ed-icon" aria-label={searchOpen ? 'Close search' : 'Browse the product index'} aria-expanded={searchOpen} aria-controls="site-search" onClick={() => { setSearchOpen(!searchOpen); setMenuOpen(false); }}>
              {searchOpen ? <X size={21} strokeWidth={1.6} /> : <Search size={21} strokeWidth={1.6} />}
            </button>
            <Link href="/wishlist" className="ed-icon ed-hide-sm" aria-label={`Wishlist, ${saved} items`}>
              <Heart size={21} strokeWidth={1.6} />
              {saved > 0 && <span className="ed-count">{saved}</span>}
            </Link>
            {user ? (
              <Link className="ed-icon" href="/account" aria-label="My account"><span className="ed-avatar">{user.name.charAt(0).toUpperCase()}</span></Link>
            ) : (
              <button type="button" className="ed-icon" aria-label="Sign in" onClick={() => openLoginModal('signin')}><User size={21} strokeWidth={1.6} /></button>
            )}
            <button type="button" className="ed-icon ed-bag" data-bag-target aria-label={`Shopping bag, ${count} item${count === 1 ? '' : 's'}`} onClick={openDrawer}>
              <ShoppingBag size={21} strokeWidth={1.6} />
              <span className="ed-count" data-bag-count data-empty={count === 0}>{count}</span>
            </button>
            <button type="button" className="ed-icon ed-burger" aria-label="Menu" aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => { setMenuOpen(!menuOpen); setSearchOpen(false); }}>
              <span /><span />
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="ed-search">
            <form id="site-search" role="search" onSubmit={submitSearch}>
              <strong>Find a product</strong>
              <div>
                <input ref={searchRef} type="search" aria-label="Search styles" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search styles or colours" />
                <button type="submit">Search</button>
              </div>
            </form>
            {query.trim() ? results : (
              <div className="ed-popular">{MENU.map(([l, h]) => <Link key={l} href={h}>{l}</Link>)}</div>
            )}
          </div>
        )}

        {menuOpen && (
          <nav id="mobile-navigation" className="ed-drawer" aria-label="Mobile navigation">
            <form role="search" onSubmit={submitSearch}>
              <input type="search" aria-label="Search the shop" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search styles or colours" />
              <button type="submit">Search</button>
            </form>
            {query.trim() && results}
            <div className="ed-drawer-main">
              {LINKS.map(([label, href]) => <Link key={label} href={href} onClick={close}>{label} <ArrowUpRight size={18} /></Link>)}
            </div>
            <h3>Collections</h3>
            <div className="ed-drawer-grid">{COLLECTIONS.map(([slug, label]) => <Link key={slug} href={shopHref(slug)} onClick={close}>{label}</Link>)}</div>
            <h3>Make it yours</h3>
            <div className="ed-drawer-list">{TOOLS.map(([Icon, label, href]) => <Link key={label} href={href} onClick={close}><Icon size={16} /> {label}</Link>)}</div>
            {user ? (
              <>
                <h3>Signed in as {user.name}</h3>
                <div className="ed-drawer-list">
                  <Link href="/account?tab=orders" onClick={close}><Package size={16} /> Orders</Link>
                  <Link href="/wishlist" onClick={close}><Heart size={16} /> Wishlist{saved ? ` (${saved})` : ''}</Link>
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
