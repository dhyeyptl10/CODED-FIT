'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';
import { COLLECTIONS, collectionName, inCollection, shopHref } from '@/lib/collections';

export default function ShopPage() {
  return (
    <Suspense fallback={<p className="listing" role="status">Loading the collection…</p>}>
      <ShopCollection />
    </Suspense>
  );
}

const SORTS: [string, string][] = [['featured', 'Featured'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['name', 'Name A–Z']];

function ShopCollection() {
  const params = useSearchParams();
  const router = useRouter();
  const { products, loading, error, retry } = useCatalog();
  const raw = (params.get('category') || 'all').toLowerCase();
  const category = COLLECTIONS.some(([s]) => s === raw) ? raw : raw === 'all' ? 'all' : raw;
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('featured');

  useEffect(() => { setQ(params.get('search') || ''); }, [params]);
  const title = params.get('search') && category === 'all' ? `“${params.get('search')}”` : collectionName(category);
  useEffect(() => { document.title = `${collectionName(category)} | Coded Fit`; }, [category]);

  const items = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = products.filter(p => inCollection(p, category)).filter(p => {
      const text = [p.name, ...p.colors.map(c => c.name), ...p.categories, p.description].join(' ').toLowerCase();
      return words.every(w => text.includes(w));
    });
    if (sort === 'low') list.sort((a, b) => a.price - b.price);
    if (sort === 'high') list.sort((a, b) => b.price - a.price);
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [products, category, q, sort]);

  return (
    <section className="listing">
      <nav className="side-cats" aria-label="Categories">
        {COLLECTIONS.map(([slug, name]) => <Link key={slug} href={shopHref(slug)} aria-current={slug === category ? 'page' : undefined}>{name}</Link>)}
      </nav>
      <div className="listing-header">
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          <p className="style-count">{loading ? 'Loading…' : `${items.length} ${items.length === 1 ? 'style' : 'styles'}`}</p>
        </div>
        <div className="filters">
          <label className="filter filter-cat">Category
            <select value={category} onChange={e => router.push(shopHref(e.target.value))}>
              {COLLECTIONS.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
          <label className="filter">Sort
            <select value={sort} onChange={e => setSort(e.target.value)}>
              {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
      <form className="list-search" role="search" onSubmit={e => e.preventDefault()}>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Write something" aria-label="Search this category" autoComplete="off" />
        <button type="submit">Search</button>
      </form>
      {loading ? (
        <div className="ed-skeletons listing-skel" role="status" aria-label="Loading the collection">{Array.from({ length: 6 }, (_, i) => <div key={i} />)}</div>
      ) : error ? (
        <div className="ed-message" role="alert"><h3>The collection didn’t load</h3><p>We couldn’t reach the shop. Check your connection and try again.</p><button className="cf-btn cf-btn-dark" onClick={retry}>Try again</button></div>
      ) : items.length ? (
        <ProductGrid products={items} columns={3} />
      ) : (
        <div className="ed-message"><h3>No styles found</h3><p>Nothing in {collectionName(category)} matches “{q}”. Try another word or browse all clothing.</p><Link className="cf-btn cf-btn-dark" href="/shop" onClick={() => setQ('')}>All clothing</Link></div>
      )}
    </section>
  );
}
