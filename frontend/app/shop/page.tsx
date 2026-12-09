'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { SlidersHorizontal, Search, X } from 'lucide-react';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';
import { FilterDrawer, FilterPanel, type FilterState } from '@/components/ecommerce/FilterDrawer';

export default function ShopPage() {
  return (
    <Suspense fallback={<p className="p-10" role="status">Loading the collection…</p>}>
      <ShopCollection />
    </Suspense>
  );
}

const DEFAULTS: FilterState = { category: '', gender: 'all', fit: 'all', maxPrice: 100000, inStock: false, sort: 'featured' };
const TITLES: Record<string, string> = { men: 'Men', women: 'Women', unisex: 'Unisex' };

function ShopCollection() {
  const params = useSearchParams();
  const { products, loading, error, retry } = useCatalog();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>(DEFAULTS);

  useEffect(() => {
    const g = params.get('gender') || '';
    setSearchQuery(params.get('search') || '');
    setFilters(prev => ({ ...prev, category: params.get('category') || '', gender: ['men', 'women', 'unisex'].includes(g) ? g : 'all' }));
  }, [params]);

  const priceCeiling = useMemo(() => Math.max(1000, Math.ceil(Math.max(0, ...products.map(p => p.price)) / 500) * 500), [products]);

  const matches = (p: (typeof products)[number], skipCategory = false) => {
    const searchable = [p.name, p.fabric, p.description, p.category, ...(p.tags || []), ...p.colors.map(c => c.name)].join(' ').toLowerCase();
    if (searchQuery.trim() && !searchQuery.toLowerCase().trim().split(/\s+/).every(w => searchable.includes(w))) return false;
    if (!skipCategory && filters.category && p.category !== filters.category) return false;
    if (filters.gender !== 'all' && p.gender !== filters.gender && p.gender !== 'unisex') return false;
    if (filters.fit !== 'all' && !searchable.includes(filters.fit)) return false;
    if (p.price > filters.maxPrice) return false;
    if (filters.inStock && p.inventory.available <= 0) return false;
    return true;
  };

  const filteredProducts = useMemo(
    () =>
      products.filter(p => matches(p)).sort((a, b) => {
        if (filters.sort === 'price-asc') return a.price - b.price;
        if (filters.sort === 'price-desc') return b.price - a.price;
        return 0;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchQuery, filters, products]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { __all: 0 };
    products.forEach(p => {
      if (!matches(p, true)) return;
      c.__all++;
      c[p.category] = (c[p.category] || 0) + 1;
    });
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, filters.gender, filters.fit, filters.maxPrice, filters.inStock, products]);

  const reset = () => { setFilters(DEFAULTS); setSearchQuery(''); };
  const active = filters.category || filters.gender !== 'all' || filters.fit !== 'all' || filters.inStock || filters.maxPrice < priceCeiling || searchQuery;
  const title = filters.category || (filters.gender !== 'all' ? TITLES[filters.gender] : 'All pieces');

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5 pb-6 border-b border-border-light">
        <div>
          <p className="cf-kicker mb-1">Shop</p>
          <h1 className="font-headline font-black text-5xl sm:text-6xl leading-none text-obsidian uppercase tracking-tight">{title}</h1>
          {searchQuery && <p className="mt-2 text-gray-600">Results for “{searchQuery}”</p>}
        </div>
        <div className="w-full md:w-auto flex items-center gap-3">
          <div className="relative flex-1 md:w-72">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              aria-label="Search the shop"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search tees, linen, black…"
              className="cf-input !pl-9"
            />
          </div>
          <button onClick={() => setDrawerOpen(true)} className="cf-btn cf-btn-dark !px-4 md:!hidden">
            <SlidersHorizontal size={15} /> Filter
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <aside className="hidden md:block md:col-span-3 lg:col-span-2 md:sticky md:top-32" aria-label="Filters">
          <div className="flex justify-between items-center pb-4 mb-4 border-b border-border-light">
            <span className="font-headline font-bold text-xl uppercase text-obsidian">Filters</span>
            {active && <button onClick={reset} className="text-xs text-gray-500 hover:text-obsidian underline underline-offset-2">Clear all</button>}
          </div>
          <FilterPanel filters={filters} onChange={setFilters} priceCeiling={priceCeiling} counts={counts} />
        </aside>

        <div className="md:col-span-9 lg:col-span-10 space-y-5">
          <div className="flex justify-between items-center gap-3 text-sm">
            <span className="text-gray-600" role="status">
              {loading ? 'Loading…' : <><strong className="text-obsidian">{filteredProducts.length}</strong> piece{filteredProducts.length === 1 ? '' : 's'}</>}
            </span>
            <label className="flex items-center gap-2">
              <span className="text-gray-500 hidden sm:inline">Sort by</span>
              <select aria-label="Sort products" value={filters.sort} onChange={e => setFilters({ ...filters, sort: e.target.value })} className="cf-input !py-2 !w-auto font-medium">
                <option value="featured">Featured</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
              </select>
            </label>
          </div>

          {active && (
            <div className="flex flex-wrap gap-2">
              {searchQuery && <Pill onClear={() => setSearchQuery('')}>“{searchQuery}”</Pill>}
              {filters.category && <Pill onClear={() => setFilters({ ...filters, category: '' })}>{filters.category}</Pill>}
              {filters.gender !== 'all' && <Pill onClear={() => setFilters({ ...filters, gender: 'all' })}>{TITLES[filters.gender]}</Pill>}
              {filters.fit !== 'all' && <Pill onClear={() => setFilters({ ...filters, fit: 'all' })}><span className="capitalize">{filters.fit}</span></Pill>}
              {filters.maxPrice < priceCeiling && <Pill onClear={() => setFilters({ ...filters, maxPrice: DEFAULTS.maxPrice })}>Up to ₹{filters.maxPrice.toLocaleString('en-IN')}</Pill>}
              {filters.inStock && <Pill onClear={() => setFilters({ ...filters, inStock: false })}>In stock</Pill>}
            </div>
          )}

          {error ? (
            <div role="alert" className="cf-catalog-message">
              <h3>The collection didn’t load</h3>
              <p>{error}</p>
              <button className="cf-btn cf-btn-dark" onClick={retry}>Try again</button>
            </div>
          ) : loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[3/4] bg-alabaster-card animate-pulse" />)}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="cf-catalog-message">
              <h3>Nothing matches</h3>
              <p>Try fewer filters or a different search.</p>
              <button className="cf-btn cf-btn-dark" onClick={reset}>Clear filters</button>
            </div>
          ) : (
            <ProductGrid products={filteredProducts} columns={4} />
          )}
        </div>
      </div>

      <FilterDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onReset={reset}
        filters={filters}
        onChange={setFilters}
        priceCeiling={priceCeiling}
        counts={counts}
        resultCount={filteredProducts.length}
      />
    </div>
  );
}

function Pill({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 bg-alabaster-card text-sm text-obsidian">
      {children}
      <button onClick={onClear} aria-label="Remove filter" className="p-0.5 hover:text-vermillion"><X size={13} /></button>
    </span>
  );
}
