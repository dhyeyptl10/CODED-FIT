'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';
import { COLLECTIONS, collectionName, shopHref } from '@/lib/collections';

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
  const category = (params.get('category') || 'all').toLowerCase();
  const [q, setQ] = useState(params.get('search') || '');
  const [search, setSearch] = useState(q);
  const [sort, setSort] = useState('featured');
  const [page, setPage] = useState(1);
  const limit = 36;
  useEffect(() => { setQ(params.get('search') || ''); setPage(1); }, [params]);
  useEffect(() => {
    const timer = setTimeout(() => { setPage(1); setSearch(q.trim()); }, 250);
    return () => clearTimeout(timer);
  }, [q]);
  const title = search && category === 'all' ? '“' + search + '”' : collectionName(category);
  useEffect(() => { document.title = collectionName(category) + ' | Coded Fit'; }, [category]);
  const { products: items, total, loading, error, retry } = useCatalog({
    page, limit, category, search, sort: sort === 'low' ? 'price-asc' : sort === 'high' ? 'price-desc' : sort
  });
  const pages = Math.ceil(total / limit);
  const changePage = (n: number) => {
    setPage(n);
    document.querySelector('.listing-header h1')?.scrollIntoView({ block: 'center' });
  };

  return (
    <section className="listing">
      <nav className="side-cats" aria-label="Categories">
        {COLLECTIONS.map(([slug, name]) => <Link key={slug} href={shopHref(slug)} aria-current={slug === category ? 'page' : undefined}>{name}</Link>)}
      </nav>
      <div className="listing-header">
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          <p className="style-count">{loading ? 'Loading…' : `${total} ${total === 1 ? 'style' : 'styles'}`}</p>
        </div>
        <div className="filters">
          <label className="filter filter-cat">Category
            <select value={category} onChange={e => router.push(shopHref(e.target.value))}>
              {COLLECTIONS.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
          <label className="filter">Sort
            <select value={sort} onChange={e => { setPage(1); setSort(e.target.value); }}>
              {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
      <form className="list-search" role="search" onSubmit={e => e.preventDefault()}>
        <input type="search" maxLength={60} value={q} onChange={e => setQ(e.target.value)} placeholder="Write something" aria-label="Search this category" autoComplete="off" />
        <button type="submit">Search</button>
      </form>
      {loading ? (
        <div className="ed-skeletons listing-skel" role="status" aria-label="Loading the collection">{Array.from({ length: 6 }, (_, i) => <div key={i} />)}</div>
      ) : error ? (
        <div className="ed-message" role="alert"><h3>The collection didn’t load</h3><p>We couldn’t reach the shop. Check your connection and try again.</p><button className="cf-btn cf-btn-dark" onClick={retry}>Try again</button></div>
      ) : items.length ? (
        <>
          <ProductGrid products={items} columns={3} />
          {pages > 1 && <nav className="flex flex-wrap items-center justify-center gap-4 py-8" aria-label="Product pages">
            <button type="button" className="cf-btn cf-btn-secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
            <span aria-live="polite">{page} / {pages}</span>
            <button type="button" className="cf-btn cf-btn-secondary" disabled={page >= pages} onClick={() => changePage(page + 1)}>Next</button>
          </nav>}
        </>
      ) : (
        <div className="ed-message"><h3>No styles found</h3><p>Nothing in {collectionName(category)} matches “{q}”. Try another word or browse all clothing.</p><Link className="cf-btn cf-btn-dark" href="/shop" onClick={() => setQ('')}>All clothing</Link></div>
      )}
    </section>
  );
}
