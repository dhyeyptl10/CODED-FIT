'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Star } from 'lucide-react';
import { api, errorMessage, type Review, type StoreProduct } from '@/services/api';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGallery } from '@/components/ecommerce/ProductGallery';
import { ProductDetails } from '@/components/ecommerce/ProductDetails';
import { ProductCarousel } from '@/components/ecommerce/ProductCarousel';

export default function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [product, setProduct] = useState<StoreProduct | null>(null);
  const [error, setError] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    let active = true;
    setProduct(null);
    setError('');
    api
      .getProduct(slug)
      .then(p => {
        if (!active) return;
        setProduct(p);
        document.title = `${p.name} — CODED FIT`;
        api.getReviews(p.id).then(r => active && setReviews(r.reviews)).catch(() => {});
      })
      .catch(e => active && setError(errorMessage(e)));
    return () => { active = false; };
  }, [slug]);

  const related = useCatalog(product?.categorySlug ? { category: product.categorySlug, limit: 12 } : { limit: 12 });
  const relatedProducts = related.products.filter(p => p.id !== product?.id);

  if (error) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-headline font-black text-4xl uppercase">Piece not found</h1>
        <p className="text-gray-600">{error}</p>
        <Link href="/shop" className="cf-btn cf-btn-primary">Back to the shop</Link>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-10" aria-busy="true">
        <div className="lg:col-span-7 aspect-[4/5] bg-alabaster-card animate-pulse" />
        <div className="lg:col-span-5 space-y-4">
          <div className="h-12 bg-alabaster-card animate-pulse w-3/4" />
          <div className="h-8 bg-alabaster-card animate-pulse w-1/3" />
          <div className="h-40 bg-alabaster-card animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-14">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-gray-500 flex-wrap">
        <Link href="/" className="hover:text-obsidian">Home</Link>
        <ChevronRight size={12} />
        <Link href="/shop" className="hover:text-obsidian">Shop</Link>
        <ChevronRight size={12} />
        <Link href={`/shop?category=${encodeURIComponent(product.category)}`} className="hover:text-obsidian">{product.category}</Link>
        <ChevronRight size={12} />
        <span className="text-obsidian font-medium truncate max-w-[50vw]">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <div className="lg:col-span-7"><ProductGallery images={product.images} name={product.name} /></div>
        <div className="lg:col-span-5 lg:sticky lg:top-28"><ProductDetails product={product} /></div>
      </div>

      <section id="reviews" className="pt-10 border-t border-border-light scroll-mt-32" aria-labelledby="reviews-h">
        <h2 id="reviews-h" className="font-headline font-black text-3xl uppercase text-obsidian mb-6">
          Reviews {product.ratings?.count ? <span className="text-gray-400">({product.ratings.count})</span> : null}
        </h2>
        {reviews.length === 0 ? (
          <p className="text-gray-600">No reviews yet. Customers who buy this piece can review it from their orders.</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {reviews.map(r => (
              <li key={r._id} className="border border-border-light p-5 space-y-2">
                <div className="flex items-center gap-0.5 text-vermillion" aria-label={`${r.rating} out of 5`}>
                  {[1, 2, 3, 4, 5].map(n => <Star key={n} size={14} fill={n <= r.rating ? 'currentColor' : 'none'} />)}
                </div>
                {r.title && <p className="font-semibold text-obsidian">{r.title}</p>}
                {r.comment && <p className="text-sm text-gray-700 leading-relaxed">{r.comment}</p>}
                <p className="text-xs text-gray-500">
                  {r.user.name}{r.verifiedPurchase ? ' · Verified buyer' : ''}{r.sizePurchased ? ` · Bought ${r.sizePurchased}` : ''} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {relatedProducts.length > 0 && (
        <div className="pt-10 border-t border-border-light">
          <ProductCarousel title="You may also like" subtitle={`More from ${product.category}`} products={relatedProducts} />
        </div>
      )}
    </div>
  );
}
