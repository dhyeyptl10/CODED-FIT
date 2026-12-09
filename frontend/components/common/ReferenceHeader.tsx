'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, User, ShoppingBag, Menu, X, Heart, ArrowUpRight, Package, MapPin, LogOut, Ruler, Camera } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';

const LINKS: [string, string][] = [
  ['Men', '/shop?gender=men'],
  ['Women', '/shop?gender=women'],
  ['All pieces', '/shop'],
  ['Oversized', '/shop?search=oversized'],
  ['Design studio', '/studio']
];
const MORE: [string, string][] = [
  ['T-shirts', '/shop?category=T-Shirts'],
  ['Shirts', '/shop?category=Shirts'],
  ['Hoodies', '/shop?category=Hoodies'],
  ['Jackets', '/shop?category=Jackets'],
  ['Trousers', '/shop?category=Bottoms'],
  ['Accessories', '/shop?category=Accessories']
];

/** True when the current page is what this link points to. */
function useIsActive() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (href: string) => {
    const url = new URL(href, 'http://x');
    if (url.pathname !== pathname) return false;
    if (url.pathname !== '/shop') return true;
    const keys = ['gender', 'category', 'search'];
    return keys.every(k => (url.searchParams.get(k) || '') === (params.get(k) || ''));
  };
}

function DesktopLinks({ withActive }: { withActive: boolean }) {
  const isActive = useIsActive();
  return (
    <>
      {LINKS.map(([label, href]) => {
        const active = withActive && isActive(href);
        const studio = href === '/studio';
        return (
          <Link key={label} href={href} aria-current={active ? 'page' : undefined} className={`cf-nav-link ${active ? 'is-active' : ''} ${studio ? 'text-vermillion' : ''}`}>
            {label}
            {studio && <ArrowUpRight className="inline -mt-0.5 ml-0.5" size={15} />}
          </Link>
        );
      })}
    </>
  );
}

function StaticLinks() {
  return (
    <>
      {LINKS.map(([label, href]) => (
        <Link key={label} href={href} className={`cf-nav-link ${href === '/studio' ? 'text-vermillion' : ''}`}>{label}</Link>
      ))}
    </>
  );
}

