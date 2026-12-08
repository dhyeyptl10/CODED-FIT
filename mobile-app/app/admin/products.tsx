import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { TopBar } from '../../components/AppHeader';
import { Chip, IconButton, Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api, mediaUrl } from '../../lib/api';
import { inr } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Paged, Product } from '../../lib/types';

export default function AdminProducts() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const list = useApi(() => api.get<Paged<Product>>('/admin/products', { search: debounced, status, limit: 100 }), [debounced, status]);
  useFocusEffect(
    useCallback(() => {
      list.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Products" right={<IconButton icon="plus" label="Add product" onPress={() => router.push({ pathname: '/admin/product/[id]', params: { id: 'new' } })} />} />
      <View style={{ padding: GUTTER, gap: 10 }}>
        <TextInput value={q} onChangeText={setQ} placeholder="Search by name or SKU" placeholderTextColor={COLORS.textLight} style={s.search} accessibilityLabel="Search products" />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {[
            ['', 'All'],
            ['active', 'Active'],
            ['draft', 'Draft'],
            ['archived', 'Archived'],
          ].map(([id, label]) => (
            <Chip key={id || 'all'} label={label} active={status === id} onPress={() => setStatus(id)} />
          ))}
        </View>
      </View>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER, gap: 10 }}>
          {[0, 1, 2].map(i => (
            <Skeleton key={i} style={{ height: 70 }} />
          ))}
        </View>
      ) : (
        <FlatList
          data={list.data.items}
          keyExtractor={p => p._id}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40 }}
          ListEmptyComponent={<EmptyState icon="tag" title="No products" body="Add your first product." />}
          renderItem={({ item: p }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/admin/product/[id]', params: { id: p._id } })}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: COLORS.bgSecondary }]}
              accessibilityRole="button"
            >
              <Image source={mediaUrl(p.images[0])} style={s.img} contentFit="cover" />
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {p.name}
                </T>
                <T variant="small">
                  {p.category?.name ?? 'No category'}, {inr(p.price)}
                </T>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill label={p.status} tone={p.status === 'active' ? 'positive' : p.status === 'draft' ? 'caution' : 'neutral'} />
                  {p.studioType ? <Pill label="Made to order" tone="neutral" /> : <Pill label={`${p.totalStock} in stock`} tone={p.totalStock === 0 ? 'negative' : p.totalStock <= 10 ? 'caution' : 'neutral'} />}
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  search: { borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 12, fontFamily: TYPE.body, fontSize: 15, color: COLORS.textPrimary },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
  img: { width: 52, height: 64, backgroundColor: COLORS.panel },
});
