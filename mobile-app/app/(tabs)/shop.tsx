/**
 * Shop — catalogue with search, category chips, filters and sorting.
 * Everything is server-side (/api/products) so results match stock and pricing.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppHeader } from '../../components/AppHeader';
import { ProductCard } from '../../components/ProductCard';
import { QuickAddSheet } from '../../components/QuickAddSheet';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, ProductGridSkeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { GAP, GUTTER, MAX_WIDTH, useGrid } from '../../lib/layout';
import type { Category, Paged, Product } from '../../lib/types';

const SORTS = [
  { id: 'featured', label: 'Featured' },
  { id: 'newest', label: 'Newest' },
  { id: 'price-asc', label: 'Price: low to high' },
  { id: 'price-desc', label: 'Price: high to low' },
  { id: 'rating', label: 'Top rated' },
];
const GENDERS = [
  { id: '', label: 'All' },
  { id: 'men', label: 'Men' },
  { id: 'women', label: 'Women' },
  { id: 'unisex', label: 'Unisex' },
];
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36', 'One size'];
const PRICES = [
  { id: '', label: 'Any price', min: undefined, max: undefined },
  { id: 'u1500', label: 'Under ₹1,500', min: undefined, max: 1500 },
  { id: '1500-3000', label: '₹1,500 – ₹3,000', min: 1500, max: 3000 },
  { id: 'o3000', label: 'Over ₹3,000', min: 3000, max: undefined },
];

interface Filters {
  gender: string;
  size: string;
  price: string;
  sort: string;
  inStock: boolean;
}
const DEFAULTS: Filters = { gender: '', size: '', price: '', sort: 'featured', inStock: false };

export default function ShopScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; sort?: string; focus?: string; q?: string }>();
  const { content, cardWidth, columns } = useGrid();
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [category, setCategory] = useState(params.category ?? '');
  const [query, setQuery] = useState(params.q ?? '');
  const [debounced, setDebounced] = useState(query);
  const [filters, setFilters] = useState<Filters>({ ...DEFAULTS, sort: params.sort ?? 'featured' });
  const [draft, setDraft] = useState<Filters>(filters);
  const [sheet, setSheet] = useState(false);
  const [quick, setQuick] = useState<Product | null>(null);

  const [items, setItems] = useState<Product[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  // Follow deep links like /shop?category=hoodies from the home panels.
  useEffect(() => {
    if (params.category !== undefined) setCategory(params.category);
    if (params.sort) setFilters(f => ({ ...f, sort: params.sort as string }));
    if (params.focus === 'search') setTimeout(() => searchRef.current?.focus(), 250);
  }, [params.category, params.sort, params.focus]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const cats = useApi(() => api.get<{ categories: Category[] }>('/categories', undefined, false), []);

  const queryParams = useMemo(() => {
    const price = PRICES.find(p => p.id === filters.price);
    return {
      category: category || undefined,
      search: debounced || undefined,
      gender: filters.gender || undefined,
      size: filters.size || undefined,
      minPrice: price?.min,
      maxPrice: price?.max,
      sort: filters.sort,
      inStock: filters.inStock || undefined,
      limit: columns * 6,
    };
  }, [category, debounced, filters, columns]);

  const load = async (nextPage: number) => {
    const id = ++reqId.current;
    if (nextPage === 1) {
      setLoading(true);
      setError(null);
    } else setMoreLoading(true);
    try {
      const res = await api.get<Paged<Product>>('/products', { ...queryParams, page: nextPage }, false);
      if (id !== reqId.current) return;
      setItems(prev => (nextPage === 1 ? res.items : [...prev, ...res.items]));
      setPage(res.page);
      setPages(res.pages);
      setTotal(res.total);
    } catch (e) {
      if (id === reqId.current) setError(errorMessage(e));
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        setMoreLoading(false);
      }
    }
  };

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryParams]);

  const activeCount = (filters.gender ? 1 : 0) + (filters.size ? 1 : 0) + (filters.price ? 1 : 0) + (filters.inStock ? 1 : 0);
  const currentCat = cats.data?.categories.find(c => c.slug === category);

  const header = (
    <View>
      <View style={s.searchWrap}>
        <Feather name="search" size={17} color={COLORS.textMuted} />
        <TextInput
          ref={searchRef}
          value={query}
          onChangeText={setQuery}
          placeholder="Search tees, hoodies, denim…"
          placeholderTextColor={COLORS.textLight}
          style={s.search}
          returnKeyType="search"
          accessibilityLabel="Search products"
          autoCorrect={false}
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Feather name="x" size={17} color={COLORS.textMuted} />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip label="All" active={!category} onPress={() => setCategory('')} />
        {(cats.data?.categories ?? []).map(c => (
          <Chip key={c._id} label={c.name} active={category === c.slug} onPress={() => setCategory(c.slug)} />
        ))}
      </ScrollView>

      <View style={s.toolbar}>
        <T variant="small" accessibilityLiveRegion="polite">
          {loading ? 'Loading…' : `${total} ${total === 1 ? 'item' : 'items'}${currentCat ? ` in ${currentCat.name}` : ''}`}
        </T>
        <Pressable
          onPress={() => {
            setDraft(filters);
            setSheet(true);
          }}
          style={s.filterBtn}
          accessibilityRole="button"
          accessibilityLabel={`Filter and sort${activeCount ? `, ${activeCount} active` : ''}`}
        >
          <Feather name="sliders" size={15} color={COLORS.textPrimary} />
          <Text style={s.filterText}>Filter & sort{activeCount ? ` (${activeCount})` : ''}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bgSecondary }}>
      <AppHeader onSearch={() => searchRef.current?.focus()} />
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', backgroundColor: '#fff' }}>
        {error && !items.length ? (
          <>
            {header}
            <ErrorState message={error} onRetry={() => load(1)} />
          </>
        ) : (
          <FlatList
            key={columns}
            data={loading ? [] : items}
            keyExtractor={p => p._id}
            numColumns={columns}
            ListHeaderComponent={header}
            columnWrapperStyle={{ gap: GAP, paddingHorizontal: GUTTER }}
            contentContainerStyle={{ paddingBottom: 40, rowGap: 22 }}
            renderItem={({ item }) => <ProductCard product={item} width={cardWidth} onQuickAdd={setQuick} />}
            onEndReachedThreshold={0.4}
            onEndReached={() => {
              if (!loading && !moreLoading && page < pages) load(page + 1);
            }}
            ListEmptyComponent={
              loading ? (
                <ProductGridSkeleton width={cardWidth} count={columns * 3} />
              ) : (
                <EmptyState
                  icon="search"
                  title="No matches"
                  body={debounced ? `Nothing found for "${debounced}". Try a different word or clear the filters.` : 'No products match these filters.'}
                  action="Clear filters"
                  onAction={() => {
                    setFilters(DEFAULTS);
                    setQuery('');
                    setCategory('');
                  }}
                />
              )
            }
            ListFooterComponent={moreLoading ? <ActivityIndicator style={{ marginTop: 20 }} color={COLORS.textPrimary} /> : undefined}
          />
        )}
      </View>

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Filter & sort"
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Reset" kind="secondary" onPress={() => setDraft(DEFAULTS)} style={{ flex: 1 }} />
            <Button
              label="Show results"
              onPress={() => {
                setFilters(draft);
                setSheet(false);
              }}
              style={{ flex: 2 }}
            />
          </View>
        }
      >
        <FilterGroup title="Sort by">
          {SORTS.map(o => (
            <Chip key={o.id} label={o.label} active={draft.sort === o.id} onPress={() => setDraft({ ...draft, sort: o.id })} />
          ))}
        </FilterGroup>
        <FilterGroup title="For">
          {GENDERS.map(o => (
            <Chip key={o.id || 'all'} label={o.label} active={draft.gender === o.id} onPress={() => setDraft({ ...draft, gender: o.id })} />
          ))}
        </FilterGroup>
        <FilterGroup title="Size">
          {SIZES.map(sz => (
            <Chip key={sz} label={sz} active={draft.size === sz} onPress={() => setDraft({ ...draft, size: draft.size === sz ? '' : sz })} />
          ))}
        </FilterGroup>
        <FilterGroup title="Price">
          {PRICES.map(o => (
            <Chip key={o.id || 'any'} label={o.label} active={draft.price === o.id} onPress={() => setDraft({ ...draft, price: o.id })} />
          ))}
        </FilterGroup>
        <FilterGroup title="Availability">
          <Chip label="In stock only" active={draft.inStock} onPress={() => setDraft({ ...draft, inStock: !draft.inStock })} />
        </FilterGroup>
      </Sheet>

      <QuickAddSheet product={quick} onClose={() => setQuick(null)} />
    </View>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingVertical: 16, gap: 10 }}>
      <T variant="label">{title}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: GUTTER,
    marginBottom: 10,
    paddingHorizontal: 14,
    backgroundColor: COLORS.bgSecondary,
    minHeight: 48,
  },
  search: { flex: 1, fontFamily: TYPE.body, fontSize: 15, color: COLORS.textPrimary, paddingVertical: 12 },
  chips: { gap: 8, paddingHorizontal: GUTTER, paddingBottom: 4 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER,
    paddingVertical: 14,
  },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: COLORS.border },
  filterText: { fontFamily: TYPE.bodyMedium, fontSize: 13, color: COLORS.textPrimary },
});