export function ReferenceHeader() {
  const { items, openDrawer } = useCartStore();
  const { user, openLoginModal, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const count = items.reduce((n, i) => n + i.qty, 0);
  const saved = user?.wishlist?.length || 0;

  useEffect(() => { setMenuOpen(false); setSearchOpen(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setSearchOpen(false); }
      if (e.key === '/' && !(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [menuOpen]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
    setSearchOpen(false);
    setMenuOpen(false);
  };

  const iconBtn = 'relative w-10 h-10 flex items-center justify-center text-obsidian hover:text-vermillion transition-colors';

  return (
    <header className="sticky top-0 z-40 bg-white">
      <a href="#main-content" className="cf-skip-link">Skip to content</a>
      <div className="bg-[#111] text-white px-4 py-2 text-center font-mono text-[10px] sm:text-[11px] tracking-[0.14em] uppercase">
        Your fit. Your rules. <span className="mx-2 sm:mx-3 text-vermillion">✳</span> Free delivery over ₹1,999
      </div>

      <div className="border-b border-neutral-200">
        <div className="max-w-[1500px] mx-auto px-4 lg:px-10 grid grid-cols-[auto_1fr_auto] items-center gap-4 h-[68px] lg:h-[80px]">
          <div className="flex items-center gap-1">
            <button className={`lg:hidden ${iconBtn} -ml-2`} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => { setMenuOpen(true); setSearchOpen(false); }}>
              <Menu size={22} />
            </button>
            <Link href="/" aria-label="CODED FIT home" className="cf-brand-home shrink-0"><BrandLogo /></Link>
          </div>

          <nav aria-label="Main navigation" className="hidden lg:flex h-full items-center justify-center gap-8">
            <Suspense fallback={<StaticLinks />}><DesktopLinks withActive /></Suspense>
          </nav>

          <div className="flex items-center justify-end gap-0.5 sm:gap-1">
            <button className={iconBtn} aria-label="Search" aria-expanded={searchOpen} aria-controls="site-search" onClick={() => { setSearchOpen(!searchOpen); setMenuOpen(false); }}>
              {searchOpen ? <X size={20} /> : <Search size={20} />}
            </button>
            <Link href={user ? '/account?tab=wishlist' : '#'} onClick={e => { if (!user) { e.preventDefault(); openLoginModal('signin'); } }} className={`${iconBtn} hidden sm:flex`} aria-label={`Wishlist${saved ? `, ${saved} saved` : ''}`}>
              <Heart size={20} />
              {saved > 0 && <span className="cf-badge">{saved}</span>}
            </Link>
            {user ? (
              <Link className={iconBtn} href="/account" aria-label="My account">
                <span className="w-7 h-7 rounded-full bg-obsidian text-white text-xs font-bold flex items-center justify-center">{user.name.charAt(0).toUpperCase()}</span>
              </Link>
            ) : (
              <button className={iconBtn} aria-label="Sign in" onClick={() => openLoginModal('signin')}><User size={20} /></button>
            )}
            <button aria-label={`Bag, ${count} item${count === 1 ? '' : 's'}`} onClick={openDrawer} className={iconBtn}>
              <ShoppingBag size={20} />
              {count > 0 && <span className="cf-badge">{count}</span>}
            </button>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="absolute inset-x-0 top-full bg-white border-b border-neutral-200 shadow-[0_12px_24px_-12px_rgba(0,0,0,.18)] cf-fade">
          <form id="site-search" role="search" className="max-w-3xl mx-auto px-4 py-5 flex gap-3" onSubmit={submitSearch}>
            <div className="relative flex-1">
              <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input ref={searchRef} type="search" aria-label="Search the shop" className="cf-input !pl-11 !py-3.5 !text-base" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search tees, linen, black…" />
            </div>
            <button className="cf-btn cf-btn-dark">Search</button>
          </form>
          <div className="max-w-3xl mx-auto px-4 pb-5 flex flex-wrap gap-2 text-sm">
            <span className="text-gray-500 mr-1">Popular:</span>
            {['oversized', 'linen', 'black tee', 'hoodie', 'denim'].map(t => (
              <Link key={t} href={`/shop?search=${encodeURIComponent(t)}`} className="px-3 py-1 bg-alabaster-card hover:bg-obsidian hover:text-white transition-colors">{t}</Link>
            ))}
          </div>
        </div>
      )}

      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/50 cf-fade" onClick={() => setMenuOpen(false)} />
          <nav id="mobile-navigation" aria-label="Mobile navigation" className="absolute inset-y-0 left-0 w-[86vw] max-w-sm bg-white flex flex-col cf-slide-in-left">
            <div className="flex items-center justify-between px-5 h-[68px] border-b border-neutral-200">
              <BrandLogo />
              <button className={iconBtn} aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={22} /></button>
            </div>
            <form role="search" onSubmit={submitSearch} className="px-5 pt-5">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="search" aria-label="Search the shop" className="cf-input !pl-9" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search the shop" />
              </div>
            </form>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <ul className="border-b border-neutral-200 pb-3">
                {LINKS.map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} onClick={() => setMenuOpen(false)} className={`flex items-center justify-between py-2.5 font-headline font-extrabold text-[26px] uppercase leading-tight ${href === '/studio' ? 'text-vermillion' : 'text-obsidian'}`}>
                      {label} <ArrowUpRight size={18} className="text-gray-300" />
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="cf-kicker mt-5 mb-2">Shop by category</p>
              <ul className="grid grid-cols-2 gap-x-4">
                {MORE.map(([label, href]) => (
                  <li key={label}><Link href={href} onClick={() => setMenuOpen(false)} className="block py-2 text-[15px] text-gray-700 hover:text-obsidian">{label}</Link></li>
                ))}
              </ul>
              <p className="cf-kicker mt-5 mb-2">Tools</p>
              <ul>
                <li><Link href="/visualizer" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2 text-[15px] text-gray-700"><Ruler size={16} /> Find my size</Link></li>
                <li><Link href="/try-on" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2 text-[15px] text-gray-700"><Camera size={16} /> Photo try-on</Link></li>
              </ul>
            </div>
            <div className="border-t border-neutral-200 px-5 py-4 space-y-1 bg-alabaster-card">
              {user ? (
                <>
                  <p className="text-sm text-gray-500 pb-1">Signed in as <strong className="text-obsidian">{user.name}</strong></p>
                  <Link href="/account?tab=orders" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2 text-[15px]"><Package size={16} /> Orders</Link>
                  <Link href="/account?tab=wishlist" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2 text-[15px]"><Heart size={16} /> Wishlist{saved ? ` (${saved})` : ''}</Link>
                  <Link href="/account?tab=addresses" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2 text-[15px]"><MapPin size={16} /> Addresses</Link>
                  <button onClick={() => { setMenuOpen(false); void logout(); }} className="flex items-center gap-3 py-2 text-[15px] text-gray-600"><LogOut size={16} /> Sign out</button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button className="cf-btn cf-btn-dark" onClick={() => { setMenuOpen(false); openLoginModal('signin'); }}>Sign in</button>
                  <button className="cf-btn cf-btn-secondary" onClick={() => { setMenuOpen(false); openLoginModal('register'); }}>Join</button>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
