'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';

export default function WishlistPage() {
  const { user, ready, openLoginModal } = useAuthStore();
  const { products, loading } = useCatalog();
  useEffect(() => { document.title = 'Wishlist | Coded Fit'; }, []);
  const items = products.filter(p => user?.wishlist?.includes(p.id));

  return (
    <section className="wish-page">
      <h1 tabIndex={-1}>Your wishlist</h1>
      {!ready || loading ? <p role="status">Loading your saved styles…</p> : !user ? (
        <p className="empty-note">Sign in to save styles and see them on any device. <button type="button" className="link-button" onClick={() => openLoginModal('signin')}>Sign in</button> or <Link href="/shop">browse all clothing</Link>.</p>
      ) : (
        <>
          <p className="wish-count">{items.length ? `${items.length} ${items.length === 1 ? 'style' : 'styles'} saved` : ''}</p>
          {items.length ? <ProductGrid products={items} columns={4} /> : <p className="empty-note">Nothing saved yet. Tap the heart on any style, or <Link href="/shop">browse all clothing</Link>.</p>}
        </>
      )}
    </section>
  );
}
