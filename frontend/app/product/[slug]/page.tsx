'use client';

import React, { use, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { api, errorMessage, type Review, type StoreProduct } from '@/services/api';
import { useCatalog } from '@/lib/useCatalog';
import { ProductDetails } from '@/components/ecommerce/ProductDetails';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';
import { collectionName, shopHref } from '@/lib/collections';

export default function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [product, setProduct] = useState<StoreProduct | null>(null);
  const [error, setError] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [origin, setOrigin] = useState('50% 50%');
  const photo = useRef<HTMLImageElement>(null);
  const { products } = useCatalog();

  useEffect(() => {
    let active = true;
    setError('');
    setReviews([]);
    api
      .getProduct(slug)
      .then(p => {
        if (!active) return;
        setProduct(p);
        document.title = `${p.name} | Coded Fit`;
        api.getReviews(p.id).then(r => active && setReviews(r.reviews)).catch(() => {});
      })
      .catch(e => active && setError(errorMessage(e)));
    return () => { active = false; };
  }, [slug]);

  // Other styles in the same collection, and the closest matches: shared collections first, then a similar price.
  const { styles, suggestions } = useMemo(() => {
    if (!product) return { styles: [] as StoreProduct[], suggestions: [] as StoreProduct[] };
    const first = product.categories[0];
    const last = product.categories[product.categories.length - 1];
    const same = products.filter(p => p.categories.includes(first));
    const list = same.length > 1 ? same : products.filter(p => p.categories.includes(last));
    const score = (p: StoreProduct) => p.categories.filter(c => product.categories.includes(c)).length * 1000 - Math.abs(p.price - product.price);
    const suggestions = products.filter(p => p.id !== product.id).sort((a, b) => score(b) - score(a)).slice(0, 4);
    return { styles: list.some(s => s.id === product.id) ? list : [product, ...list], suggestions };
  }, [product, products]);

  if (error) {
    return (
      <div className="bag-page">
        <h1>Piece not found</h1>
        <p className="empty-note">{error} <Link href="/shop">Explore the collection</Link>.</p>
      </div>
    );
  }

  if (!product || product.slug !== slug) {
    return (
      <div className="product-page" aria-busy="true">
        <div className="photo-stage skeleton" />
        <div className="details"><div className="skeleton" style={{ height: 40, width: '70%' }} /><div className="skeleton" style={{ height: 28, width: '30%', marginTop: 14 }} /><div className="skeleton" style={{ height: 220, marginTop: 30 }} /></div>
      </div>
    );
  }

  const cat = product.categories[0] || 'all';
  return (
    <section className="pdp">
      <Link className="back-link product-back" href={shopHref(cat)}>← {collectionName(cat)}</Link>
      <div className="product-page">
        <div
          className="photo-stage ed-stage"
          onPointerMove={e => {
            const r = e.currentTarget.getBoundingClientRect();
            setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
          }}
        >
          <img ref={photo} key={product.id} className="main-photo" src={product.images[0]} alt={product.imageAlt} style={{ transformOrigin: origin }} onError={e => { e.currentTarget.src = '/images/placeholder.svg'; }} />
        </div>
        <ProductDetails key={product.id} product={product} styles={styles} reviews={reviews} photo={photo} />
      </div>
      {suggestions.length > 0 && (
        <section className="suggest" aria-labelledby="suggest-title">
          <h2 id="suggest-title">You may also like</h2>
          <ProductGrid products={suggestions} columns={4} />
        </section>
      )}
    </section>
  );
}
